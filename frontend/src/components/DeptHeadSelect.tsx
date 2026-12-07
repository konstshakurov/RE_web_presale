import DropdownSelect from "./DropdownSelect";
import type { DeptHead } from "../api/types";
import type { DeptHeadsState } from "../lib/useDeptHeads";
import { NO_DEPT_HEAD, NO_DEPT_HEAD_LABEL, deptHeadLabel, sortDeptHeads } from "../lib/employeeFilters";

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  list: DeptHead[];
  state: DeptHeadsState;
  id?: string;
  field?: boolean; // разметка панели «Резюме» (.field), иначе «Сотрудники» (.fld)
  fieldClass?: string; // доп. класс обёртки .field (модификатор панели «Резюме»)
}

interface HintProps {
  list: DeptHead[];
  state: DeptHeadsState;
  onRetry: () => void;
  id?: string;
}

// Поле «РО» (design/KON-134): «Все», имена по алфавиту, «Без РО» последним.
// Подсказка под панелью (загрузка / ошибка / нет РО) - <DeptHeadHint> с тем же id.
// Селект переведён на кастомный dropdown (Pre.UX-21, решение владельца: нативный popup
// рендерится браузером и не управляется CSS).
export default function DeptHeadSelect({ value, onChange, list, state, id = "dept-head", field = false, fieldClass }: SelectProps) {
  const none = state === "ready" && list.length === 0;
  const disabled = state !== "ready" || none;
  const stub = state === "loading" ? "Загрузка…" : state === "error" ? "Список недоступен" : "Нет данных";
  const options = disabled
    ? []
    : [
        { value: "", label: "Все" },
        ...sortDeptHeads(list).map((d) => ({ value: d.login, label: d.display_name })),
        { value: NO_DEPT_HEAD, label: NO_DEPT_HEAD_LABEL },
      ];
  return (
    <div className={field ? `field${fieldClass ? ` ${fieldClass}` : ""}` : "fld"}>
      {field ? (
        <label htmlFor={id}>РО</label>
      ) : (
        <span id={`${id}-label`}>РО</span>
      )}
      <DropdownSelect
        id={field ? id : undefined}
        labelledBy={field ? undefined : `${id}-label`}
        value={disabled ? "" : value}
        disabled={disabled}
        options={options}
        placeholder={disabled ? stub : undefined}
        ariaLabel={field ? undefined : "РО"}
        describedBy={`${id}-hint`}
        title={disabled ? stub : deptHeadLabel(value, list)}
        size="36" // Pre.Dev-89: эталон KON-169 — РО 36px на Сотрудниках и Резюме
        width={field ? undefined : "230px"}
        fill={field}
        onChange={onChange}
      />
    </div>
  );
}

export function DeptHeadHint({ state, list, onRetry, id = "dept-head" }: HintProps) {
  const hid = `${id}-hint`;
  if (state === "error") {
    return (
      <p className="rohint err" id={hid} role="alert">
        Не удалось загрузить список РО. Остальные фильтры работают.{" "}
        <button type="button" className="linkbtn link" onClick={onRetry}>
          Повторить
        </button>
      </p>
    );
  }
  if (state === "loading") {
    return (
      <p className="rohint" id={hid} role="status">
        <span className="spinner" aria-hidden="true" /> Загружаем список РО…
      </p>
    );
  }
  if (list.length === 0) {
    return (
      <p className="rohint" id={hid}>
        В карточках сотрудников не указан руководитель отдела — фильтр недоступен.
      </p>
    );
  }
  return <span id={hid} />;
}
