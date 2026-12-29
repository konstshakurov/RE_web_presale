"""Экспорт архива сотрудников в ZIP (BF-15, FR-052/FR-053/FR-054; ADR-013).

Job в памяти api: POST создаёт задачу генерации во временном каталоге, прогресс -
доля обработанных сотрудников, download отдаёт готовый файл и завершает job.
Одновременно не более одного активного экспорта; TTL завершённых заданий - 30 минут.
Файлы хранятся в cv_db (ADR-009), схема не меняется; выгружаются только не удалённые
файлы (удаление - физическое, FR-040). Уведомлений нет: модалка ждёт результат (UX
[BF-15] Pre.UX-28, решение владельца - «синхронно с индикатором»).
"""
from __future__ import annotations

import logging
import shutil
import tempfile
import threading
import time
import uuid
import zipfile
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from .repo import CvRepo

log = logging.getLogger(__name__)

#: Статус увольнения - DISMISSED_STATUS (repo.py); корневые папки разделов - FR-053 (дословно)
SECTION_DIRS = {"employees": "Сотрудники", "dismissed": "Уволенные", "bench": "Внешний бэнч"}

NOTE_FILE = "Заметки.txt"  # FR-054: plain text, UTF-8 (AS-008)
ARCHIVE_DIR = "Архив"  # архивные версии основного CV (FR-053, ADR-009)
NAME_MAX = 80  # длина сегмента имени (AS-006)
#: Недопустимые для Windows символы в именах папок/файлов (AS-006)
BAD_CHARS = '<>:"/\\|?*'
#: TTL завершённого job: файл ждёт скачивания, потом удаляется
FINISHED_TTL_SEC = 30 * 60

ZIP_PREFIX = "архив_сотрудников_"


class ExportConflict(RuntimeError):
    """Второй экспорт при активном (409) либо download до завершения сборки."""


class ExportNotFound(RuntimeError):
    """Job не найдена или устарела (404)."""


def sanitize(name: str, *, maxlen: int = NAME_MAX) -> str:
    """Имя папки/файла, безопасное для Windows (AS-006): плохие символы -> ``_``,
    обрезка точек/пробелов по краям и по длине; пустое имя -> ``_``."""
    for ch in BAD_CHARS:
        name = name.replace(ch, "_")
    name = name.strip().rstrip(".")
    return name[:maxlen].rstrip(" .") or "_"


def unique_name(name: str, used: set[str]) -> str:
    """Свободное имя в одной папке; коллизия - суффикс `` (2)``, `` (3)``… (FR-053 AC 5)."""
    if name not in used:
        used.add(name)
        return name
    stem, dot, ext = name.rpartition(".")
    prefix, suffix = (stem, f".{ext}") if dot else (name, "")
    n = 2
    while True:
        cand = sanitize(f"{prefix} ({n}){suffix}")
        if cand not in used:
            used.add(cand)
            return cand
        n += 1


@dataclass
class _Job:
    job_id: str
    sections: frozenset[str]
    total: int = 0
    processed: int = 0
    done: bool = False
    error: str | None = None
    zip_path: Path | None = None
    workdir: Path | None = None
    finished_at: float | None = None


GENERIC_ERROR = "Не удалось собрать архив: внутренняя ошибка сборки. Попробуйте ещё раз."


class ExportManager:
    """Реестр заданий экспорта; сборка выполняется в фоновом потоке (ADR-013)."""

    def __init__(self, repo: CvRepo) -> None:
        self._repo = repo
        self._jobs: dict[str, _Job] = {}
        self._active: str | None = None
        self._lock = threading.Lock()

    # --- API для роутера ---

    def start(self, sections: frozenset[str]) -> str:
        """Создать задание и запустить сборку; ExportConflict - второй активный экспорт."""
        with self._lock:
            self._purge_stale()
            if self._active is not None:
                raise ExportConflict()
            job = _Job(job_id=uuid.uuid4().hex, sections=sections)
            self._jobs[job.job_id] = job
            self._active = job.job_id
        threading.Thread(target=self._run, args=(job,), daemon=True).start()
        return job.job_id

    def progress(self, job_id: str) -> _Job:
        job = self._jobs.get(job_id)
        if job is None:
            raise ExportNotFound()
        return job

    def take_zip(self, job_id: str) -> _Job:
        """Готовое задание; каталог удаляет роутер фоновой задачей после отдачи файла."""
        with self._lock:
            self._purge_stale()
        job = self._jobs.get(job_id)
        if job is None or job.zip_path is None or not job.zip_path.exists():
            raise ExportNotFound()
        if job.error is not None:
            raise ExportNotFound()
        if not job.done:
            raise ExportConflict()
        with self._lock:
            self._jobs.pop(job_id, None)
            if self._active == job_id:
                self._active = None
        return job

    # --- сборка ---

    def _run(self, job: _Job) -> None:
        try:
            employees = self._repo.export_employees(job.sections)
            job.total = len(employees)
            workdir = Path(tempfile.mkdtemp(prefix="re_export_"))
            job.workdir = workdir
            zip_name = sanitize(f"{ZIP_PREFIX}{datetime.now():%Y-%m-%d}.zip")
            zip_path = workdir / zip_name
            with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
                used_dirs: dict[str, set[str]] = {s: set() for s in SECTION_DIRS.values()}
                for emp in employees:
                    self._add_employee(zf, emp, used_dirs)
                    job.processed += 1
            job.zip_path = zip_path
            log.info("backup export: собран архив (%s сотрудников)", job.total)
        except Exception:  # noqa: BLE001 - пользователь видит общий текст, детали в логе
            log.exception("backup export failed")
            job.error = GENERIC_ERROR
            self._cleanup(job)
        finally:
            job.done = True
            job.finished_at = time.monotonic()
            with self._lock:
                if self._active == job.job_id:
                    self._active = None

    def _add_employee(self, zf: zipfile.ZipFile, emp, used_dirs: dict[str, set[str]]) -> None:
        """«<Раздел>/<ФИО>»: файлы CV и материалы, подпапка «Архив», Заметки.txt (FR-053/FR-054).
        Папка сотрудника создаётся ЯВНО (dir-entry): сотрудник без файлов/заметок не теряется."""
        section_dir = SECTION_DIRS[emp.section]
        folder = unique_name(sanitize(emp.full_name), used_dirs[section_dir])
        prefix = f"{section_dir}/{folder}/"
        zf.writestr(prefix, b"")
        used: dict[str, set[str]] = {"": set(), f"{ARCHIVE_DIR}/": set()}
        for f in self._repo.list_files(emp.jira_key, include_archived=True):
            _, content = self._repo.get_content(f.id)
            subdir = f"{ARCHIVE_DIR}/" if f.is_archived else ""
            name = unique_name(sanitize(f.file_name), used[subdir])
            zf.writestr(f"{prefix}{subdir}{name}", content)
        if emp.note:
            zf.writestr(f"{prefix}{NOTE_FILE}", emp.note)

    def _cleanup(self, job: _Job) -> None:
        if job.workdir is not None:
            shutil.rmtree(job.workdir, ignore_errors=True)
        job.zip_path = None

    def _purge_stale(self) -> None:
        """Завершённые задания старше TTL и их каталоги (при новом экспорте и download)."""
        now = time.monotonic()
        for job_id in list(self._jobs):
            job = self._jobs[job_id]
            if job.done and job.finished_at is not None and now - job.finished_at > FINISHED_TTL_SEC:
                self._jobs.pop(job_id, None)
                if job.workdir is not None:
                    shutil.rmtree(job.workdir, ignore_errors=True)
