import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { ApiError, api } from "../../api/client";
import type { PickerEmployee } from "../../api/types";
import { resumeStatusOptions } from "../../lib/employees";
import { statusClass } from "../../lib/statusTone";
import Modal from "../Modal";
import StatusChips from "../StatusChips";

// В колонке «Ключ» показываем только номер (как в списке потребностей, NeedsTable.shortKey)
function shortKey(key: string): string {
  return key.replace(/^[A-Z][A-Z0-9_]*-(?=\d+$)/, "");
}

interface Props {
  needKey: string;
  onClose: () => void;
  onSubmit: (keys: string[]) => void; // запуск выборочного прогона (ошибки запуска показывает блок «Кандидаты»)
}

// Канон текстов - design/[BF-14] Pre.UX-26, «Тексты интерфейса».
const NOTE =
  "Оценка идёт по Основному CV и тексту потребности, как в обычном сопоставлении (FR-005). " +
  "Сотрудники без Основного CV выбрать нельзя; уволенные сотрудники в списке не отображаются (CR-030).";

// Поиск (ФИО, роль или РО) вместе с чипами статусов (чипы между собой ИЛИ, пусто - «Все»).
function visibleRows(rows: PickerEmployee[], q: string, statuses: string[]): PickerEmployee[] {
  const query = q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (statuses.length === 0 || statuses.includes(r.status)) &&
      (!query ||
        r.full_name.toLowerCase().includes(query) ||
        r.roles.some((role) => role.toLowerCase().includes(query)) ||
        (r.dept_head ?? "").toLowerCase().includes(query)),
  );
}

function countByStatus(rows: PickerEmployee[]): { status: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.status, (m.get(r.status) ?? 0) + 1);
  return [...m.entries()].map(([status, count]) => ({ status, count }));
}

// Модалка выбора сотрудников для выборочного сопоставления (BF-14, Pre.UX-26 вариант A):
// поиск (язык .nsearch), чипы статусов (язык .filter--multi), строки с чекбоксами.
// Сотрудник без Основного CV - строка приглушена, чекбокс недоступен (FR-027).
// Уволенных в списке нет вовсе - их не отдаёт сервер (CR-030).
export default function ManualPickDialog({ needKey, onClose, onSubmit }: Props) {
  const [rows, setRows] = useState<PickerEmployee[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [q, setQ] = useState("");
  const [statuses, setStatuses] = useState<string[]>([]); // пусто - «Все»
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .matchPicker()
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setLoadError(e instanceof ApiError ? e.message : "Не удалось загрузить сотрудников"));
    return () => {
      alive = false;
    };
  }, []);

  const visible = useMemo(() => (rows ? visibleRows(rows, q, statuses) : []), [rows, q, statuses]);
  // Чипы статусов: по всему списку модалки; «Уволен» исключён - чипа нет, элементов тоже (ревизия 4, CR-030)
  const options = useMemo(() => resumeStatusOptions(countByStatus(rows ?? [])), [rows]);

  function toggle(key: string, on: boolean) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function submit() {
    if (checked.size === 0) return; // 0 выбранных - кнопка недоступна (критерий 4)
    setBusy(true);
    onSubmit([...checked]);
  }

  return createPortal(
    <Modal
      title={`Сопоставить вручную · потребность ${shortKey(needKey)}`}
      wide
      onClose={onClose}
      meta="Выберите одного или нескольких сотрудников. Выбор не зависит от статуса в Jira — можно проверить любого; уволенные сотрудники в списке не отображаются (CR-030)."
      footer={
        <>
          <span className="pick-chosen">
            Выбрано: <b>{checked.size}</b>
          </span>
          <div className="modal__grp">
            <button type="button" disabled={busy} onClick={onClose}>
              Отмена
            </button>
            <button type="button" className="primary" disabled={checked.size === 0 || busy} onClick={submit}>
              Сопоставить выбранных
            </button>
          </div>
        </>
      }
    >
      {loadError && (
        <p className="error" role="alert">
          {loadError}
        </p>
      )}
      {!rows && !loadError && <p className="muted">Загрузка…</p>}
      {rows && (
        <>
          <div className="pick-tools">
            <div className="nsearch pick-search">
              <span className="lead" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <circle cx="7" cy="7" r="4.5" />
                  <path d="m10.6 10.6 3.9 3.9" />
                </svg>
              </span>
              <input
                type="search"
                aria-label="Поиск сотрудника"
                placeholder="ФИО, роль или РО"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <StatusChips options={options} selected={statuses} total={rows.length} onChange={setStatuses} />
          </div>

          {visible.length === 0 && q.trim() !== "" ? (
            <div className="pick-empty">
              <p>
                <strong>По запросу «{q.trim()}» никто не найден</strong>
              </p>
              <p className="muted">Проверьте написание или очистите поиск — полный список вернёт кнопка «Сбросить поиск».</p>
              <p className="pick-empty__acts">
                <button type="button" onClick={() => { setQ(""); setStatuses([]); }}>
                  Сбросить поиск
                </button>
              </p>
            </div>
          ) : (
            <>
              <div className="pick-list">
                {visible.map((r) => {
                  const off = !r.has_main_cv; // без Основного CV выбрать нельзя (FR-027)
                  const roles = r.roles.length > 0 ? r.roles.join(" · ") : "";
                  return (
                    <label className={off ? "pick-row off" : "pick-row"} key={r.employee_key}>
                      <input
                        type="checkbox"
                        checked={checked.has(r.employee_key)}
                        disabled={off || busy}
                        aria-label={r.full_name}
                        onChange={(e) => toggle(r.employee_key, e.target.checked)}
                      />
                      <span>
                        <span className="pick-name">{r.full_name}</span>
                        <span className="pick-role" title={roles || undefined}>
                          {roles}
                        </span>
                      </span>
                      <span>
                        <span className={statusClass(r.status)}>{r.status}</span>
                      </span>
                      <span className="pick-ro">РО: {r.dept_head || "не указан"}</span>
                      <span>
                        {r.has_main_cv ? (
                          <span className="pick-cv">Основное CV: есть</span>
                        ) : (
                          <span className="pick-nocv">Нет Основного CV — оценка невозможна</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="pick-note">{NOTE}</p>
            </>
          )}
        </>
      )}
      </Modal>,
      // В body, как в эталоне (variant_a.html): из блока потребности модалка наследовала
      // 13px шрифт и правила .candidates-block button - чипы/строки выглядели иначе
      document.body,
    );
}
