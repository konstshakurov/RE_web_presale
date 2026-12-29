"""API экспорта архива сотрудников и статуса бэкапов (BF-15, FR-051/FR-052/FR-055; ADR-013).

Все эндпоинты - только admin (require_admin, 403 остальным, FR-051). POST и download -
синхронная модель UX [BF-15] Pre.UX-28: модалка ждёт, прогресс опрашивается фронтендом.
Статус бэкапов - чтение backup_status.json с общего тома (пишут инфраструктурные скрипты,
Pre.DevOps-3); файла нет или он не читается - состояние «нет данных», не ошибка (FR-055 AC 4).
"""
from __future__ import annotations

import json
import logging
import shutil
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

from ..auth.deps import SessionContext, require_admin
from .backup_export import ExportConflict, ExportManager, ExportNotFound

log = logging.getLogger(__name__)

router = APIRouter(
    prefix="/cv/backup", tags=["cv"],
    responses={
        401: {"description": "Требуется вход"},
        403: {"description": "Только администраторы (FR-051)"},
    },
)

NO_STORE_MSG = "Хранилище CV не настроено (CV_DB_URL)"
JOB_NOT_FOUND = "Экспорт не найден или устарел"
BUSY_MSG = "Идёт другой экспорт архива. Дождитесь его завершения."
NOT_READY_MSG = "Экспорт ещё не завершён"


class ExportRequest(BaseModel):
    sections: set[Literal["employees", "dismissed", "bench"]] = Field(
        min_length=1,
        description="Разделы архива (FR-052): employees=Сотрудники, "
                    "dismissed=Уволенные, bench=Внешний бэнч",
    )


class ExportJobOut(BaseModel):
    job_id: str


class ExportProgressOut(BaseModel):
    job_id: str
    done: bool
    processed: int = Field(description="Обработано сотрудников (честный % = processed/total)")
    total: int
    error: str | None = Field(None, description="Причина ошибки сборки; файл не создан")


class BackupStatusRow(BaseModel):
    date: str = Field(description="Дата прогона (ДД.ММ.ГГГГ)")
    time: str = Field(description="Время дампа (ЧЧ:ММ)")
    size_bytes: int = Field(description="Суммарный размер дампов прогона")
    status: Literal["ok", "error"]


class BackupStatusOut(BaseModel):
    """Таблица лога бэкапов (FR-055): 2 строки. None - «нет данных» (UI показывает заглушку)."""

    daily: BackupStatusRow | None
    monthly: BackupStatusRow | None


def _manager(request: Request) -> ExportManager:
    manager: ExportManager | None = getattr(request.app.state, "backup_export", None)
    if manager is None:
        raise HTTPException(status_code=503, detail=NO_STORE_MSG)
    return manager


@router.post("/export", response_model=ExportJobOut,
             responses={409: {"description": BUSY_MSG}, 422: {}})
def start_export(
    body: ExportRequest, request: Request, ctx: SessionContext = Depends(require_admin),
) -> ExportJobOut:
    """Создать задание экспорта (FR-052): сборка идёт в фоне, прогресс - GET progress."""
    manager = _manager(request)
    try:
        job_id = manager.start(frozenset(body.sections))
    except ExportConflict:
        raise HTTPException(status_code=409, detail=BUSY_MSG) from None
    log.info("backup export: %s запустил экспорт %s", ctx.login, sorted(body.sections))
    return ExportJobOut(job_id=job_id)


@router.get("/export/{job_id}/progress", response_model=ExportProgressOut,
            responses={404: {"description": JOB_NOT_FOUND}})
def export_progress(job_id: str, request: Request, _: SessionContext = Depends(require_admin),
) -> ExportProgressOut:
    try:
        job = _manager(request).progress(job_id)
    except ExportNotFound:
        raise HTTPException(status_code=404, detail=JOB_NOT_FOUND) from None
    return ExportProgressOut(
        job_id=job.job_id, done=job.done, processed=job.processed,
        total=job.total, error=job.error,
    )


@router.get("/export/{job_id}/download",
            responses={
                404: {"description": JOB_NOT_FOUND},
                409: {"description": NOT_READY_MSG},
            })
def download_export(job_id: str, request: Request, _: SessionContext = Depends(require_admin),
) -> FileResponse:
    """Готовый ZIP (имя с UTF-8); каталог с файлом удаляется фоновой задачей после отдачи."""
    manager = _manager(request)
    try:
        job = manager.take_zip(job_id)
    except ExportConflict:
        raise HTTPException(status_code=409, detail=NOT_READY_MSG) from None
    except ExportNotFound:
        raise HTTPException(status_code=404, detail=JOB_NOT_FOUND) from None
    cleanup = (BackgroundTask(shutil.rmtree, job.workdir, True)
               if job.workdir is not None else None)
    return FileResponse(job.zip_path, media_type="application/zip",
                        filename=job.zip_path.name, background=cleanup)


def _row(raw: dict) -> BackupStatusRow:
    return BackupStatusRow(
        date=str(raw.get("date", "")), time=str(raw.get("time", "")),
        size_bytes=int(raw.get("size_bytes", 0)), status=raw.get("status", "error"),
    )


@router.get("/status", response_model=BackupStatusOut)
def backup_status(request: Request, _: SessionContext = Depends(require_admin)) -> BackupStatusOut:
    """Данные таблицы лога (FR-055) из backup_status.json; файла нет/битый - «нет данных»."""
    path: str = request.app.state.backup_status_file
    try:
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)
        return BackupStatusOut(
            daily=_row(raw["daily"]) if raw.get("daily") else None,
            monthly=_row(raw["monthly"]) if raw.get("monthly") else None,
        )
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        # Нет файла, не JSON, не та структура, битые значения - «нет данных» (FR-055 AC 4)
        return BackupStatusOut(daily=None, monthly=None)
