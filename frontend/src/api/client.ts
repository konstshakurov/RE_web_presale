import type {
  NoteOut,
  AdminUser,
  AssignBody,
  BackupSection,
  BackupStatusOut,
  BenchEmployeeOut,
  CvLimits,
  CvText,
  CvTplContext,
  CvTplGenerateOut,
  CvTplSaved,
  Dictionary,
  TechTerms,
  DeptHead,
  EmployeeFiles,
  EmployeeOut,
  EmployeesPage,
  EpicOut,
  EmployeeProfileData,
  ExportJobOut,
  ExportProgressOut,
  FileKind,
  FileOut,
  GroupOut,
  LlmTask,
  LoginRequest,
  ManualMatchRequest,
  MatchSettings,
  MatchState,
  MeResponse,
  OpResult,
  NeedGroups,
  NeedsPage,
  NeedsQuery,
  PickerEmployee,
  ProviderCreate,
  ProviderOut,
  ProviderPatch,
  ProviderPublic,
  PublishLetterBody,
  RateBenchmark,
  RefreshResult,
  RegenerateIn,
  RegenerateOut,
  RoleOut,
  RosSettings,
  ResumeItem,
  RunOut,
  RunTask,
  SearchParams,
  SearchState,
  StatusActions,
  StatusChangeBody,
  StatusGroupsData,
  SyncErrorBody,
  SyncScope,
  Technology,
  ThesesOut,
  UploadResult,
} from "./types";

// nginx проксирует /api/ на api; сессия — HttpOnly cookie, CSRF — заголовок на изменяющих запросах.
export const API_BASE = "/api";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail: SyncErrorBody | null = null, // разобранный detail отказа /sync (state, code, message)
    public body: unknown = null, // тело отказа как есть (например, список найденных фрагментов при 422)
  ) {
    super(message);
  }
}

let csrfToken = "";
let onUnauthorized: (() => void) | null = null;

export function setCsrfToken(token: string) {
  csrfToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

function isSyncError(detail: unknown): detail is SyncErrorBody {
  return typeof detail === "object" && detail !== null && typeof (detail as SyncErrorBody).state === "string";
}

function errorText(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (isSyncError(detail) && detail.message) return detail.message; // текст отказа Jira как есть
  const msg = (detail as { message?: unknown } | null)?.message;
  if (typeof msg === "string" && msg) return msg;
  if (status === 422) return "Проверьте введённые данные";
  if (status >= 500) return "Сервис временно недоступен, повторите позже";
  return `Ошибка запроса (${status})`;
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: { redirectOn401?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  let body_: BodyInit | undefined; // FormData - multipart (BF-13), Blob - файл как есть (KON-36)
  if (body instanceof FormData) {
    body_ = body; // boundary выставляет браузер, Content-Type не ставим
  } else {
    const raw = body instanceof Blob; // файл уходит как есть: тело запроса = байты (KON-36)
    if (raw) {
      headers["Content-Type"] = "application/octet-stream";
      body_ = body;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      body_ = JSON.stringify(body);
    }
  }
  if (!SAFE_METHODS.has(method.toUpperCase()) && csrfToken) headers["X-CSRF-Token"] = csrfToken;

  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      credentials: "same-origin",
      body: body_,
    });
  } catch {
    throw new ApiError(0, "Нет связи с сервером, повторите позже");
  }

  if (res.status === 401 && opts.redirectOn401 !== false) onUnauthorized?.();
  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* тело не JSON */
    }
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new ApiError(res.status, errorText(res.status, data), isSyncError(detail) ? detail : null, data);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function searchBody(p: SearchParams) {
  return {
    query: p.query,
    provider_id: p.provider_id ?? null,
    force: p.force ?? false,
    status: p.status || null,
    statuses: p.statuses ?? [],
    dept_head: p.dept_head || null,
    include_dismissed: p.include_dismissed ?? false,
    technology: p.technology ?? [],
    match: p.match ?? "all",
    q: p.q || null,
    limit: p.limit ?? 10,
  };
}

function searchQuery(p: SearchParams, offset: number): string {
  const u = new URLSearchParams();
  u.set("query", p.query);
  if (p.status) u.append("status", p.status);
  (p.statuses ?? []).forEach((s) => u.append("status", s));
  if (p.dept_head) u.set("dept_head", p.dept_head);
  if (p.include_dismissed !== undefined) u.set("include_dismissed", String(p.include_dismissed));
  (p.technology ?? []).forEach((t) => u.append("technology", t));
  u.set("match", p.match ?? "all");
  if (p.q) u.set("q", p.q);
  u.set("limit", String(p.limit ?? 10));
  u.set("offset", String(offset));
  return u.toString();
}

// multipart-тело POST /cv/employees/bench и PUT /cv/employees/{key} (BF-13). Поля опускаются,
// если не переданы: backend заменяет только переданное. Роли - повторяющиеся поля "roles";
// пустой набор - одиночное "" (соглашение backend-тестов: data={"roles": ""}).
function benchForm(p: { name?: string; deptHeadLogin?: string; roles?: string[]; file?: File | null }): FormData {
  const f = new FormData();
  if (p.name !== undefined) f.set("name", p.name);
  if (p.deptHeadLogin !== undefined) f.set("dept_head_login", p.deptHeadLogin); // "" - «Без РО»
  if (p.roles !== undefined) {
    if (p.roles.length === 0) f.set("roles", "");
    else p.roles.forEach((r) => f.append("roles", r));
  }
  if (p.file) {
    f.set("file", p.file, p.file.name);
    f.set("file_name", p.file.name);
  }
  return f;
}

export const api = {
  me: () => request<MeResponse>("GET", "/auth/me", undefined, { redirectOn401: false }),
  // 401 при входе — это отказ с текстом ошибки, а не потеря сессии
  login: (data: LoginRequest) =>
    request<MeResponse>("POST", "/auth/login", data, { redirectOn401: false }),
  logout: () => request<void>("POST", "/auth/logout"),
  // Пароль живёт только в аргументе и теле запроса; отказ Jira приходит как jira_status, не как ошибка
  jiraRelogin: (password: string) => request<MeResponse>("POST", "/auth/jira-relogin", { password }),
  adminUsers: () => request<AdminUser[]>("GET", "/admin/users"),
  addUser: (login: string) => request<AdminUser>("POST", "/admin/users", { login }),
  patchUser: (login: string, body: { active?: boolean; role?: "user" | "admin" }) =>
    request<AdminUser>("PATCH", `/admin/users/${encodeURIComponent(login)}`, body),
  statusGroups: () => request<StatusGroupsData>("GET", "/admin/status-groups"),
  createGroup: (name: string) => request<GroupOut>("POST", "/admin/status-groups", { name }),
  renameGroup: (id: number, name: string) =>
    request<GroupOut>("PATCH", `/admin/status-groups/${id}`, { name }),
  deleteGroup: (id: number) => request<void>("DELETE", `/admin/status-groups/${id}`),
  addGroupStatus: (id: number, status: string) =>
    request<GroupOut>("POST", `/admin/status-groups/${id}/statuses`, { status }),
  removeGroupStatus: (id: number, status: string) =>
    request<GroupOut>("DELETE", `/admin/status-groups/${id}/statuses?status=${encodeURIComponent(status)}`),
  orderGroups: (ids: number[]) => request<GroupOut[]>("PUT", "/admin/status-groups/order", { ids }),
  needs: (q: NeedsQuery) => {
    const p = new URLSearchParams();
    p.set("group", q.group);
    if (q.q) p.set("q", q.q);
    if (q.createdFrom) p.set("created_from", q.createdFrom);
    if (q.createdTo) p.set("created_to", q.createdTo);
    if (q.sort) p.set("sort", q.sort);
    if (q.order) p.set("order", q.order);
    p.set("limit", String(Math.min(q.limit, 500)));
    p.set("offset", String(q.offset));
    return request<NeedsPage>("GET", `/sync/needs?${p}`);
  },
  rateBenchmark: (periodMonths = 6) => request<RateBenchmark>("GET", `/needs/rate-benchmark?period_months=${periodMonths}`),
  needGroups: () => request<NeedGroups>("GET", "/sync/needs/groups"),
  refresh: (scope: SyncScope) => request<RefreshResult>("POST", "/sync/refresh", { scope }),
  employees: (limit: number, offset: number) =>
    request<EmployeesPage>("GET", `/sync/employees?limit=${Math.min(limit, 500)}&offset=${offset}`),
  // Все сотрудники: страницами по 500, пока не набран total (~80 человек - обычно один запрос)
  allEmployees: async (): Promise<EmployeesPage> => {
    const first = await api.employees(500, 0);
    const items: EmployeeOut[] = [...first.items];
    while (items.length < first.total) {
      const next = await api.employees(500, items.length);
      if (next.items.length === 0) break;
      items.push(...next.items);
    }
    return { ...first, items };
  },
  deptHeads: () => request<DeptHead[]>("GET", "/sync/employees/dept-heads"),
  cvLimits: () => request<CvLimits>("GET", "/cv/limits"),
  cvFiles: () => request<{ items: FileOut[] }>("GET", "/cv/files"),
  employeeFiles: (key: string) =>
    request<EmployeeFiles>("GET", `/cv/employees/${encodeURIComponent(key)}/files`),
  uploadFile: (key: string, kind: FileKind | string, file: File) =>
    request<UploadResult>(
      "POST",
      `/cv/employees/${encodeURIComponent(key)}/files?kind=${encodeURIComponent(kind)}&file_name=${encodeURIComponent(file.name)}`,
      file,
    ),
  saveNote: (key: string, note: string) =>
    request<NoteOut>("PUT", `/cv/employees/${encodeURIComponent(key)}/note`, { note }),
  // CV по шаблону клиента (FR-017, KON-80): генерация через шлюз LLM, файл-результат, письмо
  cvtplContext: (needKey: string, employeeKey: string) =>
    request<CvTplContext>(
      "GET",
      `/cvtpl/context?need_key=${encodeURIComponent(needKey)}&employee_key=${encodeURIComponent(employeeKey)}`,
    ),
  cvtplGenerate: (
    template: File,
    p: { needKey: string; employeeKey: string; mainCvFileId: number | null; providerId: number | null },
  ) => {
    const q = new URLSearchParams();
    q.set("need_key", p.needKey);
    q.set("employee_key", p.employeeKey);
    q.set("template_name", template.name);
    if (p.mainCvFileId !== null) q.set("main_cv_file_id", String(p.mainCvFileId));
    if (p.providerId !== null) q.set("provider_id", String(p.providerId));
    return request<CvTplGenerateOut>(
      "POST",
      `/cvtpl/generate?${q.toString()}`,
      template, // файл уходит байтами как есть (как в upload, KON-36)
    );
  },
  cvtplSave: (taskId: string, p: { need_key: string; employee_key: string }) =>
    request<CvTplSaved>("POST", `/cvtpl/task/${encodeURIComponent(taskId)}/save`, p),
  cvtplPublish: (taskId: string, body: PublishLetterBody) =>
    request<{ published: true }>(
      "POST",
      `/cvtpl/task/${encodeURIComponent(taskId)}/publish-letter`,
      body,
    ),
  deleteFile: (id: number) => request<void>("DELETE", `/cv/files/${id}`),
  restoreFile: (id: number) => request<EmployeeFiles>("POST", `/cv/files/${id}/restore`),
  fileText: (id: number) => request<CvText>("GET", `/cv/files/${id}/text`),
  mainCv: (key: string) => request<CvText>("GET", `/cv/employees/${encodeURIComponent(key)}/main-cv`),
  downloadUrl: (id: number) => `${API_BASE}/cv/files/${id}/download`,
  // BF-15 «Бэкап» (FR-051/FR-052/FR-055; ADR-013): экспорт job-ом, статус из backup_status.json.
  backupStatus: () => request<BackupStatusOut>("GET", "/cv/backup/status"),
  startExport: (sections: BackupSection[]) =>
    request<ExportJobOut>("POST", "/cv/backup/export", { sections }),
  exportProgress: (jobId: string) =>
    request<ExportProgressOut>(
      "GET",
      `/cv/backup/export/${encodeURIComponent(jobId)}/progress`,
    ),
  // Готовый ZIP: raw fetch -> blob -> штатное сохранение браузера; ошибка - как у request()
  async downloadExport(jobId: string) {
    const res = await fetch(
      `${API_BASE}/cv/backup/export/${encodeURIComponent(jobId)}/download`,
      { credentials: "same-origin" },
    );
    if (!res.ok) {
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        /* тело не JSON */
      }
      throw new ApiError(res.status, errorText(res.status, data));
    }
    const blob = await res.blob();
    const name =
      decodeURIComponent(
        (/filename\*=utf-8''([^;]+)/i.exec(res.headers.get("content-disposition") ?? "")?.[1] ??
          "").trim(),
      ) || "архив_сотрудников.zip";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  // Сопоставление (FR-005, FR-036): POST ставит расчёт и сразу возвращает состояние, GET - опрос состояния
  matchState: (key: string, limit = 10, offset = 0) =>
    request<MatchState>("GET", `/needs/${encodeURIComponent(key)}/match?limit=${limit}&offset=${offset}`),
  // Число кандидатов в сохранённом результате по потребностям страницы списка; без результата ключа в ответе нет
  matchCounts: (keys: string[]) =>
    request<{ counts: Record<string, number> }>(
      "GET",
      `/needs/match-counts?${keys.map((k) => `keys=${encodeURIComponent(k)}`).join("&")}`,
    ),
  // Классификация связи-дубля «Похожая / Дубль» (FR-014 v1.1, CR-023); 404 - связи нет
  setDuplicateClassification: (needKey: string, dupKey: string, classification: "similar" | "duplicate") =>
    request<{ need_key: string; dup_need_key: string; classification: string }>(
      "POST",
      `/sync/needs/${encodeURIComponent(needKey)}/duplicates/${encodeURIComponent(dupKey)}`,
      { classification },
    ),
  startMatch: (key: string, body: { provider_id?: number | null; force?: boolean } = {}) =>
    request<MatchState>("POST", `/needs/${encodeURIComponent(key)}/match`, body),
  matchNext: (key: string, providerId?: number | null) =>
    request<MatchState>("POST", `/needs/${encodeURIComponent(key)}/match/next`, { provider_id: providerId ?? null }),
  // BF-14 «Вручную» (FR-048-FR-050): выборочный прогон по явно выбранным сотрудникам.
  // 422: пустой список, >100 (too_many_employees), «Уволен» (employee_dismissed), нет Основного CV (no_main_cv)
  manualMatchState: (key: string, limit = 10, offset = 0) =>
    request<MatchState>(
      "GET",
      `/needs/${encodeURIComponent(key)}/match/manual?limit=${limit}&offset=${offset}`,
    ),
  startManualMatch: (key: string, body: ManualMatchRequest) =>
    request<MatchState>("POST", `/needs/${encodeURIComponent(key)}/match/manual`, body),
  // Список сотрудников для модалки выбора (FR-049): {items:[...]}, без пагинации;
  // уволенных в ответе нет (серверная фильтрация, CR-030)
  matchPicker: async () => (await request<{ items: PickerEmployee[] }>("GET", "/needs/match-picker")).items,
  // Прогон: предпросмотр обезличенного текста и единое подтверждение внешней отправки (FR-023)
  runPreview: (runId: string) => request<RunOut>("GET", `/matching/runs/${encodeURIComponent(runId)}`),
  confirmRun: (runId: string) => request<RunOut>("POST", `/matching/runs/${encodeURIComponent(runId)}/confirm`),
  cancelRun: (runId: string) => request<RunOut>("POST", `/matching/runs/${encodeURIComponent(runId)}/cancel`),
  // Правка обезличенного текста пакета до подтверждения (CR KON-41); 422 - остались необезличенные фрагменты
  updateTaskPrompt: (runId: string, taskId: string, prompt: string) =>
    request<RunOut | RunTask>(
      "PUT",
      `/matching/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(taskId)}/prompt`,
      { prompt },
    ),
  retryTask: (taskId: string) => request<LlmTask>("POST", `/llm/tasks/${encodeURIComponent(taskId)}/retry`),
  llmTask: (taskId: string) => request<LlmTask>("GET", `/llm/tasks/${encodeURIComponent(taskId)}`),
  confirmLlmTask: (taskId: string) =>
    request<LlmTask>("POST", `/llm/tasks/${encodeURIComponent(taskId)}/confirm`),
  publicProviders: () => request<ProviderPublic[]>("GET", "/llm/providers"),
  // «Резюме»: поиск по смыслу, технологии, профиль (FR-032, FR-003)
  searchState: (p: SearchParams, offset = 0) =>
    request<SearchState>("GET", `/resume/semantic-search?${searchQuery(p, offset)}`),
  startSearch: (p: SearchParams) => request<SearchState>("POST", "/resume/semantic-search", searchBody(p)),
  searchNext: (p: SearchParams) => request<SearchState>("POST", "/resume/semantic-search/next", searchBody(p)),
  technologies: () => request<Technology[]>("GET", "/resume/technologies"),
  // Технологии и навыки из Основного CV; фильтр по технологиям работает на backend (match=all|any)
  resumeEmployees: async (f: { technology?: string[]; match?: "all" | "any" } = {}) => {
    const items: ResumeItem[] = [];
    for (;;) {
      const p = new URLSearchParams();
      (f.technology ?? []).forEach((t) => p.append("technology", t));
      p.set("match", f.match ?? "all");
      p.set("limit", "200");
      p.set("offset", String(items.length));
      const page = await request<{ items: ResumeItem[]; total: number }>("GET", `/resume/employees?${p}`);
      items.push(...page.items);
      if (page.items.length === 0 || items.length >= page.total) return items;
    }
  },
  employeeProfile: (key: string) =>
    request<EmployeeProfileData>("GET", `/resume/employees/${encodeURIComponent(key)}/profile`),
  // BF-13 «Внешний бэнч» (FR-042…FR-046): справочник ролей, кандидат и его удаление.
  roles: () => request<RoleOut[]>("GET", "/cv/roles"),
  // multipart: name обязателен; РО/роли/файл - по желанию (файл фиксируется как Основное CV, FR-027)
  createBench: (p: { name: string; deptHeadLogin?: string; roles?: string[]; file?: File | null }) =>
    request<BenchEmployeeOut>("POST", "/cv/employees/bench", benchForm(p)),
  // bench - Имя/РО/роли/замена Основного CV; прочие - только роли (roles=[] убирает все, roles:"" -> пустой набор)
  updateEmployee: (key: string, p: { name?: string; deptHeadLogin?: string; roles?: string[]; file?: File | null }) =>
    request<BenchEmployeeOut>("PUT", `/cv/employees/${encodeURIComponent(key)}`, benchForm(p)),
  deleteEmployee: (key: string) =>
    request<void>("DELETE", `/cv/employees/${encodeURIComponent(key)}`),
  // Настройки LLM и сопоставления (только админ, FR-030)
  adminProviders: () => request<ProviderOut[]>("GET", "/admin/llm/providers"),
  createProvider: (body: ProviderCreate) => request<ProviderOut>("POST", "/admin/llm/providers", body),
  patchProvider: (id: number, body: ProviderPatch) =>
    request<ProviderOut>("PATCH", `/admin/llm/providers/${id}`, body),
  deleteProvider: (id: number) => request<void>("DELETE", `/admin/llm/providers/${id}`),
  dictionary: () => request<Dictionary>("GET", "/admin/llm/dictionary"),
  saveDictionary: (body: Dictionary) => request<Dictionary>("PUT", "/admin/llm/dictionary", body),
  techTerms: () => request<TechTerms>("GET", "/admin/llm/tech-terms"),
  saveTechTerms: (terms: string[]) => request<TechTerms>("PUT", "/admin/llm/tech-terms", { terms }),
  matchSettings: () => request<MatchSettings>("GET", "/admin/matching/settings"),
  saveMatchSettings: (body: { deep_size: number; screen_batch: number }) =>
    request<MatchSettings>("PUT", "/admin/matching/settings", body),
  // Параметры модели ROS (FR-039): чтение нужно для расчёта любым пользователем, запись - админ (Dev-53)
  rosSettings: () => request<RosSettings>("GET", "/admin/ros/settings"),
  saveRosSettings: (body: RosSettings) => request<RosSettings>("PUT", "/admin/ros/settings", body),
  // Назначение и смена статуса (KON-43): запись в Jira токеном пользователя; пароль в этих запросах не передаётся
  statusActions: (key: string) => request<StatusActions>("GET", `/needs/${encodeURIComponent(key)}/status-actions`),
  changeStatus: (key: string, body: StatusChangeBody) =>
    request<OpResult>("POST", `/needs/${encodeURIComponent(key)}/status`, body),
  assign: (key: string, body: AssignBody) => request<OpResult>("POST", `/needs/${encodeURIComponent(key)}/assign`, body),
  epic: (key: string) => request<EpicOut>("GET", `/sync/epics/${encodeURIComponent(key)}`),
  // Тезисы правил клиента из комментариев эпика (KON-160); 202 - «Обновляется…»
  clientRuleTheses: (needKey: string) =>
    request<ThesesOut>(
      "GET", `/needs/${encodeURIComponent(needKey)}/client-rules/theses`,
      undefined, { redirectOn401: false },
    ),
  clientRuleRegenerate: (needKey: string, providerId?: number) =>
    request<RegenerateOut>(
      "POST", `/needs/${encodeURIComponent(needKey)}/client-rules/regenerate`,
      { provider_id: providerId ?? null } satisfies RegenerateIn,
      { redirectOn401: false },
    ),
};
