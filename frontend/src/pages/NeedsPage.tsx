import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ApiError, api } from "../api/client";
import type { NeedSort, NeedsPage as NeedsData, SortOrder, StatusGroup, SyncStamp } from "../api/types";
import NeedsTable from "../components/NeedsTable";
import DropdownSelect from "../components/DropdownSelect";
import ActIcon from "../components/ActIcon";
import EmployeeSyncBar from "../components/EmployeeSyncBar";
import IconClose from "../components/IconClose";
import { refreshErrorText } from "../lib/needs";

const GROUP_KEY = "needs.group"; // выбор фильтра запоминается (FR-035)
const SEARCH_DEBOUNCE_MS = 350;
const LIMITS = [50, 100, 200, 500]; // API: limit <= 500

// «Субподряд» -> «Суб» на чипе группы (FR-035, CR-022 п. 3.9; имя группы задаётся в «Настройках»)
function groupLabel(name: string): string {
  return name === "Субподряд" ? "Суб" : name;
}

// Локальная дата в формате гггг-мм-дд (FR-034 v1.4)
function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Диапазон быстрой кнопки: «Сегодня», последние 7/30 дней включительно
function presetRange(days: number): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { from: isoDate(from), to: isoDate(to) };
}

function savedGroup(): string | null {
  try {
    return localStorage.getItem(GROUP_KEY);
  } catch {
    return null;
  }
}

// Выпадающий календарь (Pre.Dev-69, решение владельца 02.12): нативный индикатор webkit скрыт,
// выпадение вызывается программно через showPicker(); Chrome/Edge — всплывающий календарь,
// старые браузеры — просто фокус. Требует пользовательского жеста, ошибки глотаются.
function openPicker(el: HTMLInputElement | null) {
  try {
    el?.showPicker();
  } catch {
    el?.focus();
  }
}

// Стартовая группа - «Без кандидата», если есть; иначе первая реальная, иначе «Все статусы».
function startGroup(groups: StatusGroup[]): string {
  const saved = savedGroup();
  if (saved && groups.some((g) => g.key === saved)) return saved;
  const real = groups.filter((g) => g.id !== null && g.id !== undefined);
  return (real.find((g) => g.name === "Без кандидата") ?? real[0])?.key ?? "all";
}

export default function NeedsPage() {
  const [groups, setGroups] = useState<StatusGroup[] | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [data, setData] = useState<NeedsData | null>(null);
  const [sync, setSync] = useState<SyncStamp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [info, setInfo] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [sort, setSort] = useState<NeedSort>("created");
  const [order, setOrder] = useState<SortOrder>("desc");
  const [limit, setLimit] = useState(100);
  const [offset, setOffset] = useState(0);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const loadGroups = useCallback(async (): Promise<StatusGroup[]> => {
    try {
      const g = await api.needGroups();
      const list = g.groups ?? [];
      setGroups(list);
      setSync(g.sync);
      return list;
    } catch {
      setGroups([]); // без групп работает «Все статусы»
      return [];
    }
  }, []);

  useEffect(() => {
    void loadGroups().then((g) => setGroup(startGroup(g)));
  }, [loadGroups]);

  const loadNeeds = useCallback(async () => {
    if (group === null) return;
    if (createdFrom && createdTo && createdFrom > createdTo) return; // диапазон неверен - не запрашиваем
    const id = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const page = await api.needs({ group, q: query, createdFrom, createdTo, sort, order, limit, offset });
      if (id !== seq.current) return;
      if (!Array.isArray(page?.items)) throw new Error("bad response");
      setData(page);
      setSync(page.sync);
    } catch (e) {
      if (id !== seq.current) return;
      setError(e instanceof ApiError ? e.message : "Не удалось загрузить потребности");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [group, query, createdFrom, createdTo, sort, order, limit, offset]);

  useEffect(() => {
    void loadNeeds();
  }, [loadNeeds]);

  function pickGroup(key: string) {
    try {
      localStorage.setItem(GROUP_KEY, key);
    } catch {
      /* хранилище недоступно - выбор не запоминается */
    }
    setOffset(0);
    setGroup(key);
  }

  // Enter применяет поиск сразу; ввод - через 350 мс паузы (effect ниже); очистка - сразу.
  function applySearch(v: string) {
    const q = v.trim();
    setQuery((prev) => {
      if (prev !== q) setOffset(0);
      return q;
    });
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    applySearch(search);
  }

  useEffect(() => {
    if (search.trim() === "") {
      applySearch("");
      return;
    }
    const t = setTimeout(() => applySearch(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  // Клик по заголовку: тот же столбец - меняет направление, другой - сначала новые сверху.
  function onSort(field: NeedSort) {
    setOffset(0);
    if (field === sort) setOrder(order === "desc" ? "asc" : "desc");
    else {
      setSort(field);
      setOrder("desc");
    }
  }

  const rangeInvalid = createdFrom !== "" && createdTo !== "" && createdFrom > createdTo;
  const rangeSet = createdFrom !== "" || createdTo !== "";

  // Быстрые кнопки (FR-034 v1.4): активна та, чей диапазон совпадает с выбранным
  const PRESETS: { label: string; days: number }[] = [
    { label: "Сегодня", days: 0 },
    { label: "7 дней", days: 6 },
    { label: "30 дней", days: 29 },
  ];
  const activePreset = PRESETS.find(
    (p) => createdFrom === presetRange(p.days).from && createdTo === presetRange(p.days).to,
  );

  function applyPreset(days: number) {
    const { from, to } = presetRange(days);
    setOffset(0);
    setCreatedFrom(from);
    setCreatedTo(to);
  }

  function resetDates() {
    setOffset(0);
    setCreatedFrom("");
    setCreatedTo("");
  }

  async function onRefresh() {
    setRefreshing(true);
    setRefreshError("");
    setInfo("");
    try {
      const r = await api.refresh("needs");
      setSync(r.sync);
      if (r.busy) setInfo("Опрос уже идёт, повторно не запускался");
      await Promise.all([loadGroups(), loadNeeds()]);
    } catch (e) {
      if (!(e instanceof ApiError)) setRefreshError("Не удалось обновить данные");
      else if (e.status !== 401) setRefreshError(refreshErrorText(e.detail?.state, e.message)); // 401 - конец сессии, уводит ProtectedRoute
    } finally {
      setRefreshing(false);
    }
  }

  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + limit, total);
  const paused = sync?.paused || sync?.state === "paused";

  return (
    <section>
      <EmployeeSyncBar
        title="Потребности"
        sync={sync}
        refreshing={refreshing}
        onRefresh={() => void onRefresh()}
        error={refreshError}
        info={info}
      />

      <nav className="filter" aria-label="Группы статусов">
        {(groups ?? []).map((g) => (
          <button
            key={g.key}
            type="button"
            className={g.key === group ? "filter__item filter__item--active" : "filter__item"}
            aria-pressed={g.key === group}
            onClick={() => pickGroup(g.key)}
          >
            {groupLabel(g.name)} <span className="filter__count">{g.count}</span>
          </button>
        ))}
      </nav>

      <div className="c2 dense nfilters">
        <form className="gn" onSubmit={onSearch} role="search">
          <div className="nsearch">
            <span className="lead" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.6 10.6 3.9 3.9" />
              </svg>
            </span>
            <input
              id="needs-q"
              type="search"
              aria-label="Поиск по ключу и названию"
              placeholder="Ключ или название"
              value={search}
              maxLength={200}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search !== "" && (
              <button type="button" className="clr" title="Очистить поиск" aria-label="Очистить поиск" onClick={() => setSearch("")}>
                <IconClose size={13} />
              </button>
            )}
          </div>
          <div className="datebox" role="group" aria-label="Создана, диапазон дат">
            <button
              type="button"
              className="datebox__pick"
              title="Открыть календарь"
              aria-label="Открыть календарь"
              onClick={() => openPicker(fromRef.current)}
            >
              <ActIcon name="calendar" size={16} />
            </button>
            <input
              ref={fromRef}
              type="date"
              aria-label="Создана с"
              value={createdFrom}
              max={createdTo || undefined}
              onClick={(e) => openPicker(e.currentTarget)}
              onChange={(e) => {
                setOffset(0);
                setCreatedFrom(e.target.value);
              }}
            />
            <span className="datebox__dash" aria-hidden="true">
              —
            </span>
            <input
              ref={toRef}
              type="date"
              aria-label="Создана по"
              value={createdTo}
              min={createdFrom || undefined}
              onClick={(e) => openPicker(e.currentTarget)}
              onChange={(e) => {
                setOffset(0);
                setCreatedTo(e.target.value);
              }}
            />
          </div>
          <div className="f-quick" role="group" aria-label="Быстрый выбор периода">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={activePreset?.label === p.label ? "qbtn on" : "qbtn"}
                aria-pressed={activePreset?.label === p.label}
                onClick={() => applyPreset(p.days)}
              >
                {p.label}
              </button>
            ))}
            <button type="button" className="qbtn" disabled={!rangeSet} onClick={resetDates}>
              Сбросить даты
            </button>
          </div>
          {rangeInvalid && (
            <span className="error" role="alert">
              Дата «с» позже даты «по»
            </span>
          )}
        </form>
      </div>

      {loading && !data && <p className="muted">Загрузка…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {data && !error && (
        <>
          {data.items.length === 0 ? (
            <div className="empty">
              <p>Нет данных</p>
              {paused && (
                <p className="muted">
                  Опрос Jira приостановлен: нет активных пользователей. Нажмите «Обновить», чтобы получить данные сейчас.
                </p>
              )}
            </div>
          ) : (
            <NeedsTable items={data.items} sort={{ sort, order }} onSort={onSort} onChanged={() => void Promise.all([loadGroups(), loadNeeds()])} />
          )}
          <div className="pager pager--page">
            {/* Пейджер (Pre.Dev-68): посимвольно по эталону KON-166 — счётчик «1–N из M» слева,
                кнопки «Назад/Вперёд» и селект «На странице» справа */}
            <span>
              {from}–{to} из {total.toLocaleString("ru-RU")}
            </span>
            <span className="pg-btns">
              <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>
                Назад
              </button>
              <button type="button" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>
                Вперёд
              </button>
            </span>
            <div className="pager-perpage">
              <span id="needs-perpage-label">На странице</span>
              <DropdownSelect
                labelledBy="needs-perpage-label"
                value={String(limit)}
                size="pg"
                options={LIMITS.map((l) => ({ value: String(l), label: String(l) }))}
                onChange={(v) => {
                  setLimit(Number(v));
                  setOffset(0);
                }}
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
