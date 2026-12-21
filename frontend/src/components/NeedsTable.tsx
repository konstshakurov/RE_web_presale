import { Fragment, useEffect, useState } from "react";

import { api } from "../api/client";
import type { DuplicateOut, NeedOut, NeedSort, SortOrder } from "../api/types";
import { candidatesLabel, contractTypeLabel, duplicatesLabel } from "../lib/matching";
import { formatDateTime, formatRate } from "../lib/needs";
import ClientRules from "./ClientRules";
import IconRefresh from "./IconRefresh";
import { HintLabel } from "./HintButton";
import MatchingInfo from "./matching/MatchingInfo";
import NeedCandidates from "./matching/NeedCandidates";
import NeedsRowMenu from "./NeedsRowMenu";
import RosDialog from "./ros/RosDialog";
import StatusActions from "./StatusActions";

export interface NeedsSort {
  sort: NeedSort;
  order: SortOrder;
}

interface Props {
  items: NeedOut[];
  sort?: NeedsSort;
  onSort?: (sort: NeedSort) => void; // клик по заголовку «Создана»
  onChanged?: () => void; // статус изменён или кандидат назначен: страница перечитывает список
}

// Шеврон облачка/счётчика/клиента (KON-165): на одной линии с текстом, поворот без анимации
function Chevron() {
  return (
    <span className="chev" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3.5 6 4.5 4.5L12.5 6" />
      </svg>
    </span>
  );
}

// Треугольник предупреждения (KON-165)
function WarnIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 2.5 20h19Z" />
      <path d="M12 9.5v5" />
      <path d="M12 17.4v.01" />
    </svg>
  );
}

function SortHeader({ field, label, sort, onSort }: { field: NeedSort; label: string } & Pick<Props, "sort" | "onSort">) {
  const active = sort?.sort === field;
  const dir = active ? sort.order : undefined;
  return (
    <th className="c-created" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}>
      <button type="button" className="sort" onClick={() => onSort?.(field)}>
        {label}
        <span aria-hidden="true">{dir === "asc" ? " ▲" : dir === "desc" ? " ▼" : ""}</span>
      </button>
    </th>
  );
}

// В колонке «Ключ» показываем только номер: ANALYTICS-5903 -> 5903 (ссылка по-прежнему ведёт в Jira)
export function shortKey(key: string): string {
  return key.replace(/^[A-Z][A-Z0-9_]*-(?=\d+$)/, "");
}

// Правило владельца 03.12 (эталон KON-166 раунд 9/10): название клиента — max 22 символа,
// длиннее — обрезка ПО СИМВОЛАМ + «...» (три ASCII-точки, НЕ CSS-ellipsis), как в примере
// владельца: «ООО Глобал Логистик интеграция» → «ООО Глобал Логистик ин...»
export function truncateClientName(name: string): string {
  return name.length > 22 ? `${name.slice(0, 22)}...` : name;
}

export default function NeedsTable({ items, sort, onSort, onChanged }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  // Число кандидатов в сохранённом результате: нет ключа - расчёта не было, показываем «Сопоставить»
  const [counts, setCounts] = useState<Record<string, number>>({});
  const keysId = items.map((n) => n.jira_key).join(",");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!keysId) return;
    let alive = true;
    api
      .matchCounts(keysId.split(","))
      .then((r) => alive && setCounts(r.counts))
      .catch(() => alive && setCounts({})); // без счётчиков остаётся «Сопоставить» - расчёт откроет сохранённый результат
    return () => {
      alive = false;
    };
  }, [keysId, refresh]);
  // Блок «Кандидаты»: start - открыт кнопкой «Сопоставить» (сразу расчёт); pickSeq (BF-14) -
  // счётчик нажатий кебаба «Вручную»: сигнал открывает модалку выбора и при уже открытом блоке
  const [cand, setCand] = useState<{ key: string; start: boolean; pickSeq?: number } | null>(null);
  // Окно «ROS специалиста» (FR-041, KON-161): ничего не сохраняет
  const [rosNeed, setRosNeed] = useState<NeedOut | null>(null);
  // Блок дублей (FR-014, KON-165): открыт для ключа потребности
  const [dupOpen, setDupOpen] = useState<string | null>(null);
  // Классификация «Похожая/Дубль» (CR-023): optimistic, при ошибке - откат
  const [cls, setCls] = useState<Record<string, "similar" | "duplicate">>({});
  const [clsOpen, setClsOpen] = useState<string | null>(null);
  const classify = (needKey: string, d: DuplicateOut, value: "similar" | "duplicate") => {
    const id = `${needKey}:${d.jira_key}`;
    const prev = cls[id] ?? d.classification;
    if (prev === value) return;
    setCls((c) => ({ ...c, [id]: value }));
    api.setDuplicateClassification(needKey, d.jira_key, value).catch(() => {
      setCls((c) => ({ ...c, [id]: prev }));
    });
  };
  return (
    <>
      <table className="needs">
      <thead>
        <tr>
          <th>Ключ</th>
          <th>Автор</th>
          <th>Название</th>
          <th>Статус</th>
          <th>Клиент</th>
          <th>Контракт</th>
          <th>Ставка</th>
          <th>
            <HintLabel>
              Кандидаты
              <MatchingInfo />
            </HintLabel>
          </th>
          <SortHeader field="created" label="Создана" sort={sort} onSort={onSort} />
          <th className="cell-acts">
            <span className="sr-only">Действия</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((n) => {
          const hasRate = n.rate?.amount != null;
          const rate = formatRate(n.rate, false);
          const expanded = open === n.jira_key;
          const candOpen = cand?.key === n.jira_key;
          const count = counts[n.jira_key];
          const clientName = n.epic_name || n.epic_key || "";
          return (
            <Fragment key={n.jira_key}>
              <tr className={expanded || candOpen ? "is-selected" : undefined}>
                <td>
                  {n.jira_url ? (
                    <a href={n.jira_url} target="_blank" rel="noreferrer">
                      {shortKey(n.jira_key)}
                    </a>
                  ) : (
                    shortKey(n.jira_key)
                  )}
                </td>
                <td>{n.author || "—"}</td>
                <td>
                  <span className="need-title">{n.title}</span>
                  {(n.duplicates?.length ?? 0) > 0 && (
                    /* Индикатор дублей (FR-014, KON-165): новая строка, статичное облачко */
                    <span className="dup-line">
                      <button
                        type="button"
                        className={dupOpen === n.jira_key ? "dup-pill is-open" : "dup-pill"}
                        aria-expanded={dupOpen === n.jira_key}
                        aria-label={`Дубли: ${duplicatesLabel(n.duplicates!.length)}, ${n.jira_key}`}
                        onClick={() => setDupOpen(dupOpen === n.jira_key ? null : n.jira_key)}
                      >
                        <WarnIcon />
                        {duplicatesLabel(n.duplicates!.length)}
                        <Chevron />
                      </button>
                    </span>
                  )}
                </td>
                <td className="statuscell">
                  <StatusActions
                    need={n}
                    onChanged={() => {
                      onChanged?.();
                      setRefresh((x) => x + 1);
                    }}
                  />
                </td>
                <td>
                  {n.epic_name || n.epic_key ? (
                    /* Клиент - гиперссылка с шевроном, открывает блок правил (KON-166 раунд 7).
                       Название не переносится; >22 симв обрезается по символам + «...»
                       (truncateClientName, эталон KON-166 раунд 9/10), полное название — в title */
                    <button
                      type="button"
                      className="client-link"
                      title={clientName.length > 22 ? clientName : undefined}
                      aria-expanded={expanded}
                      aria-haspopup="dialog"
                      aria-controls={expanded ? `rules-${n.jira_key}` : undefined}
                      onClick={() => setOpen(expanded ? null : n.jira_key)}
                    >
                      {truncateClientName(clientName)}
                      <Chevron />
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{contractTypeLabel(n.contract_type)}</td>
                <td className="rate">
                  {hasRate ? (
                    <>
                      <strong>{rate.main}</strong>
                      {rate.vat && <span className="rate__vat">{rate.vat}</span>}
                      {rate.proposer && (
                        <div className="muted rate__proposer" title={rate.proposer}>
                          {rate.proposer === "от производства" ? "от произв." : rate.proposer}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="rate-none muted">—</span>
                  )}
                </td>
                <td>
                  {candOpen ? (
                    <button
                      type="button"
                      className="cand-count"
                      aria-label={`Скрыть кандидатов, ${n.jira_key}`}
                      aria-expanded
                      aria-controls={`cands-${n.jira_key}`}
                      onClick={() => {
                        setCand(null);
                        setRefresh((x) => x + 1);
                      }}
                    >
                      {count != null ? `${count} канд.` : "Кандидаты"}
                      <Chevron />
                    </button>
                  ) : count !== undefined ? (
                    /* «N канд. ⌄» (KON-166 раунды 7-8): сокращённая подпись, без переноса */
                    <button
                      type="button"
                      className="cand-count"
                      aria-label={`${candidatesLabel(count)}, ${n.jira_key}`}
                      aria-expanded={false}
                      onClick={() => setCand({ key: n.jira_key, start: false })}
                    >
                      {`${count} канд.`}
                      <Chevron />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-icon"
                      title="Сопоставить"
                      aria-label={`Сопоставить ${n.jira_key}`}
                      onClick={() => setCand({ key: n.jira_key, start: true })}
                    >
                      <IconRefresh />
                    </button>
                  )}
                </td>
                <td>{formatDateTime(n.jira_created_at) || "—"}</td>
                <td className="cell-acts">
                  {/* Кебаб (KON-166 раунд 7): «ROS» - расчёт ROS, «Правила» - блок правил клиента;
                      «Вручную» (BF-14, Pre.UX-26) - модалка выбора для выборочного прогона */}
                  <NeedsRowMenu
                    need={n}
                    rulesOpen={expanded}
                    onRos={() => setRosNeed(n)}
                    onRules={() => setOpen(expanded ? null : n.jira_key)}
                    onManual={() =>
                      setCand((prev) => ({
                        key: n.jira_key,
                        start: false,
                        pickSeq: prev?.key === n.jira_key ? (prev.pickSeq ?? 0) + 1 : 1,
                      }))
                    }
                  />
                </td>
              </tr>
              {expanded && n.epic_key && (
                <tr className="needs__details is-selected" id={`rules-${n.jira_key}`}>
                  <td colSpan={10}>
                    <ClientRules epicKey={n.epic_key} needKey={n.jira_key} onClose={() => setOpen(null)} />
                  </td>
                </tr>
              )}
              {dupOpen === n.jira_key && (n.duplicates?.length ?? 0) > 0 && (
                /* Блок дублей (FR-014, KON-165): ключ на линии «Название», классификация (CR-023) */
                <tr className="needs__details dup-block">
                  <td colSpan={10}>
                    {n.duplicates!.map((d) => {
                      const id = `${n.jira_key}:${d.jira_key}`;
                      const value = cls[id] ?? d.classification;
                      return (
                        <div className="dup-item" key={d.jira_key}>
                          {d.jira_url ? (
                            <a className="dup-key" href={d.jira_url} target="_blank" rel="noreferrer">
                              {shortKey(d.jira_key)}
                            </a>
                          ) : (
                            <span className="dup-key">{shortKey(d.jira_key)}</span>
                          )}
                          <span className="dup-title" title={d.title}>{d.title}</span>
                          <span className="dup-type">{contractTypeLabel(d.contract_type)}</span>
                          <span className="dup-rate">
                            {d.rate_amount == null ? "—" : d.rate_amount.toLocaleString("ru-RU")}
                          </span>
                          <span className="dup-pct">{d.match_percent}%</span>
                          <span className="cls">
                            <button
                              type="button"
                              className="cls-btn"
                              aria-haspopup="listbox"
                              aria-expanded={clsOpen === id}
                              onClick={() => setClsOpen(clsOpen === id ? null : id)}
                            >
                              {value === "duplicate" ? "Дубль" : "Похожая"}
                              <Chevron />
                            </button>
                            {clsOpen === id && (
                              <span className="cls-menu" role="listbox" aria-label="Классификация связи">
                                {(["similar", "duplicate"] as const).map((v) => (
                                  <button
                                    type="button"
                                    key={v}
                                    onClick={() => { classify(n.jira_key, d, v); setClsOpen(null); }}
                                  >
                                    <span className="mark">{value === v ? "✓" : ""}</span>
                                    {v === "duplicate" ? "Дубль" : "Похожая"}
                                  </button>
                                ))}
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </td>
                </tr>
              )}
              {candOpen && (
                <tr className="needs__details is-selected" id={`cands-${n.jira_key}`}>
                  <td colSpan={10}>
                    <NeedCandidates
                      key={`${n.jira_key}:${cand!.start}`}
                      needKey={n.jira_key}
                      autoStart={cand!.start}
                      pickSignal={cand!.pickSeq}
                      need={n}
                      onAssigned={() => {
                        onChanged?.();
                        setRefresh((x) => x + 1);
                      }}
                      onTotal={(total) => setCounts((c) => (c[n.jira_key] === total ? c : { ...c, [n.jira_key]: total }))}
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
      </table>
      {rosNeed && <RosDialog need={rosNeed} onClose={() => setRosNeed(null)} />}
    </>
  );
}
