import { useEffect, useId, useRef, useState } from "react";

import type { EmployeeOut } from "../../api/types";
import { isBenchStatus } from "../../lib/statusTone";
import ActIcon from "../ActIcon";

interface Props {
  emp: EmployeeOut;
  isAdmin: boolean; // удаление кандидата - право Админа (FR-042)
  onEdit: () => void;
  onDelete: () => void;
}

// Кебаб-меню строки «Резюме» (FR-045/FR-046, design/KON-167 раунды 1-2/4, паттерн KON-166 раунд 8):
// «Редактировать» - серый, всегда; «Удалить» - красный, только для статуса «Внешн. бэнч» и Админа,
// иначе disabled с подсказкой. Меню в 4px от кебаба, фокус на первом доступном пункте, Esc закрывает.
export default function RowMenu({ emp, isAdmin, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const kebab = useRef<HTMLButtonElement>(null);
  const bench = isBenchStatus(emp.status);
  const canDelete = bench && isAdmin;
  const deleteHint = bench && !isAdmin ? "Доступно Админу" : "Доступно для статуса Внешн. бэнч";

  // Фокус на первом доступном пункте при открытии; Esc и щелчок мимо - закрыть
  useEffect(() => {
    if (!open) return;
    const first = wrap.current?.querySelector<HTMLButtonElement>(".menu__item:not(:disabled)");
    first?.focus();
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

  return (
    <span className="menuwrap" ref={wrap}>
      <button
        ref={kebab}
        type="button"
        className="kebab"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={id}
        aria-label={`Действия: ${emp.full_name}`}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="3.2" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="8" cy="12.8" r="1.4" />
        </svg>
      </button>
      {open && (
        <span className="menu" id={id} role="menu" aria-label="Действия">
          <button type="button" role="menuitem" className="menu__item" onClick={() => pick(onEdit)}>
            <span className="mi">
              <ActIcon name="pencil" size={15} />
            </span>
            Редактировать
          </button>
          <button
            type="button"
            role="menuitem"
            className={canDelete ? "menu__item menu__item--danger" : "menu__item"}
            disabled={!canDelete}
            title={canDelete ? undefined : deleteHint}
            aria-disabled={!canDelete}
            onClick={() => canDelete && pick(onDelete)}
          >
            <span className="mi">
              <ActIcon name="trash" size={15} />
            </span>
            Удалить
          </button>
        </span>
      )}
    </span>
  );
}
