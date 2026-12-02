// Pre.Dev-69 (REW-70) диагностика v2: ищем карточку с «Назначить», снимаем computed.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";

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
await page.goto(BASE + "/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await page.waitForTimeout(1000);

// перечисляем все кнопки «N канд.»
const counts = await page.locator("button.cand-count").all();
console.log("cand-count buttons:", counts.length);

let found = null;
for (let i = 0; i < Math.min(counts.length, 8); i++) {
  const b = page.locator("button.cand-count").nth(i);
  const label = await b.getAttribute("aria-label");
  await b.click();
  await page.waitForTimeout(700);
  const n = await page.locator(".cand-card .btn-assign").count();
  console.log(i, label, "btn-assign:", n);
  if (n > 0) { found = label; break; }
  const close = page.locator('button.cand-count[aria-expanded="true"]').first();
  if (await close.count()) await close.click();
  await page.waitForTimeout(400);
}

if (found) {
  const info = await page.evaluate(() => {
    const el = document.querySelector(".cand-card .card__actions");
    const cs = getComputedStyle(el);
    const assign = el.querySelector(".btn-assign");
    const acs = assign ? getComputedStyle(assign) : null;
    const card = el.closest(".cand-card");
    const ccs = getComputedStyle(card);
    // кто перебивает align-items: пройдёмся по правилам вручную
    const hits = [];
    const walk = (list) => {
      for (const r of list) {
        if (r.selectorText && /card__actions|cand-card|btn-assign/.test(r.selectorText)) {
          hits.push({ sel: r.selectorText, css: r.style?.cssText ?? "" });
        }
        if (r.cssRules && r.cssRules.length) walk(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try { walk(sheet.cssRules); } catch { /* cross-origin */ }
    }
    return {
      actions: { fd: cs.flexDirection, ai: cs.alignItems, jc: cs.justifyContent, w: el.getBoundingClientRect().width },
      assign: acs ? { display: acs.display, alignSelf: acs.alignSelf, textAlign: acs.textAlign, margin: acs.margin, fontSize: acs.fontSize } : null,
      assignRect: assign ? assign.getBoundingClientRect() : null,
      actionsLeft: el.getBoundingClientRect().left,
      cardGridCols: ccs.gridTemplateColumns,
      cardLeft: card.getBoundingClientRect().left,
      rules: hits,
    };
  });
  console.log(JSON.stringify(info, null, 2));
} else {
  console.log("no card with btn-assign found in first 8");
}
await browser.close();
console.log("done");
