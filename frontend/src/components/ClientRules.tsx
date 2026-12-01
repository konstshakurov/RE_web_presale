import { useEffect, useRef, useState, type ReactNode } from "react";

import { ApiError, api } from "../api/client";
import type { EpicOut, ThesesOut } from "../api/types";
import { formatDateTime, refreshErrorText } from "../lib/needs";
import IconClose from "./IconClose";

// Правила клиента (FR-015, BR-006): поля эпика + тезисы из комментариев (KON-160).
// Тезисы - только информирование: сгенерировано LLM, источник и ссылка у каждого.
// Заголовок: штамп «Jira <дата, время>» и крестик закрытия (KON-166 раунд 7).
const REGEN_POLL_MS = 8000;
const REGEN_MAX_TRIES = 10;

export default function ClientRules({ epicKey, needKey, onClose }: { epicKey: string; needKey?: string; onClose?: () => void }) {
  const [epic, setEpic] = useState<EpicOut | null>(null);
  const [theses, setTheses] = useState<ThesesOut | null>(null);
  const [error, setError] = useState("");
  const [thesesError, setThesesError] = useState("");
  const regenTimer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .epic(epicKey)
      .then((e) => alive && setEpic(e))
      .catch((e: unknown) => {
        if (!alive) return;
        if (e instanceof ApiError) setError(refreshErrorText(e.detail?.state, e.message));
        else setError("Не удалось загрузить правила клиента");
      });
    return () => {
      alive = false;
    };
  }, [epicKey]);

  useEffect(() => {
    let alive = true;
    let tries = 0;

    const load = () => {
      if (!alive) return;
      api
        .clientRuleTheses(needKey ?? epicKey)
        .then((t) => {
          if (!alive) return;
          setTheses(t);
          setThesesError("");
          if (t.status === "regenerating" && tries < REGEN_MAX_TRIES) {
            tries += 1;
            regenTimer.current = window.setTimeout(load, REGEN_POLL_MS);
          }
        })
        .catch((e: unknown) => {
          if (!alive) return;
          // 404 - потребность не найдена, 409 - «потребность без клиента»; текст сервера
          if (e instanceof ApiError && e.status === 409) setThesesError(e.message);
          else if (e instanceof ApiError && e.status === 404)
            setThesesError("Потребность не найдена");
          else setThesesError("Не удалось загрузить тезисы правил клиента");
        });
    };
    load();
    return () => {
      alive = false;
      if (regenTimer.current !== null) window.clearTimeout(regenTimer.current);
    };
  }, [epicKey]);

  if (error) return <p className="error">{error}</p>;
  if (!epic) return <p className="muted">Загрузка правил клиента…</p>;
  const rules = (epic.rules ?? []).filter((r) => r.value && r.value.trim() !== "");
  return (
    <div className="rules">
      <div className="rules-head">
        <h3>Правила клиента: {epic.name}</h3>
        {epic.fetched_at && <span className="rules-stamp">Jira {formatDateTime(epic.fetched_at)}</span>}
        {epic.stale && <span className="badge badge--stale">данные могут отставать от Jira</span>}
        {onClose && (
          <button type="button" className="rules-x" aria-label="Закрыть блок правил" onClick={onClose}>
            <IconClose />
          </button>
        )}
      </div>
      {epic.error?.message && <p className="error">{epic.error.message}</p>}
      <div className="rules__layout">
        <section className="rules__fields" aria-label="Правила из полей карточки эпика">
          {rules.length === 0 ? (
            <p className="muted">Правила клиента не заполнены</p>
          ) : (
            <dl>
              {rules.map((r) => (
                <div key={r.id} className="rules__row">
                  <dt>{r.name}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        <div className="rules__theses">
          <ThesesSection data={theses} error={thesesError} />
        </div>
      </div>
    </div>
  );
}

function ThesesSection({ data, error }: { data: ThesesOut | null; error: string }) {
  if (error) return <p className="error">{error}</p>;
  if (!data) return <section className="theses muted">Загрузка тезисов…</section>;
  if (data.status === "empty")
    return (
      <section className="theses">
        <p className="muted">Правил из комментариев нет: клиент ещё не писал в эпик</p>
      </section>
    );
  const regenerating = data.status === "regenerating";
  return (
    <section className="theses" aria-busy={regenerating}>
      <h4>
        Правила из комментариев эпика
        {regenerating && (
          <span className="badge theses__badge" title="Хеш комментариев изменился: тезисы пересчитываются LLM">
            Обновляется…
          </span>
        )}
      </h4>
      {regenerating && data.task_submitted === false && (
        <p className="muted">
          Тезисы считаются асинхронно (провайдер по умолчанию - внутренняя LLM); страница
          обновится автоматически.
        </p>
      )}
      {regenerating && data.theses.length === 0 && (
        <p className="muted">Тезисов пока нет</p>
      )}
      {data.theses.length > 0 && (
        <ul>
          {data.theses.map((t, i) => (
            <ThesisItem key={`${i}:${t.text.slice(0, 40)}`} thesis={t} />
          ))}
        </ul>
      )}
      <p className="theses__note">
        Сгенерировано LLM по комментариям эпика
        {data.provider ? ` (${data.provider})` : ""}
        {data.generated_at ? `, ${formatDateTime(data.generated_at)}` : ""}; проверяйте
        по источникам.
      </p>
    </section>
  );
}

// Вариант B (KON-160, решение владельца): источники скрыты, открываются по клику;
// справа — бейдж с числом источников; конфликт полевым правилам — красная рамка.
function ThesisItem({ thesis: t }: { thesis: { text: string; contradicts_rules: boolean; sources: { id: string; author?: string | null; date?: string | null; url?: string | null }[] } }) {
  const [open, setOpen] = useState(false);
  const n = t.sources.length;
  const count = n === 0
    ? ""
    : n % 10 === 1 && n % 100 !== 11
      ? `${n} источник`
      : 2 <= n % 10 && n % 10 <= 4 && !(12 <= n % 100 && n % 100 <= 14)
        ? `${n} источника`
        : `${n} источников`;
  return (
    <li
      className={`theses__thesis${t.contradicts_rules ? " theses__thesis--conflict" : ""}${open ? " theses__thesis--open" : ""}`}
    >
      <button
        type="button"
        className="theses__top"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="theses__text">
          {t.text}
          {t.contradicts_rules && (
            <span className="badge theses__badge" title="Противоречит полевому правилу клиента">
              противоречит полевым правилам
            </span>
          )}
        </span>
        {n > 0 && <span className="theses__count">{count}</span>}
      </button>
      {n > 0 && open && <SourcesLine sources={t.sources} />}
    </li>
  );
}

function SourcesLine({
  sources,
}: {
  sources: { id: string; author?: string | null; date?: string | null; url?: string | null }[];
}) {
  const parts: ReactNode[] = [];
  sources.forEach((s, i) => {
    const label = `${s.author || s.id}${s.date ? `, ${formatDateTime(s.date)}` : ""}`;
    if (i > 0) parts.push("; ");
    parts.push(
      s.url ? (
        <a key={s.id} href={s.url} target="_blank" rel="noreferrer">
          {label}
        </a>
      ) : (
        <span key={s.id}>{label}</span>
      ),
    );
  });
  return (
    <p className="theses__src">
      Источник: {parts}
    </p>
  );
}

