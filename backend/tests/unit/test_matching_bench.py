"""Кандидаты внешнего бэнча в сопоставлении и списках (BF-13): FR-044, FR-045, FR-047.
БД не нужна: мир подменён памятью (_matching_fakes). Правило отбора - как у сотрудников
(по основному CV): кандидат без основного CV в прогон не включается (решение владельца).
"""
from __future__ import annotations

from .test_matching_api import _client, _world

NEED = "ANALYTICS-1"
CV_TEXT = "Профиль\nАналитик, опыт 4 года\nОсновной стек\nSQL, BPMN\n"


def _bench_world(with_cv=True, remove_cv_after=False):
    w = _world()
    fid = w.repo.add_employee("bench-aaaa1111-1111-4111-8111-111111111111", "Кандидат Внешний",
                              status="Внешн. бэнч", assignable=False, text=CV_TEXT if with_cv else "   ",
                              bench=True)
    w.repo.employees["bench-aaaa1111-1111-4111-8111-111111111111"]["assignable"] = False
    if not with_cv or remove_cv_after:
        del w.repo.files[fid]
    return w


def test_bench_with_cv_included_in_match():
    """FR-047 AC-1: кандидат бэнча с основным CV участвует наравне со статусом «Внешн. бэнч»."""
    w = _bench_world()
    client, headers, _, _ = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})
    w.run_all()
    got = client.get(f"/needs/{NEED}/match").json()
    assert got["total"] == 3 and got["candidates_total"] == 3
    item = next(i for i in got["items"]
                if i["employee_key"] == "bench-aaaa1111-1111-4111-8111-111111111111")
    assert item["status"] == "Внешн. бэнч" and item["is_external_bench"] is True
    assert item["percent"] > 0 and item["cv_file_id"] > 0
    others = [i for i in got["items"] if not i["is_external_bench"]]
    assert len(others) == 2 and all(i["is_external_bench"] is False for i in others)


def test_bench_without_cv_not_included():
    """FR-047 AC-2: кандидат без основного CV не оценивается - оценивать не по чем."""
    w = _bench_world(with_cv=False)
    client, headers, _, _ = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})
    w.run_all()
    got = client.get(f"/needs/{NEED}/match").json()
    assert got["total"] == 2 and got["candidates_total"] == 2
    assert all(i["employee_key"] != "bench-aaaa1111-1111-4111-8111-111111111111"
               for i in got["items"])


def test_bench_joins_after_cv_upload():
    """FR-047: после загрузки Основного CV кандидат попадает в следующий прогон."""
    w = _bench_world(with_cv=False)
    client, headers, _, _ = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})
    w.run_all()
    assert client.get(f"/needs/{NEED}/match").json()["candidates_total"] == 2
    w.repo.set_main_cv("bench-aaaa1111-1111-4111-8111-111111111111", CV_TEXT)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})
    w.run_all()
    got = client.get(f"/needs/{NEED}/match").json()
    assert got["candidates_total"] == 3 and got["total"] == 3


def test_deleted_bench_hidden_from_saved_results():
    """FR-045 v1.1 / FR-047 AC-4: удалённый кандидат скрыт из сохранённых результатов при
    чтении (фильтрация по существующим), ключи старых batch[] не чистятся, пересчёта нет."""
    w = _bench_world()
    key = "bench-aaaa1111-1111-4111-8111-111111111111"
    client, headers, _, _ = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})
    w.run_all()
    assert client.get(f"/needs/{NEED}/match").json()["total"] == 3
    batches = w.repo.list_batches(NEED)
    assert any(key in b.employee_keys for b in batches)  # журнал прогонов не трогается
    del w.repo.employees[key]  # DELETE /cv/employees/{key}: строка сотрудника удалена
    got = client.get(f"/needs/{NEED}/match").json()
    assert got["total"] == 2 and got["candidates_total"] == 2
    assert all(i["employee_key"] != key for i in got["items"])
    counts = client.get("/needs/match-counts", params={"keys": [NEED]}).json()["counts"]
    assert counts[NEED] == 2  # и в счётчике списка потребностей тоже 2


def test_bench_in_resume_list_and_semantic_search():
    """Кандидат виден в «Резюме» (общая таблица), фильтруется по is_external_bench (FR-044)
    и участвует в поиске по смыслу наравне (llm_gateway README)."""
    w = _bench_world()
    client, headers, _, _ = _client(w)
    r = client.get("/resume/employees")
    assert r.status_code == 200 and r.json()["total"] == 3
    row = next(i for i in r.json()["items"] if i["is_external_bench"])
    assert row["employee_key"].startswith("bench-") and row["assignable"] is False
    only_bench = client.get("/resume/employees", params={"is_external_bench": "true"}).json()
    assert [i["employee_key"] for i in only_bench["items"]] == [
        "bench-aaaa1111-1111-4111-8111-111111111111"]
    no_bench = client.get("/resume/employees", params={"is_external_bench": "false"}).json()
    assert no_bench["total"] == 2 and all(not i["is_external_bench"] for i in no_bench["items"])

    r = client.post("/resume/semantic-search", headers=headers,
                    json={"query": "нужен аналитик со знанием SQL и BPMN"})
    assert r.status_code == 202
    w.run_all()
    got = client.get("/resume/semantic-search",
                     params={"query": "нужен аналитик со знанием SQL и BPMN"}).json()
    item = next(i for i in got["items"] if i["is_external_bench"])
    assert item["status"] == "Внешн. бэнч" and item["employee_key"].startswith("bench-")


def test_bench_without_cv_hidden_in_resume_filters_and_search():
    """В области поиска по смыслу и в отборе сопоставления кандидат без CV не попадает;
    в «Резюме» без фильтра - виден (таблица «Резюме» не ограничена основным CV)."""
    w = _bench_world(with_cv=False)
    client, headers, _, _ = _client(w)
    assert client.get("/resume/employees").json()["total"] == 3
    r = client.post("/resume/semantic-search", headers=headers,
                    json={"query": "нужен аналитик со знанием SQL и BPMN"})
    assert r.status_code == 202
    got = client.get("/resume/semantic-search",
                     params={"query": "нужен аналитик со знанием SQL и BPMN"}).json()
    assert got["candidates_total"] == 2  # CV нет - в область поиска не входит
