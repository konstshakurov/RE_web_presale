// Pre.Dev-87: текущие стендовые зазоры LLM (до правок)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
await page.goto(BASE + "/settings");
await page.getByRole("tab", { name: "LLM" }).click();
await page.waitForTimeout(800);
const r = await page.evaluate(() => {
  const cards = [...document.querySelectorAll(".llm-settings .group-card")];
  const c1 = cards[0];
  const note = c1.querySelector("p.muted");
  const table = c1.querySelector("table.needs");
  const h3d = cards[1].querySelector("h3");
  const grid = cards[1].querySelector(".dictionary");
  const cm = (el) => { const c = getComputedStyle(el); return { marginTop: c.marginTop, marginBottom: c.marginBottom, fontSize: c.fontSize, lineHeight: c.lineHeight }; };
  return {
    note_margin: note ? cm(note) : null,
    table_margin: table ? cm(table) : null,
    scroll_margin: table ? cm(table.closest(".needs-scroll")) : null,
    noteBottom_to_tableTop: note && table ? +(table.getBoundingClientRect().top - note.getBoundingClientRect().bottom).toFixed(1) : null,
    card1Bottom_to_h3Top: +(h3d.getBoundingClientRect().top - c1.getBoundingClientRect().bottom).toFixed(1),
    h3_style: cm(h3d),
    h3Bottom_to_gridTop: +(grid.getBoundingClientRect().top - h3d.getBoundingClientRect().bottom).toFixed(1),
    grid_marginTop: cm(grid).marginTop,
    noteBottom_to_gridTop: +(grid.getBoundingClientRect().top - cards[1].querySelector("p.muted").getBoundingClientRect().bottom).toFixed(1),
  };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
