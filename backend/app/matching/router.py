"""API модуля matching (KON-38): сопоставление потребности с кандидатами (FR-005, FR-036),
профиль сотрудника (FR-003), навыки Основного CV (FR-027), фильтры «Резюме» (FR-032).

Сопоставление асинхронное: ``POST /needs/{key}/match`` ставит задачи в шлюз LLM и сразу
возвращает состояние; результат опрашивается ``GET`` и берётся из кэша.

Оценка двухступенчатая: скрининг всех кандидатов по навыкам, затем глубокая оценка топ-N по
тексту CV; следующие порции - ``POST /needs/{key}/match/next``. Внешний провайдер: каждая ступень
- прогон (``run_id``) со своим предпросмотром всех пакетов (``GET /matching/runs/{run_id}``) и
одним подтверждением (``POST /matching/runs/{run_id}/confirm``); подтверждение отдельных задач
``POST /llm/tasks/{id}/confirm`` остаётся доступным.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Sequence
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from pydantic import BaseModel, Field

from ..auth.deps import SessionContext, authenticated, authenticated_csrf, require_admin
from ..cv.repo import CvRepo
from ..llm_gateway import AnonymizationError, GatewayError, LeakError
from ..sync.repo import NO_DEPT_HEAD
from .profile import guess_years, parse_sections
from .screening import (
    DEEP_SIZE_MAX,
    DEEP_SIZE_MIN,
    SCREEN_BATCH_MAX,
    SCREEN_BATCH_MIN,
)
from .semantic import MAX_QUERY_CHARS, MIN_QUERY_CHARS
from .service import (
    MAX_MANUAL,
    MatchingError,
    MatchingService,
    MatchState,
    RunInfo,
    SearchFilters,
    SearchState,
)

log = logging.getLogger(__name__)

router = APIRouter(
    tags=["matching"],
    responses={401: {"description": "Требуется вход"}, 403: {"description": "CSRF или права"}},
)

NO_STORE_MSG = "Хранилище CV не настроено (CV_DB_URL)"
NEED_KEY = Path(pattern=r"^[A-Z][A-Z0-9_]*-[0-9]+$", description="Ключ потребности Jira")
_NEED_KEY_RE = re.compile(r"^[A-Z][A-Z0-9_]*-[0-9]+$")
EMPLOYEE_KEY = Path(
    pattern=r"^[A-Z][A-Z0-9_]*-[0-9]+$|^bench-[0-9a-f-]{36}$",
    description="Ключ карточки сотрудника (Jira) или кандидата бэнча (bench-<uuid>, FR-042)")

_GATEWAY_STATUS = {
    "provider_not_found": 404, "no_default_provider": 409, "empty_prompt": 422,
    "prompt_too_long": 413, "task_not_found": 404, "not_awaiting_confirmation": 409,
    "not_editable": 409, "bad_prompt_length": 422,
}
_MATCHING_STATUS = {
    "need_not_found": 404, "employee_not_found": 404, "bad_query": 422, "run_not_found": 404,
    "bad_settings": 422, "task_not_found": 404, "empty_selection": 422,
    "too_many_employees": 422, "employee_dismissed": 422, "no_main_cv": 422}
RUN_ID = Path(pattern=r"^[0-9a-fA-F-]{36}$", description="Идентификатор прогона (run_id)")


# --- модели ---

class MatchRequest(BaseModel):
    provider_id: int | None = Field(None, description="Провайдер LLM; пусто - по умолчанию")
    force: bool = Field(
        False, description="Пересчитать, даже если результат в кэше («Пересчитать»)")


class ManualMatchRequest(BaseModel):
    """Запуск выборочного прогона (BF-14, FR-048-FR-050): оценка явно выбранных сотрудников."""
    employee_keys: list[str] = Field(
        min_length=1, max_length=500,
        description="Ключи карточек сотрудников (1..n); повторы схлопываются. Правила: "
                    "статус не «Уволен» (иначе 422 employee_dismissed), обязательно Основное CV "
                    f"с извлечённым текстом (иначе 422 no_main_cv), не больше {MAX_MANUAL} "
                    "сотрудников за прогон (иначе 422 too_many_employees)")
    provider_id: int | None = Field(None, description="Провайдер LLM; пусто - по умолчанию")


class NextRequest(BaseModel):
    provider_id: int | None = Field(None, description="Провайдер LLM; пусто - по умолчанию")


class TaskOut(BaseModel):
    task_id: str = Field(description="Задача шлюза LLM: GET /llm/tasks/{id}, confirm, retry")
    status: str = Field(description="Статус задачи шлюза либо итог пакета: done | failed")
    requires_confirmation: bool = Field(
        description="true - внешний провайдер, нужен предпросмотр и confirm владельцем")
    batch_status: str = Field(description="pending | done | failed")
    candidates: int
    stage: str = Field("deep", description="screening - скрининг по навыкам; deep - по тексту CV")
    run_id: str = Field(
        "", description="Прогон: GET /matching/runs/{run_id} - предпросмотр всех пакетов, "
                        "POST .../confirm - одно подтверждение на прогон")


class MatchItemOut(BaseModel):
    employee_key: str
    full_name: str
    status: str = Field(description="Статус сотрудника в Jira либо «Внешн. бэнч» (кандидат)")
    is_external_bench: bool = Field(
        description="true - кандидат внешнего бэнча: кнопка «Назначить» не показывается "
                    "(FR-047, UC-007), Jira-ссылки нет")
    percent: int = Field(ge=0, le=100)
    rationale: str = Field(description="Обоснование по клику на %")
    note: str | None = Field(description="Заметка о сотруднике (значок, FR-033)")
    note_author: str | None
    note_updated_at: datetime | None
    cv_file_id: int = Field(description="Основное CV: кнопка «Резюме» (FR-037)")
    calculated_at: datetime
    stale: bool = Field(description="Потребность, заметка или модель изменились после расчёта")
    gaps: list[str] | None = Field(
        None, description="Чего не хватает до 100% (до 5 пунктов); [] - полное совпадение; "
                          "null - не рассчитано (оценка до расширения), нужен «Пересчитать»")
    common_percent: int | None = Field(
        None, ge=0, le=100,
        description="Заполнено ТОЛЬКО в ответах выборочного прогона (BF-14, FR-036): то, что "
                    "вкладка «Общий» показывает для этого сотрудника по тому же файлу - строка "
                    "«в общем прогоне: N%»; null - общего прогона нет («не оценивался»). Кэш "
                    "глубокой оценки общий для обоих типов прогонов (потребность+CV+модель), "
                    "поэтому после выборочного пересчёта значение совпадает с вкладкой «Общий»")
    skills: list[str]


class MatchStateOut(BaseModel):
    need_key: str
    run_type: str = Field(
        "common", description="Тип прогона: common - общий (этот эндпоинт); manual - "
                              "выборочный (POST/GET /needs/{key}/match/manual, BF-14)")
    status: str = Field(
        description="none | running | awaiting_confirmation | done | partial | failed")
    requested_by: str | None
    model: str | None
    started_at: datetime | None
    calculated_at: datetime | None = Field(description="Дата расчёта для показа в списке (FR-036)")
    stale: bool
    candidates_total: int = Field(description="Допустимые к назначению с основным CV")
    evaluated: int
    total: int = Field(description="Размер выдачи; items - срез limit/offset («Показать ещё»)")
    items: list[MatchItemOut]
    tasks: list[TaskOut]
    batches_total: int
    batches_done: int
    batches_failed: int
    errors: list[str] = Field(description="Причины отказов пакетов, без текстов CV")
    stage: str | None = Field(
        None, description="Ступень текущего прогона: screening | deep; null - прогона нет")
    run_id: str | None = Field(
        None, description="Текущий прогон: при status=awaiting_confirmation - его предпросмотр "
                          "и подтверждение (GET/POST /matching/runs/{run_id}...)")
    deep_size: int = Field(0, description="Порция глубокой оценки N (настройка администратора)")
    remaining: int = Field(0, description="Допустимые, ещё не оценённые глубоко")
    screened: int = Field(0, description="Кандидаты со свежим баллом скрининга LLM")
    screen_total: int = Field(0, description="Допустимые с выделенными навыками")
    can_evaluate_next: bool = Field(
        False, description="Можно запустить POST /needs/{key}/match/next (есть кого оценивать, "
                           "прогона нет, провайдер настроен)")


class ManualMatchStateOut(MatchStateOut):
    """Состояние и результат выборочного прогона (BF-14): тот же контракт, что у общего,
    с run_type=manual; в items заполнено common_percent («в общем прогоне: N% | не
    оценивался»). Состояния мастера прогона (FR-023) и stale - те же, что у общего.
    «Оценить следующих» и скрининг у выборочного прогона нет: глубокая оценка всего списка
    сразу, поэтому can_evaluate_next всегда false, remaining/screened равны 0."""
    run_type: Literal["manual"] = "manual"


class PickerEmployeeOut(BaseModel):
    """Строка модалки «Сопоставить вручную» (FR-049)."""
    employee_key: str
    full_name: str
    status: str = Field(description="Статус в Jira либо «Внешн. бэнч» (кандидат бэнча)")
    is_external_bench: bool
    assignable: bool = Field(
        description="Статус допускает назначение (FR-008); false - в результатах прогонов "
                    "кнопки «Назначить» не будет, останется «Резюме»")
    dept_head: str | None = Field(description="РО (отображаемое имя); null - «Без РО»")
    roles: list[str] = Field(description="Названия ролей (FR-043); без ролей список пуст")
    has_main_cv: bool = Field(
        description="true - Основное CV с извлечённым текстом; false - строка недоступна "
                    "для выбора («Нет Основного CV - оценка невозможна»)")


class PickerListOut(BaseModel):
    items: list[PickerEmployeeOut] = Field(
        description="Полный список без пагинации: поиск по ФИО/роли/РО и чипы статусов - "
                    "на клиенте; «Уволен» отфильтрован на сервере (CR-030) - таких строк нет")


class SearchRequest(BaseModel):
    query: str = Field(min_length=MIN_QUERY_CHARS, max_length=MAX_QUERY_CHARS,
                       description="Запрос на естественном языке")
    provider_id: int | None = Field(None, description="Провайдер LLM; пусто - по умолчанию")
    force: bool = Field(False, description="Пересчитать, даже если оценки в кэше")
    status: str | None = Field(
        None, max_length=128, description=(
            "Устарело: один статус, заменён списком ``statuses`` (принимается для совместимости, "
            "складывается со ``statuses``)"))
    statuses: list[str] = Field(
        default_factory=list, max_length=50, description=(
            "Фильтр «Статус сотрудника» (чипы), между собой ИЛИ; без статусов - все, кроме "
            "Коммерческий проект, Уволен, Декрет, Недоступен для подключения (FR-002)"))
    dept_head: str | None = Field(
        None, max_length=128, description=f"Фильтр «РО»: логин; «{NO_DEPT_HEAD}» - без РО")
    include_dismissed: bool | None = Field(
        None, description=(
            "Принимается для совместимости и ни на что не влияет: «Уволен» никогда не входит "
            "в область поиска по смыслу (решение владельца 28.10.2026), в т.ч. при явном "
            "статусе; пустая область - без вызова LLM"))
    technology: list[str] = Field(default_factory=list, description="Фильтр «Технология»")
    match: str = Field("all", pattern="^(all|any)$")
    q: str | None = Field(None, max_length=200, description="Фильтр «Поиск» (текстовый)")
    limit: int = Field(10, ge=1, le=100)


class SearchItemOut(BaseModel):
    employee_key: str
    full_name: str
    status: str
    is_external_bench: bool = Field(
        description="true - кандидат внешнего бэнча: кнопка «Назначить» не показывается "
                    "(FR-047, UC-007), Jira-ссылки нет")
    source: str = Field(
        description="llm - глубокая оценка LLM; screening - предварительная оценка по навыкам; "
                    "fallback - по технологиям и тексту")
    percent: int | None = Field(None, ge=0, le=100, description="Только у source=llm")
    screen_percent: int | None = Field(
        None, ge=0, le=100, description="Предварительная оценка скрининга по навыкам (LLM)")
    rationale: str = Field(description="Обоснование LLM либо перечень совпадений без LLM")
    score: int = Field(description="Детерминированная оценка: технологии * 3 + слова запроса")
    matched_skills: list[str]
    matched_terms: list[str]
    note: str | None
    note_author: str | None
    note_updated_at: datetime | None
    cv_file_id: int = Field(description="Основное CV: кнопка «Резюме» (FR-037)")
    calculated_at: datetime | None
    stale: bool = Field(description="Заметка или модель изменились после расчёта")
    skills: list[str]
    gaps: list[str] | None = Field(
        None, description="Чего не хватает до 100% (до 5 пунктов); [] - полное совпадение; "
                          "null - не рассчитано (или оценка не LLM), нужен «Пересчитать»")


class SearchStateOut(BaseModel):
    query: str
    status: str = Field(
        description="none | running | awaiting_confirmation | done | partial | failed | "
                    "unavailable (LLM недоступна)")
    mode: str = Field(description="llm - есть оценки LLM; fallback - только технологии и текст")
    notice: str | None = Field(description="Понятное сообщение о деградации без LLM")
    requested_by: str | None
    model: str | None
    started_at: datetime | None
    calculated_at: datetime | None
    stale: bool
    candidates_total: int = Field(description="В области поиска с учётом фильтров")
    evaluated: int = Field(description="С оценкой LLM")
    total: int = Field(description="Размер выдачи; items - срез limit/offset")
    items: list[SearchItemOut]
    tasks: list[TaskOut]
    batches_total: int
    batches_done: int
    batches_failed: int
    errors: list[str]
    stage: str | None = Field(None, description="screening | deep; null - прогона нет")
    run_id: str | None = Field(None, description="Текущий прогон (подтверждение внешней LLM)")
    deep_size: int = Field(0, description="Порция глубокой оценки N (настройка администратора)")
    remaining: int = Field(0, description="В выдаче без глубокой оценки")
    screened: int = Field(0, description="Со свежим баллом скрининга LLM")
    screen_total: int = Field(0, description="В области поиска с выделенными навыками")
    can_evaluate_next: bool = Field(
        False, description="Можно запустить POST /resume/semantic-search/next")


class RunTaskOut(BaseModel):
    task_id: str
    status: str
    candidates: int
    requires_confirmation: bool
    system: str | None = Field(None, description="Обезличенный системный запрос (внешняя LLM)")
    prompt: str | None = Field(None, description="Ровно тот текст, который уйдёт во внешнюю LLM")
    replacements: dict[str, int] = Field(description="вид -> число уникальных подстановок")
    ner_used: bool
    error_message: str | None = None
    editable: bool = Field(
        False, description="true - текст prompt можно править: PUT .../tasks/{task_id}/prompt")
    edited: bool = Field(False, description="prompt изменён пользователем (показан актуальный)")


class PromptIn(BaseModel):
    prompt: str = Field(
        min_length=1, max_length=200_000,
        description="Новый обезличенный текст запроса: не длиннее 2 длин исходного")


class RunOut(BaseModel):
    run_id: str
    kind: str = Field(description="match | search")
    stage: str = Field(description="screening | deep")
    status: str = Field(
        description="awaiting_confirmation | running | done | partial | failed")
    requires_confirmation: bool = Field(
        description="true - покажите предпросмотр tasks[] и запросите подтверждение")
    is_external: bool
    provider_name: str
    candidates: int = Field(description="Кандидатов во всех пакетах прогона")
    tasks: list[RunTaskOut] = Field(description="Предпросмотр: все пакеты прогона, обезличенные")
    replacements: dict[str, int] = Field(description="Подстановки по всему прогону")
    need_key: str | None = None
    run_type: str = Field(
        "common", description="Тип прогона сопоставления: common | manual (BF-14); "
                              "у поиска по смыслу - common")


class MatchSettingsOut(BaseModel):
    deep_size: int = Field(description="N: сколько кандидатов оценивается глубоко за прогон")
    deep_size_min: int
    deep_size_max: int
    screen_batch: int = Field(description="Кандидатов в пакете скрининга")
    screen_batch_min: int
    screen_batch_max: int


class MatchSettingsIn(BaseModel):
    deep_size: int | None = Field(None, ge=DEEP_SIZE_MIN, le=DEEP_SIZE_MAX)
    screen_batch: int | None = Field(None, ge=SCREEN_BATCH_MIN, le=SCREEN_BATCH_MAX)


class SkillsOut(BaseModel):
    employee_key: str
    outcome: str = Field(description="scheduled | exists | no_cv | no_provider | error")
    task_id: str | None = None
    message: str | None = None


class SkillsBatchOut(BaseModel):
    items: list[SkillsOut]
    scheduled: int


class ResumeItem(BaseModel):
    employee_key: str
    full_name: str
    status: str
    assignable: bool
    is_external_bench: bool = Field(
        description="true - кандидат внешнего бэнча (ADR-012); доступно удаление (FR-045)")
    roles: list[str] = Field(
        default=[], description="Роли (FR-043); пусто - строка ролей не отображается")
    description: str | None = Field(description="«Подробнее об опыте» из Jira (FR-002)")
    vacation_plan: str | None
    note: str | None
    note_author: str | None
    note_updated_at: datetime | None
    main_cv_file_id: int | None
    main_cv_file_name: str | None
    extraction_status: str | None = Field(description="ok | error | none; null - нет основного CV")
    skills: list[str]
    skills_status: str | None = Field(description="pending | ok | failed; null - не извлекались")


class ResumeStatusCount(BaseModel):
    status: str
    count: int


class ResumeList(BaseModel):
    items: list[ResumeItem]
    total: int
    statuses: list[ResumeStatusCount] = Field(
        description="Счётчики статусов: с учётом РО и «Уволенные», без поиска и технологий")


class TechnologyOut(BaseModel):
    tag: str
    employees: int


class FileLink(BaseModel):
    id: int
    kind: str
    file_name: str


class ProfileOut(BaseModel):
    employee_key: str
    full_name: str
    status: str
    assignable: bool
    description: str | None
    vacation_plan: str | None
    note: str | None
    note_author: str | None
    note_updated_at: datetime | None
    main_cv: FileLink | None
    files: list[FileLink] = Field(description="Ссылки на все актуальные CV сотрудника")
    skills: list[str] = Field(description="Технологии и навыки из Основного CV (FR-027)")
    skills_status: str | None
    sections: dict[str, str] = Field(
        description="Разделы корпоративного CV (BR-007): profile, stack, industries, skills, "
                    "languages, education, projects; пусто, если заголовков в CV нет")
    experience_years: int | None = Field(description="Только если CV называет годы явно")
    synced_at: datetime


# --- помощники ---

def _service(request: Request) -> MatchingService:
    svc: MatchingService | None = getattr(request.app.state, "matching", None)
    if svc is None:
        raise HTTPException(status_code=503, detail=NO_STORE_MSG)
    return svc


def _cv(request: Request) -> CvRepo:
    repo = getattr(request.app.state, "cv", None)
    if repo is None:
        raise HTTPException(status_code=503, detail=NO_STORE_MSG)
    return repo


def _tasks_out(tasks) -> list[TaskOut]:
    return [TaskOut(task_id=t.task_id, status=t.status,
                    requires_confirmation=t.requires_confirmation, batch_status=t.batch_status,
                    candidates=t.candidates, stage=t.stage, run_id=t.run_id) for t in tasks]


def _run_out(r: RunInfo) -> RunOut:
    return RunOut(
        run_id=r.run_id, kind=r.kind, stage=r.stage, status=r.status,
        requires_confirmation=r.requires_confirmation, is_external=r.is_external,
        provider_name=r.provider_name, candidates=r.candidates, replacements=r.replacements,
        need_key=r.need_key, run_type=r.run_type,
        tasks=[RunTaskOut(
            task_id=t.task_id, status=t.status, candidates=t.candidates,
            requires_confirmation=t.requires_confirmation, system=t.system, prompt=t.prompt,
            replacements=t.replacements, ner_used=t.ner_used, error_message=t.error_message,
            editable=t.editable, edited=t.edited)
            for t in r.tasks])


def _settings_out(deep: int, screen: int) -> MatchSettingsOut:
    return MatchSettingsOut(
        deep_size=deep, deep_size_min=DEEP_SIZE_MIN, deep_size_max=DEEP_SIZE_MAX,
        screen_batch=screen, screen_batch_min=SCREEN_BATCH_MIN, screen_batch_max=SCREEN_BATCH_MAX)


def _state_out(s: MatchState) -> MatchStateOut:
    base = dict(
        need_key=s.need_key, run_type=s.run_type, status=s.status,
        requested_by=s.requested_by, model=s.model,
        started_at=s.started_at, calculated_at=s.calculated_at, stale=s.stale,
        candidates_total=s.candidates_total, evaluated=s.evaluated, total=s.total,
        items=[MatchItemOut(
            employee_key=i.employee_key, full_name=i.full_name, status=i.status,
            is_external_bench=i.is_external_bench,
            percent=i.percent, rationale=i.rationale, note=i.note, note_author=i.note_author,
            note_updated_at=i.note_updated_at, cv_file_id=i.cv_file_id,
            calculated_at=i.calculated_at, stale=i.stale, skills=list(i.skills),
            gaps=None if i.gaps is None else list(i.gaps), common_percent=i.common_percent)
            for i in s.items],
        tasks=_tasks_out(s.tasks),
        batches_total=s.batches_total, batches_done=s.batches_done,
        batches_failed=s.batches_failed, errors=s.errors, stage=s.stage, run_id=s.run_id,
        deep_size=s.deep_size, remaining=s.remaining, screened=s.screened,
        screen_total=s.screen_total, can_evaluate_next=s.can_evaluate_next,
    )
    # выборочный прогон - тот же контракт с явным типом (BF-14)
    if s.run_type == "manual":
        return ManualMatchStateOut(**base)
    return MatchStateOut(**base)


def _search_out(s: SearchState) -> SearchStateOut:
    return SearchStateOut(
        query=s.query, status=s.status, mode=s.mode, notice=s.notice,
        requested_by=s.requested_by, model=s.model, started_at=s.started_at,
        calculated_at=s.calculated_at, stale=s.stale, candidates_total=s.candidates_total,
        evaluated=s.evaluated, total=s.total,
        items=[SearchItemOut(
            employee_key=i.employee_key, full_name=i.full_name, status=i.status,
            is_external_bench=i.is_external_bench, source=i.source,
            percent=i.percent, rationale=i.rationale, score=i.score,
            matched_skills=list(i.matched_skills), matched_terms=list(i.matched_terms),
            note=i.note, note_author=i.note_author, note_updated_at=i.note_updated_at,
            cv_file_id=i.cv_file_id, calculated_at=i.calculated_at, stale=i.stale,
            skills=list(i.skills), screen_percent=i.screen_percent,
            gaps=None if i.gaps is None else list(i.gaps)) for i in s.items],
        tasks=_tasks_out(s.tasks),
        batches_total=s.batches_total, batches_done=s.batches_done,
        batches_failed=s.batches_failed, errors=s.errors, stage=s.stage, run_id=s.run_id,
        deep_size=s.deep_size, remaining=s.remaining, screened=s.screened,
        screen_total=s.screen_total, can_evaluate_next=s.can_evaluate_next)


def _statuses(status: Sequence[str] | str | None) -> tuple[str, ...]:
    """Статусы без пустых и повторов, порядок сохраняется (между собой ИЛИ)."""
    items = [status] if isinstance(status, str) else list(status or [])
    return tuple(dict.fromkeys(x.strip() for x in items if x and x.strip()))


def _filters(status: Sequence[str] | str | None, technology: list[str] | None, match: str,
             text: str | None, dept_head: str | None = None,
             include_dismissed: bool | None = None) -> SearchFilters:
    tags = tuple(sorted({t.strip().lower() for t in (technology or []) if t.strip()}))
    return SearchFilters(
        statuses=_statuses(status), tags=tags, match_all=match == "all",
        text=(text or "").strip() or None, dept_head=(dept_head or "").strip() or None,
        include_dismissed=include_dismissed)


def _body_filters(body: SearchRequest) -> SearchFilters:
    return _filters([*([body.status] if body.status else []), *body.statuses],
                    body.technology, body.match, body.q, body.dept_head, body.include_dismissed)


def _raise(exc: Exception) -> None:
    if isinstance(exc, LeakError):
        raise HTTPException(status_code=422, detail={
            "code": exc.code, "message": exc.message, "fragments": exc.fragments}) from exc
    if isinstance(exc, MatchingError):
        raise HTTPException(
            status_code=_MATCHING_STATUS.get(exc.code, 400), detail=exc.message) from exc
    if isinstance(exc, GatewayError):
        raise HTTPException(
            status_code=_GATEWAY_STATUS.get(exc.code, 400), detail=exc.message) from exc
    if isinstance(exc, AnonymizationError):
        raise HTTPException(
            status_code=422,
            detail="Не удалось надёжно обезличить текст для внешней LLM; отправка отменена",
        ) from exc
    raise exc


# --- сопоставление (FR-005, FR-036) ---

@router.post(
    "/needs/{need_key}/match", response_model=MatchStateOut, status_code=202,
    responses={404: {"description": "Потребность не найдена в кэше"},
               409: {"description": "Провайдер LLM по умолчанию не настроен"},
               422: {"description": "Обезличивание не удалось"}},
)
def start_match(
    request: Request, need_key: Annotated[str, NEED_KEY], body: MatchRequest | None = None,
    ctx: SessionContext = Depends(authenticated_csrf),
) -> MatchStateOut:
    """«Сопоставить» / «Пересчитать»: детерминированный отбор, затем оценка LLM пакетами.
    Результат уже в кэше (потребность, CV, заметка и модель не менялись) - LLM не вызывается."""
    body = body or MatchRequest()
    try:
        state = _service(request).start_match(
            need_key, ctx.login, provider_id=body.provider_id, force=body.force)
    except (MatchingError, GatewayError, AnonymizationError) as exc:
        _raise(exc)
    log.info("matching: %s запустил сопоставление %s", ctx.login, need_key)
    return _state_out(state)


class MatchCountsOut(BaseModel):
    counts: dict[str, int] = Field(
        description="Ключ потребности -> число кандидатов в сохранённом результате; "
                    "потребностей без результата в словаре нет")


@router.get("/needs/match-counts", response_model=MatchCountsOut)
def get_match_counts(
    request: Request,
    keys: Annotated[list[str] | None, Query(
        max_length=200, description="Ключи потребностей текущей страницы списка")] = None,
    _: SessionContext = Depends(authenticated),
) -> MatchCountsOut:
    """Для колонки «Кандидаты» списка потребностей: «Сопоставить» или «N кандидатов»."""
    clean = [k for k in dict.fromkeys(keys or []) if _NEED_KEY_RE.match(k)]
    return MatchCountsOut(counts=_service(request).match_counts(clean))


@router.get("/needs/match-picker", response_model=PickerListOut)
def get_match_picker(
    request: Request, _: SessionContext = Depends(authenticated),
) -> PickerListOut:
    """Список сотрудников для модалки «Сопоставить вручную» (BF-14, FR-049): полный, без
    пагинации (поиск и чипы статусов - на клиенте). «Уволен» отфильтрован на сервере (CR-030,
    FR-049 v1.1): уволенных в списке нет вовсе. Права - все допущенные (FR-048); потребность
    не используется: список одинаков для всех."""
    rows = _service(request).picker_employees()
    return PickerListOut(items=[PickerEmployeeOut(
        employee_key=r.employee_key, full_name=r.full_name, status=r.status,
        is_external_bench=r.is_external_bench, assignable=r.assignable, dept_head=r.dept_head,
        roles=list(r.roles), has_main_cv=r.main_cv_id is not None) for r in rows])


@router.get("/needs/{need_key}/match", response_model=MatchStateOut,
            responses={404: {"description": "Потребность не найдена в кэше"}})
def get_match(
    request: Request, need_key: Annotated[str, NEED_KEY],
    limit: int = Query(10, ge=1, le=100, description="Первые 10; «Показать ещё» - offset"),
    offset: int = Query(0, ge=0),
    _: SessionContext = Depends(authenticated),
) -> MatchStateOut:
    """Состояние и сохранённый результат (повторный просмотр без вызова LLM)."""
    try:
        return _state_out(_service(request).get_state(need_key, limit=limit, offset=offset))
    except MatchingError as exc:
        _raise(exc)


@router.post(
    "/needs/{need_key}/match/next", response_model=MatchStateOut, status_code=202,
    responses={404: {"description": "Потребность не найдена в кэше"},
               409: {"description": "Провайдер LLM по умолчанию не настроен"},
               422: {"description": "Обезличивание не удалось"}},
)
def evaluate_next(
    request: Request, need_key: Annotated[str, NEED_KEY], body: NextRequest | None = None,
    ctx: SessionContext = Depends(authenticated_csrf),
) -> MatchStateOut:
    """«Оценить следующих»: глубокая оценка следующей порции (``deep_size``) рейтинга скрининга.
    Уже оценённые (кэш по потребности, CV и модели) не пересчитываются. Отдельный прогон
    (``run_id``): для внешнего провайдера - отдельный предпросмотр и подтверждение."""
    body = body or NextRequest()
    try:
        state = _service(request).evaluate_next(need_key, ctx.login, provider_id=body.provider_id)
    except (MatchingError, GatewayError, AnonymizationError) as exc:
        _raise(exc)
    log.info("matching: %s запустил оценку следующих %s", ctx.login, need_key)
    return _state_out(state)


# --- выборочный прогон по списку сотрудников (BF-14, FR-048-FR-050) ---

@router.post(
    "/needs/{need_key}/match/manual", response_model=ManualMatchStateOut, status_code=202,
    responses={
        404: {"description": "Потребность не найдена в кэше; сотрудник не найден"},
        409: {"description": "Провайдер LLM по умолчанию не настроен"},
        422: {"description": "Пустой список; больше 100 сотрудников за прогон; сотрудник "
                             "в статусе «Уволен»; нет Основного CV с извлечённым текстом; "
                             "обезличивание не удалось"},
    },
)
def start_manual_match(
    request: Request, need_key: Annotated[str, NEED_KEY], body: ManualMatchRequest,
    ctx: SessionContext = Depends(authenticated_csrf),
) -> ManualMatchStateOut:
    """«Сопоставить вручную» (BF-14): глубокая оценка по тексту CV для 1..n выбранных
    сотрудников, любой статус Jira кроме «Уволен» (FR-049), обязательно Основное CV.
    Права - все допущенные пользователи, как у «Сопоставить» (FR-048). Прогон run_type=manual
    заменяет предыдущий выборочный, общий не трогается (FR-050); состояния мастера прогона -
    как у общего (FR-023: предпросмотр/подтверждение внешней LLM). Повторы в списке
    схлопываются. Результат читается GET .../match/manual."""
    try:
        state = _service(request).start_manual_match(
            need_key, body.employee_keys, ctx.login, provider_id=body.provider_id)
    except (MatchingError, GatewayError, AnonymizationError) as exc:
        _raise(exc)
    log.info("matching: %s запустил выборочный прогон %s (%s выбр.)",
             ctx.login, need_key, len(body.employee_keys))
    return _state_out(state)  # type: ignore[return-value]


@router.get(
    "/needs/{need_key}/match/manual", response_model=ManualMatchStateOut,
    responses={404: {"description": "Потребность не найдена в кэше"}},
)
def get_manual_match(
    request: Request, need_key: Annotated[str, NEED_KEY],
    limit: int = Query(10, ge=1, le=100, description="Первые 10; «Показать ещё» - offset"),
    offset: int = Query(0, ge=0),
    _: SessionContext = Depends(authenticated),
) -> ManualMatchStateOut:
    """Состояние и результат выборочного прогона (BF-14, FR-036 v1.5): карточки выбранного
    списка с common_percent («в общем прогоне: N%»; null - «не оценивался»). Без прогона -
    status=none и пустой список; выборочный и общий прогоны существуют рядом и не смешиваются."""
    try:
        return _state_out(  # type: ignore[return-value]
            _service(request).get_manual_state(need_key, limit=limit, offset=offset))
    except MatchingError as exc:
        _raise(exc)


# --- «Поиск по смыслу (LLM)» (FR-032) ---

@router.post(
    "/resume/semantic-search", response_model=SearchStateOut, status_code=202,
    responses={404: {"description": "Провайдер не найден"},
               422: {"description": "Запрос слишком короткий или длинный"}},
)
def start_semantic_search(
    request: Request, body: SearchRequest, ctx: SessionContext = Depends(authenticated_csrf),
) -> SearchStateOut:
    """Детерминированный отбор по статусам, основному CV, технологиям и тексту, затем итоговое
    ранжирование LLM пакетами. Результат в кэше (запрос + CV + модель) - LLM не вызывается.
    Без LLM (нет провайдера, ошибка, таймаут) список строится по технологиям и тексту, причина
    в ``notice``. Внешний провайдер: обезличивание и подтверждение по FR-023."""
    try:
        state = _service(request).start_search(
            ctx.login, body.query, provider_id=body.provider_id, force=body.force,
            filters=_body_filters(body), limit=body.limit)
    except (MatchingError, GatewayError) as exc:
        _raise(exc)
    log.info("matching: %s запустил поиск по смыслу", ctx.login)  # текст запроса в лог не пишем
    return _search_out(state)


@router.post(
    "/resume/semantic-search/next", response_model=SearchStateOut, status_code=202,
    responses={409: {"description": "Провайдер LLM по умолчанию не настроен"},
               422: {"description": "Запрос слишком короткий или длинный"}},
)
def evaluate_next_search(
    request: Request, body: SearchRequest, ctx: SessionContext = Depends(authenticated_csrf),
) -> SearchStateOut:
    """«Оценить следующих» в поиске по смыслу: глубокая оценка следующей порции рейтинга
    (те же ``query`` и фильтры, что у основного запроса). Отдельный прогон - отдельное
    подтверждение у внешнего провайдера."""
    try:
        state = _service(request).evaluate_next_search(
            ctx.login, body.query, provider_id=body.provider_id,
            filters=_body_filters(body), limit=body.limit)
    except (MatchingError, GatewayError, AnonymizationError) as exc:
        _raise(exc)
    log.info("matching: %s запустил оценку следующих в поиске", ctx.login)
    return _search_out(state)


@router.get("/resume/semantic-search", response_model=SearchStateOut,
            responses={422: {"description": "Запрос слишком короткий или длинный"}})
def get_semantic_search(
    request: Request,
    query: str = Query(..., max_length=MAX_QUERY_CHARS + 200, description="Запрос поиска"),
    status: Annotated[list[str] | None, Query(
        max_length=50, description="Статус; параметр можно повторить - выбираются все (ИЛИ)")
    ] = None,
    technology: Annotated[list[str] | None, Query()] = None,
    match: str = Query("all", pattern="^(all|any)$"),
    q: str | None = Query(None, max_length=200),
    dept_head: str | None = Query(
        None, max_length=128, description=f"Логин РО; «{NO_DEPT_HEAD}» - без РО"),
    include_dismissed: bool | None = Query(
        None, description="Совместимость: уволенные в поиске по смыслу не участвуют, см. POST"),
    limit: int = Query(10, ge=1, le=100), offset: int = Query(0, ge=0),
    ctx: SessionContext = Depends(authenticated),
) -> SearchStateOut:
    """Состояние прогона и сохранённый результат текущего пользователя по запросу; без прогона
    - ранжирование по технологиям и тексту без обращения к LLM."""
    try:
        return _search_out(_service(request).get_search(
            ctx.login, query,
            filters=_filters(status, technology, match, q, dept_head, include_dismissed),
            limit=limit, offset=offset))
    except MatchingError as exc:
        _raise(exc)


# --- прогон целиком: один предпросмотр и одно подтверждение (FR-023) ---

@router.get("/matching/runs/{run_id}", response_model=RunOut,
            responses={404: {"description": "Прогон не найден (или не ваш)"}})
def get_run(
    request: Request, run_id: Annotated[str, RUN_ID],
    ctx: SessionContext = Depends(authenticated),
) -> RunOut:
    """Прогон ступени целиком: статус и обезличенный предпросмотр всех пакетов. Внешний
    провайдер: показать ``tasks[].prompt``, затем ``POST .../confirm``."""
    try:
        return _run_out(_service(request).run_info(ctx.login, run_id))
    except (MatchingError, GatewayError) as exc:
        _raise(exc)


@router.post("/matching/runs/{run_id}/confirm", response_model=RunOut,
             responses={404: {"description": "Прогон не найден (или не ваш)"},
                        409: {"description": "Прогон не ожидает подтверждения"}})
def confirm_run(
    request: Request, run_id: Annotated[str, RUN_ID],
    ctx: SessionContext = Depends(authenticated_csrf),
) -> RunOut:
    """Подтвердить отправку показанного предпросмотра всего прогона: все его задачи уходят в
    очередь одной транзакцией - либо ни одна. Без предпросмотра отправки нет (FR-023)."""
    try:
        return _run_out(_service(request).confirm_run(ctx.login, run_id))
    except (MatchingError, GatewayError) as exc:
        _raise(exc)


@router.put(
    "/matching/runs/{run_id}/tasks/{task_id}/prompt", response_model=RunOut,
    responses={404: {"description": "Прогон или задача не найдены (или не ваши)"},
               409: {"description": "Текст уже подтверждён/отправлен или задача внутренняя"},
               422: {"description": "Длина вне 1..2 длин исходного либо в тексте найдены "
                                    "необезличенные фрагменты: detail = {code: leak_detected, "
                                    "message, fragments[]}; текст не сохранён"}})
def edit_task_prompt(
    request: Request, body: PromptIn, run_id: Annotated[str, RUN_ID],
    task_id: Annotated[str, Path(pattern=r"^[0-9a-fA-F-]{36}$", description="Задача прогона")],
    ctx: SessionContext = Depends(authenticated_csrf),
) -> RunOut:
    """Править обезличенный текст, который уйдёт во внешнюю LLM, до подтверждения прогона
    (FR-023). Перед сохранением проверка остатков ПДн повторяется (regex, словари, NER и
    оригиналы подстановок задачи); плейсхолдеры вне таблицы подстановок допустимы. Подтверждение
    и выполнение используют отредактированный текст; повторная правка возможна до подтверждения."""
    try:
        return _run_out(_service(request).edit_task_prompt(
            ctx.login, run_id, task_id, body.prompt))
    except (MatchingError, GatewayError, AnonymizationError) as exc:
        _raise(exc)


@router.post("/matching/runs/{run_id}/cancel", response_model=RunOut,
             responses={404: {"description": "Прогон не найден (или не ваш)"}})
def cancel_run(
    request: Request, run_id: Annotated[str, RUN_ID],
    ctx: SessionContext = Depends(authenticated_csrf),
) -> RunOut:
    """Отменить прогон: неподтверждённые и ожидающие задачи отменяются, собранное сохраняется."""
    try:
        return _run_out(_service(request).cancel_run(ctx.login, run_id))
    except (MatchingError, GatewayError) as exc:
        _raise(exc)


# --- настройки двухступенчатой оценки (администратор) ---

@router.get("/admin/matching/settings", response_model=MatchSettingsOut)
def get_matching_settings(
    request: Request, _: SessionContext = Depends(require_admin),
) -> MatchSettingsOut:
    """Размер глубокой оценки N (по умолчанию 30, 5..100) и размер пакета скрининга (по
    умолчанию 50, 10..100)."""
    return _settings_out(*_service(request).settings())


@router.put("/admin/matching/settings", response_model=MatchSettingsOut,
            responses={422: {"description": "Значение вне границ"}})
def put_matching_settings(
    body: MatchSettingsIn, request: Request, ctx: SessionContext = Depends(require_admin),
) -> MatchSettingsOut:
    """Изменить настройки (передаются только изменяемые поля). Действуют на новые прогоны."""
    try:
        out = _service(request).update_settings(body.deep_size, body.screen_batch)
    except MatchingError as exc:
        _raise(exc)
    log.info("matching: %s изменил настройки оценки: N=%s, пакет скрининга=%s",
             ctx.login, out[0], out[1])
    return _settings_out(*out)


# --- навыки (FR-027) ---

@router.post("/resume/employees/{employee_key}/skills", response_model=SkillsOut,
             status_code=202, responses={404: {"description": "Сотрудник не найден"}})
def extract_skills(
    request: Request, employee_key: Annotated[str, EMPLOYEE_KEY],
    ctx: SessionContext = Depends(authenticated_csrf),
) -> SkillsOut:
    """Выделить навыки Основного CV, если ещё не выделялись (или прошлая попытка упала).
    Без замены файла уже извлечённые навыки не пересчитываются."""
    if not _cv(request).employee_exists(employee_key):
        raise HTTPException(status_code=404, detail="Сотрудник не найден")
    r = _service(request).schedule_skills(employee_key, ctx.login)
    return SkillsOut(employee_key=r.employee_key, outcome=r.outcome, task_id=r.task_id,
                     message=r.message)


@router.post("/resume/skills/backfill", response_model=SkillsBatchOut, status_code=202)
def backfill_skills(
    request: Request, ctx: SessionContext = Depends(authenticated_csrf),
) -> SkillsBatchOut:
    """Поставить выделение навыков всем, у кого основное CV есть, а навыков нет."""
    results = _service(request).backfill_skills(ctx.login)
    return SkillsBatchOut(
        items=[SkillsOut(employee_key=r.employee_key, outcome=r.outcome, task_id=r.task_id,
                         message=r.message) for r in results],
        scheduled=sum(r.outcome == "scheduled" for r in results))


# --- «Резюме»: фильтры и профиль (FR-032, FR-003) ---

@router.get("/resume/employees", response_model=ResumeList)
def list_resume(
    request: Request,
    q: str | None = Query(None, max_length=200,
                          description="Поиск по ФИО, ключу, имени файла и тексту CV"),
    status: Annotated[list[str] | None, Query(
        max_length=50, description="Статус сотрудника из Jira; параметр можно повторить - "
                                   "выбираются все (ИЛИ); одиночное значение работает как раньше",
    )] = None,
    dept_head: str | None = Query(
        None, max_length=128, description=f"Логин РО; «{NO_DEPT_HEAD}» - сотрудники без РО"),
    include_dismissed: bool = Query(
        True, description="false - скрыть «Уволен» («Показывать уволенных» выключено)"),
    is_external_bench: bool | None = Query(
        None, description="Фильтр «Внешн. бэнч» (FR-044): true - только кандидаты бэнча, "
                          "false - без них; сочетается с остальными фильтрами по И"),
    technology: Annotated[
        list[str] | None, Query(description="Технологии (повторяемый параметр)")] = None,
    match: str = Query("all", pattern="^(all|any)$",
                       description="all - есть все выбранные технологии; any - любая"),
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
    _: SessionContext = Depends(authenticated),
) -> ResumeList:
    """Таблица раздела «Резюме» с фильтрами без LLM. Технологии - из навыков Основного CV.
    Все фильтры по И; ``statuses`` в ответе - счётчики чипов с учётом РО и «Уволенные»
    (без поиска и технологий)."""
    svc = _service(request)
    svc.collect_pending_skills()
    tags = sorted({t.strip().lower() for t in (technology or []) if t.strip()})
    rows, total = svc.list_resume(
        query=(q or "").strip() or None, status=list(_statuses(status)), tags=tags,
        match_all=match == "all", limit=limit, offset=offset,
        dept_head=(dept_head or "").strip() or None, include_dismissed=include_dismissed,
        is_external_bench=is_external_bench)
    counts = svc.resume_status_counts(
        dept_head=(dept_head or "").strip() or None, include_dismissed=include_dismissed)
    statuses = [ResumeStatusCount(status=a, count=b) for a, b in counts]
    return ResumeList(total=total, statuses=statuses,
                      items=[ResumeItem(
        employee_key=r.employee_key, full_name=r.full_name, status=r.status,
        assignable=r.assignable, is_external_bench=r.is_external_bench, roles=list(r.roles),
        description=r.extra_experience, vacation_plan=r.vacation_plan,
        note=r.note, note_author=r.note_author, note_updated_at=r.note_updated_at,
        main_cv_file_id=r.file_id, main_cv_file_name=r.file_name,
        extraction_status=r.extraction_status, skills=list(r.skills),
        skills_status=r.skills_status) for r in rows])


@router.get("/resume/technologies", response_model=list[TechnologyOut])
def list_technologies(
    request: Request, _: SessionContext = Depends(authenticated),
) -> list[TechnologyOut]:
    """Подсказки фильтра «Технология»: теги Основных CV с числом сотрудников."""
    return [TechnologyOut(tag=t, employees=n) for t, n in _service(request).technologies()]


@router.get("/resume/employees/{employee_key}/profile", response_model=ProfileOut,
            responses={404: {"description": "Сотрудник не найден"}})
def employee_profile(
    request: Request, employee_key: Annotated[str, EMPLOYEE_KEY],
    _: SessionContext = Depends(authenticated),
) -> ProfileOut:
    """Профиль из Основного CV (разделы формата BR-007) и карточки Jira. Внешняя LLM не
    вызывается (FR-003)."""
    svc = _service(request)
    card = svc.employee(employee_key)
    if card is None:
        raise HTTPException(status_code=404, detail="Сотрудник не найден")
    cv_repo = _cv(request)
    files = [f for f in cv_repo.list_files(employee_key) if not f.is_archived]
    order = {"main_cv": 0, "extra_cv": 1, "client_template_cv": 2}
    links = [FileLink(id=f.id, kind=f.kind, file_name=f.file_name)
             for f in sorted(files, key=lambda f: order.get(f.kind, 9)) if f.kind in order]
    main = next((f for f in files if f.kind == "main_cv"), None)
    text = skills = state = None
    if main is not None:
        got = cv_repo.get_text(main.id)
        text = got[1] if got and main.extraction_status == "ok" else None
        skills, state = svc.skills_of(main.id)
    return ProfileOut(
        employee_key=card.employee_key, full_name=card.full_name, status=card.status,
        assignable=card.assignable, description=card.extra_experience,
        vacation_plan=card.vacation_plan, note=card.note, note_author=card.note_author,
        note_updated_at=card.note_updated_at,
        main_cv=FileLink(id=main.id, kind=main.kind, file_name=main.file_name) if main else None,
        files=links, skills=list(skills or ()), skills_status=state,
        sections=parse_sections(text), experience_years=guess_years(text),
        synced_at=card.synced_at)

