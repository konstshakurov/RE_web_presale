"""Выборочный прогон сопоставления по списку сотрудников (BF-14: FR-048-FR-050) и список
для модалки выбора: запуск 1..n, отказы («Уволен», нет Основного CV, неизвестный ключ),
замена только выборочного, строка «в общем прогоне», права не-админа, stale. БД не нужна:
репозитории в памяти."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.matching.router import router as matching_router

from ._matching_fakes import World

NEED = "ANALYTICS-1"
CV_TEXT = "Профиль\nСистемный аналитик, опыт работы 5 лет\nОсновной стек\nSQL, BPMN\n"


def _world() -> World:
    w = World()
    w.needs.add(NEED)
    w.repo.add_employee("EMP-1", "Сотрудник-01", text=CV_TEXT)
    w.repo.add_employee("EMP-2", "Сотрудник-02", text="Другое CV")
    w.repo.add_employee("EMP-3", "Сотрудник-03", text="Третье CV")
    # карточка без файла CV: строка недоступна для выбора («Нет Основного CV»)
    w.repo.employees["EMP-4"] = dict(
        name="Сотрудник-04", status="Свободен", assignable=True, note=None,
        note_author=None, note_updated_at=None, extra=None, dept_head=None, bench=False,
        roles=())
    w.repo.add_employee("EMP-5", "Сотрудник-05", status="Уволен", assignable=False)
    return w


def _client(w: World, role: str = "user"):
    from .test_cv_api import FakeCvRepo, FakeLimits, make_client
    client, headers, app = make_client(FakeCvRepo(), FakeLimits(), role)
    app.include_router(matching_router)
    app.state.matching = w.svc
    return client, headers


def _start(client, headers, keys, **body):
    return client.post(f"/needs/{NEED}/match/manual", headers=headers,
                       json={"employee_keys": keys, **body})


def test_manual_requires_login_and_csrf_and_open_to_non_admin():
    """Права на запуск - все допущенные пользователи (FR-048): не-админ запускает как «Сопоставить»."""
    w = _world()
    anon = TestClient(_router_app(w))
    assert anon.get(f"/needs/{NEED}/match/manual").status_code == 401
    assert anon.post(f"/needs/{NEED}/match/manual",
                     json={"employee_keys": ["EMP-1"]}).status_code == 401
    assert anon.get("/needs/match-picker").status_code == 401
    client, headers = _client(w)
    assert _start(client, {}, ["EMP-1"]).status_code == 403              # без CSRF
    assert _start(client, headers, ["EMP-1"]).status_code == 202          # user (не-админ)


def _router_app(w: World):
    from fastapi import FastAPI
    app = FastAPI()
    app.include_router(matching_router)
    app.state.matching = w.svc
    return app


def test_manual_start_by_list_and_flow():
    """Запуск по списку (1..n): состояния мастера прогона те же (FR-023), прогон deep
    по тексту CV; результат читается GET .../match/manual; общий прогон не запускался."""
    w = _world()
    client, headers = _client(w)
    r = _start(client, headers, ["EMP-1", "EMP-2"])
    assert r.status_code == 202
    body = r.json()
    assert body["run_type"] == "manual" and body["status"] == "running"
    assert body["stage"] == "deep" and len(body["tasks"]) == 1
    assert body["candidates_total"] == 2 and body["items"] == []
    assert body["can_evaluate_next"] is False            # у выборочного нет «Оценить следующих»
    w.run_all()
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    assert got["run_type"] == "manual" and got["status"] == "done"
    assert got["evaluated"] == 2 and got["candidates_total"] == 2
    assert [i["employee_key"] for i in got["items"]] == ["EMP-1", "EMP-2"]
    assert got["items"][0]["percent"] == 90 and got["items"][0]["rationale"]
    assert all(i["common_percent"] is None for i in got["items"])   # общего прогона нет
    common = client.get(f"/needs/{NEED}/match", headers=headers).json()
    # общий прогон не запускался (run_type=common, статус none); кэш глубокой оценки общий
    # для обоих типов (решение по открытому вопросу 3) - поэтому items из кэша не пусты
    assert common["status"] == "none" and common["run_type"] == "common"


def test_manual_single_employee_and_common_percent():
    """FR-036 v1.5: у карточек выборочного прогона - «в общем прогоне»: то, что сейчас
    показывает вкладка «Общий» по тому же файлу; null - общего прогона нет («не оценивался»)."""
    w = _world()
    client, headers = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})   # общий: все допустимые
    w.run_all()                                                     # EMP-1..3: 90/89/88
    r = _start(client, headers, ["EMP-1"])
    assert r.status_code == 202
    w.run_all()
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    by_key = {i["employee_key"]: i for i in got["items"]}
    assert by_key["EMP-1"]["common_percent"] == 90       # «в общем прогоне: 90%»
    assert by_key["EMP-1"]["percent"] == 90
    # общий прогон цел: его вкладка показывает те же оценки по трём сотрудникам
    common = client.get(f"/needs/{NEED}/match", headers=headers).json()
    assert {i["employee_key"]: i["percent"] for i in common["items"]} == {
        "EMP-1": 90, "EMP-2": 89, "EMP-3": 88}


def test_manual_rejects_dismissed_no_cv_unknown_and_limit():
    """Серверные проверки (FR-049 v1.1): «Уволен» - 422, нет Основного CV - 422, неизвестный
    ключ - 404; отклонение понятной ошибкой, не тихим пропуском; LLM не вызывается."""
    w = _world()
    client, headers = _client(w)
    r = _start(client, headers, ["EMP-1", "EMP-5"])
    assert r.status_code == 422 and "EMP-5" in r.json()["detail"] and "Уволен" in r.json()["detail"]
    r = _start(client, headers, ["EMP-4"])
    assert r.status_code == 422 and "EMP-4" in r.json()["detail"] and "Основного CV" in r.json()["detail"]
    assert client.post(f"/needs/{NEED}/match/manual", headers=headers,
                       json={"employee_keys": ["NOPE-9"]}).status_code == 404
    assert client.post(f"/needs/{NEED}/match/manual", headers=headers,
                       json={"employee_keys": []}).status_code == 422
    many = [f"EMP-{i:03d}" for i in range(101)]
    r = _start(client, headers, many)
    assert r.status_code == 422 and "100" in r.json()["detail"]   # лимит NFR-010 (допущение)
    assert w.llm_client.calls == []


def test_manual_collapses_duplicates():
    """Повторы в списке схлопываются (решение по открытому вопросу), а не отклоняются."""
    w = _world()
    client, headers = _client(w)
    assert _start(client, headers, ["EMP-1", "EMP-1", " EMP-2 "]).status_code == 202
    w.run_all()
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    assert got["evaluated"] == 2 and got["candidates_total"] == 2


def test_manual_replaces_previous_manual_only():
    """FR-050: повторный выборочный заменяет предыдущий выборочный; общий прогон -
    ни результат, ни пакеты - не затрагиваются."""
    w = _world()
    client, headers = _client(w)
    client.post(f"/needs/{NEED}/match", headers=headers, json={})   # общий прогон
    w.run_all()
    common_batches = [b["task_id"] for b in w.repo.batches if b["run_type"] == "common"]
    assert _start(client, headers, ["EMP-1"]).status_code == 202
    w.run_all()
    assert _start(client, headers, ["EMP-2"]).status_code == 202     # замена выборочного
    w.run_all()
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    assert [i["employee_key"] for i in got["items"]] == ["EMP-2"]     # EMP-1 заменён
    assert got["candidates_total"] == 1 and got["batches_total"] == 1
    common = client.get(f"/needs/{NEED}/match", headers=headers).json()
    assert common["status"] == "done" and common["evaluated"] == 3    # общий цел
    assert [b["task_id"] for b in w.repo.batches if b["run_type"] == "common"] == common_batches
    assert [b["task_id"] for b in w.repo.batches if b["run_type"] == "manual"] \
        == [got["tasks"][0]["task_id"]]
    # предпросмотр прогона отдаёт run_type (контракт для фронта, FR-023)
    preview = client.get(f"/matching/runs/{got['run_id']}", headers=headers).json()
    assert preview["run_type"] == "manual" and preview["kind"] == "match"


def test_manual_stale_like_common():
    """Stale-правила выборочного прогона - как у общего: обновление потребности ->
    «Результат устарел!»."""
    w = _world()
    client, headers = _client(w)
    _start(client, headers, ["EMP-1"])
    w.run_all()
    assert client.get(f"/needs/{NEED}/match/manual", headers=headers).json()["stale"] is False
    from ._matching_fakes import T_NEED2
    w.needs.touch(NEED, T_NEED2)
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    assert got["stale"] is True and all(i["stale"] for i in got["items"])


def test_manual_empty_state_without_run():
    """Без выборочного прогона - status=none, пустой список, run_type=manual."""
    w = _world()
    client, headers = _client(w)
    got = client.get(f"/needs/{NEED}/match/manual", headers=headers).json()
    assert got["run_type"] == "manual" and got["status"] == "none" and got["items"] == []
    assert client.get("/needs/ANALYTICS-404/match/manual", headers=headers).status_code == 404


def test_picker_lists_employees_without_dismissed():
    """Серверная фильтрация уволенных (решение по открытому вопросу): в списке модалки их
    нет вовсе; без Основного CV - has_main_cv=false; у кандидата бэнча пилюля «Внешн. бэнч»."""
    w = _world()
    w.repo.add_employee("EMP-6", "Бэнч-кандидат", status="Внешн. бэнч", bench=True,
                        text="CV бэнча", dept_head="ivanov", roles=("Аналитик",))
    client, headers = _client(w)
    r = client.get("/needs/match-picker", headers=headers)
    assert r.status_code == 200
    rows = {i["employee_key"]: i for i in r.json()["items"]}
    assert "EMP-5" not in rows                                     # «Уволен» отфильтрован
    assert set(rows) == {"EMP-1", "EMP-2", "EMP-3", "EMP-4", "EMP-6"}
    assert all(rows[k]["has_main_cv"] for k in ("EMP-1", "EMP-2", "EMP-3", "EMP-6"))
    assert rows["EMP-4"]["has_main_cv"] is False                   # «Нет Основного CV»
    assert rows["EMP-6"]["is_external_bench"] is True
    assert rows["EMP-6"]["roles"] == ["Аналитик"] and rows["EMP-6"]["dept_head"] == "ivanov"
    assert rows["EMP-4"]["assignable"] is True
