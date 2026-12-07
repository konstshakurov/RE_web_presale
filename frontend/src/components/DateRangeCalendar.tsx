import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";

// Popup-календарь диапазона (Pre.UX-22, решение владельца 07.12; поведение по эталонному JS
// design/KON-166/variant_a.html): панель как .dd-list/.menu (272px, под полем по левому краю),
// сетка 7×6 с Пн, дни 14px/450, неделя 13px, «сегодня» синий 600 + внутренний контур 1px,
// края диапазона tint-strong/синие 600, между — tint, выходные и соседние месяцы приглушены;
// выбор двух кликов с авто-перестановкой (второй клик раньше первого — swap), quick-кнопки
// сбрасываются (страница пересчитывает активность пресета), закрытие: клик вне / Esc /
// завершение выбора. aria-haspopup="dialog"/aria-expanded/role="dialog". Обе темы — токены.

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parse(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}
function same(a: Date | null, b: Date | null): boolean {
  return !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

interface Props {
  from: string; // "YYYY-MM-DD" или ""
  to: string;
  onPick: (from: string, to: string) => void; // полный выбор (оба заполнены)
  onFrom: (from: string) => void; // промежуточный выбор (to пуст)
}
// Обёртка поля дат + popup. Контролируемая страница передаёт from/to и колбэки.
export default function DateRangeCalendar({ from, to, onPick, onFrom }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = parse(from) ?? parse(to) ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  // Ручной ввод: draft держит частичный текст, наружу уходят только валидные/пустые даты
  // (частичные не дёргают запросы страницы). Синхронизация из пропов — только внешние
  // изменения (календарь/сброс): эхо-ответ (проп равен последнему отправленному) игнорируется.
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const lastFrom = useRef(from);
  const lastTo = useRef(to);
  useEffect(() => {
    if (from !== lastFrom.current) { setDraftFrom(from); lastFrom.current = from; }
  }, [from]);
  useEffect(() => {
    if (to !== lastTo.current) { setDraftTo(to); lastTo.current = to; }
  }, [to]);
  const emit = (f: string, t: string) => {
    const vf = /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : "";
    const vt = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
    onFrom(vf);
    onPick(vf, vt);
  };
  const wrapRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      // клиентский DOM (svg внутри кнопок) — как в эталоне: composedPath + contains
      const path = e.composedPath?.() ?? [];
      if (path.some((n) => n instanceof HTMLElement && n.closest?.(".cal-wrap"))) return;
      if (wrapRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const d = parse(from) ?? parse(to) ?? new Date();
    setView(new Date(d.getFullYear(), d.getMonth(), 1));
  }, [open, from, to]);

  function close(refocus = false) {
    if (!open) return;
    setOpen(false);
    if (refocus) fieldRef.current?.querySelector<HTMLElement>(".f-date")?.focus();
  }
  function pick(d: Date) {
    const f = parse(from);
    const t = parse(to);
    if (!f || (f && t)) {
      lastFrom.current = fmt(d); lastTo.current = "";
      setDraftFrom(fmt(d));
      setDraftTo("");
      onFrom(fmt(d));
      setView(new Date(d.getFullYear(), d.getMonth(), 1));
    } else if (d < f) {
      lastFrom.current = fmt(d); lastTo.current = from;
      setDraftFrom(fmt(d)); setDraftTo(from);
      onPick(fmt(d), from);
      close(true);
    } else {
      lastFrom.current = from; lastTo.current = fmt(d);
      setDraftFrom(from); setDraftTo(fmt(d));
      onPick(from, fmt(d));
      close(true);
    }
  }

  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7)); // с понедельника
  const today = new Date();
  const fD = parse(from);
  const tD = parse(to);

  const cells: ReactNode[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const isWe = (d.getDay() + 6) % 7 >= 5;
    const isOut = d.getMonth() !== view.getMonth();
    const isToday = same(d, today);
    const isSel = same(d, fD) || same(d, tD);
    const isInRange = fD && tD && d > fD && d < tD;
    const cls = [
      isWe ? "we" : "",
      isOut ? "out" : "",
      isToday ? "today" : "",
      isSel ? "sel" : isInRange ? "inrange" : "",
    ].filter(Boolean).join(" ");
    cells.push(
      <button
        key={i}
        type="button"
        className={cls}
        aria-label={fmt(d)}
        onClick={() => pick(d)}
      >
        {d.getDate()}
      </button>,
    );
  }

  function onFieldKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
    if (e.key === "Enter" && !open) { e.preventDefault(); setOpen(true); }
    if (e.key === "Escape" && open) { e.stopPropagation(); close(true); }
  }
  function onPopKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") { e.stopPropagation(); close(true); }
  }

  return (
    <div className="cal-wrap" ref={wrapRef}>
      <div
        ref={fieldRef}
        className="f-dates"
        role="group"
        aria-label="Создана, диапазон дат"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { if (!open) setOpen(true); else close(false); }}
        onKeyDown={onFieldKeyDown}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
          <rect x="2.2" y="3.6" width="11.6" height="10" rx="1.5" />
          <path d="M2.2 7h11.6M5.6 1.8v3.2M10.4 1.8v3.2" />
        </svg>
        <input
          className="f-date"
          type="text"
          size={10}
          maxLength={10}
          aria-label="Создана с"
          placeholder="YYYY-MM-DD"
          value={draftFrom}
          onChange={(e) => {
            const v = e.target.value;
            setDraftFrom(v);
            lastFrom.current = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
            // ручной ввод «с» НЕ сбрасывает «по» (только календарный промежуточный выбор сбрасывает)
            onPick(lastFrom.current, to);
          }}
        />
        <span aria-hidden="true">
          —
        </span>
        <input
          className="f-date"
          type="text"
          size={10}
          maxLength={10}
          aria-label="Создана по"
          placeholder="YYYY-MM-DD"
          value={draftTo}
          onChange={(e) => {
            const v = e.target.value;
            setDraftTo(v);
            lastTo.current = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
            onPick(from, lastTo.current);
          }}
        />
      </div>
      <div className="cal-pop" role="dialog" aria-label="Выбор диапазона дат" hidden={!open} onKeyDown={onPopKeyDown}>
        <div className="cal-head">
          <button type="button" className="cal-nav" aria-label="Предыдущий месяц" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7.5 3-3.5 3 3.5 3" /></svg>
          </button>
          <span className="cal-title">{MONTHS[view.getMonth()]} {view.getFullYear()}</span>
          <button type="button" className="cal-nav" aria-label="Следующий месяц" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 3 3.5 3-3.5 3" /></svg>
          </button>
        </div>
        <div className="cal-grid">
          {WEEKDAYS.map((w) => <span key={w} className="cal-dow">{w}</span>)}
          {cells}
        </div>
      </div>
    </div>
  );
}

// Мобильные утилиты экспортируются для страницы
export { fmt as calFmt, parse as calParse };
