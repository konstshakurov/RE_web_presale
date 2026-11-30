"""SQL кэша Jira: app.jira_need / jira_epic / sync_state (роль app_rw) и cv.employee / cv.sync_state
(роль cv_rw, отдельный пул). Параметры только через плейсхолдеры; имена таблиц - константы модуля.
"""
from __future__ import annotations

import json
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Any

from .duplicates import canonical_pair, match_percent
from .mapping import EmployeeRow, NeedRow

if TYPE_CHECKING:
    from psycopg_pool import ConnectionPool

SCOPE_NEEDS = "needs"
SCOPE_EMPLOYEES = "employees"
SCOPE_EPIC_COMMENTS = "epic_comments"  # комментарии эпиков клиентов - раз в сутки (KON-160)

#: Ключи advisory-lock: один опрос потребностей/сотрудников одновременно (worker и «Обновить»).
#: Значение фильтра РО «Без РО»: dept_head_login IS NULL.
NO_DEPT_HEAD = "__none__"
DISMISSED_STATUS = "Уволен"
LOCK_KEYS = {
    SCOPE_NEEDS: 3501, SCOPE_EMPLOYEES: 3502, SCOPE_EPIC_COMMENTS: 3503,
}


@dataclass(frozen=True)
class SyncStateRow:
    scope: str
    last_sync_at: datetime | None
    last_success_at: datetime | None
    last_attempt_at: datetime | None
    last_error: str | None
    last_error_code: str | None
    last_error_at: datetime | None
    initial_load_done: bool


@dataclass(frozen=True)
class Poller:
    """Пользователь, чей Jira-токен можно использовать для фонового опроса."""
    login: str
    secret_updated_at: datetime


@dataclass(frozen=True)
class EpicRow:
    epic_key: str
    name: str
    summary: str | None
    rules: list[dict[str, str]] | None
    rules_fetched_at: datetime | None


@dataclass(frozen=True)
class NeedFilter:
    group: str | None = None  # None/'all' - все; 'other' - вне групп; число - id группы
    status: str | None = None
    epic_key: str | None = None
    query: str | None = None
    created_from: datetime | None = None  # jira_created_at >= created_from (включительно)
    created_before: datetime | None = None  # jira_created_at < created_before (исключительно)


_STATE_COLS = (
    "scope, last_sync_at, last_success_at, last_attempt_at, last_error, last_error_code, "
    "last_error_at"
)

_NEED_COLS = (
    "jira_key, title, description, requirements_text, status, epic_key, assignee, author, "
    "contract_type, rate_amount, rate_currency, rate_includes_vat, rate_unit, rate_proposer, "
    "jira_created_at, jira_updated_at, employee_login, employee_key"
)
_NEED_UPSERT = (
    f"INSERT INTO app.jira_need ({_NEED_COLS}) VALUES "
    "(%(jira_key)s, %(title)s, %(description)s, %(requirements_text)s, %(status)s, %(epic_key)s, "
    "%(assignee)s, %(author)s, %(contract_type)s, %(rate_amount)s, %(rate_currency)s, "
    "%(rate_includes_vat)s, %(rate_unit)s, %(rate_proposer)s, %(jira_created_at)s, "
    "%(jira_updated_at)s, %(employee_login)s, %(employee_key)s) "
    "ON CONFLICT (jira_key) DO UPDATE SET title = EXCLUDED.title, "
    "description = EXCLUDED.description, requirements_text = EXCLUDED.requirements_text, "
    "status = EXCLUDED.status, epic_key = EXCLUDED.epic_key, assignee = EXCLUDED.assignee, "
    "author = EXCLUDED.author, contract_type = EXCLUDED.contract_type, "
    "rate_amount = EXCLUDED.rate_amount, rate_currency = EXCLUDED.rate_currency, "
    "rate_includes_vat = EXCLUDED.rate_includes_vat, rate_unit = EXCLUDED.rate_unit, "
    "rate_proposer = EXCLUDED.rate_proposer, jira_created_at = EXCLUDED.jira_created_at, "
    "jira_updated_at = EXCLUDED.jira_updated_at, employee_login = EXCLUDED.employee_login, "
    # ключ сотрудника не затирается, пока логин тот же, а карточку не нашли (cv_db недоступна)
    "employee_key = CASE WHEN EXCLUDED.employee_login IS NULL THEN NULL "
    "WHEN EXCLUDED.employee_login IS NOT DISTINCT FROM app.jira_need.employee_login "
    "THEN COALESCE(EXCLUDED.employee_key, app.jira_need.employee_key) "
    "ELSE EXCLUDED.employee_key END, synced_at = now() "
    # старый ответ не затирает более свежую строку (эпик открыт параллельно с опросом)
    "WHERE app.jira_need.jira_updated_at <= EXCLUDED.jira_updated_at"
)

_STATE_TABLES = {
    SCOPE_NEEDS: "app.sync_state", SCOPE_EMPLOYEES: "cv.sync_state",
    SCOPE_EPIC_COMMENTS: "app.sync_state",
}


def _need_where(f: NeedFilter) -> tuple[str, list[Any]]:
    conds: list[str] = []
    params: list[Any] = []
    g = (f.group or "all").strip().lower()
    if g == "other":
        conds.append("n.status NOT IN (SELECT status_name FROM app.status_group_status)")
    elif g != "all":
        conds.append(
            "n.status IN (SELECT status_name FROM app.status_group_status WHERE group_id = %s)"
        )
        params.append(int(g))
    if f.status:
        conds.append("n.status = %s")
        params.append(f.status)
    if f.epic_key:
        conds.append("n.epic_key = %s")
        params.append(f.epic_key)
    if f.query:
        like = "%" + f.query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        conds.append("(n.jira_key ILIKE %s OR n.title ILIKE %s)")
        params += [like, like]
    if f.created_from is not None:
        conds.append("n.jira_created_at >= %s")
        params.append(f.created_from)
    if f.created_before is not None:
        conds.append("n.jira_created_at < %s")
        params.append(f.created_before)
    return (" WHERE " + " AND ".join(conds)) if conds else "", params


class SyncRepo:
    def __init__(self, app_pool: ConnectionPool, cv_pool: ConnectionPool | None = None) -> None:
        self._app = app_pool
        self._cv = cv_pool

    @property
    def has_cv(self) -> bool:
        return self._cv is not None

    # --- блокировка: один опрос на область ---

    @contextmanager
    def try_lock(self, scope: str) -> Iterator[bool]:
        """Session-level advisory lock на время опроса; False, если область уже опрашивается."""
        key = LOCK_KEYS[scope]
        with self._app.connection() as conn:
            got = conn.execute("SELECT pg_try_advisory_lock(%s)", (key,)).fetchone()[0]
            try:
                yield bool(got)
            finally:
                if got:
                    conn.execute("SELECT pg_advisory_unlock(%s)", (key,))

    # --- кто может опрашивать ---

    def list_pollers(self) -> list[Poller]:
        """Активные пользователи с живой сессией приложения и сохранённым токеном Jira;
        первым - тот, кто был активен последним."""
        with self._app.connection() as conn:
            rows = conn.execute(
                "SELECT s.owner_login, s.updated_at FROM app.secret_store s "
                "JOIN app.app_user u ON u.ldap_login = s.owner_login AND u.active "
                "CROSS JOIN LATERAL (SELECT max(a.last_seen_at) AS seen FROM app.app_session a "
                "  WHERE a.ldap_login = s.owner_login AND a.revoked_at IS NULL "
                "  AND a.expires_at > now()) act "
                "WHERE s.kind = 'jira_session' AND act.seen IS NOT NULL "
                "ORDER BY act.seen DESC, s.owner_login"
            ).fetchall()
        return [Poller(r[0], r[1]) for r in rows]

    # --- sync_state ---

    def get_state(self, scope: str) -> SyncStateRow | None:
        table = _STATE_TABLES[scope]
        pool = self._pool_for(scope)
        extra = ", initial_load_done" if scope == SCOPE_NEEDS else ", true"
        with pool.connection() as conn:
            row = conn.execute(
                f"SELECT {_STATE_COLS}{extra} FROM {table} WHERE scope = %s", (scope,)
            ).fetchone()
        return SyncStateRow(*row) if row else None

    def record_attempt_success(self, scope: str, window_started_at: datetime) -> None:
        table = _STATE_TABLES[scope]
        done = ", initial_load_done = true" if scope == SCOPE_NEEDS else ""
        with self._pool_for(scope).connection() as conn:
            conn.execute(
                f"UPDATE {table} SET last_sync_at = %s, last_success_at = now(), "
                f"last_attempt_at = now(), last_error = NULL, last_error_code = NULL, "
                f"last_error_at = NULL{done} WHERE scope = %s",
                (window_started_at, scope),
            )

    def record_attempt_failure(self, scope: str, code: str, message: str) -> None:
        table = _STATE_TABLES[scope]
        with self._pool_for(scope).connection() as conn:
            conn.execute(
                f"UPDATE {table} SET last_attempt_at = now(), last_error = %s, "
                f"last_error_code = %s, last_error_at = now() WHERE scope = %s",
                (message, code, scope),
            )

    def _pool_for(self, scope: str) -> ConnectionPool:
        if scope == SCOPE_EMPLOYEES:
            if self._cv is None:
                raise RuntimeError("пул cv_db не настроен (CV_DB_URL)")
            return self._cv
        return self._app

    # --- потребности ---

    def max_need_updated(self) -> datetime | None:
        with self._app.connection() as conn:
            return conn.execute("SELECT max(jira_updated_at) FROM app.jira_need").fetchone()[0]

    def upsert_needs(self, rows: list[NeedRow]) -> int:
        """Идемпотентный upsert по jira_key одной транзакцией; эпики, которых нет в кэше,
        создаются «заглушками» (name = epic_key). Возвращает число строк в пакете."""
        if not rows:
            return 0
        epics = sorted({r.epic_key for r in rows if r.epic_key})
        params = [
            {c: getattr(r, c) for c in _NEED_COLS.split(", ")} for r in rows
        ]
        with self._app.connection() as conn, conn.transaction():
            if epics:
                conn.cursor().executemany(
                    "INSERT INTO app.jira_epic (epic_key, name) VALUES (%s, %s) "
                    "ON CONFLICT (epic_key) DO NOTHING",
                    [(k, k) for k in epics],
                )
            conn.cursor().executemany(_NEED_UPSERT, params)
        return len(rows)

    # --- Дубли потребностей (FR-014 v1.1, CR-023, KON-165) ---

    def refresh_duplicates(self, *, window_days: int = 14, threshold: int = 15) -> int:
        """Пересчёт связей-дублей в окне (FR-014): сравнение описаний потребностей окна
        (по статусу, не резолюции - БП-10). Сохранённая classification пользователя не
        трогается (ON CONFLICT обновляет только match_percent/calculated_at); связи окна,
        выпавшие из расчёта, удаляются. Число связей после пересчёта."""
        rows = self._needs_window_texts(window_days)
        pairs = [
            {"need_key": k1, "dup_need_key": k2, "match_percent": pct}
            for i, a in enumerate(rows) for b in rows[i + 1:]
            for k1, k2, pct in [(*canonical_pair(a["jira_key"], b["jira_key"]),
                                 match_percent(a["text"], b["text"]))]
            if pct >= threshold
        ]
        window_keys = [r["jira_key"] for r in rows]
        with self._app.connection() as conn, conn.transaction():
            cur = conn.cursor()
            cur.execute(
                "CREATE TEMP TABLE tmp_dup (need_key text, dup_need_key text, "
                "match_percent smallint) ON COMMIT DROP"
            )
            if pairs:
                cur.executemany(
                    "INSERT INTO tmp_dup (need_key, dup_need_key, match_percent) "
                    "VALUES (%(need_key)s, %(dup_need_key)s, %(match_percent)s)", pairs)
                cur.executemany(
                    "INSERT INTO app.need_duplicate (need_key, dup_need_key, match_percent) "
                    "VALUES (%(need_key)s, %(dup_need_key)s, %(match_percent)s) "
                    "ON CONFLICT (need_key, dup_need_key) DO UPDATE SET "
                    "match_percent = EXCLUDED.match_percent, calculated_at = now()", pairs)
            cur.execute(
                "DELETE FROM app.need_duplicate d WHERE "
                "(d.need_key = ANY(%s::text[]) OR d.dup_need_key = ANY(%s::text[])) "
                "AND NOT EXISTS (SELECT 1 FROM tmp_dup t "
                "WHERE t.need_key = d.need_key AND t.dup_need_key = d.dup_need_key)",
                (window_keys, window_keys),
            )
            return len(pairs)

    def _needs_window_texts(self, window_days: int) -> list[dict]:
        """Потребности окна (все статусы - BR-010): jira_key + текст требований к кандидату
        (описание + customfield_10811)."""
        with self._app.connection() as conn:
            return [
                {"jira_key": r[0],
                 "text": " ".join(t for t in (r[1], r[2]) if t)}
                for r in conn.execute(
                    "SELECT jira_key, description, requirements_text FROM app.jira_need "
                    "WHERE jira_created_at >= now() - (%s || ' days')::interval",
                    (window_days,),
                ).fetchall()
            ]

    def duplicates_for(self, keys: list[str]) -> dict[str, list[dict]]:
        """Связи-дубли для ключей страницы: другой ключ пары, %, классификация и поля
        потребности-дубля (название, тип, ставка) для вывода (KON-165). Одна выборка:
        каждая связь даёт по одной записи для каждой из сторон, оказавшейся в ключах;
        данные «другой стороны» берутся из её строки jira_need (без UNION - иначе пара,
        у которой в ключах обе стороны, возвращается дважды)."""
        if not keys:
            return {}
        with self._app.connection() as conn:
            rows = conn.execute(
                "SELECT d.need_key, d.dup_need_key, d.match_percent, d.classification, "
                " na.jira_key, na.title, na.contract_type, na.rate_amount, "
                " nb.jira_key, nb.title, nb.contract_type, nb.rate_amount "
                "FROM app.need_duplicate d "
                "JOIN app.jira_need na ON na.jira_key = d.need_key "
                "JOIN app.jira_need nb ON nb.jira_key = d.dup_need_key "
                "WHERE d.need_key = ANY(%s::text[]) OR d.dup_need_key = ANY(%s::text[])",
                (keys, keys),
            ).fetchall()
        out: dict[str, list[dict]] = {}
        for (need_key, dup_key, pct, classification,
             a_key, a_title, a_type, a_rate,
             b_key, b_title, b_type, b_rate) in rows:
            sides = {need_key: (a_key, a_title, a_type, a_rate),
                     dup_key: (b_key, b_title, b_type, b_rate)}
            for owner, other_key in ((need_key, dup_key), (dup_key, need_key)):
                if owner not in keys:
                    continue
                o_key, o_title, o_type, o_rate = sides[other_key]
                out.setdefault(owner, []).append({
                    "jira_key": o_key, "title": o_title,
                    "match_percent": pct, "classification": classification,
                    "contract_type": o_type, "rate_amount":
                    None if o_rate is None else float(o_rate),
                })
        return out

    def set_duplicate_classification(self, need_key: str, dup_need_key: str,
                                     classification: str) -> bool:
        """Классификация связи «Похожая/Дубль» (CR-023); пара в каноническом порядке.
        True - связь найдена и обновлена."""
        k1, k2 = canonical_pair(need_key, dup_need_key)
        with self._app.connection() as conn:
            row = conn.execute(
                "UPDATE app.need_duplicate SET classification = %s "
                "WHERE need_key = %s AND dup_need_key = %s RETURNING 1",
                (classification, k1, k2),
            ).fetchone()
        return row is not None


    def reconcile_need_employees(self, mapping: dict[str, str]) -> int:
        """Сверяет employee_key кэша потребностей с однозначной картой логин -> ключ карточки:
        проставляет найденное, сбрасывает ключи, которые больше не однозначны. Число изменённых."""
        logins, keys = list(mapping), list(mapping.values())
        with self._app.connection() as conn, conn.transaction():
            set_ = conn.execute(
                "UPDATE app.jira_need n SET employee_key = m.k "
                "FROM unnest(%s::text[], %s::text[]) AS m (l, k) "
                "WHERE n.employee_login = m.l AND n.employee_key IS DISTINCT FROM m.k",
                (logins, keys),
            ).rowcount
            cleared = conn.execute(
                "UPDATE app.jira_need SET employee_key = NULL WHERE employee_key IS NOT NULL "
                "AND (employee_login IS NULL OR NOT employee_login = ANY(%s::text[]))",
                (logins,),
            ).rowcount
        return set_ + cleared

    def list_needs(
        self, f: NeedFilter, *, limit: int, offset: int, sort: str = "created",
        order_dir: str = "desc",
    ) -> tuple[list[dict[str, Any]], int]:
        where, params = _need_where(f)
        order = "n.jira_updated_at" if sort == "updated" else "n.jira_created_at"
        direction = "ASC" if order_dir == "asc" else "DESC"  # только константы в SQL
        with self._app.connection() as conn:
            total = conn.execute(
                f"SELECT count(*) FROM app.jira_need n{where}", params
            ).fetchone()[0]
            cur = conn.execute(
                "SELECT n.jira_key, n.title, n.description, n.requirements_text, n.status, "
                "n.epic_key, e.name AS epic_name, n.employee_key, n.assignee, n.author, "
                "n.contract_type, n.rate_amount, n.rate_currency, n.rate_includes_vat, "
                "n.rate_unit, n.rate_proposer, n.jira_created_at, n.jira_updated_at, "
                "n.synced_at, "
                "COALESCE((SELECT array_agg(t.tag ORDER BY t.tag) FROM app.jira_need_tag t "
                "WHERE t.need_key = n.jira_key), '{}') AS tags "
                "FROM app.jira_need n LEFT JOIN app.jira_epic e ON e.epic_key = n.epic_key"
                f"{where} ORDER BY {order} {direction}, n.jira_key {direction} LIMIT %s OFFSET %s",
                [*params, limit, offset],
            )
            cols = [d.name for d in cur.description]
            items = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
        return items, total

    def count_needs(self) -> int:
        with self._app.connection() as conn:
            return conn.execute("SELECT count(*) FROM app.jira_need").fetchone()[0]

    def rate_benchmark(
        self, since: datetime, vat_percent: float, min_count: int
    ) -> list[dict[str, Any]]:
        """Средняя и медианная ставка (FR-019) по группам валюта x единица, расчёт в SQL.
        Рубли без НДС приводятся к «с НДС» (BR-009); прочие валюты в сумму не входят; при
        count < min_count среднее и медиана не считаются (None)."""
        sql = (
            "WITH base AS ("
            " SELECT rate_currency AS currency, rate_unit AS unit,"
            "  CASE WHEN rate_currency = 'RUB' AND rate_includes_vat IS NOT TRUE"
            "   THEN rate_amount * (1 + %(vat)s::numeric / 100) ELSE rate_amount END AS amount"
            " FROM app.jira_need"
            " WHERE rate_amount IS NOT NULL AND rate_currency IS NOT NULL"
            "  AND jira_created_at >= %(since)s) "
            "SELECT currency, unit, count(*) AS cnt,"
            " CASE WHEN count(*) >= %(min)s THEN round(avg(amount), 2) END AS mean,"
            " CASE WHEN count(*) >= %(min)s"
            "  THEN round((percentile_cont(0.5) WITHIN GROUP (ORDER BY amount))::numeric, 2)"
            " END AS median "
            "FROM base GROUP BY currency, unit ORDER BY currency, unit NULLS LAST"
        )
        with self._app.connection() as conn:
            rows = conn.execute(
                sql, {"vat": vat_percent, "since": since, "min": min_count}
            ).fetchall()
        return [
            {"currency": r[0], "unit": r[1], "count": r[2],
             "mean": None if r[3] is None else float(r[3]),
             "median": None if r[4] is None else float(r[4])}
            for r in rows
        ]

    def get_setting(self, key: str) -> str | None:
        with self._app.connection() as conn:
            row = conn.execute(
                "SELECT value FROM app.app_setting WHERE key = %s", (key,)).fetchone()
        return row[0] if row else None

    def need_group_counts(self) -> dict[str, Any]:
        """Группы статусов (FR-035) со счётчиками; «Прочие» и «Все статусы» - виртуальные."""
        with self._app.connection() as conn:
            groups = conn.execute(
                "SELECT g.id, g.name, g.sort_order, count(n.jira_key) FROM app.status_group g "
                "LEFT JOIN app.status_group_status s ON s.group_id = g.id "
                "LEFT JOIN app.jira_need n ON n.status = s.status_name "
                "GROUP BY g.id ORDER BY g.sort_order, g.id"
            ).fetchall()
            total = conn.execute("SELECT count(*) FROM app.jira_need").fetchone()[0]
            other = conn.execute(
                "SELECT count(*) FROM app.jira_need "
                "WHERE status NOT IN (SELECT status_name FROM app.status_group_status)"
            ).fetchone()[0]
            statuses = conn.execute(
                "SELECT status, count(*) FROM app.jira_need GROUP BY status ORDER BY status"
            ).fetchall()
        return {"groups": groups, "total": total, "other": other, "statuses": statuses}

    # --- эпики ---

    def get_epic(self, epic_key: str) -> EpicRow | None:
        with self._app.connection() as conn:
            row = conn.execute(
                "SELECT epic_key, name, summary, rules_cache, rules_fetched_at "
                "FROM app.jira_epic WHERE epic_key = %s",
                (epic_key,),
            ).fetchone()
        if not row:
            return None
        rules = row[3]
        if isinstance(rules, str):
            rules = json.loads(rules)
        return EpicRow(row[0], row[1], row[2], rules, row[4])

    def save_epic(
        self, epic_key: str, name: str, summary: str | None, rules: list[dict[str, str]]
    ) -> None:
        with self._app.connection() as conn:
            conn.execute(
                "INSERT INTO app.jira_epic (epic_key, name, summary, rules_cache, "
                "rules_fetched_at) VALUES (%s, %s, %s, %s::jsonb, now()) "
                "ON CONFLICT (epic_key) DO UPDATE SET name = EXCLUDED.name, "
                "summary = EXCLUDED.summary, rules_cache = EXCLUDED.rules_cache, "
                "rules_fetched_at = now()",
                (epic_key, name, summary, json.dumps(rules, ensure_ascii=False)),
            )

    def count_epic_needs(self, epic_key: str, key_prefix: str | None = None) -> int:
        """Потребности эпика; ``key_prefix`` (``ANALYTICS-``) отсекает чужие направления."""
        with self._app.connection() as conn:
            return conn.execute(
                "SELECT count(*) FROM app.jira_need WHERE epic_key = %s"
                " AND (%s::text IS NULL OR starts_with(jira_key, %s::text))",
                (epic_key, key_prefix, key_prefix),
            ).fetchone()[0]

    # --- комментарии эпиков и кэш LLM-тезисов (KON-160) ---

    def list_client_epics(self) -> list[str]:
        with self._app.connection() as conn:
            rows = conn.execute("SELECT epic_key FROM app.jira_epic").fetchall()
        return [r[0] for r in rows]

    def upsert_epic_comments(
        self, epic_key: str,
        comments: list[dict[str, str | None]],
    ) -> int:
        """Перезаписать комментарий по comment_id (утерянные в Jira хранятся: история)."""
        with self._app.connection() as conn, conn.transaction():
            for c in comments:
                conn.execute(
                    "INSERT INTO app.epic_comment (epic_key, comment_id, author, updated_at, body) "
                    "VALUES (%s, %s, %s, %s, %s) "
                    "ON CONFLICT (epic_key, comment_id) DO UPDATE SET "
                    "author = EXCLUDED.author, updated_at = EXCLUDED.updated_at, "
                    "body = EXCLUDED.body, fetched_at = now()",
                    (epic_key, str(c.get("id") or ""),
                     c.get("author"), c.get("updated"), c.get("body") or ""))
        return len(comments)

    def epic_comments(self, epic_key: str) -> list[dict[str, str | None]]:
        with self._app.connection() as conn:
            rows = conn.execute(
                "SELECT comment_id, author, updated_at, body FROM app.epic_comment "
                "WHERE epic_key = %s", (epic_key,)).fetchall()
        return [
            {"id": r[0], "author": r[1], "updated": r[2].isoformat() if r[2] else None,
             "body": r[3]}
            for r in rows
        ]

    def epic_comments_hash(self, epic_key: str) -> str | None:
        """Хеш набора комментариев: меняется и при правке текста, не только при добавлении."""
        import hashlib

        with self._app.connection() as conn:
            rows = conn.execute(
                "SELECT comment_id, updated_at, body FROM app.epic_comment "
                "WHERE epic_key = %s ORDER BY comment_id", (epic_key,)).fetchall()
        if not rows:
            return None
        joined = "|".join(
            f"{r[0]}:{r[1].isoformat() if r[1] else ''}:{len(r[2] or '')}" for r in rows)
        return hashlib.sha256(joined.encode()).hexdigest()

    def epic_key_for_need(self, need_key: str) -> str | None:
        with self._app.connection() as conn:
            row = conn.execute(
                "SELECT epic_key FROM app.jira_need WHERE jira_key = %s", (need_key,)
            ).fetchone()
        return row[0] if row else None

    def need_exists(self, need_key: str) -> bool:
        with self._app.connection() as conn:
            row = conn.execute(
                "SELECT 1 FROM app.jira_need WHERE jira_key = %s", (need_key,)).fetchone()
        return row is not None

    def epic_theses(self, epic_key: str) -> dict | None:
        with self._app.connection() as conn:
            row = conn.execute(
                "SELECT comments_hash, theses_json, generated_at, provider_name "
                "FROM app.epic_rules_cache WHERE epic_key = %s", (epic_key,)).fetchone()
        if not row:
            return None
        theses = row[1]
        if isinstance(theses, str):
            theses = json.loads(theses)
        return {
            "comments_hash": row[0], "theses": theses,
            "generated_at": row[2].isoformat() if row[2] else None,
            "provider_name": row[3],
        }

    def save_epic_theses(
        self, epic_key: str, comments_hash: str, theses: list[dict], provider_name: str,
    ) -> None:
        with self._app.connection() as conn:
            conn.execute(
                "INSERT INTO app.epic_rules_cache (epic_key, comments_hash, theses_json, "
                "generated_at, provider_name) VALUES (%s, %s, %s::jsonb, now(), %s) "
                "ON CONFLICT (epic_key) DO UPDATE SET comments_hash = EXCLUDED.comments_hash, "
                "theses_json = EXCLUDED.theses_json, generated_at = now(), "
                "provider_name = EXCLUDED.provider_name",
                (epic_key, comments_hash, json.dumps(theses, ensure_ascii=False), provider_name))

    #
    def delete_epic_theses(self, epic_key: str) -> None:
        with self._app.connection() as conn:
            conn.execute("DELETE FROM app.epic_rules_cache WHERE epic_key = %s", (epic_key,))

    # --- сотрудники (cv_db) ---

    def employee_login_map(self) -> dict[str, str]:
        """Логин -> ключ карточки только там, где карточка с этим логином ровно одна."""
        with self._pool_for(SCOPE_EMPLOYEES).connection() as conn:
            rows = conn.execute(
                "SELECT jira_login, min(jira_key) FROM cv.employee WHERE jira_login IS NOT NULL "
                "GROUP BY jira_login HAVING count(*) = 1"
            ).fetchall()
        return {r[0]: r[1] for r in rows}

    def upsert_employees(self, rows: list[EmployeeRow]) -> int:
        """Идемпотентный upsert; заметка и авторство заметки (FR-033) не затираются."""
        if not rows:
            return 0
        params = [
            (r.jira_key, r.full_name, r.status, r.assignable, r.extra_experience, r.jira_login,
             r.vacation_plan, r.dept_head_login, r.dept_head_display_name, r.dept_head_active)
            for r in rows
        ]
        with self._pool_for(SCOPE_EMPLOYEES).connection() as conn, conn.transaction():
            conn.cursor().executemany(
                "INSERT INTO cv.employee (jira_key, full_name, status, assignable, "
                "extra_experience, jira_login, vacation_plan, dept_head_login, "
                "dept_head_display_name, dept_head_active) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) "
                "ON CONFLICT (jira_key) DO UPDATE SET full_name = EXCLUDED.full_name, "
                "status = EXCLUDED.status, assignable = EXCLUDED.assignable, "
                "extra_experience = EXCLUDED.extra_experience, jira_login = EXCLUDED.jira_login, "
                "vacation_plan = EXCLUDED.vacation_plan, "
                "dept_head_login = EXCLUDED.dept_head_login, "
                "dept_head_display_name = EXCLUDED.dept_head_display_name, "
                "dept_head_active = EXCLUDED.dept_head_active, synced_at = now()",
                params,
            )
        return len(rows)

    def list_employees(
        self, *, status: str | list[str] | None, assignable: bool | None, query: str | None,
        limit: int, offset: int, dept_head: str | None = None, include_dismissed: bool = True,
        is_external_bench: bool | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        """Все фильтры по И. ``status`` - один или несколько статусов; ``dept_head`` - логин РО
        либо ``NO_DEPT_HEAD`` («Без РО», IS NULL); ``include_dismissed=False`` скрывает «Уволен»;
        ``is_external_bench`` - фильтр «Внешн. бэнч» (FR-044), сочетается по И."""
        conds: list[str] = []
        params: list[Any] = []
        statuses = [status] if isinstance(status, str) else list(status or [])
        statuses = [s for s in statuses if s]
        if statuses:
            conds.append("e.status = ANY(%s::text[])")
            params.append(statuses)
        if not include_dismissed:
            conds.append("e.status <> %s")
            params.append(DISMISSED_STATUS)
        if dept_head == NO_DEPT_HEAD:
            conds.append("e.dept_head_login IS NULL")
        elif dept_head:
            conds.append("e.dept_head_login = %s")
            params.append(dept_head.lower())
        if is_external_bench is not None:
            conds.append("e.is_external_bench = %s")
            params.append(is_external_bench)
        if assignable is not None:
            conds.append("e.assignable = %s")
            params.append(assignable)
        if query:
            conds.append("e.full_name ILIKE %s")
            params.append("%" + query.replace("\\", "\\\\").replace("%", "\\%")
                          .replace("_", "\\_") + "%")
        where = (" WHERE " + " AND ".join(conds)) if conds else ""
        with self._pool_for(SCOPE_EMPLOYEES).connection() as conn:
            total = conn.execute(
                f"SELECT count(*) FROM cv.employee e{where}", params).fetchone()[0]
            cur = conn.execute(
                "SELECT e.jira_key, e.full_name, e.status, e.assignable, e.extra_experience, "
                "e.vacation_plan, e.dept_head_login, e.dept_head_display_name, "
                "e.is_external_bench, "
                "COALESCE((SELECT array_agg(r.name ORDER BY r.name) FROM cv.employee_role er "
                "JOIN cv.role r ON r.id = er.role_id WHERE er.employee_key = e.jira_key), '{}') "
                "AS roles, "
                "e.note, e.note_author, e.note_updated_at, e.synced_at "
                "FROM cv.employee e"
                f"{where} ORDER BY e.full_name, e.jira_key LIMIT %s OFFSET %s",
                [*params, limit, offset],
            )
            cols = [d.name for d in cur.description]
            items = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
        return items, total

    def list_dept_heads(self, hidden_logins: Iterable[str] = ()) -> list[dict[str, str]]:
        """Различные РО (login + display_name), без пустых и дублей, по имени.

        Скрыты (только из этого списка; данные и фильтр по логину не меняются): РО, у которых
        ВСЕ записи с active = false (NULL - данных нет, не скрываем), и ``hidden_logins``.
        """
        hidden = sorted({h.strip().lower() for h in hidden_logins if h and h.strip()})
        with self._pool_for(SCOPE_EMPLOYEES).connection() as conn:
            rows = conn.execute(
                "SELECT dept_head_login, max(dept_head_display_name) FROM cv.employee "
                "WHERE dept_head_login IS NOT NULL AND NOT (dept_head_login = ANY(%s)) "
                "GROUP BY dept_head_login "
                "HAVING NOT bool_and(dept_head_active IS NOT DISTINCT FROM false) "
                "ORDER BY lower(coalesce(max(dept_head_display_name), dept_head_login)), "
                "dept_head_login",
                (hidden,),
            ).fetchall()
        return [{"login": r[0], "display_name": r[1] or r[0]} for r in rows]

    def employee_status_counts(self) -> list[tuple[str, int]]:
        with self._pool_for(SCOPE_EMPLOYEES).connection() as conn:
            return conn.execute(
                "SELECT status, count(*) FROM cv.employee GROUP BY status ORDER BY status"
            ).fetchall()
