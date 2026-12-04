import { useEffect, useMemo, useRef, useState } from "react";

import { ApiError, api } from "../../api/client";
import type { BenchEmployeeOut, CvLimits, DeptHead, EmployeeOut, RoleOut } from "../../api/types";
import { sortDeptHeads } from "../../lib/employeeFilters";
import { validateUpload } from "../../lib/employees";
import type { DeptHeadsState } from "../../lib/useDeptHeads";
import DropdownSelect from "../DropdownSelect";
import Modal from "../Modal";

export interface BenchDialogProps {
  mode: "create" | "edit";
  emp?: EmployeeOut; // только для mode="edit"
  isAdmin: boolean; // Имя/РО/«Добавить основное CV» bench-кандидата - право Админа (CR-027, FR-042 v1.3)
  hasMainCv: boolean; // замена Основного CV - по FR-039 (с архивом)
  limits: CvLimits | null;
  deptHeads: DeptHead[];
  dhState: DeptHeadsState;
  onClose: () => void;
  onSaved: (r: BenchEmployeeOut) => void;
}

// Модальное окно кандидата внешнего бэнча (FR-042/FR-046): Имя (обязательное), РО («Без РО»
// при пустом), Роли - чипы-переключатели в ряд (Pre.Dev-68) из GET /cv/roles; «Добавить основное CV» (doc/docx) - только
// здесь и в окне редактирования bench (решение владельца 30.11.2026). Замена существующего
// Основного CV - по правилам FR-039 (с архивом). Ошибки валидации - по ответам backend
// (422/413/415); недопустимый файл на сервер не уходит (проверка до отправки, FR-022 п. 3).
// CR-027: у bench-кандидата Имя, РО и «Добавить основное CV» в окне редактирования редактируемы
// только Админом (у остальных допущенных read-only); роли редактируют все допущенные (FR-021).
export default function BenchDialog({ mode, emp, isAdmin, hasMainCv, limits, deptHeads, dhState, onClose, onSaved }: BenchDialogProps) {
  const bench = mode === "create" || !!emp?.is_external_bench;
  // Окно добавления открывается только Админу (FR-042); в окне редактирования bench-поля -
  // только Админ (CR-027); у не-bench Имя/РО из Jira - read-only (FR-046)
  const benchEditable = mode === "create" || isAdmin;
  const [name, setName] = useState(emp?.full_name ?? "");
  const [deptHead, setDeptHead] = useState(emp?.dept_head_login ?? "");
  const [selected, setSelected] = useState<string[]>(emp?.roles ?? []);
  const [roles, setRoles] = useState<RoleOut[] | null>(null);
  const [rolesError, setRolesError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  // Справочник ролей для мультивыбора (FR-043): активные; устаревшая роль сотрудника
  // остаётся отмеченной, но недоступной для снятия
  useEffect(() => {
    let alive = true;
    api
      .roles()
      .then((r) => alive && setRoles(r))
      .catch((e) => alive && setRolesError(e instanceof ApiError ? e.message : "Не удалось загрузить роли"));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const allowed = useMemo(() => limits?.extensions_by_kind.main_cv ?? ["doc", "docx"], [limits]);
  const currentNotInList = useMemo(
    () => (emp?.roles ?? []).filter((r) => !roles?.some((x) => x.name === r)),
    [emp, roles],
  );
  const list = roles ?? [];

  function toggle(role: string) {
    setSelected((cur) => (cur.includes(role) ? cur.filter((r) => r !== role) : [...cur, role]));
    setError("");
  }

  function pickFile(f: File | null) {
    setFile(f);
    setError("");
  }

  async function doSave() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Имя обязательно");
      return;
    }
    if (file) {
      const limits_ = limits ?? {
        max_file_mb: 10,
        max_file_bytes: 10 * 1024 * 1024,
        upload_kinds: { main_cv: "Основное CV" },
        extensions_by_kind: { main_cv: allowed },
      };
      const invalid = validateUpload(file, "main_cv", limits_);
      if (invalid) {
        setError(invalid);
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      const out =
        mode === "create"
          ? await api.createBench({ name: trimmed, deptHeadLogin: deptHead, roles: selected, file })
          : bench
            ? await api.updateEmployee(
                emp!.jira_key,
                // CR-027: Имя/РО/CV bench-кандидата шлёт только Админ; не-Админ - только роли
                benchEditable
                  ? {
                      name: trimmed,
                      deptHeadLogin: deptHead,
                      roles: selected,
                      file: file ?? undefined,
                    }
                  : { roles: selected },
              )
            : await api.updateEmployee(emp!.jira_key, { roles: selected }); // Имя/РО из Jira, только чтение (FR-046)
      onSaved(out);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось сохранить");
      setBusy(false);
    }
  }

  const canSave = name.trim() !== "" && !busy;
  const exts = allowed.map((x) => `.${x}`).join(", ");
  const title = mode === "create" ? "Добавить кандидата внешнего бэнча" : `Редактировать: ${emp!.full_name}`;
  const meta =
    mode === "create"
      ? "Кандидат получит статус «Внешн. бэнч» и участвует в сопоставлении"
      : bench
        ? benchEditable
          ? "Кандидат внешнего бэнча"
          : "Кандидат внешнего бэнча. Редактирование кандидата доступно Админу"
        : "Данные из Jira: Имя и РО доступны только для чтения";

  const footer = (
    <>
      <span className="modal__acts">
        {busy && (
          <span className="note-dlg__st">
            <span className="spinner" aria-hidden="true" /> Сохраняем…
          </span>
        )}
        <button type="button" onClick={onClose} disabled={busy}>
          Отмена
        </button>
        <button type="button" className="primary" disabled={!canSave} onClick={() => void doSave()}>
          Сохранить
        </button>
      </span>
    </>
  );

  return (
    <Modal title={title} wide size="note" meta={meta} footer={footer} closeLabel="Закрыть" closeDisabled={busy} onClose={() => !busy && onClose()}>
      <form className="bench-dlg" onSubmit={(e) => { e.preventDefault(); void doSave(); }}>
        <label htmlFor="bench-name">Имя</label>
        <input
          id="bench-name"
          ref={nameRef}
          type="text"
          value={name}
          readOnly={busy || !bench || !benchEditable}
          maxLength={200}
          required
          aria-describedby={bench && benchEditable ? undefined : "bench-name-hint"}
          placeholder="Фамилия Имя"
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
        />
        {!bench ? (
          <p id="bench-name-hint" className="hint">Имя берётся из Jira и не редактируется</p>
        ) : (
          !benchEditable && (
            <p id="bench-name-hint" className="hint">Редактирование кандидата доступно Админу</p>
          )
        )}

        <label htmlFor="bench-dept">РО</label>
        {bench ? (
          <DropdownSelect
            id="bench-dept"
            ariaLabel="РО"
            value={dhState === "ready" ? deptHead : ""}
            disabled={busy || dhState !== "ready" || !benchEditable}
            describedBy="bench-dept-hint"
            size="34"
            width="100%"
            options={[
              { value: "", label: "Без РО" },
              ...sortDeptHeads(deptHeads).map((d) => ({ value: d.login, label: d.display_name })),
            ]}
            onChange={(v) => {
              setDeptHead(v);
              setError("");
            }}
          />
        ) : (
          <DropdownSelect
            id="bench-dept"
            ariaLabel="РО"
            value=""
            disabled
            describedBy="bench-dept-hint"
            size="34"
            width="100%"
            options={[
              {
                value: "",
                label: emp?.dept_head_display_name || (emp?.dept_head_login ? emp.dept_head_login : "Без РО"),
              },
            ]}
            onChange={() => undefined}
          />
        )}
        <p id="bench-dept-hint" className="hint">
          {dhState === "ready" || !bench
            ? bench && !benchEditable
              ? "Редактирование кандидата доступно Админу"
              : "Если РО не указан, у кандидата будет «Без РО»"
            : dhState === "loading"
              ? "Загружаем список РО…"
              : "Список РО недоступен, повторите позже"}
        </p>

        <fieldset className="bench-roles" disabled={busy}>
          <legend>Роли</legend>
          {rolesError ? (
            <p className="error" role="alert">
              {rolesError}
            </p>
          ) : roles === null ? (
            <p className="hint" role="status">
              <span className="spinner" aria-hidden="true" /> Загрузка ролей…
            </p>
          ) : (
            /* Роли - чипы в ряд с переносом, как мультивыбор статусов (Pre.Dev-68):
               невыделенные #f7f9fe/--border, выделенные #d8e6fb/#1a66d9 + галочка */
            <div className="filter filter--multi bench-roles__list">
              {list.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="filter__item"
                  aria-pressed={selected.includes(r.name)}
                  disabled={!r.is_active}
                  onClick={() => toggle(r.name)}
                >
                  {r.name}
                  {!r.is_active && <span className="chipopt-extra"> (устаревшая)</span>}
                </button>
              ))}
              {currentNotInList.map((r) => (
                <button key={r} type="button" className="filter__item" aria-pressed disabled>
                  {r}
                  <span className="chipopt-extra"> (устаревшая)</span>
                </button>
              ))}
            </div>
          )}
        </fieldset>

        {bench && (
          <>
            <label htmlFor="bench-file">Добавить основное CV</label>
            <input
              id="bench-file"
              type="file"
              accept={exts}
              disabled={busy || !benchEditable}
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            <p className="hint">
              {!benchEditable
                ? "Редактирование кандидата доступно Админу. "
                : file
                  ? `Выбран файл: ${file.name}. `
                  : ""}
              {`Допустимые форматы: ${exts}. Не более ${limits?.max_file_mb ?? 10} МБ, один файл.`}
              {benchEditable && mode === "edit" && hasMainCv && " Текущее основное CV будет заменено и сохранится в архиве (последние 3 версии)."}
            </p>
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
