import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

export interface DropdownOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  /** id триггера (бывший id селекта): связка label htmlFor / aria-describedby */
  id?: string;
  /** Приглушённый текст кнопки, когда value пустой (эталон KON-168: «Выберите статус») */
  placeholder?: string;
  disabled?: boolean;
  /** aria-label кнопки и списка (когда видимой подписи нет) */
  ariaLabel?: string;
  /** id элемента с видимой подписью (aria-labelledby, альтернатива ariaLabel) */
  labelledBy?: string;
  /** aria-describedby триггера (подсказка под полем) */
  describedBy?: string;
  title?: string;
  /** Вид кнопки = закрытый селект своего места (эталон Pre.UX-21): 34px (модалки/«Настройки»),
      36px (поля фильтров), pg — авто-высота пейджера (padding 5px) */
  size?: "34" | "36" | "pg";
  /** Ширина кнопки: например «100%» или «230px» (по умолчанию — по содержимому) */
  width?: string;
  /** Растянуть кнопку на всю ширину контейнера (когда ширина задаёт CSS, а не проп) */
  fill?: boolean;
}

// Шеврон dropdown — 11px, как в эталоне Pre.UX-21 (/dd, dd-btn .chev svg).
function Chevron() {
  return (
    <span className="chev" aria-hidden="true">
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3.5 4.5 2.5 3 2.5-3" />
      </svg>
    </span>
  );
}

/**
 * Кастомный dropdown (Pre.UX-21, REW-89 — решение владельца 03.12.2026, вариант А):
 * нативный popup селекта рендерится браузером (~16px) и не управляется CSS — все селекты
 * интерфейса заменены списком, рендеримым страницей. Вид и поведение — по эталонам:
 * кнопка = вид закрытого селекта (шрифт 14px, шеврон 12px от края, фон --field-bg, контур
 * --border, фокус синий) + aria-haspopup="listbox"/aria-expanded; список: фон --panel,
 * тень, радиус 8, отступ 4px от поля; опции 14px × ~34px; выбранная — ✓ + tint-strong;
 * hover — tint; клавиатура: ↑/↓ — фокус по опциям, Enter — выбор, Esc — закрыть
 * (фокус возвращается на кнопку), Tab — закрыть; клик мимо — закрытие.
 * role="listbox"/"option", aria-selected.
 */
export default function DropdownSelect({
  value,
  onChange,
  options,
  id,
  placeholder,
  disabled = false,
  ariaLabel,
  labelledBy,
  describedBy,
  title,
  size = "34",
  width,
  fill = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  const current = options.find((o) => o.value === value);
  const label = current ? current.label : (placeholder ?? "");

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  }, []);

  // Клик мимо — закрытие (как у кебаб-меню)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  // Открытие: фокус на выбранной опции (или первой)
  useEffect(() => {
    if (!open) return;
    const opts = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    const el = opts && (Array.from(opts).find((o) => o.getAttribute("aria-selected") === "true") ?? opts[0]);
    el?.focus();
  }, [open]);

  function toggle() {
    if (disabled) return;
    setOpen((o) => !o);
  }

  function pick(v: string) {
    onChange(v);
    close(true);
  }

  // Навигация по опциям: ArrowDown/ArrowUp циклически, Enter — выбор, Esc — закрыть,
  // Tab — закрыть без выбора.
  function onOptionKeyDown(e: ReactKeyboardEvent<HTMLElement>, index: number) {
    const opts = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      opts[(index + 1) % opts.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      opts[(index - 1 + opts.length) % opts.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      opts[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      opts[opts.length - 1]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (opts[index]) pick(opts[index].dataset.value ?? "");
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      close();
    }
  }

  function onButtonKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      // фокус уже переведён в список эффектом открытия
      e.preventDefault();
      const opts = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
      const i = opts.findIndex((o) => o === document.activeElement);
      if (i >= 0) opts[e.key === "ArrowDown" ? (i + 1) % opts.length : (i - 1 + opts.length) % opts.length]?.focus();
      else opts[e.key === "ArrowDown" ? 0 : opts.length - 1]?.focus();
    }
  }

  return (
    <div
      className={`dd${size === "34" ? " dd-34" : size === "36" ? " dd-36" : " dd-pg"}${fill || width ? " dd-full" : ""}`}
      ref={rootRef}
      style={width ? { width } : undefined}
    >
      <button
        type="button"
        id={id}
        ref={btnRef}
        className="dd-btn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        title={title}
        data-empty={!current ? "true" : undefined}
        onClick={toggle}
        onKeyDown={onButtonKeyDown}
      >
        <span className="dd-val">{label}</span>
        <Chevron />
      </button>
      {open && (
        <ul className="dd-list" id={listboxId} role="listbox" aria-label={ariaLabel} ref={listRef}>
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              tabIndex={-1}
              className="dd-opt"
              data-value={o.value}
              aria-selected={o.value === value}
              onClick={() => pick(o.value)}
              onKeyDown={(e) => onOptionKeyDown(e, i)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
