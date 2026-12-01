"""API кандидатов внешнего бэнча и ролей (BF-13): FR-042..FR-046, UC-007.
БД не нужна: репозиторий подменён памятью. Поведение БД - миграция V013 и её инварианты.
"""
from __future__ import annotations

from datetime import timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.sessions import csrf_token, hash_session_id, new_session_id
from app.config import Secret, Settings
from app.cv.employees import router as employees_router
from app.cv.repo import NOT_BENCH, NOT_FOUND, OK, EmployeeView, RoleRow
from app.cv.router import router as cv_router
from app.validation import install_validation_handler

from ._cv_fakes import KEY, T0, AuthRepo, build_docx

ADMIN = "admin-session"


class FakeBenchRepo:
    """Память вместо cv_db: сотрудники/роли/файлы ровно в объёме контракта роутера."""

    def __init__(self) -> None:
        self.roles = {
            "СА": RoleRow(1, "СА", True), "БА": RoleRow(2, "БА", True),
            "Data": RoleRow(3, "Data", True), "Устаревшая": RoleRow(4, "Устаревшая", False),
        }
        self.dept_heads = {"ivanov": "Иванов И."}
        self.employees: dict[str, dict] = {}
        self.files: dict[int, dict] = {}
        self.seq = 0
        self.tick = T0
        self.key_seq = 0

    # --- сотрудники ---

    def _seed(self, key, name, *, bench=False, dept_head=None, roles=()):
        self.employees[key] = dict(
            full_name=name, status="Свободен" if not bench else "Внешн. бэнч",
            is_external_bench=bench, assignable=not bench,
            dept_head_login=dept_head,
            dept_head_display_name=self.dept_heads.get(dept_head) if dept_head else None,
            roles=set(roles))

    def get_employee_view(self, key):
        e = self.employees.get(key)
        if e is None:
            return None
        return EmployeeView(key, e["full_name"], e["status"], e["assignable"],
                            e["is_external_bench"], e["dept_head_login"],
                            e["dept_head_display_name"], tuple(sorted(e["roles"])))

    # --- роли и РО (FR-043, FR-002) ---

    def list_roles(self, *, active_only=True):
        rows = [r for r in self.roles.values() if r.is_active or not active_only]
        return sorted(rows, key=lambda r: r.name)

    def resolve_roles(self, names):
        uniq = list(dict.fromkeys(n.strip() for n in names if n and n.strip()))
        ids, missing = [], []
        for n in uniq:
            r = self.roles.get(n)
            if r is not None and r.is_active:
                ids.append(r.id)
            else:
                missing.append(n)
        return ids, missing

    def dept_head_display(self, login):
        display = self.dept_heads.get(login.lower())
        return (login.lower(), display) if display else None

    # --- CRUD bench (FR-042, FR-046, FR-045) ---

    def create_bench(self, *, full_name, dept_head_login, dept_head_display_name, role_ids,
                     uploaded_by, file=None):
        self.key_seq += 1
        key = f"bench-00000000-0000-4000-8000-{self.key_seq:012d}"
        id_by = {r.id: r.name for r in self.roles.values()}
        self._seed(key, full_name, bench=True, dept_head=dept_head_login,
                   roles=[id_by[i] for i in role_ids])
        file_id = None
        if file:
            file_id = self._add_main(key, file[0], file[2], file[4])
        return key, file_id

    def update_employee(self, key, *, name=None, dept_head=None, role_ids=None):
        e = self.employees.get(key)
        if e is None:
            return NOT_FOUND
        if (name is not None or dept_head is not None) and not e["is_external_bench"]:
            return NOT_BENCH
        if name is not None:
            e["full_name"] = name
        if dept_head is not None:
            e["dept_head_login"] = dept_head[0]
            e["dept_head_display_name"] = dept_head[1] if dept_head[0] else None
        if role_ids is not None:
            id_by = {r.id: r.name for r in self.roles.values()}
            e["roles"] = {id_by[i] for i in role_ids}
        return OK

    def delete_bench(self, key):
        e = self.employees.get(key)
        if e is None:
            return NOT_FOUND
        if not e["is_external_bench"]:
            return NOT_BENCH
        self.files = {i: f for i, f in self.files.items() if f["emp"] != key}
        del self.employees[key]
        return OK

    # --- файлы (общий конвейер FR-022/FR-039) ---

    def _add_main(self, key, name, content, extraction_status):
        self.seq += 1
        self.tick += timedelta(seconds=1)
        cur = self.current_main(key)
        if cur:
            self.files[cur.id]["archived"] = True
        self.files[self.seq] = dict(
            id=self.seq, emp=key, kind="main_cv", name=name, size=len(content),
            status=extraction_status, archived=False, at=self.tick)
        return self.seq

    def add_file(self, *, employee_key, kind, file_name, mime_type, content, uploaded_by,
                 extracted_text, extraction_status, client_epic_key=None):
        return self._add_main(employee_key, file_name, content, extraction_status)

    def current_main(self, key):
        return next((self._row(f) for f in self.files.values()
                     if f["emp"] == key and not f["archived"]), None)

    def _row(self, f):
        from app.cv.repo import FileRow
        return FileRow(f["id"], f["emp"], f["kind"], None, f["name"], "application/vnd.docx",
                       f["size"], f["archived"], f["at"] if f["archived"] else None, f["status"],
                       "u", f["at"])


def make_client(repo: FakeBenchRepo, role: str = "admin"):
    app = FastAPI()
    install_validation_handler(app)
    app.include_router(cv_router)
    app.include_router(employees_router)
    auth = AuthRepo(role)
    app.state.settings = Settings(app_db_url=Secret("postgresql://x"), enc_key=Secret(KEY))
    app.state.repo = auth
    app.state.cv = repo
    app.state.cv_limits = type("L", (), {"max_mb": lambda s: 10, "max_bytes": lambda s: 10 << 20})()
    sid = new_session_id()
    auth.sessions[hash_session_id(sid)] = "ivan"
    client = TestClient(app)
    client.cookies.set("re_session", sid)
    headers = {"X-CSRF-Token": csrf_token(app.state.settings.enc_key_bytes(), sid)}
    return client, headers, repo


DOCX = build_docx(["SQL, BPMN"])


def bench_create(client, headers, name="Кандидат Внешний", *, roles=None, dh=None, files=None):
    data = {"name": name}
    if dh is not None:
        data["dept_head_login"] = dh
    if roles:
        data["roles"] = list(roles)
    return client.post("/cv/employees/bench", data=data, files=files, headers=headers)


def test_roles_active_only():
    client, _, repo = make_client(FakeBenchRepo())
    r = client.get("/cv/roles")
    assert r.status_code == 200
    names = [x["name"] for x in r.json()]
    assert names == sorted(names)  # активные, по алфавиту; «Устаревшая» скрыта
    assert set(names) == {"БА", "Data", "СА"}
    assert all(x["is_active"] for x in r.json())


def test_create_bench_happy_path_with_cv():
    client, headers, repo = make_client(FakeBenchRepo())
    r = bench_create(client, headers, roles=["СА", "БА"], dh="ivanov",
                     files={"file": ("cv.docx", DOCX, "application/msword"),
                            "file_name": (None, "cv.docx")})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["employee_key"].startswith("bench-") and len(body["employee_key"]) == 42
    assert body["status"] == "Внешн. бэнч" and body["is_external_bench"] is True
    assert body["assignable"] is False
    assert body["roles"] == ["БА", "СА"]
    assert body["dept_head_login"] == "ivanov" and body["dept_head_display_name"] == "Иванов И."
    assert body["main_cv"]["file_name"] == "cv.docx"
    assert body["main_cv"]["extraction_status"] == "ok"


def test_create_bench_without_optional_fields():
    client, headers, repo = make_client(FakeBenchRepo())
    r = bench_create(client, headers)
    assert r.status_code == 201
    body = r.json()
    assert body["dept_head_login"] is None  # «Без РО» (FR-002)
    assert body["roles"] == [] and body["main_cv"] is None
    assert repo.employees[body["employee_key"]]["is_external_bench"] is True


def test_create_bench_requires_admin():
    client, headers, repo = make_client(FakeBenchRepo(), role="user")
    r = bench_create(client, headers)
    assert r.status_code == 403 and repo.employees == {}


def test_create_bench_validation_errors():
    client, headers, repo = make_client(FakeBenchRepo())
    assert bench_create(client, headers, name="   ").status_code == 422  # пустое имя (AC-1)
    r = bench_create(client, headers, roles=["Нет такой"])
    assert r.status_code == 422 and "Нет такой" in r.json()["detail"]
    r = bench_create(client, headers, roles=["Устаревшая"])
    assert r.status_code == 422  # неактивная роль вне мультивыбора
    r = bench_create(client, headers, dh="petrov")
    assert r.status_code == 422 and "РО" in r.json()["detail"]
    assert repo.employees == {}  # ошибок валидации - кандидат не создаётся


def test_create_bench_file_rules():
    client, headers, repo = make_client(FakeBenchRepo())
    # недопустимый формат - кандидат не создаётся (AC-5)
    r = bench_create(client, headers, files={"file": ("cv.pdf", b"%PDF-1.4", "application/pdf"),
                                             "file_name": (None, "cv.pdf")})
    assert r.status_code == 415 and repo.employees == {}
    # содержимое не соответствует расширению
    r = bench_create(client, headers, files={"file": ("cv.docx", b"not zip", "x"),
                                             "file_name": (None, "cv.docx")})
    assert r.status_code == 415 and repo.employees == {}
    # больше лимита
    r = bench_create(client, headers, files={"file": ("cv.docx", b"PK\x03\x04" + b"\0" * (11 << 20), "x"),
                                             "file_name": (None, "cv.docx")})
    assert r.status_code == 413 and repo.employees == {}
    # пустой файл
    r = bench_create(client, headers, files={"file": ("cv.docx", b"", "x"),
                                             "file_name": (None, "cv.docx")})
    assert r.status_code == 422 and repo.employees == {}


def test_create_bench_doc_is_accepted():
    from ._cv_fakes import build_doc
    client, headers, repo = make_client(FakeBenchRepo())
    r = bench_create(client, headers,
                     files={"file": ("cv.doc", build_doc("Опыт аналитика"), "x"),
                            "file_name": (None, "cv.doc")})
    assert r.status_code == 201
    assert r.json()["main_cv"]["extraction_status"] == "ok"


def test_put_bench_edits_all_and_replaces_main_cv():
    client, headers, repo = make_client(FakeBenchRepo())
    key = bench_create(client, headers, roles=["БА"],
                       files={"file": ("old.docx", DOCX, "x"), "file_name": (None, "old.docx")}
                       ).json()["employee_key"]
    old_id = repo.current_main(key).id
    r = client.put(f"/cv/employees/{key}", data={
        "name": "Кандидат Переименованный", "dept_head_login": "ivanov", "roles": "СА"},
        files={"file": ("new.docx", DOCX, "x"), "file_name": (None, "new.docx")},
        headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["full_name"] == "Кандидат Переименованный"
    assert body["roles"] == ["СА"]
    assert body["dept_head_login"] == "ivanov"
    assert body["main_cv"]["id"] != old_id and body["replaced_file_id"] == old_id  # FR-039
    assert repo.files[old_id]["archived"] is True


def test_put_bench_partial_fields():
    client, headers, repo = make_client(FakeBenchRepo())
    key = bench_create(client, headers, roles=["СА", "БА"]).json()["employee_key"]
    # только роли: имя и РО не меняются
    r = client.put(f"/cv/employees/{key}", data={"roles": "Data"}, headers=headers)
    body = r.json()
    assert body["roles"] == ["Data"] and body["full_name"] == "Кандидат Внешний"
    assert body["dept_head_login"] is None
    # roles=[] - убрать все
    r = client.put(f"/cv/employees/{key}", data={"roles": ""}, headers=headers)
    assert r.json()["roles"] == []


def test_put_non_bench_roles_only():
    client, headers, repo = make_client(FakeBenchRepo())
    repo._seed("EMPT-1", "Сотрудник Из Jira", dept_head="ivanov")
    r = client.put("/cv/employees/EMPT-1", data={"roles": ["СА", "БА"]}, headers=headers)
    assert r.status_code == 200
    assert r.json()["roles"] == ["БА", "СА"]
    r = client.put("/cv/employees/EMPT-1", data={"name": "Новое Имя"}, headers=headers)
    assert r.status_code == 422  # Имя из Jira - read-only (FR-046)
    r = client.put("/cv/employees/EMPT-1", data={"dept_head_login": "ivanov"}, headers=headers)
    assert r.status_code == 422
    r = client.put("/cv/employees/EMPT-1", data={"roles": "СА"},
                   files={"file": ("cv.docx", DOCX, "x"), "file_name": (None, "cv.docx")},
                   headers=headers)
    assert r.status_code == 422  # «Добавить основное CV» - только у bench (FR-046)


def test_put_bench_requires_admin_for_name_dh_file():
    """CR-027 (FR-042 v1.3): Имя/РО/Основное CV bench-кандидата меняет только Админ;
    не-Админ с любым из этих полей - отказ всего запроса 403, роли - ок (FR-021)."""
    client, headers, repo = make_client(FakeBenchRepo(), role="user")
    key = "bench-33333333-3333-4333-8333-333333333333"
    repo._seed(key, "Кандидат Внешний", bench=True, roles=("СА",))
    r = client.put(f"/cv/employees/{key}", data={"name": "Новое Имя"}, headers=headers)
    assert r.status_code == 403 and "Админ" in r.json()["detail"]
    assert repo.employees[key]["full_name"] == "Кандидат Внешний"  # запрос отклонён целиком
    r = client.put(f"/cv/employees/{key}", data={"dept_head_login": "ivanov"}, headers=headers)
    assert r.status_code == 403
    assert repo.employees[key]["dept_head_login"] is None
    r = client.put(f"/cv/employees/{key}", data={"roles": "СА"},
                   files={"file": ("cv.docx", DOCX, "x"), "file_name": (None, "cv.docx")},
                   headers=headers)
    assert r.status_code == 403
    assert repo.current_main(key) is None  # замена CV не-Админом не выполняется
    # только роли - все допущенные (без изменений)
    r = client.put(f"/cv/employees/{key}", data={"roles": "Data"}, headers=headers)
    assert r.status_code == 200
    body = r.json()
    assert body["roles"] == ["Data"] and body["full_name"] == "Кандидат Внешний"
    assert body["dept_head_login"] is None and body["main_cv"] is None


def test_put_unknown_role_and_missing_card():
    client, headers, repo = make_client(FakeBenchRepo())
    assert client.put("/cv/employees/bench-11111111-1111-4111-8111-111111111111",
                      data={"roles": "СА"}, headers=headers).status_code == 404
    repo._seed("EMPT-1", "Сотрудник Из Jira")
    assert client.put("/cv/employees/EMPT-1", data={"roles": ["Нет такой"]},
                      headers=headers).status_code == 422


def test_put_invalid_key_pattern():
    client, headers, _ = make_client(FakeBenchRepo())
    assert client.put("/cv/employees/bad_key", data={"roles": "СА"},
                      headers=headers).status_code == 422


def test_delete_bench_and_errors():
    client, headers, repo = make_client(FakeBenchRepo())
    key = bench_create(client, headers).json()["employee_key"]
    assert client.delete(f"/cv/employees/{key}", headers=headers).status_code == 204
    assert key not in repo.employees
    assert client.delete(f"/cv/employees/{key}", headers=headers).status_code == 404
    repo._seed("EMPT-2", "Сотрудник Из Jira")
    assert client.delete("/cv/employees/EMPT-2", headers=headers).status_code == 409
    assert "EMPT-2" in repo.employees
    assert client.delete("/cv/employees/EMPT-9", headers=headers).status_code == 404


def test_delete_requires_admin():
    client, headers, repo = make_client(FakeBenchRepo(), role="user")
    key = "bench-44444444-4444-4444-8444-444444444444"
    repo._seed(key, "Кандидат Внешний", bench=True)
    assert client.delete(f"/cv/employees/{key}", headers=headers).status_code == 403
    assert key in repo.employees  # не-Админ: запрет добавления/удаления (FR-042/FR-045)


def test_mutations_need_csrf():
    client, headers, repo = make_client(FakeBenchRepo())
    key = "bench-22222222-2222-4222-8222-222222222222"
    assert client.post("/cv/employees/bench", data={"name": "X"}).status_code == 403
    assert client.put(f"/cv/employees/{key}", data={"roles": "СА"}).status_code == 403
    assert client.delete(f"/cv/employees/{key}").status_code == 403
    assert client.get("/cv/roles").status_code == 200  # чтение - без CSRF


def test_mutations_need_login():
    app = FastAPI()
    app.include_router(cv_router)
    app.include_router(employees_router)
    app.state.settings = Settings(app_db_url=Secret("postgresql://x"), enc_key=Secret(KEY))
    app.state.repo = AuthRepo()
    app.state.cv = FakeBenchRepo()
    app.state.cv_limits = type("L", (), {"max_mb": lambda s: 10, "max_bytes": lambda s: 10 << 20})()
    c = TestClient(app)
    assert c.get("/cv/roles").status_code == 401
    assert c.post("/cv/employees/bench", data={"name": "X"}).status_code == 401
    assert c.put("/cv/employees/EMPT-1", data={"roles": "СА"}).status_code == 401
    assert c.delete("/cv/employees/EMPT-1").status_code == 401


def test_created_bench_visible_in_old_lists():
    """Кандидат - строка cv.employee: карточка читается общими механизмами (UC-007 п. 6)."""
    client, headers, repo = make_client(FakeBenchRepo())
    body = bench_create(client, headers).json()
    assert repo.get_employee_view(body["employee_key"]).status == "Внешн. бэнч"
