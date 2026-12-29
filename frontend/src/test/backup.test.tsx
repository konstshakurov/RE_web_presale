// BF-15 «Бэкап» (Pre.Dev-98): таблица лога, модалка экспорта, прогресс, ошибки, права UI.
// Стиль settings.test.tsx: fetch замокан глобально, рендер App по /settings.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../App";
import type { MeResponse } from "../api/types";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

function me(over: Partial<MeResponse> = {}): MeResponse {
  return {
    login: "boss",
    role: "admin",
    jira_status: { state: "ok" },
    sections: [],
    csrf_token: "FAKE_csrf",
    ...over,
  };
}

const fetchMock = vi.fn();

type Handler = (url: string, init: RequestInit) => Response | undefined;

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function serve(opts: { me?: MeResponse; handler?: Handler }) {
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    const custom = opts.handler?.(url, init);
    if (custom) return Promise.resolve(custom);
    if (url === "/api/auth/me") return Promise.resolve(json(opts.me ?? me()));
    return Promise.resolve(json({}, 404));
  });
}

function calls(url: string, method: string) {
  return fetchMock.mock.calls.filter((c) => c[0] === url && (c[1]?.method ?? "GET") === method);
}

beforeEach(() => {
  // jsdom не реализует blob-URL: экспорт сохраняет файл через anchor.download (Pre.Dev-98)
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:mock"), configurable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const STATUS = {
  daily: { date: "29.12.2026", time: "02:30", size_bytes: 16357785, status: "ok" },
  monthly: { date: "01.12.2026", time: "02:30", size_bytes: 16100000, status: "error" },
};

async function openBackupTab(handler?: Handler) {
  serve({ handler });
  renderAt("/settings");
  await screen.findByRole("tab", { name: "Бэкап" }); // экран «Настроек» загрузился (admin-only)
  await userEvent.click(screen.getByRole("tab", { name: "Бэкап" }));
  return screen.findByRole("table", { name: "Лог бэкапов в OwnCloud" });
}

describe("Вкладка «Бэкап» (BF-15)", () => {
  it("вкладка последняя в списке, после «ROS»; таблица: 2 строки × дата/время/размер/статус", async () => {
    const table = await openBackupTab((url) => {
      if (url === "/api/cv/backup/status") return json(STATUS);
      return undefined;
    });
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs[tabs.length - 1]).toBe("Бэкап");
    expect(tabs[tabs.length - 2]).toBe("ROS");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3); // шапка + 2 строки
    expect(within(rows[1]).getByText("Ежедневно")).toBeInTheDocument();
    expect(within(rows[1]).getByText("29.12.2026")).toBeInTheDocument();
    expect(within(rows[1]).getByText("02:30")).toBeInTheDocument();
    // размер в MB с запятой и одним знаком (16357785 байт ≈ 15,6)
    expect(within(rows[1]).getByText("15,6")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Ок")).toHaveClass("status", "status--ok");
    expect(within(rows[2]).getByText("Ежемесячно")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Ошибка")).toHaveClass("status", "status--err");
    // примечание про инфраструктуру; кнопка «Экспорт архива» над таблицей без тулбара
    expect(screen.getByText(/Ежедневный бэкап — дамп базы 02:30/)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Экспорт архива" });
    expect(btn.closest(".toolbar")).toBeNull();
  });

  it("«нет данных» (оба null): заглушка с объяснением, кнопка экспорта работает", async () => {
    serve({ handler: (url) => (url === "/api/cv/backup/status" ? json({ daily: null, monthly: null }) : undefined) });
    renderAt("/settings");
    await screen.findByRole("tab", { name: "Бэкап" });
    await userEvent.click(screen.getByRole("tab", { name: "Бэкап" }));
    expect(await screen.findByText(/Данные лога бэкапов недоступны/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Экспорт архива" })).toBeEnabled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("модалка: пояснение, три чекбокса отмечены по умолчанию, «Отмена» закрывает", async () => {
    await openBackupTab((url) => (url === "/api/cv/backup/status" ? json(STATUS) : undefined));
    await userEvent.click(screen.getByRole("button", { name: "Экспорт архива" }));
    expect(await screen.findByRole("dialog", { name: "Экспорт архива" })).toBeInTheDocument();
    expect(screen.getByText(/В единый ZIP-архив войдут/)).toBeInTheDocument();
    for (const label of ["Сотрудники", "Уволенные", "Внешний бэнч"]) {
      const box = screen.getByRole("checkbox", { name: label }) as HTMLInputElement;
      expect(box.checked).toBe(true);
    }
    expect(screen.getByRole("button", { name: "Выгрузить" })).toBeEnabled();
    // снять все чекбоксы - «Выгрузить» disabled (UC-008, альтернатива 3а)
    await userEvent.click(screen.getByRole("checkbox", { name: "Сотрудники" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Уволенные" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Внешний бэнч" }));
    expect(screen.getByRole("button", { name: "Выгрузить" })).toBeDisabled();
    // «Отмена» закрывает без запросов экспорта
    await userEvent.click(screen.getByRole("button", { name: "Отмена" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls("/api/cv/backup/export", "POST")).toHaveLength(0);
  });

  it("экспорт: старт → прогресс → скачивание ZIP → модалка закрыта; тело POST с выбранными разделами", async () => {
    const zip = new Response(new Blob([new Uint8Array([0x50, 0x4b])]), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": "attachment; filename*=utf-8''%D0%B0%D1%80%D1%85%D0%B8%D0%B2_2026.zip",
      },
    });
    let progressCalls = 0;
    const table = await openBackupTab((url, init) => {
      if (url === "/api/cv/backup/status") return json(STATUS);
      if (url === "/api/cv/backup/export" && init.method === "POST")
        return json({ job_id: "job1" });
      if (url === "/api/cv/backup/export/job1/progress") {
        progressCalls += 1;
        // первый опрос - в работе (1 из 2), дальше - готово (честный % по сотрудникам)
        return json(progressCalls <= 1
          ? { job_id: "job1", done: false, processed: 1, total: 2, error: null }
          : { job_id: "job1", done: true, processed: 2, total: 2, error: null });
      }
      if (url === "/api/cv/backup/export/job1/download") return zip;
      return undefined;
    });
    await userEvent.click(screen.getByRole("button", { name: "Экспорт архива" }));
    await userEvent.click(await screen.findByRole("button", { name: "Выгрузить" }));
    // тело POST: все три раздела (отмечены по умолчанию)
    await waitFor(() => expect(calls("/api/cv/backup/export", "POST")).toHaveLength(1));
    expect(JSON.parse(String(calls("/api/cv/backup/export", "POST")[0][1]?.body)).sections).toEqual(
      expect.arrayContaining(["employees", "dismissed", "bench"]),
    );
    // состояние сборки: чекбоксы/кнопки недоступны, закрытие блокировано
    await waitFor(() => expect(screen.getByRole("button", { name: "Сборка…" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Отмена" })).toBeDisabled();
    // готово: скачивание, модалка закрыта, фокус на триггере
    await waitFor(
      () => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      { timeout: 8000 },
    );
    expect(calls("/api/cv/backup/export/job1/download", "GET")).toHaveLength(1);
    // лог перезагружен после экспорта
    await waitFor(() => expect(calls("/api/cv/backup/status", "GET").length).toBeGreaterThan(1));
    expect(table).toBeInTheDocument();
  });

  it("ошибка сборки: сообщение, файл не скачивается, повтор возможен", async () => {
    await openBackupTab((url, init) => {
      if (url === "/api/cv/backup/status") return json(STATUS);
      if (url === "/api/cv/backup/export" && (init.method ?? "POST") === "POST")
        return json({ job_id: "jobX" });
      if (url === "/api/cv/backup/export/jobX/progress")
        return json({ job_id: "jobX", done: true, processed: 0, total: 0, error: "Не удалось собрать архив: внутренняя ошибка сборки. Попробуйте ещё раз." });
      return undefined;
    });
    await userEvent.click(screen.getByRole("button", { name: "Экспорт архива" }));
    await userEvent.click(await screen.findByRole("button", { name: "Выгрузить" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Не удалось собрать архив");
    expect(calls("/api/cv/backup/export/jobX/download", "GET")).toHaveLength(0);
    // после ошибки кнопки снова активны (повтор)
    await waitFor(() => expect(screen.getByRole("button", { name: "Выгрузить" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Отмена" })).toBeEnabled();
  });

  it("409 при старте: «Идёт другой экспорт…», повтор возможен", async () => {
    await openBackupTab((url, init) => {
      if (url === "/api/cv/backup/status") return json(STATUS);
      if (url === "/api/cv/backup/export" && (init.method ?? "POST") === "POST")
        return json({ detail: "Идёт другой экспорт архива. Дождитесь его завершения." }, 409);
      return undefined;
    });
    await userEvent.click(screen.getByRole("button", { name: "Экспорт архива" }));
    await userEvent.click(await screen.findByRole("button", { name: "Выгрузить" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Идёт другой экспорт архива. Дождитесь его завершения.",
    );
  });

  it("у пользователя не-админа (роль user) вкладки «Бэкап» нет — экран доступен только админам", async () => {
    serve({ me: me({ role: "user" }) });
    renderAt("/settings");
    // раздел «Настройки» admin-only на уровне маршрута (FR-031): вместо вкладок - «Нет доступа»
    await screen.findByText("Нет доступа");
    expect(screen.queryByRole("tab", { name: "Бэкап" })).not.toBeInTheDocument();
  });
});
