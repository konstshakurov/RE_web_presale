// Типы по backend/openapi.json (схемы MeResponse, JiraStatus, Section, LoginRequest).
export interface JiraStatus {
  state: "ok" | "blocked" | "unavailable" | "not_checked";
  code?: string;
  message?: string;
}

export interface Section {
  key: string;
  title: string;
  admin_only: boolean;
}

export interface MeResponse {
  login: string;
  display_name?: string | null; // ФИО из LDAP; нет - показываем login
  role: "user" | "admin" | string;
  jira_status: JiraStatus;
  sections: Section[];
  csrf_token: string;
}

export interface LoginRequest {
  login: string;
  password: string;
}

// Типы /sync по backend/openapi.json (SyncStamp, NeedOut, NeedsPage, NeedGroups, RefreshResult, EpicOut).
export type SyncScope = "needs" | "employees";
// epic_comments - штамп в /sync/status (уника нет ручного refresh, KON-160).


export interface SyncStamp {
  scope: SyncScope;
  state: string; // ok | never_synced | paused | needs_reauthorization | no_permission | jira_unavailable | ...
  stale: boolean;
  last_success_at?: string | null; // «актуально на»
  last_attempt_at?: string | null;
  paused?: boolean;
  code?: string;
  message?: string; // текст отказа Jira как есть
  interval_sec: number;
}

export interface Rate {
  amount?: number | null;
  currency?: string | null;
  includes_vat?: boolean | null;
  proposer?: string | null;
  unit?: string | null;
}

// GET /needs/rate-benchmark (FR-019, KON-95): mean/median только при count >= 3; рубли приведены к «с НДС».
export interface RateGroup {
  currency: string;
  unit?: string | null;
  count: number;
  mean?: number | null;
  median?: number | null;
}

export interface RateBenchmark {
  period_months: number;
  vat_percent: number;
  groups: RateGroup[];
  as_of: string;
}

// Связь-дубль потребности (FR-014 v1.1; вывод - design/KON-165/decision.md).
export interface DuplicateOut {
  jira_key: string;
  title: string;
  match_percent: number; // совпадение описаний, % (порог 15%, ISS-005)
  classification: "similar" | "duplicate"; // классификация пользователя (CR-023)
  contract_type?: string | null;
  rate_amount?: number | null; // ставка цифрой; null - «—»
  jira_url?: string | null;
}

export interface NeedOut {
  jira_key: string;
  title: string;
  status: string;
  epic_key?: string | null;
  epic_name?: string | null;
  employee_key?: string | null; // карточка исполнителя в Jira, если определена однозначно
  contract_type?: string | null;
  rate: Rate;
  author?: string | null;
  assignee?: string | null;
  jira_url?: string | null;
  jira_created_at: string;
  jira_updated_at: string;
  duplicates?: DuplicateOut[]; // связи-дубли (FR-014): совпадение описаний >= 15% за 2 недели
}

export interface NeedsPage {
  items: NeedOut[];
  total: number;
  limit: number;
  offset: number;
  sync: SyncStamp;
}

export type NeedSort = "created" | "updated";
export type SortOrder = "asc" | "desc";

export interface NeedsQuery {
  group: string; // key группы: id | other | all
  q?: string;
  createdFrom?: string; // YYYY-MM-DD, включительно
  createdTo?: string; // YYYY-MM-DD, включительно
  sort?: NeedSort;
  order?: SortOrder;
  limit: number;
  offset: number;
}

export interface StatusGroup {
  key: string;
  id?: number | null;
  name: string;
  count: number;
}

export interface NeedGroups {
  groups: StatusGroup[];
  statuses: { status: string; count: number }[];
  sync: SyncStamp;
}

export interface RefreshResult {
  scope: SyncScope;
  ok: boolean;
  busy?: boolean;
  fetched?: number;
  upserted?: number;
  sync: SyncStamp;
}

export interface SyncErrorBody {
  state: string; // needs_reauthorization | no_permission | unavailable | blocked | not_enabled | error
  code: string;
  message: string;
  step?: string | null; // KON-43: шаг записи, на котором отказ
  completed?: string[]; // KON-43: шаги, уже выполненные (повтор не дублирует вложения)
}

export interface RuleOut {
  id: string;
  name: string;
  value: string;
}

export interface EpicOut {
  epic_key: string;
  name: string;
  summary?: string | null;
  rules: RuleOut[]; // только заполненные
  stale: boolean;
  fetched_at?: string | null;
  needs_total: number;
  error?: SyncErrorBody | null;
}

// Типы /needs/{key}/client-rules по backend/openapi.json (KON-160).
export interface ThesisSource {
  id: string; // id комментария Jira (для ссылки)
  author?: string | null;
  date?: string | null;
  url?: string | null; // прямая ссылка на комментарий в Jira (нужен JIRA_BASE_URL)
}

export interface ThesisOut {
  text: string;
  contradicts_rules: boolean; // тезис противоречит полевому правилу клиента
  sources: ThesisSource[];
}

export interface ThesesOut {
  status: "ok" | "regenerating" | "empty";
  need_key: string;
  epic_key: string;
  theses: ThesisOut[];
  generated_at?: string | null;
  provider?: string | null;
  task_submitted?: boolean | null; // regenerating: поставлена ли задача в этот запрос
}

export interface RegenerateIn {
  provider_id?: number | null;
}

export interface RegenerateOut {
  task_id: string;
  status: string;
  requires_confirmation: boolean;
  provider: string;
}

// Типы /admin/users по backend/openapi.json (UserOut).
export interface AdminUser {
  login: string;
  role: "user" | "admin";
  active: boolean;
  created_at: string;
  updated_at: string;
}

// Типы /admin/status-groups по backend/openapi.json (KON-64).
export interface GroupOut {
  id: number;
  name: string;
  sort_order: number;
  statuses: string[];
  need_count: number;
}

export interface StatusInfo {
  status: string;
  count: number;
  group_ids: number[]; // пусто - статус попадает в «Прочие»
}

export interface StatusGroupsData {
  groups: GroupOut[];
  statuses: StatusInfo[];
  other: StatusInfo[];
  other_count: number;
  reserved: string[];
}

// Типы /sync/employees и /cv по backend/openapi.json (EmployeeOut, EmployeesPage, FileOut, CvLimits; KON-35, KON-36).
export interface NoteOut {
  note: string;
  note_author?: string | null;
  note_updated_at?: string | null;
}

export interface EmployeeOut {
  jira_key: string;
  jira_url?: string | null;
  full_name: string;
  status: string;
  assignable: boolean;
  is_external_bench?: boolean; // true - кандидат внешнего бэнча (ADR-012, BF-13)
  extra_experience?: string | null; // «Подробнее об опыте»
  vacation_plan?: string | null; // поле Jira «Отпуск» как есть
  roles?: string[]; // роли (FR-043); пусто - строка ролей не отображается
  note?: string | null;
  note_author?: string | null;
  note_updated_at?: string | null;
  dept_head_login?: string | null; // РО (customfield_14401); пусто - «Без РО»
  dept_head_display_name?: string | null;
  synced_at: string;
}

export interface EmployeesPage {
  items: EmployeeOut[];
  total: number;
  limit: number;
  offset: number;
  statuses: { status: string; count: number }[];
  sync: SyncStamp;
}

export type FileKind = "main_cv" | "extra_cv" | "materials" | "client_template_cv";

export interface FileOut {
  id: number;
  employee_key: string;
  kind: FileKind | string;
  kind_title: string;
  client_epic_key?: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  is_archived: boolean;
  archived_at?: string | null;
  uploaded_by: string;
  uploaded_at: string;
  extraction_status: "ok" | "error" | "none" | string;
  extraction_message?: string | null;
  can_delete: boolean; // false - актуальное основное CV
  can_restore: boolean; // true - архивная версия основного CV
}

export interface EmployeeFiles {
  employee_key: string;
  files: FileOut[];
  archive: FileOut[];
}

export interface UploadResult {
  file: FileOut;
  replaced_file_id?: number | null;
}

export interface CvText {
  file: FileOut | null;
  extraction_status?: string; // только у main-cv: ok | error | none
  text: string | null;
  message?: string | null;
}

export interface CvLimits {
  max_file_mb: number;
  max_file_bytes: number;
  upload_kinds: Record<string, string>; // тип -> название
  extensions_by_kind: Record<string, string[]>; // допустимые расширения по типу файла
}

// Типы сопоставления, поиска по смыслу и шлюза LLM по backend/openapi.json (MatchStateOut, SearchStateOut, RunOut,
// ProviderOut, ProfileOut и др.; KON-37, KON-38).
export type RunStatus = "none" | "running" | "awaiting_confirmation" | "done" | "partial" | "failed" | "unavailable" | string;

export interface MatchItem {
  employee_key: string;
  full_name: string;
  status: string;
  is_external_bench?: boolean; // true - кандидат внешнего бэнча (FR-047): без кнопки «Назначить»
  common_percent?: number | null; // BF-14: % из общего прогона («в общем прогоне: N%»); null - «не оценивался»; только в manual
  percent: number;
  rationale: string;
  gaps?: string[] | null; // чего не хватает до 100%; [] - полное совпадение; null - не рассчитано
  note?: string | null;
  note_author?: string | null;
  note_updated_at?: string | null;
  cv_file_id: number;
  calculated_at: string;
  stale: boolean;
  skills: string[];
}

export interface MatchTask {
  task_id: string;
  status: string; // статус задачи шлюза: awaiting_confirmation | queued | running | done | failed | timeout | cancelled
  requires_confirmation: boolean;
  batch_status: string;
  candidates: number;
  run_id?: string;
  stage?: string;
}

// Общая часть состояния сопоставления и поиска по смыслу.
export interface RunState {
  status: RunStatus;
  run_type?: string; // common - общий (по умолчанию) | manual - выборочный (BF-14)
  requested_by: string | null;
  model: string | null;
  started_at: string | null;
  calculated_at: string | null;
  stale: boolean;
  candidates_total: number;
  evaluated: number;
  total: number;
  can_evaluate_next?: boolean;
  deep_size?: number;
  remaining?: number;
  screened?: number;
  screen_total?: number;
  stage?: string | null;
  run_id?: string | null;
  tasks: MatchTask[];
  batches_total: number;
  batches_done: number;
  batches_failed: number;
  errors: string[];
}

export interface MatchState extends RunState {
  need_key: string;
  items: MatchItem[];
}

// Запуск выборочного прогона (BF-14, FR-048; POST /needs/{key}/match/manual).
export interface ManualMatchRequest {
  employee_keys: string[]; // 1..n; уволен/без CV/больше 100 - отказ 422
  provider_id?: number | null; // пусто - по умолчанию
}

export type SearchSource = "llm" | "screening" | "fallback" | string;

export interface SearchItem {
  employee_key: string;
  full_name: string;
  status: string;
  is_external_bench?: boolean; // true - кандидат внешнего бэнча (FR-047)
  source: SearchSource;
  percent?: number | null;
  screen_percent?: number | null;
  rationale: string;
  gaps?: string[] | null; // только у source=llm; null - не рассчитано
  score: number;
  matched_skills: string[];
  matched_terms: string[];
  note?: string | null;
  note_author?: string | null;
  note_updated_at?: string | null;
  cv_file_id: number;
  calculated_at?: string | null;
  stale: boolean;
  skills: string[];
}

export interface SearchState extends RunState {
  query: string;
  mode: "llm" | "fallback" | string;
  notice?: string | null;
  items: SearchItem[];
}

export interface SearchParams {
  query: string;
  provider_id?: number | null;
  force?: boolean;
  status?: string | null;
  statuses?: string[]; // чипы статусов, между собой ИЛИ (CR-014)
  dept_head?: string | null; // логин РО или «__none__» (Без РО)
  include_dismissed?: boolean; // «Уволенные»; backend уволенных в поиск по смыслу не включает
  technology?: string[];
  match?: "all" | "any";
  q?: string | null;
  limit?: number;
}

export interface RunTask {
  task_id: string;
  status: string;
  candidates: number;
  requires_confirmation: boolean;
  replacements: Record<string, number>;
  ner_used: boolean;
  prompt?: string | null;
  system?: string | null;
  editable?: boolean; // текст можно править до подтверждения
  edited?: boolean; // текст правлен пользователем
  error_message?: string | null;
}

export interface RunOut {
  run_id: string;
  kind: "match" | "search" | string;
  need_key?: string | null;
  stage: string;
  status: RunStatus;
  requires_confirmation: boolean;
  is_external: boolean;
  provider_name: string;
  candidates: number;
  tasks: RunTask[];
  replacements: Record<string, number>;
}

export interface LlmTask {
  id: string;
  purpose: string;
  ref?: string | null;
  status: string;
  provider_id: number;
  provider_name: string;
  is_external: boolean;
  requires_confirmation: boolean;
  timeout_sec: number;
  attempts: number;
  error_code?: string | null;
  error_message?: string | null;
  result?: string | null; // текст ответа LLM после обратной подстановки (только владелец задачи)
}

// CV по шаблону клиента (FR-017, KON-80)
export interface CvTplFileInfo {
  id: number;
  kind: FileKind;
  file_name: string;
  client_epic_key: string | null;
  is_archived: boolean;
  uploaded_at: string | null;
  extraction_status: string;
}

export interface CvTplRepeat {
  file_id: number;
  file_name: string;
  uploaded_at: string | null;
}

export interface CvTplContext {
  need_key: string;
  need_title: string;
  client_epic_key: string | null;
  client_name?: string | null;
  main_cv: CvTplFileInfo | null;
  repeat: CvTplRepeat | null;
  saved: CvTplFileInfo[];
}

export interface CvTplGenerateOut {
  task_id: string;
  status: string;
  requires_confirmation: boolean;
}

export interface CvTplResult {
  cv_blocks?: Array<{ type: string; text?: string; rows?: string[][] }>;
  cv?: string;
  recommendations: string[];
  letter: string;
}

export interface CvTplSaved {
  file_id: number;
  file_name: string;
  client_epic_key: string | null;
}

export interface PublishLetterBody {
  need_key: string;
  letter: string;
  confirmed: boolean;
}

export interface ProviderPublic {
  id: number;
  name: string;
  is_external: boolean;
  is_default: boolean;
}

export interface ProviderOut extends ProviderPublic {
  url: string;
  timeout_sec: number;
  model: string;
  has_key: boolean; // значение ключа API не возвращается никогда
  updated_at: string;
}

export interface ProviderCreate {
  name: string;
  url: string;
  is_external: boolean;
  is_default: boolean;
  model: string;
  timeout_sec: number;
  api_key?: string | null;
}

export interface ProviderPatch {
  name?: string;
  url?: string;
  is_external?: boolean;
  is_default?: boolean;
  model?: string;
  timeout_sec?: number;
  api_key?: string | null;
  remove_key?: boolean;
}

export interface Dictionary {
  companies: string[];
  locations: string[];
  persons: string[];
  projects: string[];
}

export interface TechTerms {
  terms: string[];
  // термины, которые есть и в словаре обезличивания: приоритет у словаря
  overlaps?: string[];
}

export interface MatchSettings {
  deep_size: number;
  deep_size_min: number;
  deep_size_max: number;
  screen_batch: number;
  screen_batch_min: number;
  screen_batch_max: number;
}

export interface Technology {
  tag: string;
  employees: number;
}

export interface ResumeItem {
  employee_key: string;
  full_name: string;
  status: string;
  assignable?: boolean;
  is_external_bench?: boolean; // true - кандидат внешнего бэнча (ADR-012)
  main_cv_file_id: number | null;
  skills: string[];
  roles?: string[]; // роли (FR-043); пусто - строка ролей не отображается
  skills_status: string | null; // pending | ok | failed; null - не извлекались
}

export interface FileLink {
  id: number;
  kind: string;
  file_name: string;
}

export interface EmployeeProfileData {
  employee_key: string;
  full_name: string;
  status: string;
  assignable: boolean;
  description?: string | null;
  vacation_plan?: string | null;
  experience_years?: number | null; // только если CV называет годы явно
  main_cv?: FileLink | null;
  files: FileLink[];
  skills: string[];
  skills_status?: string | null;
  sections: Record<string, string>; // BR-007: profile, stack, industries, skills, languages, education, projects
  note?: string | null;
  synced_at: string;
}

// Типы /needs/{key}/status-actions, /status, /assign по backend/openapi.json (KON-43).
export type StatusActionKind = "search" | "hire" | "no_candidates";

export interface JiraOption {
  id: string;
  name: string;
}

export interface ActionField {
  field_id: string;
  name: string;
  required: boolean;
  kind: "reason" | "vat" | "currency" | "unit" | "other" | string;
  options: JiraOption[];
  prefill_id?: string | null;
}

export interface StatusActionOut {
  action: StatusActionKind | string;
  label: string;
  target_status: string;
  comment_required: boolean;
  fields: ActionField[];
}

export interface StatusActions {
  need_key: string;
  status: string;
  actions: StatusActionOut[];
}

export interface StatusChangeBody {
  action: string;
  comment: string;
  fields: Record<string, string>;
}

export interface AssignBody {
  employee_key: string;
  resume_file_id: number | null;
  extra_file_ids: number[];
  rate_rub: number | null;
  comment: string;
  completed: string[];
}

// Параметры модели ROS (FR-039, GET/PUT /admin/ros/settings, Dev-53):
// чтение - всем работающим со списком «Потребности» (расчёт), запись - только админ.
export interface RosSettings {
  billable_hours: number; // billable-часов в месяц (165)
  indirect_cost: number; // косвенные расходы на человека, руб./мес (53 000)
  profit_tax_rate: number; //ставка налога на прибыль, % (5)
  vat_rate: number; // ставка НДС, % (22); также для приведения «без НДС -> с НДС»
  insurance_before: number; // страховые взносы до лимита, % (15,2)
  insurance_after: number; // страховые взносы после лимита, % (7,8)
  fot_limit: number; // лимит ФОТ, руб. (2 979 000)
}

export interface OpResult {
  need_key: string;
  status: string | null;
  refreshed: boolean;
  steps: string[];
  warnings?: string[];
  rate_pending?: boolean; // назначение выполнено, ставка не записана (CR-008): повтор тем же запросом
}

// GET /sync/employees/dept-heads (DeptHeadOut, KON-136): РО для фильтра, без пустых и дублей.
export interface DeptHead {
  login: string;
  display_name: string;
}

// Типы BF-13 «Внешний бэнч» (FR-042…FR-046) по backend/openapi.json (Pre.Dev-62).
export interface RoleOut {
  id: number;
  name: string;
  is_active: boolean; // false - устаревшая роль, в мультивыбор не попадает
}

// Сотрудник для модалки «Вручную» (BF-14, FR-049; GET /needs/match-picker).
// Уволенных в ответе нет вовсе (CR-030, серверная фильтрация).
export interface PickerEmployee {
  employee_key: string;
  full_name: string;
  status: string;
  is_external_bench: boolean;
  assignable: boolean; // правило показа «Назначить» (FR-008)
  dept_head: string | null; // null - «РО: не указан»
  roles: string[]; // названия ролей (FR-043); без ролей список пуст
  has_main_cv: boolean; // false - без Основного CV выбрать нельзя (FR-027)
}

// Краткие данные файла в ответе создания/редактирования (FileBrief).
export interface FileBrief {
  id: number;
  file_name: string;
  extraction_status: "ok" | "error" | "none" | string;
  extraction_message?: string | null;
}

// Разделы архива экспорта (BF-15, FR-052; ADR-013).
export type BackupSection = "employees" | "dismissed" | "bench";

// Ответ POST /cv/backup/export (ExportJobOut): job в памяти api (ADR-013).
export interface ExportJobOut {
  job_id: string;
}

// Ответ GET /cv/backup/export/{job_id}/progress: процент = processed/total.
export interface ExportProgressOut {
  job_id: string;
  done: boolean;
  processed: number;
  total: number;
  error: string | null;
}

// Строка лога бэкапов (FR-055): из backup_status.json (Pre.DevOps-3).
export interface BackupStatusRow {
  date: string;
  time: string;
  size_bytes: number;
  status: "ok" | "error";
}

// Ответ GET /cv/backup/status: null - «нет данных» (FR-055 AC 4).
export interface BackupStatusOut {
  daily: BackupStatusRow | null;
  monthly: BackupStatusRow | null;
}

// Ответ POST /cv/employees/bench и PUT /cv/employees/{key} (BenchEmployeeOut).
export interface BenchEmployeeOut {
  employee_key: string;
  full_name: string;
  status: string; // у кандидата всегда «Внешн. бэнч» (ADR-012)
  is_external_bench: boolean;
  assignable: boolean; // у кандидата всегда false (FR-008 вне скоупа)
  dept_head_login: string | null; // null - «Без РО» (FR-002)
  dept_head_display_name?: string | null;
  roles: string[]; // названия ролей (FR-043); без ролей список пуст
  main_cv?: FileBrief | null;
  replaced_file_id?: number | null; // при замене: прежнее Основное CV, ушедшее в архив (FR-039)
}
