"""QA-тест Pre.QA-16 (BF-13, FR-021/FR-042/FR-046): права на bench-API.

Пробел в тестах Dev: не-bench роли редактируются НЕ-Админом (все допущенные),
но Имя/РО/файл и удаление остаются Админом/запрещены. БД не нужна - репозиторий подменён памятью.
"""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.sessions import csrf_token, hash_session_id, new_session_id
from app.config import Secret, Settings
from app.cv.employees import router as employees_router
from app.cv.repo import NOT_BENCH, NOT_FOUND, OK, EmployeeView, RoleRow
from app.validation import install_validation_handler

from ..unit._cv_fakes import KEY, AuthRepo


class FakeBenchRepo:
    """Минимальный фейк: ровно то, что читает роутер (как FakeBenchRepo из unit-тестов)."""

    def __init__(self) -> None:
        self.roles = {"СА": RoleRow(1, "СА", True), "БА": RoleRow(2, "БА", True)}
        self.dept_heads = {"ivanov": "Иванов И."}
        self.employees: dict[str, dict] = {}

    def list_roles(self, *, active_only=True):
        return sorted((r for r in self.roles.values() if r.is_active or not active_only),
                      key=lambda r: r.name)

    def resolve_roles(self, names):
        uniq = list(dict.fromkeys(n.strip() for n in names if n and n.strip()))
        ids, missing = [], []
        for n in uniq:
            r = self.roles.get(n)
            (ids.append(r.id) if r is not None and r.is_active else missing.append(n))
        return ids, missing

    def dept_head_display(self, login):
        d = self.dept_heads.get(login.lower())
        return (login.lower(), d) if d else None

    def get_employee_view(self, key):
        e = self.employees.get(key)
        if e is None:
            return None
        return EmployeeView(key, e["full_name"], e["status"], e["assignable"],
                            e["is_external_bench"], e["dept_head_login"],
                            e["dept_head_display_name"], tuple(sorted(e["roles"])))

    def update_employee(self, key, *, name=None, dept_head=None, role_ids=None):
        e = self.employees.get(key)
        if e is None:
            return NOT_FOUND
        if (name is not None or dept_head is not None) and not e["is_external_bench"]:
            return NOT_BENCH
        if role_ids is not None:
            id_by = {r.id: r.name for r in self.roles.values()}
            e["roles"] = {id_by[i] for i in role_ids}
        return OK

    def current_main(self, key):
        return None

    def delete_bench(self, key):
        e = self.employees.get(key)
        if e is None:
            return NOT_FOUND
        if not e["is_external_bench"]:
            return NOT_BENCH
        del self.employees[key]
        return OK


def make_client(role: str):
    app = FastAPI()
    install_validation_handler(app)
    app.include_router(employees_router)
    auth = AuthRepo(role)
    app.state.settings = Settings(app_db_url=Secret("postgresql://x"), enc_key=Secret(KEY))
    app.state.repo = auth
    app.state.cv = repo
    app.state.cv_limits = type("L", (), {"max_bytes": lambda s: 10 << 20})()
    sid = new_session_id()
    auth.sessions[hash_session_id(sid)] = "ivan"
    client = TestClient(app)
    client.cookies.set("re_session", sid)
    return client, {"X-CSRF-Token": csrf_token(app.state.settings.enc_key_bytes(), sid)}, auth


repo = FakeBenchRepo()
BENCH = "bench-33333333-3333-4333-8333-333333333333"
JIRA = "EMPT-7"


def setup_world() -> None:
    repo.roles = {"СА": RoleRow(1, "СА", True), "БА": RoleRow(2, "БА", True)}
    repo.employees = {
        BENCH: dict(full_name="Кандидат Внешний", status="Внешн. бэнч",
                    is_external_bench=True, assignable=False, dept_head_login=None,
                    dept_head_display_name=None, roles=set()),
        JIRA: dict(full_name="Сотрудник Из Jira", status="Свободен",
                   is_external_bench=False, assignable=True, dept_head_login=None,
                   dept_head_display_name=None, roles=set()),
    }


def test_user_edits_roles_of_bench_and_jira_employee():
    """FR-021/FR-042: редактирование ролей - все допущенные, не только Админ."""
    setup_world()
    client, headers, _ = make_client(role="user")
    assert client.get("/cv/roles", headers=headers).status_code == 200
    r = client.put(f"/cv/employees/{BENCH}", data={"roles": "СА"}, headers=headers)
    assert r.status_code == 200 and r.json()["roles"] == ["СА"]
    r = client.put(f"/cv/employees/{JIRA}", data={"roles": ["СА", "БА"]}, headers=headers)
    assert r.status_code == 200 and r.json()["roles"] == ["БА", "СА"]


def test_user_cannot_edit_name_ro_file_or_delete():
    """FR-042 v1.3 (CR-027): Имя/РО/Основное CV bench-кандидата меняет только Админ -
    не-Админ получает отказ всего запроса (403); роли - все допущенные. Удаление - только
    Админ (403). Имя/РО у сотрудника из Jira запрещены и Админу (FR-046)."""
    setup_world()
    client, headers, _ = make_client(role="user")
    r = client.put(f"/cv/employees/{BENCH}", data={"name": "Новое Имя"}, headers=headers)
    assert r.status_code == 403  # CR-027: не-Админ - отказ всего запроса
    assert repo.employees[BENCH]["full_name"] == "Кандидат Внешний"
    r = client.put(f"/cv/employees/{BENCH}", data={"dept_head_login": "ivanov"}, headers=headers)
    assert r.status_code == 403
    r = client.put(f"/cv/employees/{BENCH}", data={"dept_head_login": "petrov"}, headers=headers)
    assert r.status_code == 403  # отказ и при невалидном РО - право проверяется первым
    r = client.delete(f"/cv/employees/{BENCH}", headers=headers)
    assert r.status_code == 403 and BENCH in repo.employees
    # Имя/РО у сотрудника из Jira запрещены и Админу (FR-046)
    client, headers, _ = make_client(role="admin")
    r = client.put(f"/cv/employees/{JIRA}", data={"name": "Х"}, headers=headers)
    assert r.status_code == 422
