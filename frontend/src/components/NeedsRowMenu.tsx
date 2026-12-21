import { useEffect, useId, useRef, useState } from "react";

import type { NeedOut } from "../api/types";
import { rosVisible } from "../lib/ros";

interface Props {
  need: NeedOut;
  rulesOpen: boolean;
  onRos: () => void;
  onRules: () => void;
  onManual: () => void;
}

// Кебаб-меню строки «Потребности» (KON-166 раунд 7): «ROS» - расчёт ROS специалиста (FR-041),
// «Правила» - блок правил клиента (FR-015); пункты - серые, иконка + текст. Паттерн RowMenu:
// меню в 4px от кебаба, фокус на первом пункте, Esc и щелчок мимо - закрыть.
// BF-14 (Pre.UX-26): третий пункт «Вручную» - модалка выбора сотрудников для выборочного
// прогона (FR-048); единственная точка входа, третьей иконки в столбце «Кандидаты» нет.
export default function NeedsRowMenu({ need, rulesOpen, onRos, onRules, onManual }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const kebab = useRef<HTMLButtonElement>(null);
  const showRos = rosVisible(need.status);
  const showRules = !!need.epic_key;
  const showManual = true; // «Вручную» - у любой потребности (точка входа одна - кебаб, BF-14)

  // Фокус на первом пункте при открытии; Esc и щелчок мимо - закрыть
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>(".menu__item")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      kebab.current?.focus();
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

  function pick(action: () => void) {
    setOpen(false);
    action();
  }

  if (!showRos && !showRules && !showManual) return null;
  return (
    <span className="menuwrap" ref={wrap}>
      <button
        ref={kebab}
        type="button"
        className="kebab"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={id}
        aria-label={`Действия, ${need.jira_key}`}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="3.2" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="8" cy="12.8" r="1.4" />
        </svg>
      </button>
      {open && (
        <span className="menu acts-menu" id={id} role="menu" aria-label="Действия">
          {showRos && (
            <button type="button" role="menuitem" className="menu__item" onClick={() => pick(onRos)}>
              <span className="mi">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M3 13.5V9.5M8 13.5V4.5M13 13.5V7" />
                </svg>
              </span>
              ROS
            </button>
          )}
          {showRules && (
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              aria-expanded={rulesOpen}
              onClick={() => pick(onRules)}
            >
              <span className="mi">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 3.5h7.5M3 6.5h10M3 9.5h10M3 12.5h6" />
                </svg>
              </span>
              Правила
            </button>
          )}
          {showManual && (
            <button type="button" role="menuitem" className="menu__item" onClick={() => pick(onManual)}>
              <span className="mi">
                {/* Круговая стрелка - как у кнопки «Сопоставить»/«Обновить» (Pre.UX-26) */}
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.8v2.7h-2.7" />
                </svg>
              </span>
              Вручную
            </button>
          )}
        </span>
      )}
    </span>
  );
}
