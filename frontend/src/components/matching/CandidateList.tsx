import { formatDateTime } from "../../lib/needs";
import { percentTone } from "../../lib/matching";
import { statusClass } from "../../lib/statusTone";
import ActIcon from "../ActIcon";

// Общий вид строки кандидата для сопоставления (FR-036) и поиска по смыслу (FR-032).
export interface CandidateRow {
  key: string;
  name: string;
  status: string;
  percent: number | null; // нет процента (fallback) - показываем «без оценки»
  isExternalBench?: boolean; // кандидат внешнего бэнча (FR-047): без кнопки «Назначить»
  preliminary?: boolean; // предварительная оценка скрининга
  sourceLabel?: string;
  rationale: string;
  // Чего не хватает до 100%: undefined - блок не показываем (нет оценки LLM), null - не рассчитано
  gaps?: string[] | null;
  note?: string | null;
  noteAuthor?: string | null;
  noteUpdatedAt?: string | null;
  stale: boolean;
  tags: string[]; // совпавшие технологии
}

interface Props {
  rows: CandidateRow[];
  onResume: (key: string, name?: string) => void;
  assign?: boolean; // кнопка «Назначить» (только в потребностях)
  onAssign?: (key: string, name?: string) => void; // окно «Назначить» (FR-008, KON-44)
  headless?: boolean; // без строки заголовков колонок (блок потребности, KON-166 раунд 6)
}

export const GAPS_TITLE = "Чего не хватает до 100%";
export const GAPS_FULL = "Полное совпадение";
export const GAPS_RECALC_HINT = "Нажмите «Пересчитать», чтобы увидеть, чего не хватает";

// Блок «Чего не хватает до 100%» под обоснованием (CR KON-38/KON-41).
export function GapsBlock({ gaps }: { gaps?: string[] | null }) {
  if (gaps === undefined) return null;
  if (gaps === null) return <p className="muted gaps gaps--unknown">{GAPS_RECALC_HINT}</p>;
  if (gaps.length === 0) return <p className="gaps gaps--full">{GAPS_FULL}</p>;
  return (
    <div className="gaps">
      <div className="gaps__title">{GAPS_TITLE}</div>
      <ul>
        {gaps.map((g, i) => (
          <li key={i}>{g}</li>
        ))}
      </ul>
    </div>
  );
}

// Иконка чекбокса у «Назначить» (KON-166 раунд 8): закрашенный синий квадрат, белая галочка
export function AssignIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" fill="currentColor" />
      <path d="m5.5 8 2 2 3.5-4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function CandidateList({ rows, onResume, assign = true, onAssign, headless = false }: Props) {
  return (
    <table className="needs candidates">
      {!headless && (
        <thead>
          <tr>
            <th>Кандидат</th>
            <th>Совпадение</th>
            <th>Рекомендации</th>
            <th />
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>
              {r.name}
              <span className={statusClass(r.status)}>{r.status}</span>
              {r.stale && (
                <span className="badge badge--stale" title="Потребность, заметка или модель изменились">
                  устарело
                </span>
              )}
            </td>
            <td>
              <span className={r.percent === null ? "pct pct--none" : `pct pct--${percentTone(r.percent)}`}>
                {r.percent === null ? "без оценки" : `${r.percent}%`}
              </span>
              {r.preliminary && <div className="muted">предварительно</div>}
              {r.sourceLabel && <div className="muted">{r.sourceLabel}</div>}
              {r.tags.length > 0 && <div className="muted">{r.tags.join(", ")}</div>}
              {r.note && (
                <div className="candidate-note" title={[r.noteAuthor, formatDateTime(r.noteUpdatedAt)].filter(Boolean).join(", ")}>
                  <span className="note-icon" aria-hidden="true">
                    ✎
                  </span>{" "}
                  Заметка: {r.note}
                </div>
              )}
            </td>
            <td>
              <div className="rationale">{r.rationale || "Обоснование не указано"}</div>
              <GapsBlock gaps={r.gaps} />
            </td>
            <td>
              <div className="card__actions">
                {assign && !r.isExternalBench && (
                  <button
                    type="button"
                    className="btn-assign"
                    disabled={!onAssign}
                    onClick={() => onAssign?.(r.key, r.name)}
                  >
                    <AssignIcon />
                    Назначить
                  </button>
                )}
                <button type="button" className="act" onClick={() => onResume(r.key, r.name)}>
                  <ActIcon name="doc" size={15} />
                  Резюме
                </button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
