"""Экспорт архива сотрудников (BF-15, FR-052/FR-053/FR-054/FR-055; ADR-013).

БД не нужна: репозиторий подменён памятью (повторяет поведение SQL-правил разделов).
Права, структуру ZIP, экранирование имён и «нет данных» статуса проверяет API.
"""
from __future__ import annotations

import base64
import io
import json
import threading
import time
import zipfile
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.sessions import csrf_token, hash_session_id, new_session_id
from app.config import Secret, Settings
from app.cv.backup_export import GENERIC_ERROR, ExportManager, sanitize, unique_name
from app.cv.backup_router import router as backup_router
from app.cv.repo import FileRow

from ._cv_fakes import KEY

T0 = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
ENC_KEY_BYTES = base64.b64decode(KEY)


@dataclass(frozen=True)
class Emp:
    jira_key: str
    full_name: str
    note: str | None
    section: str  # employees | dismissed | bench (правило разделов держит SQL - ADR-013)


class FakeExportRepo:
    """Память вместо cv_db: сотрудники по разделам, файлы с содержимым."""

    def __init__(self) -> None:
        self.seq = 0
        self.employees: list[Emp] = []
        self._keys: dict[int, str] = {}
        self._files: dict[int, tuple[FileRow, bytes]] = {}
        self.gate: threading.Event | None = None  # блокирует сборку (тест 409)

    def add_emp(self, key: str, name: str, note: str | None, section: str) -> None:
        self.employees.append(Emp(key, name, note, section))

    def add_file(self, key: str, kind: str, name: str,
                 content: bytes = b"x", archived: bool = False) -> None:
        self.seq += 1
        self._keys[self.seq] = key
        self._files[self.seq] = (
            FileRow(self.seq, key, kind, None, name, "application/octet-stream",
                    len(content), archived, T0 if archived else None, "none", "anna", T0),
            content,
        )

    def export_employees(self, sections):
        if self.gate is not None:
            self.gate.wait(timeout=5)
        return [e for e in self.employees if e.section in sections]

    def list_files(self, employee_key, *, include_archived=False):
        rows = [row for row, _ in self._files.values()
                if row.employee_key == employee_key
                and (include_archived or not row.is_archived)]
        return sorted(rows, key=lambda f: f.id)

    def get_content(self, file_id):
        row, content = self._files[file_id]
        return (row, content)


def make_app(repo: FakeExportRepo, role: str = "admin", status_file: str | None = None):
    """TestClient с роутером /cv/backup; роль подменяется для проверки 403 (FR-051)."""
    app = FastAPI()
    app.include_router(backup_router)
    auth = _AuthRepo(role)
    app.state.repo = auth
    app.state.settings = Settings(app_db_url=Secret("postgresql://x"), enc_key=Secret(KEY))
    app.state.backup_export = ExportManager(repo)
    app.state.backup_status_file = status_file or "нет-такого-файла.json"
    sid = new_session_id()
    auth.sessions[hash_session_id(sid)] = "anna"
    client = TestClient(app)
    client.cookies.set("re_session", sid)
    headers = {"X-CSRF-Token": csrf_token(ENC_KEY_BYTES, sid)}
    return client, headers, app


class _AuthRepo:
    def __init__(self, role: str) -> None:
        self.sessions: dict[bytes, str] = {}
        self.role = role

    def get_user(self, login):
        from app.app_repo.repo import AppUser
        return AppUser(login, self.role, True)

    def get_active_session(self, h):
        return (self.sessions[h], T0) if h in self.sessions else None

    def touch_session(self, h): ...

    def revoke_session(self, h): ...


def _build_repo() -> FakeExportRepo:
    repo = FakeExportRepo()
    # Разделы, как их отбирает SQL (ADR-013): section - вычисленный раздел сотрудника
    repo.add_emp("EMPT-1", "Иванов Иван Иванович", "Комментарий о сотруднике", "employees")
    repo.add_emp("EMPT-2", "Петров: Пётр/И.<?>", None, "employees")
    repo.add_emp("EMPT-3", "Сидорова Анна", "Уволена 01.09", "dismissed")
    repo.add_emp("bench-1", "Кандидат Внешний", None, "bench")
    repo.add_emp("EMPT-4", "Дублёр Один", None, "employees")
    repo.add_emp("EMPT-5", "Дублёр Один", "вторая карточка", "employees")
    repo.add_file("EMPT-1", "main_cv", "Иванов ИИ CV.docx", b"MAIN")
    repo.add_file("EMPT-1", "main_cv", "Иванов ИИ CV старый.docx", b"OLD", archived=True)
    repo.add_file("EMPT-1", "extra_cv", "Иванов ИИ доп CV.docx", b"EXTRA")
    repo.add_file("EMPT-1", "materials", "отчёт_проект.pdf", b"PDF")
    repo.add_file("EMPT-2", "main_cv", "Петров CV.docx", b"P2")
    repo.add_file("EMPT-3", "main_cv", "Сидорова CV.docx", b"P3")
    repo.add_file("bench-1", "main_cv", "Кандидат CV.docx", b"P4")
    repo.add_file("EMPT-4", "main_cv", "Дублёр CV.docx", b"P5")
    repo.add_file("EMPT-5", "main_cv", "Дублёр CV.docx", b"P6")
    return repo


def _wait_done(client: TestClient, job_id: str, timeout: float = 5.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        body = client.get(f"/cv/backup/export/{job_id}/progress").json()
        if body.get("done"):
            return body
        time.sleep(0.05)
    raise AssertionError("экспорт не завершился за отведённое время")


def test_export_full_structure_and_content():
    repo = _build_repo()
    client, headers, _ = make_app(repo)
    r = client.post("/cv/backup/export", json={"sections": ["employees", "dismissed", "bench"]},
                    headers=headers)
    assert r.status_code == 200, r.text
    job_id = r.json()["job_id"]
    progress = _wait_done(client, job_id)
    assert progress["error"] is None
    assert progress["total"] == 6 and progress["processed"] == 6
    dl = client.get(f"/cv/backup/export/{job_id}/download")
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "application/zip"
    zf = zipfile.ZipFile(io.BytesIO(dl.content))
    names = set(zf.namelist())
    # структура разделов и файлов (FR-053): основной CV, доп. CV, материалы, «Архив»
    assert "Сотрудники/Иванов Иван Иванович/Иванов ИИ CV.docx" in names
    assert "Сотрудники/Иванов Иван Иванович/Иванов ИИ доп CV.docx" in names
    assert "Сотрудники/Иванов Иван Иванович/отчёт_проект.pdf" in names
    assert "Сотрудники/Иванов Иван Иванович/Архив/Иванов ИИ CV старый.docx" in names
    # содержимое файлов не искажено
    assert zf.read("Сотрудники/Иванов Иван Иванович/Иванов ИИ CV.docx") == b"MAIN"
    assert zf.read("Сотрудники/Иванов Иван Иванович/Архив/Иванов ИИ CV старый.docx") == b"OLD"
    # заметка (FR-054): есть у Иванова, нет у Петрова
    note_path = "Сотрудники/Иванов Иван Иванович/Заметки.txt"
    assert note_path in names
    assert zf.read(note_path) == "Комментарий о сотруднике".encode()
    assert not any(n.startswith("Сотрудники/Петров") and n.endswith("Заметки.txt") for n in names)
    # уволенные и бэнч - в своих разделах, в «Сотрудниках» их нет
    assert "Уволенные/Сидорова Анна/Сидорова CV.docx" in names
    assert "Внешний бэнч/Кандидат Внешний/Кандидат CV.docx" in names
    assert not any(n.startswith("Сотрудники/Сидорова") for n in names)
    # имя файла - архив_сотрудников_ГГГГ-ММ-ДД.zip (RFC 5987 в content-disposition)
    disposition = dl.headers["content-disposition"]
    assert "filename*=utf-8''" in disposition.lower()
    # повторный download - job завершён и удалён
    assert client.get(f"/cv/backup/export/{job_id}/download").status_code == 404


def test_export_sanitizes_and_resolves_collisions():
    repo = _build_repo()
    client, headers, _ = make_app(repo)
    r = client.post("/cv/backup/export", json={"sections": ["employees", "dismissed", "bench"]},
                    headers=headers)
    job_id = r.json()["job_id"]
    _wait_done(client, job_id)
    dl = client.get(f"/cv/backup/export/{job_id}/download")
    zf = zipfile.ZipFile(io.BytesIO(dl.content))
    names = set(zf.namelist())
    # недопустимые символы ФИО экранированы (AS-006)
    assert any(n.startswith("Сотрудники/Петров_ Пётр_И.___/Петров CV.docx") for n in names), names
    # коллизия ФИО разрешена суффиксом (FR-053 AC 5), заметка второй карточки на месте
    assert "Сотрудники/Дублёр Один/Дублёр CV.docx" in names
    assert "Сотрудники/Дублёр Один (2)/Дублёр CV.docx" in names
    assert zf.read("Сотрудники/Дублёр Один (2)/Заметки.txt") == "вторая карточка".encode()


def test_progress_then_download_unknown_job_404():
    client, _, _ = make_app(_build_repo())
    assert client.get("/cv/backup/export/unknown/progress").status_code == 404
    assert client.get("/cv/backup/export/unknown/download").status_code == 404


def test_export_validation_empty_and_unknown_sections():
    client, headers, _ = make_app(_build_repo())
    assert client.post("/cv/backup/export", json={"sections": []},
                       headers=headers).status_code == 422
    assert client.post("/cv/backup/export", json={"sections": ["all"]},
                       headers=headers).status_code == 422
    assert client.post("/cv/backup/export", json={"sections": ["employees", "nope"]},
                       headers=headers).status_code == 422


def test_admin_only_403_on_all_endpoints():
    client, headers, _ = make_app(_build_repo(), role="user")
    assert client.post("/cv/backup/export", json={"sections": ["employees"]},
                       headers=headers).status_code == 403
    assert client.get("/cv/backup/status").status_code == 403
    assert client.get("/cv/backup/export/x/progress").status_code == 403
    assert client.get("/cv/backup/export/x/download").status_code == 403


def test_second_export_conflict_409():
    repo = _build_repo()
    repo.gate = threading.Event()
    client, headers, _ = make_app(repo)
    first = client.post("/cv/backup/export", json={"sections": ["employees"]}, headers=headers)
    assert first.status_code == 200
    second = client.post("/cv/backup/export", json={"sections": ["employees"]}, headers=headers)
    assert second.status_code == 409
    assert "Идёт другой экспорт" in second.json()["detail"]
    repo.gate.set()  # снять блокировку, дать сборке завершиться
    _wait_done(client, first.json()["job_id"])


def test_error_build_reports_message_and_no_file():
    repo = _build_repo()

    def broken(*_a, **_k):
        raise RuntimeError("boom")

    repo.export_employees = broken  # type: ignore[method-assign]
    client, headers, _ = make_app(repo)
    r = client.post("/cv/backup/export", json={"sections": ["employees"]}, headers=headers)
    job_id = r.json()["job_id"]
    progress = _wait_done(client, job_id)
    assert progress["error"] == GENERIC_ERROR
    # download отсутствует: файл не создан; прогресс после ошибки отвечает 200
    assert client.get(f"/cv/backup/export/{job_id}/download").status_code == 404
    assert client.get(f"/cv/backup/export/{job_id}/progress").status_code == 200


def test_status_file_variants(tmp_path):
    client, _, _ = make_app(_build_repo(), status_file=str(tmp_path / "backup_status.json"))
    # файла нет - «нет данных», не ошибка (FR-055 AC 4)
    r = client.get("/cv/backup/status")
    assert r.status_code == 200
    assert r.json() == {"daily": None, "monthly": None}
    # битый JSON и не та структура - «нет данных»
    (tmp_path / "backup_status.json").write_text("{broken", encoding="utf-8")
    assert client.get("/cv/backup/status").json() == {"daily": None, "monthly": None}
    (tmp_path / "backup_status.json").write_text("[1,2,3]", encoding="utf-8")
    assert client.get("/cv/backup/status").json() == {"daily": None, "monthly": None}
    # валидный файл - обе строки (дата/время/размер/статус)
    payload = {
        "daily": {"date": "29.12.2026", "time": "02:30", "size_bytes": 16357785, "status": "ok"},
        "monthly": {"date": "01.12.2026", "time": "02:30", "size_bytes": 16100000,
                    "status": "error"},
    }
    (tmp_path / "backup_status.json").write_text(json.dumps(payload), encoding="utf-8")
    body = client.get("/cv/backup/status").json()
    assert body["daily"] == {"date": "29.12.2026", "time": "02:30",
                             "size_bytes": 16357785, "status": "ok"}
    assert body["monthly"]["status"] == "error"


def test_empty_employee_folder_kept_in_zip():
    """Сотрудник без файлов и заметок не теряется: папка в ZIP есть (FR-053; Pre.QA-19)."""
    repo = FakeExportRepo()
    repo.add_emp("bench-empty", "QA Кандидат Без CV", None, "bench")
    repo.add_emp("EMPT-NF", "Сотрудник Без Файлов", "есть заметка", "employees")
    client, headers, _ = make_app(repo)
    r = client.post("/cv/backup/export", json={"sections": ["employees", "bench"]}, headers=headers)
    _wait_done(client, r.json()["job_id"])
    dl = client.get(f"/cv/backup/export/{r.json()['job_id']}/download")
    names = zipfile.ZipFile(io.BytesIO(dl.content)).namelist()
    assert "Внешний бэнч/QA Кандидат Без CV/" in names
    assert "Сотрудники/Сотрудник Без Файлов/" in names
    assert "Сотрудники/Сотрудник Без Файлов/Заметки.txt" in names


def test_sanitize_and_unique_name():
    assert sanitize('Ив<анов>: "/И\\И|?*.docx') == "Ив_анов__ __И_И___.docx"
    assert sanitize("  .точки... ") == ".точки"  # ведущая точка допустима, хвостовая - нет
    assert sanitize("///") == "___"
    assert sanitize("") == "_"
    used: set[str] = set()
    assert unique_name("a.txt", used) == "a.txt"
    assert unique_name("a.txt", used) == "a (2).txt"  # расширение сохраняется
    assert unique_name("a.txt", used) == "a (3).txt"
    assert unique_name("readme", used) == "readme"
    assert unique_name("readme", used) == "readme (2)"
