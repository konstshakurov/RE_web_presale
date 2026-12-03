"""dept_head_display на настоящей БД (регрессия Pre.Dev-86 / REW-88): SQL без GROUP BY падал
GroupingError на проде при POST /cv/employees/bench с указанным РО, а unit-тесты этого
не ловили, т.к. подменяли репозиторий фейком.

Нужен TEST_CV_DB_URL (cv_rw, миграции cv_db V001-V013); без него пропуск.
Данные тестов: сотрудники с ключами KONTB13-*, после теста удаляются.
"""
from __future__ import annotations

import os

import pytest

from app.app_repo import create_pool
from app.cv.repo import CvRepo

CV_DSN = os.environ.get("TEST_CV_DB_URL")
pytestmark = pytest.mark.skipif(not CV_DSN, reason="TEST_CV_DB_URL не задан")
PREFIX = "KONTB13-"


@pytest.fixture()
def repo():
    pool = create_pool(CV_DSN)
    pool.open(wait=True)
    with pool.connection() as c:
        c.execute("DELETE FROM cv.employee WHERE jira_key LIKE %s", (PREFIX + "%",))
        for key, name, login, display, active in [
            # РО-1: одна активная запись
            (PREFIX + "1", "Сотрудник 1", "ro.one", "РО Один", True),
            # РО-2: смешанные записи (есть и активная, и неактивная) - активен
            (PREFIX + "2", "Сотрудник 2", "ro.two", "РО Два (старая)", False),
            (PREFIX + "3", "Сотрудник 3", "ro.two", "РО Два", True),
            # РО-3: все записи неактивны - не РО
            (PREFIX + "4", "Сотрудник 4", "ro.three", "РО Три", False),
            # РО-4: displayName не задан - показывать логин
            (PREFIX + "5", "Сотрудник 5", "ro.four", None, True),
        ]:
            c.execute(
                "INSERT INTO cv.employee (jira_key, full_name, status, assignable, "
                "dept_head_login, dept_head_display_name, dept_head_active) "
                "VALUES (%s, %s, 'Работает', true, %s, %s, %s)",
                (key, name, login, display, active),
            )
    yield CvRepo(pool)
    with pool.connection() as c:
        c.execute("DELETE FROM cv.employee WHERE jira_key LIKE %s", (PREFIX + "%",))
    pool.close()


def test_active_dept_head_found(repo):
    assert repo.dept_head_display("ro.one") == ("ro.one", "РО Один")


def test_mixed_rows_active_wins(repo):
    # Активность определяет только факт «есть РО» (HAVING); displayName берётся max()
    # по всем строкам логина - ровно как в списке GET /sync/employees/dept-heads
    # (см. sync/repo.list_dept_heads), чтобы выпадающий список и проверка совпадали.
    assert repo.dept_head_display("ro.two") == ("ro.two", "РО Два (старая)")


def test_all_inactive_is_not_dept_head(repo):
    assert repo.dept_head_display("ro.three") is None


def test_display_name_falls_back_to_login(repo):
    assert repo.dept_head_display("ro.four") == ("ro.four", "ro.four")


def test_unknown_login(repo):
    assert repo.dept_head_display("nobody.here") is None
