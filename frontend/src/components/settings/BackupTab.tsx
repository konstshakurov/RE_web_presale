import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, api } from "../../api/client";
import type { BackupSection, BackupStatusRow } from "../../api/types";
import Modal from "../Modal";

const SECTIONS: { key: BackupSection; label: string }[] = [
  { key: "employees", label: "Сотрудники" },
  { key: "dismissed", label: "Уволенные" },
  { key: "bench", label: "Внешний бэнч" },
];

const EXPORT_NOTE =
  "В единый ZIP-архив войдут материалы выбранных разделов: файлы CV (основные и дополнительные), " +
  "доп. материалы и заметки («Заметки.txt») по каждому сотруднику; архивные CV — в подпапке «Архив».";

const STATUS_NOTE =
  "Ежедневный бэкап — дамп базы 02:30, выгрузка в OwnCloud 03:30. Ежемесячный — 1-го числа месяца. " +
  "Запуск и удаление бэкапов из интерфейса не выполняются.";

const NODATA_NOTE =
  "Данные лога бэкапов недоступны. Проверьте состояние серверной службы бэкапов (re-backup) " +
  "и повторите позже.";

const NO_STORE = "Хранилище CV не настроено (CV_DB_URL)";

function errText(e: unknown): string {
  return e instanceof ApiError ? e.message : "Не удалось выполнить действие";
}

function mb(sizeBytes: number | null): string {
  if (sizeBytes === null) return "—";
  return `${(sizeBytes / (1024 * 1024)).toFixed(1).replace(".", ",")}`;
}

// Вкладка «Бэкап» (BF-15, FR-051/FR-052/FR-055): кнопка «Экспорт архива» над таблицей лога
// (вариант A, design/[BF-15] Pre.UX-28, эталон KON-168). Таблица read-only; отсутствующие
// данные строки/лога показываются «—» и заглушкой «нет данных» (допущение в задаче Pre.Dev-98).
export default function BackupTab() {
  const [status, setStatus] = useState<{ daily: BackupStatusRow | null; monthly: BackupStatusRow | null } | null>(null);
  const [statusError, setStatusError] = useState("");
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.backupStatus();
      setStatus({ daily: data.daily ?? null, monthly: data.monthly ?? null });
      setStatusError("");
    } catch (e) {
      setStatusError(errText(e));
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const nodata = !statusError && status !== null && status.daily === null && status.monthly === null;

  return (
    <div>
      <div className="access-add">
        <button type="button" className="primary" onClick={() => setExporting(true)}>
          Экспорт архива
        </button>
      </div>
      {statusError ? (
        <p className="error" role="alert">
          {statusError}
        </p>
      ) : (
        <>
          {nodata ? (
            <section className="stub">
              <p>{NODATA_NOTE}</p>
            </section>
          ) : (
            <table className="needs needs--access" aria-label="Лог бэкапов в OwnCloud">
              <thead>
                <tr>
                  <th>Расписание</th>
                  <th>Дата</th>
                  <th>Время</th>
                  <th>Размер, MB</th>
                  <th>Статус</th>
                </tr>
              </thead>
              <tbody>
                <LogRow title="Ежедневно" row={status?.daily ?? null} />
                <LogRow title="Ежемесячно" row={status?.monthly ?? null} />
              </tbody>
            </table>
          )}
          <p className="muted access-note">{STATUS_NOTE}</p>
        </>
      )}
      {exporting && (
        <ExportDialog
          onClose={() => setExporting(false)}
          onDone={() => {
            setExporting(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

function LogRow({ title, row }: { title: string; row: BackupStatusRow | null }) {
  return (
    <tr>
      <td>{title}</td>
      <td>{row ? row.date : <span className="muted">—</span>}</td>
      <td>{row ? row.time : <span className="muted">—</span>}</td>
      <td>{row ? mb(row.size_bytes) : <span className="muted">—</span>}</td>
      <td>
        {row ? (
          row.status === "ok" ? (
            <span className="status status--ok">Ок</span>
          ) : (
            <span className="status status--err">Ошибка</span>
          )
        ) : (
          <span className="muted">—</span>
        )}
      </td>
    </tr>
  );
}

// Модалка экспорта (FR-052): три чекбокса (все отмечены по умолчанию), синхронное
// ожидание с индикатором (polling прогресса); закрытие в прогрессе блокировано
// (decision.md [BF-15] Pre.UX-28, допущение 3).
function ExportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [checked, setChecked] = useState<Record<BackupSection, boolean>>({
    employees: true,
    dismissed: true,
    bench: true,
  });
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null); // null - сборка не идёт
  const [error, setError] = useState("");
  const jobRef = useRef<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    [],
  );

  const anySelected = Object.values(checked).some(Boolean);
  const close = () => {
    if (busy) return; // сборка идёт: закрытие блокировано (FR-052, decision.md)
    onClose();
  };

  async function poll(jobId: string) {
    // Честный процент (ADR-013): доля обработанных сотрудников; интервал 300 мс.
    while (aliveRef.current) {
      await new Promise((r) => setTimeout(r, 300));
      if (!aliveRef.current) return;
      let p;
      try {
        p = await api.exportProgress(jobId);
      } catch {
        continue; // разовая сетевая ошибка опроса - ждём дальше
      }
      if (!aliveRef.current) return;
      setPercent(p.total > 0 ? Math.round((p.processed / p.total) * 100) : 0);
      if (p.done) return p;
    }
    return null;
  }

  async function runExport() {
    const sections = SECTIONS.filter((s) => checked[s.key]).map((s) => s.key);
    if (sections.length === 0 || busy) return;
    setBusy(true);
    setPercent(0);
    setError("");
    try {
      const { job_id } = await api.startExport(sections);
      jobRef.current = job_id;
      const p = await poll(job_id);
      if (!aliveRef.current) return;
      if (p && !p.error) {
        await api.downloadExport(job_id);
        onDone();
        return;
      }
      setError(p?.error ?? "Не удалось собрать архив");
      setPercent(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError("Идёт другой экспорт архива. Дождитесь его завершения.");
      } else if (e instanceof ApiError && e.status === 503) {
        setError(NO_STORE);
      } else {
        setError(errText(e));
      }
      setPercent(null);
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }

  return (
    <Modal title="Экспорт архива" size="adduser" onClose={close}>
      <div>
        <p className="modal__text">{EXPORT_NOTE}</p>
        <div className="export-sections">
          {SECTIONS.map((s) => (
            <label key={s.key} className="check">
              <input
                type="checkbox"
                checked={checked[s.key]}
                disabled={busy}
                onChange={(e) => setChecked((c) => ({ ...c, [s.key]: e.target.checked }))}
              />
              {s.label}
            </label>
          ))}
        </div>
        {percent !== null && (
          <div className="export-progress" role="status" aria-live="polite">
            <div className="export-progress__track">
              <div className="export-progress__fill" style={{ width: `${percent}%` }} />
            </div>
            <div className="muted export-progress__meta">
              <span>Сборка архива…</span>
              <span>{percent}%</span>
            </div>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button
            type="button"
            className="primary"
            disabled={busy || !anySelected}
            onClick={() => void runExport()}
          >
            {busy ? "Сборка…" : "Выгрузить"}
          </button>
          <button type="button" onClick={close} disabled={busy}>
            Отмена
          </button>
        </div>
      </div>
    </Modal>
  );
}
