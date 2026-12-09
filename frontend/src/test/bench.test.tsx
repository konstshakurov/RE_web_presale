import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../App";
import CandidateList from "../components/matching/CandidateList";
import type { EmployeeOut, EmployeesPage, FileOut, SyncStamp } from "../api/types";
import { dropdownValue, openDropdown, pickDropdown } from "./helpers/dropdown";
import { statusClass, statusTone } from "../lib/statusTone";

const ME = { login: "test.user", role: "user", jira_status: { state: "ok" }, sections: [], csrf_token: "FAKE_csrf" };
const ME_ADMIN = { ...ME, role: "admin" };

const STAMP: SyncStamp = {
  scope: "employees",
  state: "ok",
  stale: false,
  last_success_at: "2026-10-09T10:00:00Z",
  interval_sec: 3600,
};

const LIMITS = {
  max_file_mb: 10,
  max_file_bytes: 10 * 1024 * 1024,
  upload_kinds: { main_cv: "Основное CV", extra_cv: "Доп. CV", materials: "Материалы" },
  extensions_by_kind: { main_cv: ["doc", "docx"], extra_cv: ["doc", "docx"], materials: ["doc", "docx", "pdf", "png"] },
};

const ROLES = [
  { id: 1, name: "СА/БА", is_active: true },
  { id: 2, name: "СА", is_active: true },
  { id: 3, name: "БА", is_active: true },
  { id: 4, name: "Data", is_active: true },
];

const HEADS = [
  { login: "orlov", display_name: "Павел Орлов" },
  { login: "anna", display_name: "Анна Яблокова" },
];

function emp(over: Partial<EmployeeOut> = {}): EmployeeOut {
  return {
    jira_key: "EMP-1",
    jira_url: "https://jira.example/browse/EMP-1",
    full_name: "Тестов Тест",
    status: "Свободен",
    assignable: true,
    vacation_plan: null,
    synced_at: "2026-10-09T10:00:00Z",
    ...over,
  };
}

function bench(over: Partial<EmployeeOut> = {}): EmployeeOut {
  return emp({
    jira_key: "bench-11111111-1111-4111-8111-111111111111",
    jira_url: null,
    full_name: "Кандидат Внешний",
    status: "Внешн. бэнч",
    assignable: false,
    is_external_bench: true,
    roles: ["СА", "Data"],
    dept_head_login: null,
    dept_head_display_name: null,
    ...over,
  });
}

function file(over: Partial<FileOut> = {}): FileOut {
  return {
    id: 10,
    employee_key: "EMP-1",
    kind: "main_cv",
    kind_title: "Основное CV",
    file_name: "tester_cv.docx",
    mime_type: "x",
    size_bytes: 2048,
    is_archived: false,
    uploaded_by: "test.user",
    uploaded_at: "2026-10-01T10:00:00Z",
    extraction_status: "ok",
    can_delete: false,
    can_restore: false,
    ...over,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn();
type Calls = { url: string; init?: RequestInit }[];
let calls: Calls;

function employeesPage(items: EmployeeOut[]): EmployeesPage {
  const counts = new Map<string, number>();
  items.forEach((e) => counts.set(e.status, (counts.get(e.status) ?? 0) + 1));
  return {
    items,
    total: items.length,
    limit: 500,
    offset: 0,
    statuses: [...counts].map(([status, count]) => ({ status, count })),
    sync: STAMP,
  };
}

interface World {
  employees?: EmployeeOut[];
  files?: FileOut[];
  role?: string;
  extra?: (url: string, init?: RequestInit) => Response | undefined;
}

function setup(w: World, path: string) {
  calls = [];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = w.extra?.(url, init);
    if (r) return r;
    if (url.endsWith("/auth/me")) return json(w.role === "admin" ? ME_ADMIN : ME);
    if (url.includes("/sync/employees?")) return json(employeesPage(w.employees ?? [emp()]));
    if (url.endsWith("/sync/employees/dept-heads")) return json(HEADS);
    if (url.endsWith("/cv/roles")) return json(ROLES);
    if (url.endsWith("/cv/limits")) return json(LIMITS);
    if (url.endsWith("/cv/files")) return json({ items: w.files ?? [] });
    if (/\/cv\/employees\/[^/]+\/files$/.test(url)) return json({ employee_key: "EMP-1", files: [], archive: [] });
    return json({ detail: "не найдено" }, 404);
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const benchOut = () => ({
  employee_key: "bench-22222222-2222-4222-8222-222222222222",
  full_name: "Кандидат Тест",
  status: "Внешн. бэнч",
  is_external_bench: true,
  assignable: false,
  dept_head_login: "orlov",
  roles: ["СА", "Data"],
  main_cv: null,
  replaced_file_id: null,
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("statusTone: «Внешн. бэнч» (BF-13)", () => {
  it("тон bench и класс пилюли", () => {
    expect(statusTone("Внешн. бэнч")).toBe("bench");
    expect(statusClass("Внешн. бэнч")).toBe("status status--bench");
  });

  it("кандидат bench в результатах сопоставления: без кнопки «Назначить» (FR-047)", () => {
    render(
      <CandidateList
        rows={[
          {
            key: "bench-22222222-2222-4222-8222-222222222222",
            name: "Кандидат Внешний",
            status: "Внешн. бэнч",
            percent: 70,
            rationale: "Совпадение",
            stale: false,
            tags: [],
            isExternalBench: true,
          },
        ]}
        onResume={() => {}}
        onAssign={() => {}}
      />,
    );
    expect(screen.getByText("Внешн. бэнч")).toHaveClass("status", "status--bench");
    expect(screen.queryByRole("button", { name: "Назначить" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Резюме" })).toBeEnabled();
  });
});

describe("«Резюме»: кнопка «+ Добавить CV» (FR-042)", () => {
  it("видна и активна только Админу", async () => {
    setup({ role: "admin", employees: [emp()] }, "/resumes");
    expect(await screen.findByRole("button", { name: "Добавить CV" })).toBeEnabled();
  });

  it("не-Админ кнопки не видит", async () => {
    setup({ employees: [emp()] }, "/resumes");
    await screen.findByText("Тестов Тест");
    expect(screen.queryByRole("button", { name: "Добавить CV" })).not.toBeInTheDocument();
  });

  it("окно добавления: валидация имени, роли мультивыбором, файл; POST multipart и перечитывание списка", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup(
      {
        role: "admin",
        employees: [emp()],
        extra: (u, init) =>
          init?.method === "POST" && u.endsWith("/cv/employees/bench") ? json(benchOut(), 201) : undefined,
      },
      "/resumes",
    );
    await user.click(await screen.findByRole("button", { name: "Добавить CV" }));
    const dlg = await screen.findByRole("dialog", { name: "Добавить кандидата внешнего бэнча" });
    // Pre.Dev-70: тексты окна без ID требований — пользователь их не видит
    expect(within(dlg).getByText("Кандидат получит статус «Внешн. бэнч» и участвует в сопоставлении")).toBeInTheDocument();
    expect(within(dlg).getByText("Если РО не указан, у кандидата будет «Без РО»")).toBeInTheDocument();
    const save = within(dlg).getByRole("button", { name: "Сохранить" });
    expect(save).toBeDisabled(); // Имя обязательно (FR-042 AC-1)

    await user.type(within(dlg).getByLabelText("Имя"), "Кандидат Тест");
    expect(save).toBeEnabled();
    // РО: «Без РО» по умолчанию, затем список по алфавиту (кастомный dropdown, Pre.UX-21)
    const ro = within(dlg).getByLabelText("РО");
    const roList = await openDropdown(user, ro);
    expect(within(roList).getAllByRole("option").map((o) => o.textContent)).toEqual(["Без РО", "Анна Яблокова", "Павел Орлов"]);
    await user.click(within(roList).getByRole("option", { name: "Павел Орлов" }));
    // Роли - чипы-переключатели (Pre.Dev-68 п. 5), aria-pressed вместо checkbox
    await user.click(within(dlg).getByRole("button", { name: "СА" }));
    await user.click(within(dlg).getByRole("button", { name: "Data" }));
    await user.upload(within(dlg).getByLabelText("Добавить основное CV"), new File(["x"], "cv.docx"));

    const before = calls.filter((c) => c.url.includes("/sync/employees?")).length;
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const post = calls.find((c) => c.init?.method === "POST" && c.url.endsWith("/cv/employees/bench"))!;
    const fd = post.init!.body as FormData;
    expect(fd.get("name")).toBe("Кандидат Тест");
    expect(fd.get("dept_head_login")).toBe("orlov");
    expect(fd.getAll("roles")).toEqual(["СА", "Data"]);
    expect(fd.get("file_name")).toBe("cv.docx");
    expect(fd.get("file")).toBeInstanceOf(File);
    expect((post.init!.headers as Record<string, string>)["X-CSRF-Token"]).toBe("FAKE_csrf");
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/sync/employees?")).length).toBeGreaterThan(before));
    expect(screen.getAllByText(/Кандидат «Кандидат Тест» добавлен/).length).toBeGreaterThan(0);
  });

  it("недопустимый файл отклоняется до отправки; отказ backend (415) показывается в окне, кандидат не создаётся", async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup(
      {
        role: "admin",
        employees: [emp()],
        extra: (u, init) =>
          init?.method === "POST" && u.endsWith("/cv/employees/bench")
            ? json({ detail: "Недопустимый формат файла" }, 415)
            : undefined,
      },
      "/resumes",
    );
    await user.click(await screen.findByRole("button", { name: "Добавить CV" }));
    const dlg = await screen.findByRole("dialog", { name: "Добавить кандидата внешнего бэнча" });
    await user.type(within(dlg).getByLabelText("Имя"), "Кандидат Тест");
    // формат проверяется до отправки (FR-022 п. 3)
    await user.upload(within(dlg).getByLabelText("Добавить основное CV"), new File(["x"], "cv.pdf"));
    await user.click(within(dlg).getByRole("button", { name: "Сохранить" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent(/\.pdf не поддерживается/);
    expect(calls.some((c) => c.init?.method === "POST")).toBe(false);
    // отказ сервера: окно остаётся, текст backend как есть
    await user.upload(within(dlg).getByLabelText("Добавить основное CV"), new File(["x"], "cv.docx"));
    await user.click(within(dlg).getByRole("button", { name: "Сохранить" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent("Недопустимый формат файла");
    expect(screen.queryByRole("dialog")).toBeInTheDocument();
  });
});

describe("«Резюме»: кебаб-меню строки (FR-045/FR-046)", () => {
  const WORLD = [emp({ roles: ["БА"] }), bench()];

  it("«Редактировать» доступен всегда и открывает окно; bench - Имя/РО/роли/файл редактируемые, PUT multipart", async () => {
    const user = userEvent.setup();
    setup(
      {
        role: "admin",
        employees: WORLD,
        files: [file({ employee_key: "bench-11111111-1111-4111-8111-111111111111" })],
        extra: (u, init) =>
          init?.method === "PUT" && u.includes("/cv/employees/bench-")
            ? json({ ...benchOut(), employee_key: "bench-11111111-1111-4111-8111-111111111111", full_name: "Кандидат Внешний", replaced_file_id: 10 })
            : undefined,
      },
      "/resumes",
    );
    await screen.findByText("Кандидат Внешний");
    await user.click(screen.getByRole("button", { name: "Действия: Кандидат Внешний" }));
    const menu = await screen.findByRole("menu", { name: "Действия" });
    await user.click(within(menu).getByRole("menuitem", { name: "Редактировать" }));
    const dlg = await screen.findByRole("dialog", { name: "Редактировать: Кандидат Внешний" });
    expect(within(dlg).getByLabelText("Имя")).toHaveValue("Кандидат Внешний");
    expect(dropdownValue(within(dlg).getByLabelText("РО"))).toBe("Без РО"); // «Без РО»
    expect(within(dlg).getByRole("button", { name: "СА" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dlg).getByRole("button", { name: "Data" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dlg).getByLabelText("Добавить основное CV")).toBeInTheDocument();
    await user.type(within(dlg).getByLabelText("Имя"), " (обновлён)");
    await pickDropdown(user, within(dlg).getByLabelText("РО"), "Павел Орлов");
    await user.click(within(dlg).getByRole("button", { name: "БА" }));
    await user.click(within(dlg).getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const put = calls.find((c) => c.init?.method === "PUT" && c.url.includes("/cv/employees/bench-"))!;
    const fd = put.init!.body as FormData;
    expect(fd.get("name")).toBe("Кандидат Внешний (обновлён)");
    expect(fd.get("dept_head_login")).toBe("orlov");
    expect([...(fd.getAll("roles") as string[])].sort()).toEqual(["БА", "СА", "Data"].sort());
    expect(screen.getAllByText(/Изменения сохранены, Основное CV заменено/).length).toBeGreaterThan(0);
  });

  it("не-bench: Имя и РО только чтение, поля «Добавить основное CV» нет; PUT передаёт только роли", async () => {
    const user = userEvent.setup();
    setup(
      {
        employees: WORLD,
        extra: (u, init) =>
          init?.method === "PUT" && u.includes("/cv/employees/EMP-1") ? json(benchOut()) : undefined,
      },
      "/resumes",
    );
    await screen.findByText("Тестов Тест");
    await user.click(screen.getByRole("button", { name: "Действия: Тестов Тест" }));
    const menu = await screen.findByRole("menu", { name: "Действия" });
    await user.click(within(menu).getByRole("menuitem", { name: "Редактировать" }));
    const dlg = await screen.findByRole("dialog", { name: "Редактировать: Тестов Тест" });
    expect(within(dlg).getByLabelText("Имя")).toHaveAttribute("readonly");
    expect(within(dlg).getByLabelText("РО")).toBeDisabled();
    expect(within(dlg).queryByLabelText("Добавить основное CV")).not.toBeInTheDocument();
    await user.click(within(dlg).getByRole("button", { name: "СА" }));
    await user.click(within(dlg).getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const put = calls.find((c) => c.init?.method === "PUT" && c.url.includes("/cv/employees/EMP-1"))!;
    const fd = put.init!.body as FormData;
    expect(fd.get("name")).toBeNull(); // Имя из Jira не передаётся
    expect(fd.get("dept_head_login")).toBeNull();
    expect(fd.getAll("roles")).toEqual(["БА", "СА"]);
  });

  it("не-Админ у bench: Имя/РО/CV read-only с подсказкой, роли редактирует; PUT только роли (CR-027)", async () => {
    const user = userEvent.setup();
    setup(
      {
        employees: [bench()],
        extra: (u, init) =>
          init?.method === "PUT" && u.includes("/cv/employees/bench-") ? json(benchOut()) : undefined,
      },
      "/resumes",
    );
    await screen.findByText("Кандидат Внешний");
    await user.click(screen.getByRole("button", { name: "Действия: Кандидат Внешний" }));
    const menu = await screen.findByRole("menu", { name: "Действия" });
    await user.click(within(menu).getByRole("menuitem", { name: "Редактировать" }));
    const dlg = await screen.findByRole("dialog", { name: "Редактировать: Кандидат Внешний" });
    expect(within(dlg).getByLabelText("Имя")).toHaveAttribute("readonly");
    expect(within(dlg).getByLabelText("РО")).toBeDisabled();
    expect(within(dlg).getByLabelText("Добавить основное CV")).toBeDisabled();
    expect(within(dlg).getAllByText("Редактирование кандидата доступно Админу").length).toBeGreaterThan(0);
    // роли - все допущенные (FR-021)
    await user.click(within(dlg).getByRole("button", { name: "БА" }));
    await user.click(within(dlg).getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const put = calls.find((c) => c.init?.method === "PUT" && c.url.includes("/cv/employees/bench-"))!;
    const fd = put.init!.body as FormData;
    expect(fd.get("name")).toBeNull(); // Имя/РО/CV не-Админ не отправляет
    expect(fd.get("dept_head_login")).toBeNull();
    expect(fd.get("file")).toBeNull();
    expect([...(fd.getAll("roles") as string[])].sort()).toEqual(["БА", "СА", "Data"].sort());
  });

  it("«Удалить» активен только для bench и Админа: подтверждение «Да/Нет», DELETE, список перечитывается", async () => {
    const user = userEvent.setup();
    let deleted = false;
    setup(
      {
        role: "admin",
        employees: WORLD,
        extra: (u, init) => {
          if (init?.method === "DELETE" && u.includes("/cv/employees/bench-")) {
            deleted = true;
            return new Response(null, { status: 204 });
          }
          return undefined;
        },
      },
      "/resumes",
    );
    await screen.findByText("Кандидат Внешний");
    // у не-bench пункт disabled с подсказкой
    await user.click(screen.getByRole("button", { name: "Действия: Тестов Тест" }));
    const menu1 = await screen.findByRole("menu", { name: "Действия" });
    expect(within(menu1).getByRole("menuitem", { name: "Удалить" })).toBeDisabled();
    expect(within(menu1).getByRole("menuitem", { name: "Удалить" })).toHaveAttribute(
      "title",
      "Доступно для статуса Внешн. бэнч",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    const before = calls.filter((c) => c.url.includes("/sync/employees?")).length;
    await user.click(screen.getByRole("button", { name: "Действия: Кандидат Внешний" }));
    const menu2 = await screen.findByRole("menu", { name: "Действия" });
    const del = within(menu2).getByRole("menuitem", { name: "Удалить" });
    expect(del).toBeEnabled();
    expect(del).toHaveClass("menu__item--danger");
    await user.click(del);
    const confirm = await screen.findByRole("dialog", { name: "Удалить кандидата?" });
    // «Нет» оставляет данные нетронутыми
    await user.click(within(confirm).getByRole("button", { name: "Нет" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleted).toBe(false);

    await user.click(screen.getByRole("button", { name: "Действия: Кандидат Внешний" }));
    await user.click(within(await screen.findByRole("menu", { name: "Действия" })).getByRole("menuitem", { name: "Удалить" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Удалить кандидата?" })).getByRole("button", { name: "Да" }));
    await waitFor(() => expect(deleted).toBe(true));
    const delCall = calls.find((c) => c.init?.method === "DELETE" && c.url.includes("/cv/employees/bench-"))!;
    expect((delCall.init!.headers as Record<string, string>)["X-CSRF-Token"]).toBe("FAKE_csrf");
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/sync/employees?")).length).toBeGreaterThan(before));
    expect(screen.getAllByText(/Кандидат «Кандидат Внешний» удалён/).length).toBeGreaterThan(0);
  });

  it("«Удалить» у bench для не-Админа disabled (право Админа, FR-042)", async () => {
    const user = userEvent.setup();
    setup({ employees: [bench()] }, "/resumes");
    await screen.findByText("Кандидат Внешний");
    await user.click(screen.getByRole("button", { name: "Действия: Кандидат Внешний" }));
    const menu = await screen.findByRole("menu", { name: "Действия" });
    const del = within(menu).getByRole("menuitem", { name: "Удалить" });
    expect(del).toBeDisabled();
    expect(del).toHaveAttribute("title", "Доступно Админу");
  });
});

describe("Роли под именем и чип «Внешн. бэнч» (FR-043/FR-044)", () => {
  const WORLD = [emp({ roles: ["СА", "БА", "Data"] }), emp({ jira_key: "EMP-2", full_name: "Другой Сотрудник" }), bench()];

  it("«Резюме»: роли серым текстом через «·», статус на следующей строке; bench пилюлей", async () => {
    setup({ employees: WORLD }, "/resumes");
    const row = await screen.findByText("СА · БА · Data");
    expect(row).toHaveClass("emp-roles");
    expect(within(row.closest("td")!).getByText("Свободен")).toHaveClass("status", "status--ok");
    // bench: статуст «Внешн. бэнч» тонированным пилюлями
    const benchTd = screen.getByText("Кандидат Внешний").closest("td")!;
    expect(within(benchTd).getByText("Внешн. бэнч")).toHaveClass("status", "status--bench");
    expect(within(benchTd).getByText("СА · Data")).toHaveClass("emp-roles");
    // у сотрудника без ролей строка ролей не отображается
    expect(within(screen.getByText("Другой Сотрудник").closest("td")!).queryByText(/·/)).not.toBeInTheDocument();
  });

  it("«Сотрудники»: роли под именем, чип «Внешн. бэнч» фильтрует и сочетается с РО по И", async () => {
    setup({ employees: WORLD }, "/employees");
    expect(await screen.findByText("СА · БА · Data")).toBeInTheDocument();
    const card = screen.getByRole("listitem", { name: "Кандидат Внешний" });
    expect(within(card).getByText("СА · Data")).toHaveClass("emp-roles");
    expect(within(card).getByText("Внешн. бэнч")).toHaveClass("status", "status--bench");

    await userEvent.click(screen.getByRole("button", { name: /^Внешн\. бэнч/ }));
    expect(screen.queryByRole("listitem", { name: "Тестов Тест" })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Кандидат Внешний" })).toBeInTheDocument();

    // сочетание по И: у кандидата РО нет («Без РО»), с РО Орловом он исчезает
    await pickDropdown(userEvent, screen.getByLabelText("РО"), "Павел Орлов");
    expect(screen.getByText("По выбранным фильтрам сотрудников нет.")).toBeInTheDocument();
    await pickDropdown(userEvent, screen.getByLabelText("РО"), "Без РО");
    expect(screen.getByRole("listitem", { name: "Кандидат Внешний" })).toBeInTheDocument();
    // снятие чипа возвращает всех
    await userEvent.click(screen.getByRole("button", { name: /^Внешн\. бэнч/ }));
    expect(screen.getByRole("listitem", { name: "Тестов Тест" })).toBeInTheDocument();
  });
});
