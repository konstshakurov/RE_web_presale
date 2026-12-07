// Pre.Dev-91: проверка dd-btn padding-right 16px — шеврон от правого края 17px (16+1 бордер)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev91";
import { mkdirSync } from "node:fs";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
const rows = [];
// Резюме: РО / Условие / LLM
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
await sleep(500);
rows.push(...(await page.evaluate(() =>
  [...document.querySelectorAll(".resume-filters .dd-btn, .resume-panel .dd-btn")].map((btn) => {
    const b = btn.getBoundingClientRect();
    const svg = btn.querySelector("svg");
    const c = getComputedStyle(btn);
    const svR = svg.getBoundingClientRect();
    return { label: (btn.querySelector(".dd-val")?.textContent || "").trim().slice(0, 24), btnW: +b.width.toFixed(1), padding: c.padding, chevW: +svR.width.toFixed(1), rightGap: +(b.right - svR.right).toFixed(1), chevCount: btn.querySelectorAll(".chev").length, svgCount: btn.querySelectorAll("svg").length };
  }),
)));
// Пейджер Потребностей
await page.goto(BASE + "/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await sleep(600);
rows.push(...(await page.evaluate(() =>
  [...document.querySelectorAll(".pager .dd-btn")].map((btn) => {
    const b = btn.getBoundingClientRect();
    const svg = btn.querySelector("svg");
    const c = getComputedStyle(btn);
    const svR = svg.getBoundingClientRect();
    return { label: "пейджер " + (btn.querySelector(".dd-val")?.textContent || "").trim(), btnW: +b.width.toFixed(1), padding: c.padding, chevW: +svR.width.toFixed(1), rightGap: +(b.right - svR.right).toFixed(1), chevCount: btn.querySelectorAll(".chev").length, svgCount: btn.querySelectorAll("svg").length };
  }),
)));
// bench-модалка
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
await sleep(400);
await page.locator(".thead-addcv").click();
await page.locator('[role="dialog"]').first().waitFor({ timeout: 10000 });
await sleep(400);
rows.push(...(await page.evaluate(() =>
  [...document.querySelectorAll(".modal .dd-btn")].map((btn) => {
    const b = btn.getBoundingClientRect();
    const svg = btn.querySelector("svg");
    const c = getComputedStyle(btn);
    const svR = svg.getBoundingClientRect();
    return { label: "bench " + (btn.querySelector(".dd-val")?.textContent || "").trim().slice(0, 18), btnW: +b.width.toFixed(1), padding: c.padding, chevW: +svR.width.toFixed(1), rightGap: +(b.right - svR.right).toFixed(1), chevCount: btn.querySelectorAll(".chev").length, svgCount: btn.querySelectorAll("svg").length };
  }),
)));
await page.screenshot({ path: `${OUT}/bench_modal_pad16.png` });
console.log(JSON.stringify(rows, null, 1));
let ok = true;
for (const r of rows) {
  const good = /\d+px 16px \d+px/.test(r.padding) && Math.abs(r.rightGap - 17) < 1.2 && r.chevW === 11 && r.chevCount === 1 && r.svgCount === 1;
  if (!good) { ok = false; console.log("MISMATCH", r.label, r.padding, r.rightGap); }
}
console.log(ok ? "PAD16 OK на всех кнопках" : "ЕСТЬ MISMATCH");
await browser.close();
