"""API кандидатов внешнего бэнча и ролей (BF-13: FR-042..FR-046, UC-007, DD-002, ADR-012).

Кандидат - строка общей таблицы cv.employee с признаком is_external_bench (источник истины);
status = «Внешн. бэнч» - константа отображения, ключ - синтетический bench-<uuid4>, синхронизация
Jira (FR-028) bench-строки не трогает. Файл CV идёт через общий конвейер загрузки (FR-022/FR-027):
извлечение текста при загрузке, замена Основного CV - по FR-039 (с архивом 3 версий).

Права (FR-021/FR-042): добавление и удаление кандидата - Админ; просмотр ролей и их
редактирование - все допущенные. Редактирование bench-кандидата (Имя, РО, Основное CV) -
только Админ (CR-027, FR-042 v1.3); роли - все допущенные.
"""
from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Path, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from ..auth.deps import SessionContext, authenticated, authenticated_csrf, require_admin
from .extract import ExtractError, extract_text
from .formats import KIND_TITLES, MIME, clean_file_name, extension, signature_ok
from .limits import CvLimits
from .repo import NOT_BENCH, NOT_FOUND, OK, CvRepo, EmployeeView
from .router import _schedule_skills

log = logging.getLogger(__name__)

router = APIRouter(
    prefix="/cv", tags=["cv"],
    responses={401: {"description": "Требуется вход"}, 403: {"description": "CSRF или права"}},
)

EMPLOYEE_NOT_FOUND = "Сотрудник не найден"
#: Ключ карточки: Jira или синтетический bench-<uuid4> (ADR-012, формат - CHECK cv.employee)
EMPLOYEE_KEY = Path(
    pattern=r"^[A-Z][A-Z0-9_]*-[0-9]+$|^bench-[0-9a-f-]{36}$",
    description="Ключ карточки сотрудника (Jira) или кандидата бэнча (bench-<uuid>)")
_NAME_MAX = 200  # допущение: длина Имени кандидата в требовании не задана; full_name - text


class RoleOut(BaseModel):
    id: int
    name: str
    is_active: bool = Field(description="false - устаревшая роль, в мультивыбор не попадает")


class FileBrief(BaseModel):
    id: int
    file_name: str
    extraction_status: str
    extraction_message: str | None = None


class BenchEmployeeOut(BaseModel):
    employee_key: str
    full_name: str
    status: str = Field(description="У кандидата всегда «Внешн. бэнч» (константа, ADR-012)")
    is_external_bench: bool
    assignable: bool = Field(description="У кандидата всегда false (FR-008 вне скоупа)")
    dept_head_login: str | None = Field(description="null - «Без РО» (FR-002)")
    dept_head_display_name: str | None = None
    roles: list[str] = Field(description="Названия ролей (FR-043); без ролей список пуст")
    main_cv: FileBrief | None = None
    replaced_file_id: int | None = Field(
        None, description="При замене: прежнее Основное CV, ушедшее в архив (FR-039)")


def _repo(request: Request) -> CvRepo:
    repo: CvRepo | None = getattr(request.app.state, "cv", None)
    if repo is None:
        raise HTTPException(status_code=503, detail="Хранилище CV не настроено (CV_DB_URL)")
    return repo


def _limits(request: Request) -> CvLimits:
    return request.app.state.cv_limits


def _extract_message(ext: str, status: str) -> str | None:
    if status != "error":
        return None
    if ext not in ("doc", "docx"):
        return f"Извлечение текста для формата .{ext or '?'} не поддерживается"
    return "Не удалось извлечь текст из файла (файл повреждён, защищён паролем или без текста)"


def _out(view: EmployeeView, main_cv: FileBrief | None,
         replaced_file_id: int | None) -> BenchEmployeeOut:
    return BenchEmployeeOut(
        employee_key=view.jira_key, full_name=view.full_name, status=view.status,
        is_external_bench=view.is_external_bench, assignable=view.assignable,
        dept_head_login=view.dept_head_login, dept_head_display_name=view.dept_head_display_name,
        roles=list(view.roles), main_cv=main_cv, replaced_file_id=replaced_file_id)


def _check_file(name: str, content: bytes) -> tuple[str, str]:
    """Формат и лимит FR-022. Возврат: (чистое имя, расширение); иначе - отказ (415/413/422)."""
    clean = clean_file_name(name)
    ext = extension(clean)
    if not clean or ext not in ("doc", "docx"):
        raise HTTPException(
            status_code=415,
            detail=f"Формат файла .{ext or '?'} не поддерживается для типа «{KIND_TITLES['main_cv']}»."
                   " Допустимо: .doc, .docx")
    if not content:
        raise HTTPException(status_code=422, detail="Файл пустой")
    return clean, ext


def _prepare_file(request: Request, name: str, content: bytes) -> tuple[str, str, bytes, str | None, str]:
    """Общий конвейер (FR-022/FR-027): подпись, лимит, извлечение текста. Ошибки извлечения
    загрузку не отменяют (статус error), как в POST /cv/employees/{key}/files."""
    clean, ext = _check_file(name, content)
    limit = _limits(request).max_bytes()
    if len(content) > limit:
        raise HTTPException(
            status_code=413, detail=f"Файл больше лимита {limit // (1024 * 1024)} МБ")
    if not signature_ok(ext, content[:1024]):
        raise HTTPException(status_code=415, detail="Содержимое файла не соответствует его расширению")
    text: str | None
    status: str
    try:
        text, status = extract_text(clean, content), "ok"
    except ExtractError:
        text, status = None, "error"
    return clean, MIME[ext], content, text, status


def _roles_or_422(repo: CvRepo, names: list[str]) -> list[int]:
    ids, missing = repo.resolve_roles(names)
    if missing:
        raise HTTPException(
            status_code=422, detail=f"Роль не найдена в справочнике: {', '.join(missing)}")
    return ids


def _dept_head_or_422(repo: CvRepo, login: str | None) -> tuple[str | None, str | None, bool]:
    """РО из актуального списка (FR-002); не указан или «Без РО» - NULL («Без РО»)."""
    if not login or not login.strip():
        return None, None, False
    got = repo.dept_head_display(login.strip())
    if got is None:
        raise HTTPException(status_code=422, detail="Руководитель отдела не найден в списке РО")
    return got[0], got[1], True


@router.get("/roles", response_model=list[RoleOut])
def list_roles(request: Request, _: SessionContext = Depends(authenticated)) -> list[RoleOut]:
    """Справочник ролей для мультивыбора и отображения (FR-043): только активные."""
    return [RoleOut(id=r.id, name=r.name, is_active=r.is_active)
            for r in _repo(request).list_roles()]


@router.post(
    "/employees/bench", response_model=BenchEmployeeOut, status_code=201,
    responses={
        403: {"description": "Добавление кандидата - только Админ (FR-042)"},
        413: {"description": "Файл больше лимита"},
        415: {"description": "Недопустимый формат файла"},
        422: {"description": "Пустое имя, роль или РО не из справочника, пустой файл"},
    },
)
async def create_bench(
    request: Request,
    name: Annotated[str, Form(min_length=1, max_length=_NAME_MAX,
                              description="Имя кандидата (обязательное, FR-042)")],
    ctx: SessionContext = Depends(require_admin),
    dept_head_login: Annotated[str | None, Form(max_length=128,
                                                description="Логин РО из списка; не указан - «Без РО»")] = None,
    roles: Annotated[list[str] | None, Form(
        description="Названия ролей из GET /cv/roles (мультивыбор)")] = None,
    file: Annotated[bytes | None, File(description="Файл CV doc/docx (необязательный)")] = None,
    file_name: Annotated[str | None, Form(max_length=1024, description="Имя файла")] = None,
) -> BenchEmployeeOut:
    """Добавить кандидата внешнего бэнча (FR-042, UC-007). Файл отклоняется ДО создания
    кандидата (AC-5): недопустимый формат или сверх лимита - кандидат не создаётся."""
    repo = _repo(request)
    full_name = name.strip()
    if not full_name:
        raise HTTPException(status_code=422, detail="Имя обязательно")
    if len(full_name) > _NAME_MAX:
        raise HTTPException(status_code=422, detail=f"Имя длиннее {_NAME_MAX} знаков")
    role_ids = _roles_or_422(repo, roles or [])
    dh = _dept_head_or_422(repo, dept_head_login)

    prepared = None
    if file is not None:
        if not file_name:
            raise HTTPException(status_code=422, detail="Не указано имя файла")
        prepared = await run_in_threadpool(_prepare_file, request, file_name, file)
    key, file_id = await run_in_threadpool(
        repo.create_bench, full_name=full_name, dept_head_login=dh[0],
        dept_head_display_name=dh[1], role_ids=role_ids, uploaded_by=ctx.login, file=prepared)
    log.info("cv: %s добавил кандидата %s%s", ctx.login, key,
             f" (CV id={file_id})" if file_id else "")
    if file_id is not None:
        _schedule_skills(request, key, ctx.login)
    return await run_in_threadpool(_await_view, repo, key)


def _await_view(repo: CvRepo, key: str, replaced_file_id: int | None = None) -> BenchEmployeeOut:
    view = repo.get_employee_view(key)
    if view is None:  # создан и удалён параллельно
        raise HTTPException(status_code=404, detail=EMPLOYEE_NOT_FOUND)
    main = repo.current_main(key)
    brief = None
    if main is not None:
        brief = FileBrief(id=main.id, file_name=main.file_name,
                          extraction_status=main.extraction_status,
                          extraction_message=_extract_message(extension(main.file_name),
                                                              main.extraction_status))
    return _out(view, brief, replaced_file_id)


@router.put(
    "/employees/{employee_key}", response_model=BenchEmployeeOut,
    responses={
        403: {"description": "CSRF; Имя/РО/Основное CV bench-кандидата меняет только Админ (FR-042 v1.3)"},
        404: {"description": EMPLOYEE_NOT_FOUND},
        413: {"description": "Файл больше лимита"},
        415: {"description": "Недопустимый формат файла"},
        422: {"description": "Имя/РО не-bench, роль или РО не из справочника, пустое имя"},
    },
)
async def update_employee(
    request: Request, employee_key: Annotated[str, EMPLOYEE_KEY],
    ctx: SessionContext = Depends(authenticated_csrf),
    name: Annotated[str | None, Form(max_length=_NAME_MAX, description="Имя; только bench")] = None,
    dept_head_login: Annotated[str | None, Form(max_length=128,
                                                description="Логин РО; только bench")] = None,
    roles: Annotated[list[str] | None, Form(
        description="Замена набора ролей (все допущенные); не передано - не менять; "
                    "пустой список - убрать все")] = None,
    file: Annotated[bytes | None, File(description="Файл CV doc/docx; только bench")] = None,
    file_name: Annotated[str | None, Form(max_length=1024, description="Имя файла")] = None,
) -> BenchEmployeeOut:
    """Редактировать карточку (FR-046). У bench - Имя, РО, роли, «Добавить основное CV»
    (замена по FR-039, с архивом); у сотрудников из Jira - только роли (Имя/РО read-only).
    Имя, РО и Основное CV bench-кандидата меняет только Админ (CR-027, FR-042 v1.3): не-Админ
    с любым из этих полей получает отказ всего запроса (403); роли - все допущенные.
    Поля заменяются только переданные: без ролей список ролей не меняется (roles=[] - убрать все)."""
    repo = _repo(request)
    view = await run_in_threadpool(repo.get_employee_view, employee_key)
    if view is None:
        raise HTTPException(status_code=404, detail=EMPLOYEE_NOT_FOUND)

    bench_touch = name is not None or dept_head_login is not None or file is not None
    if bench_touch and not view.is_external_bench:
        raise HTTPException(
            status_code=422,
            detail="Имя, РО и Основное CV редактируются только у кандидата внешнего бэнча")
    if bench_touch and ctx.role != "admin":  # CR-027: не-Админ - отклоняется весь запрос
        raise HTTPException(
            status_code=403,
            detail="Имя, РО и Основное CV кандидата редактирует только Админ (FR-042)")
    if roles is not None:  # валидация ролей до записи: замена файла не должна остаться одна
        _roles_or_422(repo, roles)
    new_name = new_dh = None
    if name is not None:
        new_name = name.strip()
        if not new_name:
            raise HTTPException(status_code=422, detail="Имя не может быть пустым")
        if len(new_name) > _NAME_MAX:
            raise HTTPException(status_code=422, detail=f"Имя длиннее {_NAME_MAX} знаков")
    if dept_head_login is not None:
        new_dh = _dept_head_or_422(repo, dept_head_login)
    role_ids = None if roles is None else _roles_or_422(repo, roles)

    replaced = None
    if file is not None:
        if not file_name:
            raise HTTPException(status_code=422, detail="Не указано имя файла")
        prepared = await run_in_threadpool(_prepare_file, request, file_name, file)
        previous = await run_in_threadpool(repo.current_main, employee_key)
        file_id = await run_in_threadpool(
            repo.add_file, employee_key=employee_key, kind="main_cv", file_name=prepared[0],
            mime_type=prepared[1], content=prepared[2], uploaded_by=ctx.login,
            extracted_text=prepared[3], extraction_status=prepared[4])
        replaced = previous.id if previous else None
        log.info("cv: %s заменил основное CV кандидата %s (id=%s)", ctx.login, employee_key,
                 file_id)
        _schedule_skills(request, employee_key, ctx.login)
    result = await run_in_threadpool(
        repo.update_employee, employee_key, name=new_name, dept_head=new_dh, role_ids=role_ids)
    if result == NOT_FOUND:
        raise HTTPException(status_code=404, detail=EMPLOYEE_NOT_FOUND)
    if result == NOT_BENCH:
        raise HTTPException(
            status_code=422, detail="Имя и РО сотрудника из Jira не редактируются (FR-046)")
    if role_ids is not None:
        log.info("cv: %s изменил роли %s: %s", ctx.login, employee_key, len(role_ids))
    return await run_in_threadpool(_await_view, repo, employee_key, replaced)


@router.delete(
    "/employees/{employee_key}", status_code=204,
    responses={403: {"description": "Удаление кандидата - только Админ (FR-045)"},
               404: {"description": EMPLOYEE_NOT_FOUND},
               409: {"description": "Удаление доступно только кандидату внешнего бэнча"}},
)
def delete_employee(
    request: Request, employee_key: Annotated[str, EMPLOYEE_KEY],
    ctx: SessionContext = Depends(require_admin),
) -> None:
    """Удалить кандидата (FR-045): физически, в одной транзакции - файлы, роли, оценки и
    строка cv.employee. Сотрудники из Jira удалению не подлежат. Сохранённые результаты
    сопоставления скрываются при чтении (FR-047), кэши не пересчитываются."""
    repo = _repo(request)
    result = repo.delete_bench(employee_key)
    if result == NOT_FOUND:
        raise HTTPException(status_code=404, detail=EMPLOYEE_NOT_FOUND)
    if result == NOT_BENCH:
        raise HTTPException(
            status_code=409, detail="Удаление доступно только кандидату внешнего бэнча")
    if result != OK:
        raise HTTPException(status_code=409, detail="Не удалось удалить кандидата")
    log.info("cv: %s удалил кандидата %s", ctx.login, employee_key)
