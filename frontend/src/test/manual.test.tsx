import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../App";
import type { MatchItem, MatchState, PickerEmployee } from "../api/types";
import { manualStamp } from "../components/matching/NeedCandidates";

// Быстрый опрос: проверки не ждут реальные 2,5 с
vi.mock("../lib/matching", async (orig) => ({ ...(await orig<typeof import("../lib/matching")>()), POLL_MS: 15 }));

const STAMP = {
  scope: "needs",
  state: "ok",
  stale: false,
  last_success_at: "2026-10-09T10:00:00Z",
  paused: false,
  code: "",
  message: "",
  interval_sec: 300,
};

const ME = { login: "test.user", role: "user", jira_status: { state: "ok" }, sections: [], csrf_token: "FAKE_csrf" };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn();
type Call = { url: string; method: string; body: unknown };
let calls: Call[];
let counts: Record<string, number> = { "AN-1": 1 };

function item(over: Partial<MatchItem> = {}): MatchItem {
  return {
    employee_key: "EMP-1",
    full_name: "Тестов Тест",
    status: "Свободен",
    percent: 82,
    rationale: "Совпадают 1С и REST",
    note: null,
    note_author: null,
    note_updated_at: null,
    cv_file_id: 5,
    calculated_at: "2026-10-09T10:00:00Z",
    stale: false,
    skills: ["1c"],
    ...over,
  };
}

function state(over: Partial<MatchState> = {}): MatchState {
  return {
    need_key: "AN-1",
    status: "done",
    requested_by: "test.user",
    model: "qwen",
    started_at: "2026-10-09T10:00:00Z",
    calculated_at: "2026-10-09T10:01:00Z",
    stale: false,
    candidates_total: 1,
    evaluated: 1,
    total: 1,
    items: [item()],
    tasks: [],
    batches_total: 1,
    batches_done: 1,
    batches_failed: 0,
    errors: [],
    can_evaluate_next: false,
    deep_size: 30,
    remaining: 0,
    run_id: null,
    run_type: "common",
    ...over,
  };
}

function manualState(over: Partial<MatchState> = {}): MatchState {
  return state({
    status: "done",
    run_type: "manual",
    model: "qwen",
    calculated_at: "2026-12-18T08:05:00Z",
    started_at: "2026-12-18T08:04:00Z",
    candidates_total: 2,
    evaluated: 2,
    total: 2,
    items: [
      item({ common_percent: 70 }),
      item({
        employee_key: "EMP-3",
        full_name: "Пётров Пётр",
        status: "Коммерческий проект",
        percent: 55,
        rationale: "Частичное совпадение",
        skills: ["go"],
        common_percent: null,
      }),
    ],
    ...over,
  });
}

// Модалка выбора: уволенных в списке нет вовсе (CR-030, серверная фильтрация)
function picker(over: Partial<PickerEmployee> = {}): PickerEmployee {
  return {
    employee_key: "EMP-1",
    full_name: "Тестов Тест",
    status: "Свободен",
    is_external_bench: false,
    assignable: true,
    dept_head: "Анна Смирнова",
    roles: ["БА"],
    has_main_cv: true,
    ...over,
  };
}

const PICKER_ROWS: PickerEmployee[] = [
  picker(),
  picker({ employee_key: "EMP-2", full_name: "Без Цвэ Тэст", status: "Программа обучения", dept_head: null, roles: [], has_main_cv: false }),
  picker({
    employee_key: "EMP-4",
    full_name: "Бэнч Бэнчов",
    status: "Внешн. бэнч",
    is_external_bench: true,
    assignable: false,
    dept_head: null,
    roles: ["Разработчик"],
  }),
];

const NEED = {
  jira_key: "AN-1",
  title: "Аналитик 1С",
  status: "Поиск кандидата",
  epic_key: "EP-1", // эпик есть: в кебабе видны все три пункта («ROS», «Правила», «Вручную»)
  rate: {},
  jira_created_at: "2026-10-01T08:30:00Z",
  jira_updated_at: "2026-10-09T09:00:00Z",
};

type Handler = (url: string, method: string, body: unknown) => Response | undefined;

function serve(h: Handler, role = "user") {
  calls = [];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    const r = h(url, method, body);
    if (r) return r;
    if (url.endsWith("/auth/me")) return json({ ...ME, role });
    if (url.includes("/needs/match-counts")) return json({ counts });
    if (url.endsWith("/sync/needs/groups"))
      return json({ groups: [{ key: "all", id: null, name: "Все статусы", count: 1 }], statuses: [], sync: STAMP });
    if (url.includes("/sync/needs?")) return json({ items: [NEED], total: 1, limit: 100, offset: 0, sync: STAMP });
    if (url.endsWith("/llm/providers")) return json([]);
    if (url.endsWith("/needs/match-picker")) return json({ items: PICKER_ROWS });
    return json({ detail: "не найдено" }, 404);
  });
}

const called = (method: string, part: string) => calls.filter((c) => c.method === method && c.url.includes(part));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  counts = { "AN-1": 1 };
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("BF-14 «Вручную»: кебаб и модалка выбора", () => {
  it("кебаб: третий пункт «Вручную» открывает модалку; уволенных и чипа «Уволен» нет; без CV чекбокс недоступен", async () => {
    serve(() => undefined);
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "Действия, AN-1" }));
    // третий пункт после «ROS» и «Правила»
    const menu = screen.getByRole("menu", { name: "Действия" });
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["ROS", "Правила", "Вручную"]);
    // третьей иконки в столбце «Кандидаты» нет - там «1 канд.»
    expect(screen.queryByRole("button", { name: "Сопоставить AN-1" })).toBeNull();

    await userEvent.click(within(menu).getByRole("menuitem", { name: "Вручную" }));
    expect(await screen.findByRole("heading", { name: "Сопоставить вручную · потребность 1" })).toBeInTheDocument();
    // строки сотрудников: ФИО, статус, CV; «Внешн. бэнч» присутствует
    expect(await screen.findByText("Бэнч Бэнчов")).toBeInTheDocument();
    // уволенных нет ни в списке, ни среди чипов
    expect(screen.queryByText("Уволен")).toBeNull();
    const chips = screen.getByRole("navigation", { name: "Статусы сотрудников (можно выбрать несколько)" });
    expect(within(chips).queryByRole("button", { name: /Уволен/ })).toBeNull();
    // без Основного CV: чекбокс недоступен, причина текстом «нет CV» (решение владельца 28.12.2026)
    expect(screen.getByText("нет CV")).toBeInTheDocument();
    expect(screen.queryByText("Основное CV: есть")).toBeNull();
    // тексты объяснений удалены решением владельца
    expect(screen.queryByText(/Выберите одного или нескольких сотрудников/)).toBeNull();
    expect(screen.queryByText(/Оценка идёт по Основному CV/)).toBeNull();
    expect(screen.queryByText(/РО:/)).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Без Цвэ Тэст" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Тестов Тест" })).toBeEnabled();
  });

  it("модалка: 0 выбранных - кнопка недоступна; выбор 1..n - «Выбрано: N», запуск POST со списком", async () => {
    let submitted: string[] | null = null;
    let finished = false;
    serve((url, method, body) => {
      if (url.endsWith("/needs/AN-1/match/manual") && method === "POST") {
        submitted = (body as { employee_keys: string[] }).employee_keys;
        return json(manualState({ status: "running", items: [], total: 0, evaluated: 0, calculated_at: null }), 202);
      }
      if (url.includes("/needs/AN-1/match/manual?"))
        return json(finished ? manualState() : manualState({ status: "running", items: [], total: 0, evaluated: 0, calculated_at: null }));
      if (url.includes("/needs/AN-1/match?")) return json(state());
    });
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Вручную" }));
    const submit = await screen.findByRole("button", { name: "Сопоставить выбранных" });
    expect(submit).toBeDisabled(); // 0 выбранных (критерий 4)
    expect(screen.getByText(/Выбрано:/)).toHaveTextContent("Выбрано: 0");

    await userEvent.click(screen.getByRole("checkbox", { name: "Тестов Тест" }));
    expect(screen.getByText(/Выбрано:/)).toHaveTextContent("Выбрано: 1");
    expect(submit).toBeEnabled();
    await userEvent.click(submit);

    await waitFor(() => expect(submitted).toEqual(["EMP-1"]));
    // Esc закрывает модалку; блок открыт на вкладке «Вручную» с прогрессом
    expect(await screen.findByRole("status")).toHaveTextContent(/Расчёт идёт/);
    const runseg = screen.getByRole("tablist", { name: "Прогоны сопоставления" });
    expect(within(runseg).getByRole("button", { name: /Вручную/ })).toHaveAttribute("aria-selected", "true");
    finished = true;
  });

  it("модалка: пустой поиск - сообщение и «Сбросить поиск»; Enter в поиске не запускает расчёт", async () => {
    serve((url, method) => {
      if (url.endsWith("/needs/AN-1/match/manual") && method === "POST") return json(manualState(), 202);
      if (url.includes("/needs/AN-1/match/manual?")) return json(manualState());
      if (url.includes("/needs/AN-1/match?")) return json(state());
    });
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Вручную" }));
    const q = await screen.findByRole("searchbox", { name: "Поиск сотрудника" });
    await userEvent.type(q, "ззз");
    expect(await screen.findByText("По запросу «ззз» никто не найден")).toBeInTheDocument();
    await userEvent.type(q, "{Enter}");
    expect(called("POST", "/match/manual")).toHaveLength(0); // Enter не запускает расчёт
    await userEvent.click(screen.getByRole("button", { name: "Сбросить поиск" }));
    expect(await screen.findByRole("checkbox", { name: "Тестов Тест" })).toBeInTheDocument();
  });
  it("кебаб «Вручную» при уже открытом блоке снова открывает модалку выбора (pickSignal)", async () => {
    serve((url) => {
      if (url.includes("/needs/AN-1/match?")) return json(state());
      if (url.includes("/needs/AN-1/match/manual?")) return json(manualState());
    });
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "1 кандидат, AN-1" }));
    await screen.findByText("Тестов Тест"); // блок открыт
    await userEvent.click(screen.getByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Вручную" }));
    expect(await screen.findByRole("heading", { name: "Сопоставить вручную · потребность 1" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Закрыть окно" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // повторное нажатие кебаба при открытом блоке - модалка открывается снова
    await userEvent.click(screen.getByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Вручную" }));
    expect(await screen.findByRole("heading", { name: "Сопоставить вручную · потребность 1" })).toBeInTheDocument();
  });
});

describe("BF-14 «Вручную»: вкладка «Вручную» в блоке «Кандидаты»", () => {
  it("переключатель с числами; карточки со строкой «в общем прогоне»; «Назначить» скрыт у недопустимого статуса; штамп без «Запустил»", async () => {
    serve((url) => {
      if (url.includes("/needs/AN-1/match?")) return json(state());
      if (url.includes("/needs/AN-1/match/manual?")) return json(manualState());
    });
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "1 кандидат, AN-1" }));
    const runseg = await screen.findByRole("tablist", { name: "Прогоны сопоставления" });
    expect(within(runseg).getByRole("button", { name: "Общий 1" })).toBeInTheDocument();
    expect(within(runseg).getByRole("button", { name: "Вручную 2" })).toBeInTheDocument();

    // по умолчанию общий прогон
    expect(within(runseg).getByRole("button", { name: "Общий 1" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(within(runseg).getByRole("button", { name: "Вручную 2" }));

    // карточки выборочного: сравнение с общим прогоном, оба варианта строки
    const prevLines = await screen.findAllByText(/в общем прогоне:/);
    expect(prevLines.map((el) => el.textContent)).toEqual([
      "в общем прогоне: 70%",
      "в общем прогоне: не оценивался",
    ]);
    // «Назначить» скрыт (не disabled) у «Коммерческий проект» (FR-008), есть у «Свободен»; «Резюме» у всех
    const assign = screen.getAllByRole("button", { name: "Назначить" });
    expect(assign).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Резюме" })).toHaveLength(2);
    // штамп: дата, модель, «Оценено X из Y», без «Запустил» (время зависит от таймзоны стенда)
    expect(screen.getByText(/Оценено 2 из 2/)).toHaveTextContent(/18\.12\.2026, \d{2}:\d{2}, qwen\. Оценено 2 из 2\./);
    expect(screen.queryByText(/Запустил/)).toBeNull();
  });

  it("ошибка запуска: причина + «Повторить» / «Выбрать других сотрудников», карточки скрыты, общий не затронут", async () => {
    serve((url, method) => {
      if (url.endsWith("/needs/AN-1/match/manual") && method === "POST")
        return json({ detail: "Сотрудники в статусе «Уволен» не участвуют в сопоставлении (FR-049): EMP-9" }, 422);
      if (url.includes("/needs/AN-1/match?")) return json(state());
      if (url.includes("/needs/AN-1/match/manual?")) return json(manualState());
    });
    renderAt("/needs");
    await userEvent.click(await screen.findByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Вручную" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Тестов Тест" }));
    await userEvent.click(screen.getByRole("button", { name: "Сопоставить выбранных" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Не удалось запустить расчёт");
    expect(alert).toHaveTextContent("Выбранные сотрудники не оценены");
    expect(screen.getByText(/Общий прогон не затронут: 1 канд. от 09\.10\.2026/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Выбрать других сотрудников" })).toBeEnabled();
    // штамп при ошибке начинается пояснением «Выборочный прогон: …» (Pre.UX-26 ревизия 2, п. 5)
    expect(screen.getByText(/Выборочный прогон: запуск завершился ошибкой/)).toBeInTheDocument();
    // карточки выборочного при ошибке не показываются
    expect(screen.queryByText("Пётров Пётр")).toBeNull();
    // общий прогон доступен на вкладке «Общий»
    await userEvent.click(screen.getByRole("button", { name: "Общий 1" }));
    expect(await screen.findByText("Тестов Тест")).toBeInTheDocument();
  });
});

describe("BF-14: штамп выборочного прогона", () => {
  it("без «Запустил: …»; в progress и error начинается с «Выборочный прогон: …»", () => {
    expect(manualStamp(manualState())).toMatch(/^18\.12\.2026, \d{2}:\d{2}, qwen\. Оценено 2 из 2\.$/);
    expect(manualStamp(manualState({ status: "running", calculated_at: null }))).toMatch(
      /^Выборочный прогон: расчёт запущен 18\.12\.2026, \d{2}:\d{2}\.$/,
    );
    expect(manualStamp(manualState({ status: "failed" }))).toMatch(
      /^Выборочный прогон: запуск 18\.12\.2026, \d{2}:\d{2} завершился ошибкой\.$/,
    );
    expect(manualStamp(state({ status: "none", items: [], total: 0, evaluated: 0 }))).toBeNull();
  });
});
