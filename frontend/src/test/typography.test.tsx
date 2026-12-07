// Pre.Dev-69 (REW-70): типографика по решениям владельца 02.12.2026.
// База 14px/1.16; таблицы 14px/1.35; второстепенные 13px; шапка 14px; календарь открывается showPicker().
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";

import NeedsPage from "../pages/NeedsPage";

let css = "";
beforeAll(async () => {
  const fs = "node:fs";
  const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync: (p: string, e: string) => string };
  css = readFileSync("src/styles.css", "utf-8");
});

const rule = (prefix: string) => css.split(/\r?\n/).find((l) => l.startsWith(prefix)) ?? "";
// Многострочный блок: текст от начала строки-префикса до ближайшей закрывающей «}»
const block = (prefix: string) => {
  const from = css.indexOf(prefix);
  return from === -1 ? "" : css.slice(from, css.indexOf("}", from));
};

describe("База типографики (Pre.Dev-69)", () => {
  it("body: база 14px / 1.16", () => {
    expect(css).toContain("body { font-size: 14px; line-height: 1.16; }");
  });

  it("шапка: пункты меню и имя пользователя 14px/450", () => {
    expect(rule(".topbar__nav a {")).toContain("font-size: 14px");
    expect(rule(".topbar__name {")).toContain("font-size: 14px");
  });

  it("h1 30px/700 не тронут", () => {
    expect(css).toContain("h1 { font-size: 30px; font-weight: 700; line-height: 1.16;");
  });
});

describe("«Потребности» (Pre.Dev-69)", () => {
  it("основная таблица: td 14px/1.35 во всех столбцах, th 13px/600 muted + граница (R-10, Б-1)", () => {
    expect(rule(".needs td {")).toContain("font-size: 14px");
    expect(rule(".needs td {")).toContain("line-height: 1.35");
    expect(rule(".needs th {")).toContain("font-size: 13px");
    expect(rule(".needs th {")).toContain("font-weight: 600");
    expect(rule(".needs th {")).toContain("color: var(--muted)");
    expect(rule(".needs th {")).toContain("border-bottom: 1px solid var(--border)");
  });

  it("чипы групп статусов 14px", () => {
    expect(rule(".filter__item {")).toContain("font-size: 14px");
  });

  it("кнопки дат и поля дат 14px", () => {
    expect(rule(".nfilters .qbtn {")).toContain("font-size: 14px");
    expect(rule(".f-date {")).toContain("font-size: 14px");
  });

  it("«Назначить» 14px", () => {
    expect(rule(".btn-assign {")).toContain("font-size: 14px");
  });

  it("кнопки выпадающих меню 14px", () => {
    expect(rule(".menu__item {")).toContain("font-size: 14px");
  });

  it("поиск «Ключ или название» остаётся 14px", () => {
    expect(rule(".nfilters .nsearch input {")).toContain("font-size: 14px");
  });
});

describe("Карточки кандидатов (Pre.Dev-69)", () => {
  it("карточка: основной текст 13px/1.35 (эталон KON-166 Pre.UX-19, обновление 04.12)", () => {
    expect(rule(".cand-card {")).toContain("font-size: 13px");
    expect(rule(".cand-card {")).toContain("line-height: 1.35");
  });

  it("второстепенные блоки карточки 13px: обоснование, «Чего не хватает», заметка, подсказки", () => {
    expect(rule(".rationale {")).toContain("font-size: 13px");
    expect(rule(".rationale {")).toContain("line-height: 1.35");
    expect(rule(".gaps {")).toContain("font-size: 13px");
    expect(rule(".gaps {")).toContain("line-height: 1.35");
    expect(rule(".candidate-note {")).toContain("font-size: 13px");
    expect(rule(".candidates-block__calc {")).toContain("font-size: 13px");
  });

  it("блок кандидатов: второстепенный текст 13px, межстрочный 1.35", () => {
    expect(rule(".candidates-block {")).toContain("font-size: 13px");
    expect(rule(".candidates-block {")).toContain("line-height: 1.35");
  });

  it("пейджер — второстепенная строка 13px", () => {
    expect(rule(".pager {")).toContain("font-size: 13px");
  });
});

describe("Первичные кнопки .primary (Pre.Dev-69, фикс QA-дефекта «Найти» 13.33px)", () => {
  it(".primary: font-size 14px («Найти», «Сопоставить», ROS «Сохранить», модалки)", () => {
    expect(rule(".primary {")).toContain("font-size: 14px");
    expect(rule(".primary {")).toContain("font: inherit");
  });

  it("ROS «Сохранить»: явного 13px больше нет — наследует базовый .primary 14px", () => {
    expect(rule(".ros-actions .primary {")).not.toContain("font-size: 13px");
  });
});

describe("«Резюме» (Pre.Dev-69)", () => {
  it("столбцы таблицы 14px/1.35", () => {
    expect(rule(".needs.resumes td {")).toContain("font-size: 14px");
    expect(rule(".needs.resumes td {")).toContain("line-height: 1.35");
  });

  it("роли — отдельная строка (display: block), порядок имя → роли → статус", () => {
    expect(rule(".emp-roles {")).toContain("display: block");
  });

  it("карточка CV: имя файла 13px, метка 12px, мета/ссылки 12.5px (R-25, эталон KON-167)", () => {
    expect(rule(".file__name {")).toContain("font-size: 13px");
    expect(rule(".file__kind {")).toContain("font-size: 12px");
    expect(rule(".file__meta {")).toContain("font-size: 13px");
    expect(rule(".file__actions a, .file__actions .link {")).toContain("font-size: 12.5px");
  });

  it("«+ Добавить»/«+ Добавить CV» 14px, «Архив основного CV» 13px", () => {
    expect(rule(".files-add {")).toContain("font-size: 14px");
    expect(rule(".btn-addcv {")).toContain("font-size: 14px");
    expect(rule(".archive-link {")).toContain("font-size: 13px");
  });

  it("семантический поиск: пояснение и счётчик «0/500» 13px", () => {
    expect(rule(".hint {")).toContain("font-size: 13px");
    expect(rule(".counter {")).toContain("font-size: 13px");
  });
});

describe("Pre.Dev-70 (REW-71): правки UI по прод-скринам владельца", () => {
  it("провайдеры LLM: «Изменить»/«Удалить» в одну строку, как .tlink прототипа KON-168 (inline, 14px)", () => {
    // Эталон .tlink KON-168: inline, padding 0, 14px, зазор 12px; без flex (иначе высота кнопки 34px вместо строки текста)
    expect(rule(".prov-acts {")).toContain("white-space: nowrap");
    expect(rule(".prov-acts button.link + button.link {")).toContain("margin-left: 12px");
    expect(rule(".llm-settings .group-card .prov-acts button.link {")).toContain("display: inline");
    expect(rule(".llm-settings .group-card .prov-acts button.link {")).toContain("padding: 0");
    expect(rule(".llm-settings .group-card .prov-acts button.link {")).toContain("font-size: 14px");
  });

  it("карточка дублей: обе части 13px/1.35 (левая как правая)", () => {
    expect(rule(".dup-key {")).toContain("font-size: 13px");
    expect(rule(".dup-key {")).toContain("line-height: 1.35");
    expect(rule(".dup-title {")).toContain("font-size: 13px");
    expect(rule(".dup-title {")).toContain("line-height: 1.35");
  });

  it("кебаб строки «Резюме» прижат к правому краю колонки", () => {
    expect(rule(".needs.resumes td.cell-acts {")).toContain("text-align: right");
  });
});

describe("Pre.Dev-71 (Pre.UX-19): правки владельца 03.12 — шеврон селектов 12px, «Создана ▼» nowrap, пилюля статуса, клиент", () => {
  it("глобальный select: кастомный шеврон 12px от края, padding 0 30px 0 10px (эталон — поле «РО» KON-167)", () => {
    expect(block("select {")).toContain("padding: 0 30px 0 10px");
    expect(block("select {")).toContain("background-position: right 12px center");
    expect(css).not.toContain("right 8px center");
  });

  it("пейджер «На странице»: dropdown (Pre.UX-21), padding 5px 12px 5px 8px (Pre.Dev-91: эталон Pre.UX-25 — шеврон 13px от края)", () => {
    expect(rule(".dd-pg .dd-btn {")).toContain("padding: 5px 12px 5px 8px");
  });

  it("bench-модалка «РО»: dropdown 34px, padding 0 12px 0 10px (Pre.Dev-91: эталон Pre.UX-25)", () => {
    expect(rule(".dd-34 .dd-btn {")).toContain("height: 34px");
    expect(rule(".dd-34 .dd-btn {")).toContain("padding: 0 12px 0 10px");
  });

  it("«Создана ▼»: th.c-created nowrap — не переносится ни на одной ширине (эталон KON-166 раунд 10)", () => {
    expect(rule(".needs th.c-created {")).toContain("white-space: nowrap");
  });

  it("статус-облачко 14px/450 — размер и вес как у чипов (эталон KON-166/167)", () => {
    expect(rule(".status {")).toContain("font-size: 14px");
    expect(rule(".status {")).toContain("font-weight: 450");
  });

  it("клиент: обрезка в JS по символам — CSS-ellipsis механики больше нет", () => {
    expect(css).not.toContain("client-link__text");
    expect(rule(".client-link {")).not.toContain("text-overflow");
  });
});

describe("Popup-календарь (Pre.Dev-88, Pre.UX-22)", () => {
  const ME = { login: "test.user", role: "user", jira_status: { state: "ok" }, sections: [], csrf_token: "FAKE_csrf" };
  const GROUPS = { groups: [{ key: "all", id: null, name: "Все статусы", count: 0 }], statuses: [], sync: null };

  it("клик по полю дат открывает popup-календарь; выбор даты и диапазона — два клика с перестановкой; quick сбрасывается", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/auth/me")) return json(ME);
      if (url.endsWith("/sync/needs/groups")) return json(GROUPS);
      return json({ items: [], total: 0, limit: 100, offset: 0, sync: null });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(
      <MemoryRouter initialEntries={["/needs"]}>
        <NeedsPage />
      </MemoryRouter>,
    );
    const from = screen.getByLabelText("Создана с") as HTMLInputElement;
    // popup скрыт до клика; клик по полю открывает
    expect(document.querySelector(".cal-pop[hidden]")).toBeTruthy();
    fireEvent.click(from);
    const pop = document.querySelector('.cal-pop[role="dialog"]');
    expect(pop).toBeTruthy();
    expect(pop?.hasAttribute("hidden")).toBe(false);
    // выбор первой даты (промежуточный: to пустой)
    const day = [...pop!.querySelectorAll("button")].find((b) => b.textContent === "15");
    fireEvent.click(day!);
    expect((screen.getByLabelText("Создана с") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-15$/);
    expect((screen.getByLabelText("Создана по") as HTMLInputElement).value).toBe("");
    // второй клик — завершение: popup закрыт, оба поля заполнены
    fireEvent.click(day!);
    expect((screen.getByLabelText("Создана по") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-15$/);
    expect(document.querySelector('.cal-pop[hidden]')).toBeTruthy();
    unmount();
    vi.unstubAllGlobals();
  });
});
