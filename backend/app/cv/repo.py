"""SQL к cv.employee_file / cv.employee_file_content (роль cv_rw, отдельный пул, NFR-007).

Правила FR-039/FR-040 держит БД (cv.replace_main_cv, cv.restore_main_cv, триггеры V003);
здесь только вызовы и разбор отказов. Параметры - плейсхолдеры.
"""
from __future__ import annotations

import hashlib
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING

from psycopg import errors

if TYPE_CHECKING:
    from psycopg_pool import ConnectionPool

OK, NOT_FOUND, PROTECTED, NOT_ARCHIVED = "ok", "not_found", "protected", "not_archived"
NOT_BENCH = "not_bench"

#: Статус кандидата внешнего бэнча (ADR-012): константа отображения на общей таблице
BENCH_STATUS = "Внешн. бэнч"

#: Статус увольнения в workflow (FR-002); раздел «Уволенные» архива BF-15 (ADR-013)
DISMISSED_STATUS = "Уволен"

_META = (
    "f.id, f.employee_key, f.kind, f.client_epic_key, f.file_name, f.mime_type, f.size_bytes, "
    "f.is_archived, f.archived_at, f.extraction_status, f.uploaded_by, f.uploaded_at"
)


@dataclass(frozen=True)
class FileRow:
    id: int
    employee_key: str
    kind: str
    client_epic_key: str | None
    file_name: str
    mime_type: str
    size_bytes: int
    is_archived: bool
    archived_at: datetime | None
    extraction_status: str
    uploaded_by: str
    uploaded_at: datetime

    @property
    def is_current_main(self) -> bool:
        return self.kind == "main_cv" and not self.is_archived


@dataclass(frozen=True)
class EmployeeView:
    """Карточка сотрудника/кандидата для CRUD bench (BF-13, FR-042/FR-046)."""
    jira_key: str
    full_name: str
    status: str
    assignable: bool
    is_external_bench: bool
    dept_head_login: str | None
    dept_head_display_name: str | None
    roles: tuple[str, ...] = ()  # названия ролей, порядок алфавитный (FR-043)


@dataclass(frozen=True)
class RoleRow:
    id: int
    name: str
    is_active: bool


@dataclass(frozen=True)
class ExportEmployee:
    """Сотрудник для выгрузки архива (BF-15, FR-053): ключ, ФИО, заметка (FR-054), раздел."""

    jira_key: str
    full_name: str
    note: str | None
    section: str  # employees | dismissed | bench - корневая папка архива (ADR-013)


_VIEW = (
    "e.jira_key, e.full_name, e.status, e.assignable, e.is_external_bench, "
    "e.dept_head_login, e.dept_head_display_name, "
    "COALESCE((SELECT array_agg(r.name ORDER BY r.name) FROM cv.employee_role er "
    "JOIN cv.role r ON r.id = er.role_id WHERE er.employee_key = e.jira_key), '{}')"
)


def _view(r) -> EmployeeView:
    return EmployeeView(*r[:7], tuple(r[7]))


def _row(r) -> FileRow:
    return FileRow(*r)


class CvRepo:
    def __init__(self, pool: ConnectionPool) -> None:
        self._pool = pool

    def employee_exists(self, employee_key: str) -> bool:
        with self._pool.connection() as conn:
            return conn.execute(
                "SELECT 1 FROM cv.employee WHERE jira_key = %s", (employee_key,)
            ).fetchone() is not None

    def set_note(
        self, employee_key: str, note: str | None, author: str
    ) -> tuple[str | None, str, datetime] | None:
        """Заметка сотрудника (FR-033): замена целиком, последний сохранивший побеждает.

        note_updated_at всегда новый - по нему сопоставление считает оценку устаревшей.
        Пустая заметка (None) - очистка; автор и время правки остаются. Журнала нет (NFR-005).
        None в ответе - сотрудника нет.
        """
        with self._pool.connection() as conn:
            r = conn.execute(
                "UPDATE cv.employee SET note = %s, note_author = %s, "
                "note_updated_at = GREATEST(clock_timestamp(), "
                "COALESCE(note_updated_at + interval '1 microsecond', clock_timestamp())) "
                "WHERE jira_key = %s RETURNING note, note_author, note_updated_at",
                (note, author, employee_key),
            ).fetchone()
        return (r[0], r[1], r[2]) if r else None

    def list_employee_names(self) -> list[str]:
        """ФИО всех карточек: словарь обезличивания шлюза LLM (FR-023)."""
        with self._pool.connection() as conn:
            rows = conn.execute("SELECT full_name FROM cv.employee").fetchall()
        return [r[0] for r in rows]

    def export_employees(self, sections: frozenset[str]) -> list[ExportEmployee]:
        """Сотрудники выбранных разделов для экспорта архива (BF-15, FR-053; ADR-013).

        Правило разделов: «Сотрудники» - не bench и не «Уволен»; «Уволенные» - статус
        «Уволен»; «Внешний бэнч» - ``is_external_bench`` (ADR-012). Порядок - по ФИО.
        """
        conds, params = [], []
        if "employees" in sections:
            conds.append("(NOT e.is_external_bench AND e.status IS DISTINCT FROM %s)")
            params.append(DISMISSED_STATUS)
        if "dismissed" in sections:
            conds.append("(e.status = %s AND NOT e.is_external_bench)")
            params.append(DISMISSED_STATUS)
        if "bench" in sections:
            conds.append("e.is_external_bench")
        with self._pool.connection() as conn:
            # порядок плейсхолдеров: сначала CASE (статус увольнения), затем условия WHERE
            rows = conn.execute(
                "SELECT e.jira_key, e.full_name, e.note, "
                "CASE WHEN e.is_external_bench THEN 'bench' "
                "WHEN e.status = %s THEN 'dismissed' ELSE 'employees' END "
                f"FROM cv.employee e WHERE {' OR '.join(conds)} "
                "ORDER BY e.full_name, e.jira_key",
                [DISMISSED_STATUS] + params,
            ).fetchall()
        return [ExportEmployee(*r) for r in rows]

    # --- кандидаты внешнего бэнча и роли (BF-13: FR-042..FR-046, ADR-012) ---

    def get_employee_view(self, employee_key: str) -> EmployeeView | None:
        with self._pool.connection() as conn:
            r = conn.execute(
                f"SELECT {_VIEW} FROM cv.employee e WHERE e.jira_key = %s", (employee_key,)
            ).fetchone()
        return _view(r) if r else None

    def list_roles(self, *, active_only: bool = True) -> list[RoleRow]:
        """Справочник ролей (FR-043): активные - для мультивыбора, все - с ``active_only=False``."""
        with self._pool.connection() as conn:
            rows = conn.execute(
                "SELECT id, name, is_active FROM cv.role "
                f"WHERE ({not active_only} OR is_active) ORDER BY name"
            ).fetchall()
        return [RoleRow(*r) for r in rows]

    def resolve_roles(self, names: list[str]) -> tuple[list[int], list[str]]:
        """Идентификаторы ролей по названиям; неизменённые повторы схлопываются.
        ``(ids, отсутствующие)``: роль не найдена либо ``is_active = false``."""
        uniq = list(dict.fromkeys(n.strip() for n in names if n and n.strip()))
        if not uniq:
            return [], []
        with self._pool.connection() as conn:
            rows = conn.execute(
                "SELECT name, id FROM cv.role WHERE name = ANY(%s::text[]) AND is_active",
                (uniq,),
            ).fetchall()
        found = {r[0]: r[1] for r in rows}
        ids = [found[n] for n in uniq if n in found]
        return ids, [n for n in uniq if n not in found]

    def dept_head_display(self, login: str) -> tuple[str, str] | None:
        """РО из актуального списка (FR-002): логин и отображаемое имя; None - РО нет.
        Критерий списка - как в GET /sync/employees/dept-heads (без скрытых окружением)."""
        with self._pool.connection() as conn:
            r = conn.execute(
                "SELECT dept_head_login, max(dept_head_display_name) FROM cv.employee "
                "WHERE dept_head_login = %s "
                "GROUP BY dept_head_login "
                "HAVING NOT bool_and(dept_head_active IS NOT DISTINCT FROM false)",
                (login.lower(),),
            ).fetchone()
        return (r[0], r[1] or r[0]) if r else None

    def create_bench(
        self, *, full_name: str, dept_head_login: str | None, dept_head_display_name: str | None,
        role_ids: list[int], uploaded_by: str,
        file: tuple[str, str, bytes, str | None, str] | None = None,
    ) -> tuple[str, int | None]:
        """Создать кандидата (FR-042): одна транзакция - строка ``cv.employee`` (статус
        «Внешн. бэнч», ключ ``bench-<uuid4>``, ``is_external_bench = true``, ``assignable =
        false``, без Jira-полей), роли и, при файле, Основное CV (cv.replace_main_cv, FR-039/FR-027).
        ``file``: (имя, mime, содержимое, извлечённый текст, статус извлечения)."""
        key = f"bench-{uuid.uuid4()}"
        with self._pool.connection() as conn, conn.transaction():
            conn.execute(
                "INSERT INTO cv.employee (jira_key, full_name, status, assignable, "
                "dept_head_login, dept_head_display_name, dept_head_active, "
                "is_external_bench) "
                "VALUES (%s, %s, %s, false, %s, %s, %s, true)",
                (key, full_name, BENCH_STATUS, dept_head_login, dept_head_display_name,
                 dept_head_login is not None),
            )
            self._insert_roles(conn, key, role_ids)
            file_id = None
            if file is not None:
                file_id = conn.execute(
                    "SELECT cv.replace_main_cv(%s, %s, %s, %s, %s, %s, %s)",
                    (key, file[0], file[1], file[2], uploaded_by, file[3], file[4]),
                ).fetchone()[0]
        return key, file_id

    def update_employee(
        self, employee_key: str, *, name: str | None = None,
        dept_head: tuple[str | None, str | None, bool] | None = None,
        role_ids: list[int] | None = None,
    ) -> str:
        """Редактирование карточки (FR-046). ``name`` и ``dept_head`` - только bench:
        у сотрудника из Jira эти поля только чтение (право держит вызывающий код).
        ``dept_head``: (логин, имя, active); roles: None - не менять, иначе замена набора.
        NOT_FOUND - карточки нет, NOT_BENCH - правка Имя/РО у не-bench."""
        sets, params = [], []
        if name is not None:
            sets.append("full_name = %s")
            params.append(name)
        if dept_head is not None:
            sets.append("dept_head_login = %s, dept_head_display_name = %s, dept_head_active = %s")
            params.extend(dept_head)
        if (name is not None or dept_head is not None) and sets:
            with self._pool.connection() as conn:
                r = conn.execute(
                    "SELECT is_external_bench FROM cv.employee WHERE jira_key = %s",
                    (employee_key,),
                ).fetchone()
                if r is None:
                    return NOT_FOUND
                if not r[0]:
                    return NOT_BENCH
        try:
            with self._pool.connection() as conn, conn.transaction():
                if sets:
                    cur = conn.execute(
                        f"UPDATE cv.employee SET {', '.join(sets)} "
                        "WHERE jira_key = %s AND is_external_bench", (*params, employee_key))
                    if cur.rowcount == 0:
                        return NOT_FOUND
                if role_ids is not None:
                    conn.execute("DELETE FROM cv.employee_role WHERE employee_key = %s",
                                 (employee_key,))
                    self._insert_roles(conn, employee_key, role_ids)
        except errors.CheckViolation:
            return NOT_FOUND
        return OK

    @staticmethod
    def _insert_roles(conn, employee_key: str, role_ids: list[int]) -> None:
        if role_ids:
            conn.cursor().executemany(
                "INSERT INTO cv.employee_role (employee_key, role_id) VALUES (%s, %s) "
                "ON CONFLICT DO NOTHING",
                [(employee_key, rid) for rid in dict.fromkeys(role_ids)])

    def delete_bench(self, employee_key: str) -> str:
        """Физическое удаление кандидата (FR-045): файлы (с каскадом содержимого, навыков,
        состояний и оценок CV) и рекомендации - затем строка сотрудника (каскад ролей).
        NOT_BENCH - карточка не кандидат (из Jira удалению не подлежит)."""
        with self._pool.connection() as conn, conn.transaction():
            r = conn.execute(
                "SELECT is_external_bench FROM cv.employee WHERE jira_key = %s",
                (employee_key,)).fetchone()
            if r is None:
                return NOT_FOUND
            if not r[0]:
                return NOT_BENCH
            conn.execute("DELETE FROM cv.employee_file WHERE employee_key = %s",
                         (employee_key,))
            conn.execute("DELETE FROM cv.recommendation WHERE employee_key = %s",
                         (employee_key,))
            conn.execute("DELETE FROM cv.employee WHERE jira_key = %s", (employee_key,))
        return OK

    def list_files(
        self, employee_key: str | None = None, *, include_archived: bool = False
    ) -> list[FileRow]:
        """Метаданные без содержимого и текста. Порядок: сотрудник, тип, свежие сверху."""
        with self._pool.connection() as conn:
            rows = conn.execute(
                f"SELECT {_META} FROM cv.employee_file f "
                "WHERE (%s::text IS NULL OR f.employee_key = %s::text) "
                "AND (%s OR NOT f.is_archived) "
                "ORDER BY f.employee_key, f.is_archived, "
                "CASE f.kind WHEN 'main_cv' THEN 0 WHEN 'extra_cv' THEN 1 "
                "  WHEN 'client_template_cv' THEN 2 ELSE 3 END, "
                "COALESCE(f.archived_at, f.uploaded_at) DESC, f.id DESC",
                (employee_key, employee_key, include_archived),
            ).fetchall()
        return [_row(r) for r in rows]

    def get_file(self, file_id: int) -> FileRow | None:
        with self._pool.connection() as conn:
            r = conn.execute(
                f"SELECT {_META} FROM cv.employee_file f WHERE f.id = %s", (file_id,)
            ).fetchone()
        return _row(r) if r else None

    def get_content(self, file_id: int) -> tuple[FileRow, bytes] | None:
        with self._pool.connection() as conn:
            r = conn.execute(
                f"SELECT {_META}, c.content FROM cv.employee_file f "
                "JOIN cv.employee_file_content c ON c.file_id = f.id WHERE f.id = %s",
                (file_id,),
            ).fetchone()
        return (_row(r[:-1]), bytes(r[-1])) if r else None

    def get_text(self, file_id: int) -> tuple[FileRow, str | None] | None:
        with self._pool.connection() as conn:
            r = conn.execute(
                f"SELECT {_META}, f.extracted_text FROM cv.employee_file f WHERE f.id = %s",
                (file_id,),
            ).fetchone()
        return (_row(r[:-1]), r[-1]) if r else None

    def current_main(self, employee_key: str) -> FileRow | None:
        with self._pool.connection() as conn:
            r = conn.execute(
                f"SELECT {_META} FROM cv.employee_file f "
                "WHERE f.employee_key = %s AND f.kind = 'main_cv' AND NOT f.is_archived",
                (employee_key,),
            ).fetchone()
        return _row(r) if r else None

    def add_file(
        self, *, employee_key: str, kind: str, file_name: str, mime_type: str, content: bytes,
        uploaded_by: str, extracted_text: str | None, extraction_status: str,
        client_epic_key: str | None = None,
    ) -> int:
        """Новый файл. Для main_cv - замена с архивом 3 версий (cv.replace_main_cv, FR-039).
        ``client_epic_key`` - только для ``client_template_cv`` (FR-017)."""
        with self._pool.connection() as conn, conn.transaction():
            if kind == "main_cv":
                return conn.execute(
                    "SELECT cv.replace_main_cv(%s, %s, %s, %s, %s, %s, %s)",
                    (employee_key, file_name, mime_type, content, uploaded_by,
                     extracted_text, extraction_status),
                ).fetchone()[0]
            file_id = conn.execute(
                "INSERT INTO cv.employee_file (employee_key, kind, client_epic_key, file_name, "
                "mime_type, size_bytes, sha256, extracted_text, extraction_status, uploaded_by) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id",
                (employee_key, kind,
                 client_epic_key if kind == "client_template_cv" else None,
                 file_name, mime_type, len(content),
                 hashlib.sha256(content).digest(), extracted_text, extraction_status,
                 uploaded_by),
            ).fetchone()[0]
            conn.execute(
                "INSERT INTO cv.employee_file_content (file_id, content) VALUES (%s, %s)",
                (file_id, content),
            )
            return file_id

    def delete_file(self, file_id: int) -> str:
        """Актуальное основное CV не удаляется (FR-040): проверка здесь и триггер БД."""
        f = self.get_file(file_id)
        if f is None:
            return NOT_FOUND
        if f.is_current_main:
            return PROTECTED
        try:
            with self._pool.connection() as conn:
                n = conn.execute("DELETE FROM cv.employee_file WHERE id = %s", (file_id,)).rowcount
        except errors.RestrictViolation:
            return PROTECTED
        return OK if n else NOT_FOUND

    def restore_main(self, file_id: int) -> str:
        """Версия из архива становится актуальной, текущая уходит в архив (FR-039, п. 4)."""
        try:
            with self._pool.connection() as conn, conn.transaction():
                conn.execute("SELECT cv.restore_main_cv(%s)", (file_id,))
        except errors.NoDataFound:
            return NOT_FOUND if self.get_file(file_id) is None else NOT_ARCHIVED
        return OK
