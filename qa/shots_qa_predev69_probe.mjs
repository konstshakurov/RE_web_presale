// Дозамер Pre.Dev-69: поиск .candidate-note и .gaps__title по всем карточкам всех потребностей
// страницы + проверка CSS-правил в бандле, который отдаёт стенд.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cssResp = await fetch(BASE + "/assets/index-V1PmIgse.css");
const css = await cssResp.text();
const cssRules = {};
for (const sel of [".candidate-note", ".file__meta", ".file__actions a", ".sync__stamp", ".counter", ".hint", ".pager", ".candidates-block__calc", ".menu__item", ".btn-assign", ".archive-link", ".filter__item"]) {
  const re = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*\\}", "g");
  cssRules[sel] = css.match(re)?.slice(0, 3) ?? null;
}
writeFileSync("qa/shots_qa_predev69/css_rules_from_bundle.json", JSON.stringify(cssRules, null, 2));

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForTimeout(800);
await page.goto(BASE + "/needs");
await page.locator("table.needs tbody tr").first().waitFor();

const btns = page.locator("button.cand-count");
const n = await btns.count();
console.log("cand-count buttons on page:", n);
const found = { note: null, gapsTitle: null, checked: 0 };
for (let i = 0; i < n; i++) {
  const b = btns.nth(i);
  try {
    await b.click();
    await page.waitForTimeout(350);
    const res = await page.evaluate(() => {
      const s = (el) => {
        const c = getComputedStyle(el);
        return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2) };
      };
      const note = document.querySelector(".candidates-block .candidate-note");
      const gapsTitle = document.querySelector(".candidates-block .gaps__title");
      const gapsFull = document.querySelector(".candidates-block .gaps--full");
      return {
        note: note ? s(note) : null,
        gapsTitle: gapsTitle ? s(gapsTitle) : null,
        gapsFull: gapsFull ? s(gapsFull) : null,
      };
    });
    found.checked++;
    if (res.note && !found.note) found.note = res.note;
    if (res.gapsTitle && !found.gapsTitle) found.gapsTitle = res.gapsTitle;
    if (res.gapsFull && !found.gapsFull) found.gapsFull = res.gapsFull;
    if (found.note && found.gapsTitle) break;
  } catch (e) {
    console.log("btn", i, "err", String(e).slice(0, 100));
  }
}
console.log(JSON.stringify(found));
writeFileSync("qa/shots_qa_predev69/note_gaps_probe.json", JSON.stringify({ found, cssRules }, null, 2));
await browser.close();
