// Дозамер Pre.Dev-69 #2: конкретные кнопки фильтров Резюме и семпоиска.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForTimeout(800);
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
await page.locator("table.needs.resumes tbody tr").first().waitFor();
await page.waitForTimeout(400);

const R = await page.evaluate(() => {
  const s = (el) => {
    const c = getComputedStyle(el);
    return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2), text: el.textContent.trim().slice(0, 20) };
  };
  const q = (sel) => document.querySelector(sel);
  const firstBtnInFilters = q(".resume-filters button");
  return {
    first_btn_in_filters: firstBtnInFilters ? { ...s(firstBtnInFilters), cls: firstBtnInFilters.className } : null,
    hint_btn: q(".resume-filters .hint-btn") ? { ...s(q(".resume-filters .hint-btn")), cls: q(".resume-filters .hint-btn").className } : null,
    reset_btn: q(".reset-btn") ? { ...s(q(".reset-btn")), cls: q(".reset-btn").className } : null,
    semantic_find: [...document.querySelectorAll(".semantic button")].map(s),
    semantic_input: q(".semantic input") ? s(q(".semantic input")) : null,
    semantic_select: q(".semantic select") ? s(q(".semantic select")) : null,
    filters_labels: [...document.querySelectorAll(".resume-filters.ga .field > label")].map(s),
    switch_label: q(".resume-filters .ctl span, .resume-filters .ctl label") ? s(q(".resume-filters .ctl span, .resume-filters .ctl label")) : null,
  };
});
console.log(JSON.stringify(R, null, 2));
writeFileSync("qa/shots_qa_predev69/buttons_probe.json", JSON.stringify(R, null, 2));
await browser.close();
