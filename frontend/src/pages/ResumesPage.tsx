import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { ApiError, api } from "../api/client";
import type { CvLimits, EmployeeOut, FileOut, ResumeItem, Technology } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import DeptHeadSelect, { DeptHeadHint } from "../components/DeptHeadSelect";
import DropdownSelect from "../components/DropdownSelect";
import StatusChips from "../components/StatusChips";
import CvViewer from "../components/CvViewer";
import ActIcon from "../components/ActIcon";
import EmployeeSyncBar from "../components/EmployeeSyncBar";
import { HintButton, HintLabel } from "../components/HintButton";
import SemanticSearch from "../components/matching/SemanticSearch";
import Switch from "../components/Switch";
import FilesCell from "../components/resumes/FilesCell";
import TechnologyPicker from "../components/resumes/TechnologyPicker";
import BenchDialog from "../components/resumes/BenchDialog";
import ConfirmDelete from "../components/resumes/ConfirmDelete";
import NoteDialog from "../components/resumes/NoteDialog";
import RowMenu from "../components/resumes/RowMenu";
import UploadDialog from "../components/resumes/UploadDialog";
import { baseEmployees, deptHeadLabel, statusCountOptions } from "../lib/employeeFilters";
import { groupFiles, matchesResume } from "../lib/employees";
import { statusClass } from "../lib/statusTone";
import { useDeptHeads } from "../lib/useDeptHeads";
import { useEmployees } from "../lib/useEmployees";

// «Изменить» заметки - синим (текст + иконка, KON-167 раунд 4); при наличии заметки кнопка на следующей строке
function NoteCell({ emp, onEdit }: { emp: EmployeeOut; onEdit: () => void }) {
  return (
    <div>
      {emp.note ? <div className="note">{emp.note}</div> : <span className="note muted">нет заметки</span>}
      <button
        type="button"
        className={emp.note ? "act act--note act--block" : "act act--note"}
        data-note-key={emp.jira_key}
        onClick={onEdit}
        aria-label={`Изменить заметку: ${emp.full_name}`}
      >
        <ActIcon name="pencil" size={16} />
        <span>Изменить</span>
      </button>
    </div>
  );
}

// Фильтры «Резюме» применяются сразу (CR-014, design/KON-134 v5); статусы - чипы, между собой ИЛИ, с остальным И.
interface Filters {
  q: string;
  statuses: string[];
  deptHead: string; // "" - все; логин РО или «__none__»
  showFired: boolean;
  tech: string[];
  match: "all" | "any";
}

const SEARCH_DELAY_MS = 300;

// Текст из прежнего абзаца под панелью фильтров (FR-037): теперь в «i» у подписи «Поиск»
const SEARCH_HINT =
  "Поиск по тексту внутри CV в этом разделе пока недоступен: ищет по ФИО, ключу и имени файла. Технологии выделяются из основного CV автоматически.";

const EMPTY: Filters = { q: "", statuses: [], deptHead: "", showFired: false, tech: [], match: "all" };

// «Сбросить» активна, если применён хотя бы один фильтр блока; чипы статусов в блок не входят.
export function blockFiltersActive(f: Filters): boolean {
  return f.q.trim() !== "" || f.deptHead !== "" || f.tech.length > 0 || f.showFired;
}

// Технологии из Основного CV (FR-027): теги, либо причина их отсутствия.
function SkillsCell({ item }: { item?: ResumeItem }) {
  if (!item || item.skills_status === null) return <span className="muted">—</span>;
  if (item.skills.length > 0) return <span>{item.skills.join(", ")}</span>;
  if (item.skills_status === "pending") return <span className="muted">выделяются…</span>;
  if (item.skills_status === "failed") return <span className="muted">не удалось выделить</span>;
  return <span className="muted">—</span>;
}

export default function ResumesPage() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const emps = useEmployees();
  const [files, setFiles] = useState<FileOut[] | null>(null);
  const [filesError, setFilesError] = useState("");
  const [limits, setLimits] = useState<CvLimits | null>(null);
  const [limitsError, setLimitsError] = useState("");
  const initialQuery = params.get("q") ?? "";
  const dh = useDeptHeads();
  const [applied, setApplied] = useState<Filters>({ ...EMPTY, q: initialQuery });
  const [qInput, setQInput] = useState(initialQuery); // поле «Поиск»: в applied попадает с задержкой
  const searchRef = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<Filters>) => setApplied((f) => ({ ...f, ...p }));
  const [techs, setTechs] = useState<Technology[]>([]);
  const [resume, setResume] = useState<Map<string, ResumeItem>>(new Map()); // навыки и фильтр по технологиям (backend)
  const [resumeError, setResumeError] = useState("");
  const [uploadFor, setUploadFor] = useState<EmployeeOut | null>(null);
  const [view, setView] = useState<{ key: string; name: string; fileId?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [noteFor, setNoteFor] = useState<EmployeeOut | null>(null);
  const [srStatus, setSrStatus] = useState(""); // скрытая озвучка успеха сохранения заметки
  const focusBack = useRef("");
  // BF-13 (FR-042/FR-045/FR-046): окно кандидата, кебаб, подтверждение удаления
  const [benchFor, setBenchFor] = useState<{ mode: "create" } | { mode: "edit"; emp: EmployeeOut } | null>(null);
  const [deleteFor, setDeleteFor] = useState<EmployeeOut | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");

  // После закрытия окна фокус возвращается на «Изменить» этой строки
  useEffect(() => {
    if (noteFor || !focusBack.current) return;
    document.querySelector<HTMLElement>(`[data-note-key="${CSS.escape(focusBack.current)}"]`)?.focus();
    focusBack.current = "";
  }, [noteFor]);

  useEffect(() => {
    if (!srStatus) return;
    const t = setTimeout(() => setSrStatus(""), 4000);
    return () => clearTimeout(t);
  }, [srStatus]);

  const loadFiles = useCallback(async () => {
    try {
      setFiles((await api.cvFiles()).items);
      setFilesError("");
    } catch (e) {
      setFilesError(e instanceof ApiError ? e.message : "Не удалось загрузить файлы");
    }
  }, []);

  useEffect(() => {
    void loadFiles();
    api
      .cvLimits()
      .then(setLimits)
      .catch((e) => setLimitsError(e instanceof ApiError ? e.message : "Не удалось загрузить лимиты файлов"));
  }, [loadFiles]);

  useEffect(() => {
    api
      .technologies()
      .then((t) => Array.isArray(t) && setTechs(t))
      .catch(() => undefined); // подсказки не критичны: технологию можно ввести вручную
  }, []);

  // Навыки из Основных CV; при выбранных технологиях backend возвращает только подходящих сотрудников
  const techKey = applied.tech.join("\u0000");
  useEffect(() => {
    let alive = true;
    api
      .resumeEmployees({ technology: applied.tech, match: applied.match })
      .then((items) => {
        if (!alive) return;
        setResume(new Map(items.map((i) => [i.employee_key, i])));
        setResumeError("");
      })
      .catch((e) => alive && setResumeError(e instanceof ApiError ? e.message : "Не удалось загрузить технологии"));
    return () => {
      alive = false;
    };
  }, [techKey, applied.match]);

  // Поиск применяется через ~300 мс после ввода; остальные фильтры - сразу
  useEffect(() => {
    const q = qInput.trim();
    if (q === applied.q) return;
    const t = setTimeout(() => setApplied((f) => ({ ...f, q })), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [qInput, applied.q]);

  const byEmployee = useMemo(() => groupFiles(files ?? []), [files]);
  // Счётчики чипов - с учётом РО и «Уволенные», без поиска и технологий (как на «Сотрудниках»)
  const base = baseEmployees(emps.items ?? [], { statuses: [], deptHead: applied.deptHead, search: "", showFired: applied.showFired });
  const rows = (emps.items ?? []).filter(
    (e) =>
      matchesResume(e, byEmployee.get(e.jira_key) ?? [], applied.q, applied.statuses, applied.showFired, applied.deptHead) &&
      (applied.tech.length === 0 || resume.has(e.jira_key)),
  );
  const mainCount = (files ?? []).filter((f) => f.kind === "main_cv").length;

  const resetActive = blockFiltersActive({ ...applied, q: qInput });

  // «Сбросить»: поиск, РО, технологии, «Уволенные»; чипы статусов остаются
  function onReset() {
    setQInput("");
    setApplied((f) => ({ ...EMPTY, statuses: f.statuses }));
    searchRef.current?.focus();
  }

  const anyFilter = resetActive || applied.statuses.length > 0;

  const error = emps.error || filesError;

  // BF-13: после добавления/редактирования кандидата и удаления - перечитать список и файлы
  const afterAction = useCallback(
    (message: string) => {
      setNotice(message);
      setSrStatus(message);
      setActionError("");
      void emps.reload();
      void loadFiles();
    },
    [emps.reload, loadFiles],
  );

  // Удаление кандидата (FR-045): после подтверждения «Да», 204 - список перечитывается
  async function onDeleteConfirm() {
    if (!deleteFor) return;
    setDeleting(true);
    setActionError("");
    try {
      const name = deleteFor.full_name;
      await api.deleteEmployee(deleteFor.jira_key);
      setDeleting(false);
      setDeleteFor(null);
      afterAction(`Кандидат «${name}» удалён`);
    } catch (e) {
      setDeleting(false);
      setActionError(e instanceof ApiError ? e.message : "Не удалось удалить кандидата");
    }
  }

  return (
    <section>
      <EmployeeSyncBar
        title="Резюме"
        sync={emps.sync}
        refreshing={emps.refreshing}
        onRefresh={() => void emps.refresh()}
        error={emps.refreshError}
        info={emps.info}
      />

      <StatusChips
        options={statusCountOptions(base)}
        selected={applied.statuses}
        total={base.length}
        onChange={(statuses) => patch({ statuses })}
      />

      <div className="resume-panel">
        {/* Выравнивание раунда 2 (KON-167): «Условие/Уволенные/Сбросить» - правой группой (.fgroup), «Технологии» растянуто */}
        <div className="resume-filters ga" role="search">
          <div className="field field--search">
            <HintLabel>
              <label htmlFor="resume-q">Поиск</label>
              <HintButton label={SEARCH_HINT} />
            </HintLabel>
            <input
              id="resume-q"
              ref={searchRef}
              type="search"
              placeholder="ФИО, ключ или имя файла"
              value={qInput}
              maxLength={200}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
          <DeptHeadSelect id="resume-dept-head" field fieldClass="field--ro" value={applied.deptHead} onChange={(deptHead) => patch({ deptHead })} list={dh.list} state={dh.state} />
          <TechnologyPicker value={applied.tech} onChange={(tech) => patch({ tech })} suggestions={techs} />
          <div className="fgroup">
            <div className="field field--match">
              <label htmlFor="resume-match">Условие</label>
              <DropdownSelect
                id="resume-match"
                ariaLabel="Условие совпадения технологий"
                value={applied.match}
                size="36"
                options={[
                  { value: "all", label: "Все слова" },
                  { value: "any", label: "Любое слово" },
                ]}
                onChange={(v) => patch({ match: v === "any" ? "any" : "all" })}
              />
            </div>
            <div className="field">
              <label htmlFor="resume-fired">Уволенные</label>
              <div className="ctl">
                <Switch label="показать" id="resume-fired" aria-label="Уволенные" checked={applied.showFired} onChange={(e) => patch({ showFired: e.target.checked })} />
              </div>
            </div>
            <div className="field">
              <span className="sp" aria-hidden="true">&nbsp;</span>
              <div className="ctl resume-filters__actions">
                <button type="button" className="reset-btn" disabled={!resetActive} onClick={onReset}>
                  Сбросить
                </button>
              </div>
            </div>
          </div>
          {(dh.state !== "ready" || dh.list.length === 0) && (
            <DeptHeadHint id="resume-dept-head" state={dh.state} list={dh.list} onRetry={() => void dh.retry()} />
          )}
        </div>

        <SemanticSearch
          filters={{
            statuses: applied.statuses,
            deptHead: applied.deptHead || null,
            deptHeadLabel: deptHeadLabel(applied.deptHead, dh.list),
            showFired: applied.showFired,
            technology: applied.tech,
            match: applied.match,
            q: applied.q || null,
          }}
        />
      </div>

      {limitsError && (
        <p className="error" role="alert">
          {limitsError}
        </p>
      )}
      {notice && <p className="muted">{notice}</p>}
      {resumeError && <p className="muted">{resumeError}</p>}
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {emps.items === null && !error && <p className="muted">Загрузка…</p>}

      {emps.items && (
        <>
          <p className="resume-sum">
            <span aria-live="polite">
              Сотрудников: <b>{emps.items.length}</b>, с основным CV: <b>{mainCount}</b>, показано: <b>{rows.length}</b>
            </span>
          </p>
          {rows.length === 0 ? (
            anyFilter ? (
              <div className="empty">
                <p>По выбранным фильтрам резюме нет.</p>
                <p className="muted">Измените фильтры, нажмите «Сбросить» (статусы не сбрасываются) или выберите «Все» в статусах.</p>
                <button type="button" className="btn-secondary" onClick={() => patch({ statuses: [] })}>
                  Все статусы
                </button>
              </div>
            ) : (
              <div className="empty">
                <p>Нет данных</p>
              </div>
            )
          ) : (
            <div className="resumes-wrap">
            <table className="needs resumes">
              <colgroup>
                <col style={{ width: "21%" }} />
                <col style={{ width: "22%" }} />
                <col style={{ width: "30%" }} />
                <col style={{ width: "21%" }} />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Файлы</th>
                  <th>Описание</th>
                  <th>Заметка</th>
                  <th className="c-acts">
                    <span className="sr-only">Действия</span>
                    {/* «+ Добавить CV» (FR-042): в строке заголовков таблицы у правого края
                        (эталон KON-167, правка владельца 03.12 вечер, R-24); добавление кандидата - право Админа */}
                    {isAdmin && (
                      <button type="button" className="btn-addcv thead-addcv" onClick={() => setBenchFor({ mode: "create" })}>
                        <ActIcon name="plus" size={13} />
                        Добавить CV
                      </button>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const list = byEmployee.get(e.jira_key) ?? [];
                  return (
                    <tr key={e.jira_key}>
                      <td>
                        {e.jira_url ? (
                          <a href={e.jira_url} target="_blank" rel="noreferrer">
                            {e.full_name}
                          </a>
                        ) : (
                          e.full_name
                        )}
                        {/* Роли на отдельной строке (FR-043 v1.2, Pre.Dev-69): имя — строка 1, роли — строка 2, статус — строка 3 */}
                        {e.roles && e.roles.length > 0 && <div className="emp-roles">{e.roles.join(" · ")}</div>}
                        <div className="emp__chip">
                          <span className={statusClass(e.status)}>{e.status}</span>
                        </div>
                      </td>
                      <td>
                        <FilesCell
                          employeeKey={e.jira_key}
                          employeeName={e.full_name}
                          files={list}
                          canAdd={limits !== null}
                          onAdd={() => setUploadFor(e)}
                          onView={(fileId) => setView({ key: e.jira_key, name: e.full_name, fileId })}
                          onChanged={() => void loadFiles()}
                        />
                      </td>
                      <td>
                        <SkillsCell item={resume.get(e.jira_key)} />
                      </td>
                      <td>
                        <NoteCell emp={e} onEdit={() => setNoteFor(e)} />
                      </td>
                      <td className="cell-acts">
                        <RowMenu
                          emp={e}
                          isAdmin={isAdmin}
                          onEdit={() => setBenchFor({ mode: "edit", emp: e })}
                          onDelete={() => setDeleteFor(e)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </>
      )}

      {uploadFor && limits && (
        <UploadDialog
          employeeKey={uploadFor.jira_key}
          employeeName={uploadFor.full_name}
          hasMainCv={(byEmployee.get(uploadFor.jira_key) ?? []).some((f) => f.kind === "main_cv")}
          limits={limits}
          onClose={() => setUploadFor(null)}
          onUploaded={(r) => {
            setUploadFor(null);
            setNotice(
              r.replaced_file_id
                ? `Файл «${r.file.file_name}» загружен как основное CV, прежняя версия ушла в архив`
                : `Файл «${r.file.file_name}» загружен`,
            );
            void loadFiles();
          }}
        />
      )}
      {noteFor && (
        <NoteDialog
          emp={noteFor}
          onClose={() => {
            focusBack.current = noteFor.jira_key;
            setNoteFor(null);
          }}
          onSaved={(r) => {
            emps.patch(noteFor.jira_key, { note: r.note, note_author: r.note_author, note_updated_at: r.note_updated_at });
            setSrStatus(r.note ? "Сохранено" : "Заметка очищена");
            focusBack.current = noteFor.jira_key;
            setNoteFor(null);
          }}
        />
      )}
      {benchFor && (
        <BenchDialog
          mode={benchFor.mode}
          emp={benchFor.mode === "edit" ? benchFor.emp : undefined}
          isAdmin={isAdmin} // CR-027: Имя/РО/CV bench-кандидата в окне редактирования - только Админ
          hasMainCv={
            benchFor.mode === "edit"
              ? (byEmployee.get(benchFor.emp.jira_key) ?? []).some((f) => f.kind === "main_cv")
              : false
          }
          limits={limits}
          deptHeads={dh.list}
          dhState={dh.state}
          onClose={() => setBenchFor(null)}
          onSaved={(r) => {
            setBenchFor(null);
            const replaced = !!r.replaced_file_id;
            afterAction(
              benchFor.mode === "create"
                ? `Кандидат «${r.full_name}» добавлен${r.main_cv ? `, Основное CV «${r.main_cv.file_name}» загружено` : ""}`
                : replaced
                  ? `Изменения сохранены, Основное CV заменено (прежняя версия ушла в архив)`
                  : "Изменения сохранены",
            );
          }}
        />
      )}
      {deleteFor && (
        <ConfirmDelete name={deleteFor.full_name} busy={deleting} onClose={() => setDeleteFor(null)} onDelete={() => void onDeleteConfirm()} />
      )}
      <div className="sr-status" role="status">
        {srStatus}
      </div>
      {view && <CvViewer employeeKey={view.key} employeeName={view.name} fileId={view.fileId} onClose={() => setView(null)} />}
    </section>
  );
}
