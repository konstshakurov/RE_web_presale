// Отладка нахлёста строк rationale + цвет чипов вне модалки
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const browser = await chromium.launch({ executablePath: EXE });

// --- rationale: детальные rect'ы при переносе ---
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForTimeout(800);
await page.goto(BASE + "/needs");
const btn = page.locator(`button.cand-count[aria-label*="ANALYTICS-1102"]`);
await btn.waitFor();
await btn.click();
await page.locator(".candidates-block .cand-card").first().waitFor();
await page.waitForTimeout(400);
const dbg = await page.evaluate(() => {
  const LONG = "Совпадает по: общий профиль аналитика, ключевые навыки требования, доменная экспертиза в BPM-системах, опыт интеграций Jira Confluence и поддержка пресейла. Оценка фейковой LLM (тестовый прогон, строки переносятся для проверки межстрочного интервала).";
  const el = document.querySelector(".cand-card .rationale");
  el.textContent = LONG;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let rects = [];
  while (walker.nextNode()) {
    const r = document.createRange();
    r.selectNodeContents(walker.currentNode);
    rects = rects.concat([...r.getClientRects()]);
  }
  rects = rects.filter((r) => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top);
  return {
    rects: rects.map((r) => ({ top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, h: Math.round(r.height * 100) / 100 })),
    elH: el.getBoundingClientRect().height,
    lh: getComputedStyle(el).lineHeight,
    parentH: el.parentElement.getBoundingClientRect().height,
    gridRowH: el.closest(".cand-card").getBoundingClientRect().height,
  };
});
console.log("rationale debug:", JSON.stringify(dbg, null, 1));

// --- чипы вне модалки: где .filter__item на странице Резюме ---
const pageChips = await page.evaluate(() => {
  const items = [...document.querySelectorAll(".filter__item")].slice(0, 3);
  return items.map((c) => ({ cls: c.className, bg: getComputedStyle(c).backgroundColor, text: c.textContent.trim().slice(0, 25) }));
});
console.log("filter__item on resumes page:", JSON.stringify(pageChips));
await ctx.close();
await browser.close();
