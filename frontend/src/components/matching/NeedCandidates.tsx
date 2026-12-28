import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, api } from "../../api/client";
import type { MatchItem, MatchState, NeedOut } from "../../api/types";
import { PAGE_SIZE, isAwaiting, isRunning } from "../../lib/matching";
import { formatDateTime } from "../../lib/needs";
import { usePolling } from "../../lib/usePolling";
import { useProviders } from "../../lib/useProviders";
import AssignDialog from "../AssignDialog";
import CvViewer from "../CvViewer";
import IconRefresh from "../IconRefresh";
import CandidateList from "./CandidateList";
import type { CandidateRow } from "./CandidateList";
import ManualPickDialog from "./ManualPickDialog";
import ProviderSelect from "./ProviderSelect";
import { HintLabel } from "../HintButton";
import MatchingInfo from "./MatchingInfo";
import RunPreviewDialog from "./RunPreviewDialog";
import RunStatusBar from "./RunStatusBar";

interface Props {
  needKey: string;
  autoStart: boolean; // открыт кнопкой «Сопоставить»: сразу ставим расчёт (кэш вернётся без LLM)
  pickSignal?: number; // BF-14: счётчик нажатий кебаба «Вручную»; изменение - открыть модалку выбора (в т.ч. при открытом блоке)
  onTotal?: (n: number) => void; // число кандидатов в результате - для колонки «Кандидаты» списка
  need?: NeedOut; // для окна «Назначить»: контекст и признак «ставка обязательна»
  onAssigned?: () => void; // назначение выполнено: список перечитывает потребность
}

// Скрининг идёт, только когда допустимых кандидатов больше размера глубокой оценки
const SCREEN_HINT =
  "Предварительная оценка по навыкам — быстрый отбор при большом числе кандидатов; при малом числе кандидатов не выполняется";

// Прогресс и ошибки выборочного прогона (BF-14): общий при этом не затронут
const MANUAL_NOTE = "Общий прогон доступен на переключателе «Общий».";
const MANUAL_NONE_TEXT =
  "Выборочный прогон ещё не запускался. Нажмите «Вручную» в кебаб-меню строки потребности.";

// Последний выбранный список по потребности (сессионный кэш): «Повторить» и перезапуск
// запускают тот же список (повторный POST, FR-050); после перезагрузки страницы список
// восстанавливается из результата прогона (items).
const lastKeys = new Map<string, string[]>();

export function toRow(i: MatchItem): CandidateRow {
  return {
    key: i.employee_key,
    name: i.full_name,
    status: i.status,
    isExternalBench: i.is_external_bench,
    // BF-14: поле есть только у выборочного прогона; undefined - строку «в общем прогоне» не показывать
    commonPercent: i.common_percent === undefined ? undefined : (i.common_percent ?? null),
    percent: i.percent,
    rationale: i.rationale,
    gaps: i.gaps ?? null,
    note: i.note,
    noteAuthor: i.note_author,
    noteUpdatedAt: i.note_updated_at,
    stale: i.stale,
    tags: (i.skills ?? []).slice(0, 6),
  };
}

// Штамп выборочного прогона (BF-14, Pre.UX-26 ревизия 3): без «Запустил: …»;
// во время расчёта и при ошибке штамп начинается пояснением «Выборочный прогон: …».
export function manualStamp(s: MatchState): string | null {
  if (s.status === "none") return null;
  if (isRunning(s.status) || isAwaiting(s)) {
    const at = formatDateTime(s.started_at ?? s.calculated_at);
    return `Выборочный прогон: расчёт запущен${at ? ` ${at}` : ""}.`;
  }
  if (s.status === "failed") {
    const at = formatDateTime(s.started_at ?? s.calculated_at);
    return `Выборочный прогон: запуск${at ? ` ${at}` : ""} завершился ошибкой.`;
  }
  const stale = s.stale && !isRunning(s.status) ? " Результат устарел!" : "";
  return `${formatDateTime(s.calculated_at)}${s.model ? `, ${s.model}` : ""}. Оценено ${s.evaluated} из ${s.candidates_total}.${stale}`;
}

// Блок «Кандидаты» потребности (FR-036, FR-005): расчёт в фоне, опрос, подтверждение внешней
// отправки (FR-023). BF-14 (Pre.UX-26): в блоке живут оба прогона - общий и выборочный;
// переключатель «Общий / Вручную», точка входа выборочного - кебаб «Вручную» (FR-048-FR-050).
export default function NeedCandidates({ needKey, autoStart, pickSignal, onTotal, need, onAssigned }: Props) {
  const [data, setData] = useState<MatchState | null>(null);
  const [items, setItems] = useState<MatchItem[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewRun, setPreviewRun] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [view, setView] = useState<{ key: string; name?: string } | null>(null);
  const [assign, setAssign] = useState<{ key: string; name: string } | null>(null);
  // BF-14: второй слот результата - последний выборочный прогон (история не ведётся)
  const [manual, setManual] = useState<MatchState | null>(null);
  const [manualItems, setManualItems] = useState<MatchItem[]>([]);
  const [manualError, setManualError] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false); // модалка выбора сотрудников
  const [tab, setTab] = useState<"common" | "manual">("common");
  const { providers, providerId, setProviderId } = useProviders();
  const itemsLen = useRef(0);
  itemsLen.current = items.length;
  const manualLen = useRef(0);
  manualLen.current = manualItems.length;
  const started = useRef(false);

  const apply = useCallback((s: MatchState) => {
    setData(s);
    setItems(s.items ?? []);
    setError("");
  }, []);

  const fail = useCallback((e: unknown, fallback: string) => {
    setError(e instanceof ApiError ? e.message : fallback);
  }, []);

  const applyManual = useCallback((s: MatchState) => {
    setManual(s);
    setManualItems(s.items ?? []);
    setManualError("");
  }, []);

  const failManual = useCallback((e: unknown, fallback: string) => {
    setManualError(e instanceof ApiError ? e.message : fallback);
  }, []);

  const reload = useCallback(async () => {
    try {
      apply(await api.matchState(needKey, Math.min(100, Math.max(PAGE_SIZE, itemsLen.current)), 0));
    } catch (e) {
      fail(e, "Не удалось загрузить кандидатов");
    }
  }, [needKey, apply, fail]);

  const reloadManual = useCallback(async () => {
    try {
      applyManual(await api.manualMatchState(needKey, Math.min(100, Math.max(PAGE_SIZE, manualLen.current)), 0));
    } catch (e) {
      failManual(e, "Не удалось загрузить выборочный прогон");
    }
  }, [needKey, applyManual, failManual]);

  async function run(action: () => Promise<MatchState>, failText: string) {
    setBusy(true);
    try {
      apply(await action());
    } catch (e) {
      fail(e, failText);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (autoStart) void run(() => api.startMatch(needKey, { provider_id: providerId }), "Не удалось запустить сопоставление");
    else void reload();
    void reloadManual();
  }, []);

  usePolling(isRunning(data?.status), reload);
  usePolling(isRunning(manual?.status), reloadManual);

  // BF-14: нажатие кебаба «Вручную» при открытом блоке - открыть модалку выбора (сигнал от NeedsTable)
  useEffect(() => {
    if (pickSignal !== undefined) setPickerOpen(true);
  }, [pickSignal]);

  useEffect(() => {
    if (data && data.status !== "none" && data.total > 0) onTotal?.(data.total);
  }, [data?.status, data?.total]);

  // Прогон ждёт подтверждения - сразу показываем предпросмотр (один раз на прогон);
  // у выборочного при этом активна вкладка «Вручную»
  useEffect(() => {
    if (data && isAwaiting(data) && data.run_id && data.run_id !== dismissed) setPreviewRun(data.run_id);
  }, [data, dismissed]);
  useEffect(() => {
    if (manual && isAwaiting(manual) && manual.run_id && manual.run_id !== dismissed) {
      setTab("manual");
      setPreviewRun(manual.run_id);
    }
  }, [manual, dismissed]);

  async function more() {
    setBusy(true);
    try {
      const s = await api.matchState(needKey, PAGE_SIZE, items.length);
      setData(s);
      setItems((prev) => [...prev, ...(s.items ?? [])]);
    } catch (e) {
      fail(e, "Не удалось загрузить кандидатов");
    } finally {
      setBusy(false);
    }
  }

  async function moreManual() {
    setManualBusy(true);
    try {
      const s = await api.manualMatchState(needKey, PAGE_SIZE, manualItems.length);
      setManual(s);
      setManualItems((prev) => [...prev, ...(s.items ?? [])]);
    } catch (e) {
      failManual(e, "Не удалось загрузить выборочный прогон");
    } finally {
      setManualBusy(false);
    }
  }

  // Запуск выборочного прогона (FR-048): явный список, 202 сразу возвращает состояние
  async function startManual(keys: string[]) {
    const list = [...new Set(keys)];
    lastKeys.set(needKey, list);
    setPickerOpen(false);
    setTab("manual");
    setManualBusy(true);
    setManualError("");
    try {
      applyManual(await api.startManualMatch(needKey, { employee_keys: list, provider_id: providerId ?? null }));
    } catch (e) {
      setManualError(e instanceof ApiError ? e.message : "Не удалось запустить расчёт");
    } finally {
      setManualBusy(false);
    }
  }

  // Список для «Повторить»/перезапуска: последний выбранный или состав результата прогона
  function restartKeys(): string[] {
    const remembered = lastKeys.get(needKey);
    if (remembered?.length) return remembered;
    return manualItems.map((i) => i.employee_key);
  }

  async function restartManual() {
    const keys = restartKeys();
    if (keys.length === 0) {
      setPickerOpen(true); // список неизвестен - выбор сотрудников заново
      return;
    }
    void startManual(keys);
  }

  const running = isRunning(data?.status) || isAwaiting(data);
  const none = !data || data.status === "none";
  const total = data?.total ?? 0;
  const remaining = data?.remaining ?? 0;
  const manualRunning = isRunning(manual?.status) || isAwaiting(manual);
  const manualTotal = manual?.total ?? 0;
  // Счётчики переключателя: числа кандидатов каждого прогона (Pre.UX-26 ревизия 3)
  const commonCount = data && data.status !== "none" ? data.total : 0;
  const manualCount = manual && manual.status !== "none" ? manual.total : 0;
  const commonStamp =
    data?.calculated_at && data.status !== "none" ? (
      <span className="candidates-block__calc" title={SCREEN_HINT}>
        {formatDateTime(data.calculated_at)}
        {data.model ? `, ${data.model}` : ""}. Оценено {data.evaluated} из {data.candidates_total}.
        {data.stale && !isRunning(data.status) && <span className="calc-stale"> Результат устарел!</span>}
      </span>
    ) : null;
  const stamp = tab === "common" ? commonStamp : stampManual(manual, manualError);

  return (
    <div className="candidates-block">
      <div className="candidates-block__head">
        <HintLabel>
          <strong>Кандидаты на {needKey}</strong>
          <MatchingInfo />
        </HintLabel>
        {/* [BF-14]: переключатель «Общий / Вручную» - выборочный прогон живёт рядом с общим */}
        <span className="runseg" role="tablist" aria-label="Прогоны сопоставления">
          <button
            type="button"
            className={tab === "common" ? "on" : undefined}
            aria-selected={tab === "common"}
            onClick={() => setTab("common")}
          >
            Общий <span className="runseg__cnt">{commonCount}</span>
          </button>
          <button
            type="button"
            className={tab === "manual" ? "on" : undefined}
            aria-selected={tab === "manual"}
            onClick={() => setTab("manual")}
          >
            Вручную <span className="runseg__cnt">{manualCount}</span>
          </button>
        </span>
        {/* Подсказка расчёта в строке заголовка; «Результат устарел!» - только здесь (KON-166 раунды 7–8) */}
        {stamp}
        <span className="candidates-block__ctl">
          <ProviderSelect providers={providers} value={providerId} onChange={setProviderId} disabled={busy || running || manualBusy || manualRunning} />
          {tab === "common" && none && !running && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void run(() => api.startMatch(needKey, { provider_id: providerId }), "Не удалось запустить сопоставление")}
            >
              Сопоставить
            </button>
          )}
          {tab === "common" && !none && (
            <button
              type="button"
              className="btn-icon"
              disabled={busy || running}
              title="Пересчитать"
              aria-label="Пересчитать"
              onClick={() =>
                void run(() => api.startMatch(needKey, { provider_id: providerId, force: true }), "Не удалось запустить расчёт")
              }
            >
              <IconRefresh />
            </button>
          )}
          {/* [BF-14]: перезапуск выборочного прогона - тот же список (FR-050); заменяет предыдущий */}
          {tab === "manual" && manual && manual.status !== "none" && (
            <button
              type="button"
              className="btn-icon"
              disabled={manualBusy || manualRunning}
              title="Перезапустить выборочный прогон"
              aria-label="Перезапустить выборочный прогон"
              onClick={() => void restartManual()}
            >
              <IconRefresh />
            </button>
          )}
        </span>
      </div>

      {tab === "common" && (
        <>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!data && !error && <p className="muted">Загрузка…</p>}
          {data && (
            <RunStatusBar
              state={data}
              onOpenPreview={() => data.run_id && setPreviewRun(data.run_id)}
              onRetried={() => void reload()}
            />
          )}
          {data && data.status === "none" && !running && !error && <p className="muted">Сопоставление ещё не выполнялось.</p>}

          {data && items.length > 0 && (
            <CandidateList
              rows={items.map(toRow)}
              headless
              onResume={(key, name) => setView({ key, name })}
              onAssign={(key, name) => setAssign({ key, name: name ?? key })}
            />
          )}
          {data && items.length === 0 && !running && data.status !== "none" && !error && (
            <p className="empty">Подходящих кандидатов нет. Можно перейти к смене статуса потребности на «Кандидатов нет».</p>
          )}

          {data && (items.length > 0 || data.can_evaluate_next) && (
            <div className="pager">
              {items.length > 0 && (
                <span>
                  Показано {items.length} из {total}
                </span>
              )}
              <button type="button" disabled={busy || items.length >= total} onClick={() => void more()}>
                Показать ещё
              </button>
              {data.can_evaluate_next && (
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => void run(() => api.matchNext(needKey, providerId), "Не удалось запустить оценку")}
                >
                  Оценить следующих
                  {data.deep_size ? ` (${Math.min(data.deep_size, remaining || data.deep_size)}, осталось ${remaining})` : ""}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {tab === "manual" && (
        <>
          {manualError && (
            <div className="runstatus">
              <p>
                <span className="error" role="alert">
                  Не удалось запустить расчёт: {manualError}. Выбранные сотрудники не оценены.
                </span>
              </p>
              {data?.calculated_at && data.status !== "none" && (
                <p className="muted">
                  Общий прогон не затронут: {data.total} канд. от {formatDateTime(data.calculated_at)} доступны на переключателе «Общий».
                </p>
              )}
              <div className="acts">
                <button
                  type="button"
                  className="primary"
                  disabled={manualBusy}
                  onClick={() => (restartKeys().length > 0 ? void startManual(restartKeys()) : setPickerOpen(true))}
                >
                  Повторить
                </button>
                <button type="button" disabled={manualBusy} onClick={() => setPickerOpen(true)}>
                  Выбрать других сотрудников
                </button>
              </div>
            </div>
          )}
          {!manual && !manualError && <p className="muted">Загрузка…</p>}
          {manual && !manualError && (
            <>
              <RunStatusBar
                state={manual}
                note={MANUAL_NOTE}
                onOpenPreview={() => manual.run_id && setPreviewRun(manual.run_id)}
                onRetried={() => void reloadManual()}
              />
              {manual.status === "none" && !manualRunning && <p className="muted">{MANUAL_NONE_TEXT}</p>}
              {manualItems.length > 0 && (
                <CandidateList
                  rows={manualItems.map(toRow)}
                  headless
                  onResume={(key, name) => setView({ key, name })}
                  onAssign={(key, name) => setAssign({ key, name: name ?? key })}
                />
              )}
              {manualItems.length === 0 && !manualRunning && manual.status !== "none" && (
                <p className="muted">Выбранные сотрудники не оценены.</p>
              )}
              {manualItems.length > 0 && (
                <div className="pager">
                  <span>
                    Показано {manualItems.length} из {manualTotal}
                  </span>
                  <button type="button" disabled={manualBusy || manualItems.length >= manualTotal} onClick={() => void moreManual()}>
                    Показать ещё
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {previewRun && (
        <RunPreviewDialog
          runId={previewRun}
          onClose={() => {
            setDismissed(previewRun);
            setPreviewRun(null);
          }}
          onConfirmed={() => {
            setPreviewRun(null);
            void reload();
            void reloadManual();
          }}
          onCancelled={() => {
            setDismissed(previewRun);
            setPreviewRun(null);
            void reload();
            void reloadManual();
          }}
        />
      )}
      {pickerOpen && (
        <ManualPickDialog needKey={needKey} onClose={() => setPickerOpen(false)} onSubmit={(keys) => void startManual(keys)} />
      )}
      {assign && (
        <AssignDialog
          needKey={needKey}
          need={need}
          employeeKey={assign.key}
          employeeName={assign.name}
          onClose={() => setAssign(null)}
          onPartial={() => onAssigned?.()}
          onDone={() => {
            setAssign(null);
            onAssigned?.();
          }}
        />
      )}
      {view && <CvViewer employeeKey={view.key} employeeName={view.name} onClose={() => setView(null)} />}
    </div>
  );
}

// Штамп вкладки «Вручную»; нет состояния - штампа нет. При ошибке запуска штамп начинается
// пояснением «Выборочный прогон: …» (Pre.UX-26 ревизия 2, п. 5); серверный сброс не создавал
// прогона - честной метки времени нет, идём без неё.
function stampManual(manual: MatchState | null, manualError = "") {
  if (manualError)
    return <span className="candidates-block__calc">Выборочный прогон: запуск завершился ошибкой.</span>;
  if (!manual) return null;
  const text = manualStamp(manual);
  if (text === null) return null;
  return <span className="candidates-block__calc">{text}</span>;
}
