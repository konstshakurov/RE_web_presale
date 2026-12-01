"""Регрессия Pre.QA-16 (BF-13): распаковка ResumeRow в MatchRepo.list_resume.

БД не нужна: подменяем пул соединений и прогоняем реальную строку кода -
SQL собирается как в бою, а распаковка получает строку из 16 колонок (как
возвращает psycopg на cv_db V013). Ловит расхождение «число колонок SELECT
число позиций конструктора ResumeRow» - именно так падал GET /resume/employees
(tuple(None) на st.status, IndexError на r[16]).
"""
from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.matching.repo import MatchRepo, ResumeRow


class _Result:
    def __init__(self, rows: list[tuple]) -> None:
        self._rows = rows

    def fetchall(self) -> list[tuple]:
        return self._rows

    def fetchone(self) -> tuple:
        return self._rows[0]


class _Conn:
    def __init__(self, queries: list[str], row: tuple) -> None:
        self._queries = queries
        self._row = row

    def execute(self, sql: str, params=None) -> _Result:
        self._queries.append(sql)
        # первый запрос - count(*), второй - выборка строк
        return _Result([(1,)]) if "SELECT count(*)" in sql else _Result([self._row])

    def __enter__(self) -> _Conn:
        return self

    def __exit__(self, *exc) -> None:
        pass


class _Pool:
    def __init__(self) -> None:
        self.queries: list[str] = []
        self._row: tuple = ()

    def seed_row(self, row: tuple) -> None:
        self._row = row

    def connection(self) -> _Conn:
        return _Conn(self.queries, self._row)


# Строка в порядке колонок SELECT из list_resume (cv_db V013, 16 колонок):
# jira_key, full_name, e.status, assignable, is_external_bench, extra_experience,
# vacation_plan, note, note_author, note_updated_at, f.id, f.file_name,
# f.extraction_status, skills(массив), st.status, roles(массив).
# Массивы - списки, как их отдаёт psycopg; st.status - скаляр, может быть None.
T = datetime(2026, 12, 1, 10, tzinfo=UTC)
BENCH_ROW = (
    "BENCH-1", "Внешний Кандидат", "Свободен", True, True, None, None,
    "Комментарий", "admin", T, 42, "cv.pdf", "ok", ["Python", "SQL"], "ok",
    ["СА", "БА"],
)
NO_CV_ROW = (
    "EMP-1", "Иванов И.", "Свободен", True, False, "3 года", None, None, None,
    None, None, None, None, [], None, [],
)


def _repo_and_sql(row: tuple) -> tuple[MatchRepo, _Pool]:
    pool = _Pool()
    pool.seed_row(row)
    repo = MatchRepo(pool)  # type: ignore[arg-type]
    return repo, pool


@pytest.mark.parametrize("row", [BENCH_ROW, NO_CV_ROW])
def test_list_resume_unpacks_all_columns(row: tuple) -> None:
    """Реальная распаковка list_resume: 16 колонок -> 16 полей, типы на местах."""
    repo, pool = _repo_and_sql(row)
    rows, total = repo.list_resume(
        query=None, status=None, tags=[], match_all=False, limit=50, offset=0)
    assert total == 1
    assert len(rows) == 1
    r = rows[0]
    assert isinstance(r, ResumeRow)
    assert r.employee_key == row[0]
    assert r.full_name == row[1]
    assert r.status == row[2]
    assert r.assignable == row[3]
    assert r.is_external_bench == row[4]
    assert r.extra_experience == row[5]
    assert r.vacation_plan == row[6]
    assert r.note == row[7]
    assert r.note_author == row[8]
    assert r.note_updated_at == row[9]
    assert r.file_id == row[10]
    assert r.file_name == row[11]
    assert r.extraction_status == row[12]
    assert r.skills == tuple(row[13])       # массив -> кортеж
    assert r.skills_status == row[14]       # скаляр, НЕ кортеж символов
    assert r.roles == tuple(row[15])        # массив -> кортеж


def _top_level_columns(select_sql: str) -> int:
    """Число колонок списка SELECT верхнего уровня (скобки и строки учитываются)."""
    depth = 0
    cols = 1
    buf = ""
    in_str = False
    i = 0
    while i < len(select_sql):
        ch = select_sql[i]
        if in_str:
            if ch == "'":
                in_str = False
            i += 1
            continue
        if ch == "'":
            in_str = True
            buf = ""
            i += 1
            continue
        if ch == "(":
            depth += 1
            buf = ""
        elif ch == ")":
            depth -= 1
            buf = ""
        elif depth == 0:
            if ch == ",":
                cols += 1
                buf = ""
            elif ch.isspace() or ch.isalpha():
                buf += ch.lower()
                if buf.rstrip().endswith("from"):
                    return cols  # верхнеуровневый FROM - список колонок кончился
            else:
                buf = ""
        i += 1
    return cols


def test_select_column_count_matches_resume_row() -> None:
    """Инвариант: число колонок SELECT == число полей ResumeRow.

    При изменении состава SELECT (новая колонка BF-13 и т.п.) тест падает раньше,
    чем endpoints начнут отдавать 500 на реальной БД.
    """
    repo, pool = _repo_and_sql(BENCH_ROW)
    repo.list_resume(query=None, status=None, tags=[], match_all=False,
                     limit=50, offset=0)
    selects = [q for q in pool.queries if "select e." in q.lower()]
    assert len(selects) == 1, "SELECT выборки list_resume не выполнен"
    assert _top_level_columns(selects[0]) == len(
        ResumeRow.__dataclass_fields__), selects[0]
