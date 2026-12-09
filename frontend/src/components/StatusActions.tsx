import { useEffect, useId, useRef, useState } from "react";

import { api } from "../api/client";
import type { NeedOut, StatusActionOut } from "../api/types";
import { statusButtons } from "../lib/assign";
import { statusClass } from "../lib/statusTone";
import { useJiraOp } from "../lib/useJiraOp";
import JiraFailure from "./JiraFailure";
import DropdownSelect from "./DropdownSelect";
import Modal from "./Modal";

interface Props {
  need: NeedOut;
  onChanged: () => void; // статус изменён в Jira: родитель перечитывает список
}

// Шеврон облачка (KON-166 раунд 7): на одной линии с текстом, поворот без анимации
function Chevron() {
  return (
    <span className="chev" aria-hidden="true">
      <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3.5 4.5 2.5 3 2.5-3" />
      </svg>
    </span>
  );
}

// Иконки пунктов меню переходов (эталон variant_a.html, скрин 4)
function ActionIcon({ action }: { action: string }) {
  const paths =
    action === "hire" ? (
      <>
        <rect x="2.2" y="5" width="11.6" height="8" rx="1.5" />
        <path d="M6 5V3.8A1.8 1.8 0 0 1 7.8 2h.4A1.8 1.8 0 0 1 10 3.8V5" />
      </>
    ) : action === "no_candidates" ? (
      <>
        <circle cx="8" cy="8" r="5.6" />
        <path d="M4.2 11.8 11.8 4.2" />
      </>
    ) : (
      <>
        <circle cx="7" cy="7" r="4.5" />
        <path d="m10.6 10.6 3.9 3.9" />
      </>
    );
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths}
    </svg>
  );
}

// Меню переходов по облачку статуса (KON-166 раунд 7, FR-011 v1.5/FR-026): переходы запрашиваются
// у Jira при открытии (GET status-actions), меню - только доступные; поля и подтверждение - как
// раньше (FR-029). Для статусов без переходов (кэш, KON-79) - облачок без шеврона и неменю.
export default function StatusActions({ need, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState<StatusActionOut[] | null>(null);
  const [picked, setPicked] = useState<StatusActionOut | null>(null);
  const op = useJiraOp();
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const cloud = useRef<HTMLButtonElement>(null);
  const hasMenu = statusButtons(need.status).length > 0;

  async function load(): Promise<boolean> {
    setActions(null);
    return op.run(
      async () => {
        const r = await api.statusActions(need.jira_key);
        setActions(r.actions);
      },
      "Не удалось получить переходы Jira",
    );
  }

  // Открытие: один запрос к Jira; отказ - меню закрыто, показывается окно отказа (FR-029)
  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    const ok = await load();
    if (!ok) setOpen(false);
  }

  // Фокус на первом пункте после загрузки; Esc и щелчок мимо - закрыть
  useEffect(() => {
    if (!open || !actions) return;
    wrap.current?.querySelector<HTMLButtonElement>(".menu__item")?.focus();
  }, [open, actions]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      cloud.current?.focus();
    };
    const onClick = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  async function retry() {
    if (op.failure?.kind === "reauth" && !(await op.reauth())) return;
    op.clear();
    if (await load()) setOpen(true);
  }

  function pick(action: StatusActionOut) {
    setOpen(false);
    setPicked(action);
  }

  if (!hasMenu) return <span className={statusClass(need.status)}>{need.status}</span>;
  return (
    <>
      <span className="menuwrap" ref={wrap}>
        <button
          ref={cloud}
          type="button"
          className={`${statusClass(need.status)} status-btn`}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-controls={id}
          aria-label={`${need.status}, ${need.jira_key}`}
          onClick={() => void toggle()}
        >
          {need.status}
          <Chevron />
        </button>
        {open && (
          <span className="menu status-menu" id={id} role="menu" aria-label="Доступные переходы статуса">
            {!actions && <span className="menu__note">Запрашиваем доступные переходы…</span>}
            {actions && actions.length === 0 && <span className="menu__note">Переходы недоступны</span>}
            {actions?.map((a) => (
              <button
                key={a.action}
                type="button"
                role="menuitem"
                className="menu__item"
                aria-label={`${a.target_status}, ${need.jira_key}`}
                onClick={() => pick(a)}
              >
                <span className={`mi${a.action === "no_candidates" ? " mi--err" : ""}`}>
                  <ActionIcon action={a.action} />
                </span>
                {a.target_status}
              </button>
            ))}
          </span>
        )}
      </span>
      {picked && (
        <StatusForm
          need={need}
          action={picked}
          onClose={() => setPicked(null)}
          onDone={() => {
            setPicked(null);
            onChanged();
          }}
        />
      )}
      {op.failure && !picked && (
        <Modal
          title="Переходы статуса"
          wide
          size="profile"
          onClose={op.busy ? undefined : () => op.clear()}
          footer={
            <>
              <button type="button" disabled={op.busy} onClick={() => op.clear()}>
                Закрыть
              </button>
              <span className="modal__acts">
                <button
                  type="button"
                  className="primary"
                  disabled={op.busy}
                  onClick={() => void retry()}
                >
                  {op.failure.kind === "reauth" ? "Войти и продолжить" : "Повторить"}
                </button>
              </span>
            </>
          }
        >
          <JiraFailure failure={op.failure} what="в получении переходов" pwd={op.pwd} loginError={op.loginError} onEnter={() => void retry()} />
        </Modal>
      )}
    </>
  );
}

function initialValues(fields: StatusActionOut["fields"]): Record<string, string> {
  const v: Record<string, string> = {};
  for (const f of fields) v[f.field_id] = f.prefill_id ?? "";
  return v;
}

function shortKey(key: string): string {
  return key.replace(/^[A-Z][A-Z0-9_]*-(?=\d+$)/, "");
}

// «Поиск» - подтверждение одним кликом; «Найм» - плюс поля ставки; «Кандидатов нет» - причина и комментарий (UC-002).
function StatusForm({
  need,
  action,
  onClose,
  onDone,
}: {
  need: NeedOut;
  action: StatusActionOut;
  onClose: () => void;
  onDone: () => void;
}) {
  const op = useJiraOp();
  const [values, setValues] = useState(() => initialValues(action.fields));
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const noCandidates = action.action === "no_candidates";
  const shown = action.fields.filter((f) => f.options.length > 0);
  const reason = action.fields.find((f) => f.kind === "reason");
  const reauth = op.failure?.kind === "reauth";

  async function send() {
    const missing = shown.filter((f) => (f.required || (noCandidates && f.kind === "reason")) && !values[f.field_id]);
    if (noCandidates && !reason) {
      setError("Jira не передала справочник причин отсутствия кандидата");
      return;
    }
    if (missing.length > 0) {
      setError(`Заполните: ${missing.map((f) => f.name).join(", ")}`);
      return;
    }
    if (noCandidates && !comment.trim()) {
      setError("Укажите комментарий");
      return;
    }
    setError("");
    const fields: Record<string, string> = {};
    for (const f of shown) if (values[f.field_id]) fields[f.field_id] = values[f.field_id];
    const ok = await op.run(
      () => api.changeStatus(need.jira_key, { action: action.action, comment: comment.trim(), fields }),
      "Не удалось сменить статус",
    );
    if (ok) onDone();
  }

  async function submit() {
    if (reauth && !(await op.reauth())) return;
    await send();
  }

  const primaryText = reauth ? "Войти и продолжить" : op.failure ? "Повторить" : `Перевести в «${action.target_status}»`;
  const title = noCandidates ? "Кандидатов нет" : action.action === "hire" ? "Найм" : "Поиск кандидата";

  return (
    <Modal
      title={title}
      wide
      size="profile"
      onClose={op.busy ? undefined : onClose}
      footer={
        <>
          <button type="button" disabled={op.busy} onClick={onClose}>
            Отмена
          </button>
          <span className="modal__acts">
            <button type="button" className="primary" disabled={op.busy} onClick={() => void submit()}>
              {primaryText}
            </button>
          </span>
        </>
      }
    >
      <JiraFailure failure={op.failure} what="в смене статуса" pwd={op.pwd} loginError={op.loginError} onEnter={() => void submit()} />
      <p className="ctx">
        Потребность {shortKey(need.jira_key)} · сейчас «{need.status}»
      </p>
      {!noCandidates && shown.length === 0 && (
        <p>
          Перевести потребность в «{action.target_status}»?
        </p>
      )}
      {action.action === "hire" && shown.length > 0 && <p className="hint">Предзаполнено из потребности. Обязательно в Jira.</p>}
      {shown.map((f) => {
        const required = f.required || f.kind === "reason";
        return (
          <div className="field" key={f.field_id}>
            <label htmlFor={`sf-${f.field_id}`}>
              {f.name}
              {required && <span className="error">&nbsp;*</span>}
            </label>
            <DropdownSelect
              id={`sf-${f.field_id}`}
              ariaLabel={f.name}
              value={values[f.field_id] ?? ""}
              placeholder="Выберите…"
              size="34"
              width="100%"
              options={[{ value: "", label: "Выберите…" }, ...f.options.map((o) => ({ value: o.id, label: o.name }))]}
              onChange={(v) => setValues((v_) => ({ ...v_, [f.field_id]: v }))}
            />
          </div>
        );
      })}
      {noCandidates && (
        <div className="field">
          <label htmlFor="sf-comment">
            Комментарий<span className="error">&nbsp;*</span>
          </label>
          <textarea id="sf-comment" rows={3} value={comment} maxLength={32000} onChange={(e) => setComment(e.target.value)} />
          <div className="hint">Видимость комментария: для всех.</div>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
