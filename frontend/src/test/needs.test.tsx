import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../App";
import type { DuplicateOut, NeedOut, NeedsPage, SyncStamp } from "../api/types";
import { pickDropdown } from "./helpers/dropdown";
import { ROS_DEFAULTS } from "../lib/ros";
import { duplicatesLabel } from "../lib/matching";

const ME = {
  login: "test.user",
  role: "user",
  jira_status: { state: "ok" },
  sections: [],
  csrf_token: "FAKE_csrf",
};

const STAMP: SyncStamp = {
  scope: "needs",
  state: "ok",
  stale: false,
  last_success_at: "2026-10-09T10:00:00Z",
  paused: false,
  code: "",
  message: "",
  interval_sec: 300,
};

const GROUPS = {
  groups: [
    { key: "all", id: null, name: "Все статусы", count: 2 },
    { key: "1", id: 1, name: "Без кандидата", count: 1 },
    { key: "other", id: null, name: "Прочие", count: 1 },
  ],
  statuses: [],
  sync: STAMP,
};

function need(over: Partial<NeedOut> = {}): NeedOut {
  return {
    jira_key: "AN-1",
    title: "Аналитик 1С",
    status: "Поиск кандидата",
    epic_key: "AN-100",
    epic_name: "Клиент А",
    contract_type: "Прямой контракт",
    rate: { amount: 2750, currency: "RUB", includes_vat: false, unit: "час", proposer: "РО" },
    jira_created_at: "2026-10-01T08:30:00Z",
    jira_updated_at: "2026-10-09T09:00:00Z",
    ...over,
  };
}

function page(items: NeedOut[], sync: Partial<SyncStamp> = {}): NeedsPage {
  return { items, total: items.length, limit: 100, offset: 0, sync: { ...STAMP, ...sync } };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Route = (url: string, init?: RequestInit) => Response | undefined;
const fetchMock = vi.fn();

// Маршрутизатор: /auth/me и группы по умолчанию, остальное задаёт тест.
function route(extra: Route) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const r = extra(url, init);
    if (r) return r;
    if (url.endsWith("/auth/me")) return json(ME);
    if (url.endsWith("/sync/needs/groups")) return json(GROUPS);
    return json({ detail: "не найдено" }, 404);
  });
}

function renderNeeds() {
  return render(
    <MemoryRouter initialEntries={["/needs"]}>
      <App />
    </MemoryRouter>,
  );
}

const store = new Map<string, string>();
const storageStub = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", storageStub);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("Потребности", () => {
  it("таблица: ключ, статус как есть, клиент, контракт, ставка полностью", async () => {
    route((u) => (u.includes("/sync/needs?") ? json(page([need()])) : undefined));
    renderNeeds();
    const row = (await screen.findByRole("cell", { name: "1" })).closest("tr")!;
    expect(within(row).getByText("Аналитик 1С")).toBeInTheDocument();
    expect(within(row).getByText("Поиск кандидата")).toBeInTheDocument();
    expect(within(row).getByText(/Клиент А/)).toBeInTheDocument();
    expect(within(row).getByText("Прямой")).toBeInTheDocument();
    expect(within(row).getByText(/2\s750 RUB/)).toBeInTheDocument();
    expect(row.textContent).not.toContain("/ час");
    expect(screen.getByRole("columnheader", { name: "Клиент" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Контракт" })).toBeInTheDocument();
    expect(within(row).getByText(/без НДС/)).toBeInTheDocument();
    expect(within(row).getByText("РО")).toBeInTheDocument();
    expect(within(row).queryByText(/предлагает/)).toBeNull();
  });

  it("колонки: «Автор» вторая после «Ключ», «Обновлена» нет; пустой автор - «—»", async () => {
    route((u) =>
      u.includes("/sync/needs?")
        ? json(page([need({ author: "Автор Тестовый" }), need({ jira_key: "AN-2", author: null })]))
        : undefined,
    );
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent?.trim());
    expect(heads.slice(0, 3)).toEqual(["Ключ", "Автор", "Название"]);
    expect(heads.some((h) => h?.includes("Обновлена"))).toBe(false);
    const r1 = screen.getByRole("cell", { name: "1" }).closest("tr")!;
    expect(within(r1).getAllByRole("cell")[1]).toHaveTextContent("Автор Тестовый");
    const r2 = screen.getByRole("cell", { name: "2" }).closest("tr")!;
    expect(within(r2).getAllByRole("cell")[1]).toHaveTextContent("—");
    expect(within(r1).getAllByRole("cell")).toHaveLength(heads.length);
  });

  it("значок «i» у колонки «Кандидаты» открывает описание логики подбора", async () => {
    route((u) => (u.includes("/sync/needs?") ? json(page([need()])) : undefined));
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Как подбираются кандидаты" }));
    const dialog = screen.getByRole("dialog", { name: "Как подбираются кандидаты" });
    expect(within(dialog).getByText(/Ступень 1/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Внешняя модель/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Понятно" }));
    expect(screen.queryByRole("dialog", { name: "Как подбираются кандидаты" })).not.toBeInTheDocument();
  });

  it("пустая ставка - «—»; с НДС", async () => {
    route((u) =>
      u.includes("/sync/needs?")
        ? json(page([need({ rate: {} }), need({ jira_key: "AN-2", rate: { amount: 10, currency: "USD", includes_vat: true } })]))
        : undefined,
    );
    renderNeeds();
    expect(await screen.findByText("—")).toBeInTheDocument();
    expect(screen.getByText(/10 USD/)).toBeInTheDocument();
    expect(screen.getByText(/с НДС/)).toBeInTheDocument();
  });

  it("фильтр по группам: стартовая «Без кандидата», клик меняет запрос и запоминается", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    expect(urls[0]).toContain("group=1");
    expect(urls[0]).toContain("limit=100");
    await userEvent.click(screen.getByRole("button", { name: /Прочие/ }));
    await waitFor(() => expect(urls[urls.length - 1]).toContain("group=other"));
    expect(localStorage.getItem("needs.group")).toBe("other");
    expect(screen.getByRole("button", { name: /Все статусы/ })).toBeInTheDocument();
  });

  it("поиск и лимит передаются в API (≤ 500)", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.type(screen.getByLabelText("Поиск по ключу и названию"), "abc{enter}");
    await waitFor(() => expect(urls[urls.length - 1]).toContain("q=abc"));
    await pickDropdown(userEvent, screen.getByLabelText("На странице"), "500");
    await waitFor(() => expect(urls[urls.length - 1]).toContain("limit=500"));
  });

  it("поиск без кнопки «Найти»: применяется через 350 мс паузы одним запросом, очистка - сразу", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    expect(screen.queryByRole("button", { name: "Найти" })).toBeNull();
    const input = screen.getByLabelText("Поиск по ключу и названию");
    const before = urls.length;
    await userEvent.type(input, "abc");
    expect(urls.length).toBe(before); // пауза ещё не прошла - запросов нет
    await waitFor(() => expect(urls[urls.length - 1]).toContain("q=abc"), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 500));
    expect(urls.filter((u) => u.includes("q=abc")).length).toBe(1);
    await userEvent.clear(input);
    await waitFor(() => expect(urls[urls.length - 1]).not.toContain("q=abc"), { timeout: 300 });
  });

  it("колонка «Создана»: дата и время; сортировка по клику asc/desc, сброс на 1-ю страницу", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    const th = screen.getByRole("columnheader", { name: /Создана/ });
    expect(th).toHaveAttribute("aria-sort", "descending"); // по умолчанию новые сверху
    expect(urls[0]).toContain("sort=created");
    expect(urls[0]).toContain("order=desc");
    expect(screen.getByText(/01\.10\.2026/)).toBeInTheDocument();
    await userEvent.click(within(th).getByRole("button"));
    await waitFor(() => expect(urls[urls.length - 1]).toContain("order=asc"));
    expect(screen.getByRole("columnheader", { name: /Создана/ })).toHaveAttribute("aria-sort", "ascending");
    await userEvent.click(within(screen.getByRole("columnheader", { name: /Создана/ })).getByRole("button"));
    await waitFor(() => expect(urls[urls.length - 1]).toContain("order=desc"));
    // сортировка по «Обновлена» из интерфейса убрана
    expect(screen.queryByRole("columnheader", { name: /Обновлена/ })).toBeNull();
  });

  it("фильтр «Создана с / по» уходит в API вместе с группой и поиском; сброс убирает даты", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    expect(urls[0]).not.toContain("created_from");
    expect(screen.getByRole("button", { name: "Сбросить даты" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Создана с"), "2026-10-01");
    await userEvent.type(screen.getByLabelText("Создана по"), "2026-10-09");
    await waitFor(() => expect(urls[urls.length - 1]).toContain("created_to=2026-10-09"));
    const last = urls[urls.length - 1];
    expect(last).toContain("created_from=2026-10-01");
    expect(last).toContain("group=1");
    await userEvent.click(screen.getByRole("button", { name: /Прочие/ }));
    await waitFor(() => expect(urls[urls.length - 1]).toContain("group=other"));
    expect(urls[urls.length - 1]).toContain("created_from=2026-10-01"); // диапазон держится в любой группе
    await userEvent.click(screen.getByRole("button", { name: "Сбросить даты" }));
    await waitFor(() => expect(urls[urls.length - 1]).not.toContain("created_from"));
    expect(urls[urls.length - 1]).not.toContain("created_to");
    expect(screen.getByLabelText("Создана с")).toHaveValue("");
  });

  it("диапазон «с» позже «по»: предупреждение, запрос не уходит", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    const before = urls.length;
    await userEvent.type(screen.getByLabelText("Создана по"), "2026-10-01");
    await waitFor(() => expect(urls.length).toBeGreaterThan(before));
    const n = urls.length;
    await userEvent.type(screen.getByLabelText("Создана с"), "2026-10-09");
    expect(await screen.findByText(/позже даты «по»/)).toBeInTheDocument();
    expect(urls.length).toBe(n);
  });

  it("поиск: кнопка X очищает поле и запрос сразу уходит без q", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.type(screen.getByLabelText("Поиск по ключу и названию"), "abc");
    await waitFor(() => expect(urls[urls.length - 1]).toContain("q=abc"), { timeout: 2000 });
    await userEvent.click(screen.getByRole("button", { name: "Очистить поиск" }));
    expect(screen.getByLabelText("Поиск по ключу и названию")).toHaveValue("");
    await waitFor(() => expect(urls[urls.length - 1]).not.toContain("q=abc"), { timeout: 300 });
  });

  it("быстрые кнопки дат: «30 дней» активна и уходит в API; «Сбросить даты» очищает", async () => {
    const urls: string[] = [];
    route((u) => {
      if (u.includes("/sync/needs?")) {
        urls.push(u);
        return json(page([need()]));
      }
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "30 дней" }));
    await waitFor(() => expect(urls[urls.length - 1]).toContain("created_from="));
    const last = urls[urls.length - 1];
    expect(last).toContain("created_to=");
    expect(screen.getByRole("button", { name: "30 дней" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Сбросить даты" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Сбросить даты" }));
    await waitFor(() => expect(urls[urls.length - 1]).not.toContain("created_from"));
    expect(screen.getByRole("button", { name: "Сбросить даты" })).toBeDisabled();
  });

  it("кебаб строки: «ROS» открывает окно ROS, «Правила» - блок правил клиента", async () => {
    route((u) => {
      if (u.includes("/sync/needs?")) return json(page([need()]));
      if (u.endsWith("/admin/ros/settings")) return json({ ...ROS_DEFAULTS });
      if (u.includes("/sync/epics/AN-100"))
        return json({ epic_key: "AN-100", name: "Клиент А", stale: false, rules: [] });
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Действия, AN-1" }));
    const menu = screen.getByRole("menu", { name: "Действия" });
    await userEvent.click(within(menu).getByRole("menuitem", { name: "ROS" }));
    expect(await screen.findByRole("dialog", { name: "ROS специалиста" })).toBeInTheDocument();
    // закрыть окно, открыть «Правила»
    await userEvent.click(within(screen.getByRole("dialog", { name: "ROS специалиста" })).getByRole("button", { name: "Отмена" }));
    await userEvent.click(screen.getByRole("button", { name: "Действия, AN-1" }));
    await userEvent.click(within(screen.getByRole("menu", { name: "Действия" })).getByRole("menuitem", { name: "Правила" }));
    expect(await screen.findByText(/Правила клиента: Клиент А/)).toBeInTheDocument();
  });

  it("кебаб: у статуса без действий и без клиента остаётся только «Вручную» (BF-14: точка входа одна - кебаб)", async () => {
    route((u) => (u.includes("/sync/needs?") ? json(page([need({ status: "Отказ по кандидату", epic_key: null })])) : undefined));
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Действия, AN-1" }));
    const menu = screen.getByRole("menu", { name: "Действия" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Вручную"]);
    expect(within(menu).queryByRole("menuitem", { name: "ROS" })).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: "Правила" })).toBeNull();
  });

  it("«Обновить»: POST scope=needs, перезагрузка и штамп", async () => {
    let refreshBody = "";
    route((u, init) => {
      if (u.endsWith("/sync/refresh")) {
        refreshBody = String(init?.body);
        return json({ scope: "needs", ok: true, sync: STAMP });
      }
      if (u.includes("/sync/needs?")) return json(page([need()]));
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    const stamp = document.querySelector(".sync__stamp")!;
    expect(stamp.textContent).toMatch(/^\d{2}\.\d{2}\.2026, \d{2}:\d{2}$/); // «<дата, время>» без «актуально на» (KON-166)
    expect(stamp.textContent).not.toContain("актуально");
    const refreshBtn = screen.getByRole("button", { name: "Обновить" });
    expect(refreshBtn).toHaveClass("btn-icon");
    expect(refreshBtn.closest(".head-sync")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Обновить" }));
    await waitFor(() => expect(refreshBody).toBe('{"scope":"needs"}'));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/sync/needs?")).length).toBeGreaterThan(1),
    );
  });

  it.each([
    [409, "needs_reauthorization", "Нужна повторная авторизация"],
    [403, "no_permission", "Нет прав в Jira"],
    [503, "unavailable", "Jira недоступна"],
    [502, "blocked", "Jira отклонила запрос"],
  ])("ошибка «Обновить» %s по detail.state=%s", async (status, state, label) => {
    route((u) => {
      if (u.endsWith("/sync/refresh")) return json({ detail: { state, code: "c", message: "Текст Jira как есть" } }, status);
      if (u.includes("/sync/needs?")) return json(page([need()]));
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Обновить" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(label);
    expect(alert).toHaveTextContent("Текст Jira как есть");
    expect(screen.getByRole("cell", { name: "1" })).toBeInTheDocument(); // кэш остаётся
  });

  it("пометки sync: stale, paused, needs_reauthorization и message как есть", async () => {
    route((u) =>
      u.includes("/sync/needs?")
        ? json(page([need()], { stale: true, paused: true, state: "needs_reauthorization", message: "Сессия Jira истекла" }))
        : undefined,
    );
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    expect(screen.getByText("опрос приостановлен")).toBeInTheDocument();
    expect(screen.getByText("нужна повторная авторизация")).toBeInTheDocument();
    expect(screen.getByText("данные могут отставать от Jira")).toBeInTheDocument();
    expect(screen.getByText("Сессия Jira истекла")).toBeInTheDocument();
  });

  it("пусто: «Нет данных», при paused - объяснение", async () => {
    route((u) => (u.includes("/sync/needs?") ? json(page([], { paused: true, state: "paused", last_success_at: null })) : undefined));
    renderNeeds();
    expect(await screen.findByText("Нет данных")).toBeInTheDocument();
    expect(screen.getByText(/Опрос Jira приостановлен/)).toBeInTheDocument();
    expect(screen.getByText("ещё не синхронизировано")).toBeInTheDocument();
  });

  it("ошибка списка", async () => {
    route((u) => (u.includes("/sync/needs?") ? json({ detail: "Сервис недоступен" }, 500) : undefined));
    renderNeeds();
    expect(await screen.findByRole("alert")).toHaveTextContent("Сервис недоступен");
  });

  it("правила клиента при раскрытии: только заполненные; штамп «Jira <дата, время>» на заголовке", async () => {
    route((u) => {
      if (u.includes("/sync/needs?")) return json(page([need()]));
      if (u.includes("/sync/epics/AN-100"))
        return json({
          epic_key: "AN-100",
          name: "Клиент А",
          stale: false,
          fetched_at: "2026-11-24T17:31:00Z",
          needs_total: 1,
          rules: [
            { id: "1", name: "Формат резюме", value: "Корпоративный" },
            { id: "2", name: "Пустое правило", value: "  " },
          ],
        });
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: /Клиент А/ }));
    expect(await screen.findByText("Формат резюме")).toBeInTheDocument();
    expect(screen.getByText("Корпоративный")).toBeInTheDocument();
    expect(screen.queryByText("Пустое правило")).not.toBeInTheDocument();
    // штамп «Jira <дата, время>» на строке заголовка; строки «Правила из полей…» нет (KON-166 раунд 7)
    const stamp = document.querySelector(".rules-stamp")!;
    expect(stamp.textContent).toMatch(/^Jira \d{2}\.\d{2}\.2026, \d{2}:\d{2}$/);
    expect(screen.queryByText(/Правила из полей/)).toBeNull();
  });

  it("раскрытая строка получает is-selected; крестик закрывает и возвращает шеврон клиента (KON-166)", async () => {
    route((u) => {
      if (u.includes("/sync/needs?")) return json(page([need()]));
      if (u.includes("/sync/epics/AN-100")) return json({ epic_key: "AN-100", name: "Клиент А", stale: false, rules: [] });
      if (u.includes("/client-rules")) return json({ status: "empty", need_key: "AN-1", epic_key: "AN-100", theses: [], generated_at: null, provider: null, task_submitted: null });
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    const row = screen.getAllByRole("row")[1];
    expect(row).not.toHaveClass("is-selected");
    await userEvent.click(screen.getByRole("button", { name: /Клиент А/ }));
    expect(screen.getAllByRole("row")[1]).toHaveClass("is-selected");
    await userEvent.click(screen.getByRole("button", { name: "Закрыть блок правил" }));
    expect(screen.getAllByRole("row")[1]).not.toHaveClass("is-selected");
    expect(screen.getByRole("button", { name: /Клиент А/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("401 приложения - конец сессии: переход на вход, без сообщения об ошибке", async () => {
    route((u) => {
      if (u.includes("/sync/needs?")) return json(page([need()]));
      if (u.endsWith("/sync/refresh")) return json({ detail: "Требуется вход" }, 401);
    });
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Обновить" }));
    await waitFor(() => expect(screen.queryByRole("cell", { name: "1" })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Клиент: обрезка названия по символам (Pre.Dev-71, эталон KON-166 раунд 9/10)", () => {
  it("название >22 симв → 22 симв + «...» (не CSS-ellipsis), полное название в title", async () => {
    route((u) =>
      u.includes("/sync/needs?")
        ? json(page([
            need({ jira_key: "AN-10", epic_key: "SA-100", epic_name: "ООО Глобал Логистик интеграция" }),
            need({ jira_key: "AN-11", epic_key: "SA-101", epic_name: "Атлас Ритейл" }),
          ]))
        : undefined,
    );
    renderNeeds();
    // «ООО Глобал Логистик ин» — ровно 22 символа с пробелами, как в примере владельца
    const long = await screen.findByRole("button", { name: "ООО Глобал Логистик ин..." });
    expect(long).toHaveAttribute("title", "ООО Глобал Логистик интеграция");
    expect(long.className).toContain("client-link");
    const short = screen.getByRole("button", { name: "Атлас Ритейл" });
    expect(short).not.toHaveAttribute("title");
    expect(short.textContent).not.toContain("...");
  });
});

describe("Дубли потребностей (FR-014, KON-165)", () => {
  const dup: DuplicateOut = {
    jira_key: "AN-2", title: "Субподряд «Открытые решения»", match_percent: 52,
    classification: "similar", contract_type: "Субподрядчик", rate_amount: 195000,
  };

  it("склонение: 1 дубль, 2 дубля, 5 дублей, 11 дублей, 21 дубль", () => {
    expect(duplicatesLabel(1)).toBe("1 дубль");
    expect(duplicatesLabel(2)).toBe("2 дубля");
    expect(duplicatesLabel(5)).toBe("5 дублей");
    expect(duplicatesLabel(11)).toBe("11 дублей");
    expect(duplicatesLabel(21)).toBe("21 дубль");
  });

  it("индикатор - новой строкой под названием; без дублей - индикатора нет", async () => {
    route((u) => (u.includes("/sync/needs?") ? json(page([need({ duplicates: [dup] })])) : undefined));
    const first = renderNeeds();
    const pill = await screen.findByRole("button", { name: /Дубли:/ });
    expect(pill).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("1 дубль")).toBeInTheDocument();
    first.unmount();
    // без дублей индикатора нет
    route((u) => (u.includes("/sync/needs?") ? json(page([need()])) : undefined));
    renderNeeds();
    await screen.findByRole("cell", { name: "1" });
    expect(screen.queryByRole("button", { name: /Дубли:/ })).not.toBeInTheDocument();
  });

  it("раскрытие: ключ, название, Суб, ставка цифрой или тире, %, классификация", async () => {
    const dupNoRate: DuplicateOut = { ...dup, jira_key: "AN-3", title: "Субподряд «БСС»", match_percent: 34, rate_amount: null };
    route((u) => (u.includes("/sync/needs?") ? json(page([need({ duplicates: [dup, dupNoRate] })])) : undefined));
    const view = renderNeeds();
    await userEvent.click(await screen.findByRole("button", { name: /Дубли: 2 дубля/ }));
    expect(screen.getByText("52%")).toBeInTheDocument();
    expect(screen.getAllByText("Суб").length).toBe(2);
    expect(screen.getByText("195 000")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    view.unmount();
  });

  it("классификация: выбор сохраняется в API; при ошибке - откат текста кнопки", async () => {
    route((u) => {
      if (u.includes("/sync/needs?")) return json(page([need({ duplicates: [dup] })]));
      if (u.includes("/duplicates/AN-2")) return json({ detail: "ошибка" }, 500);
    });
    const view = renderNeeds();
    await userEvent.click(await screen.findByRole("button", { name: /Дубли: 1 дубль/ }));
    await userEvent.click(screen.getByRole("button", { name: "Похожая" }));
    const menu = screen.getByRole("listbox");
    const dubItem = within(menu).getAllByRole("button").find((b) => b.textContent === "Дубль")!;
    fireEvent.click(dubItem);
    // optimistic: текст сменился сразу, запрос ушёл один (в микро-таске после клика)
    expect(await screen.findByRole("button", { name: "Дубль" })).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/duplicates/AN-2")).length).toBe(1),
    );
    await waitFor(() => {
      // ошибка API: откат к прежнему тексту
      expect(screen.getByRole("button", { name: "Похожая" })).toBeInTheDocument();
    });
    view.unmount();
  });
});
