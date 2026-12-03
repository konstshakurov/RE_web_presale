// Pre.Dev-70 фикс (Dev): проверка computed-зазора «Изменить»↔«Удалить» после усиления
// селектора .llm-settings .group-card .prov-acts button.link { padding: 0 }.
// Стенд re_web_presale_qa (:18080) пересобран с фиксом; бандл index-CLNjwHNN.js / index-BubgxCmt.css = локальной сборке.
// Скриншоты light/dark в qa/shots_predev70/ (не коммитится). Запуск из корня: node qa/shots_predev70_fix.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev70";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";

const browser = await chromium.launch({ executablePath: EXE });
const results = [];

for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  const R = { tag: theme };
  try {
    await page.goto(BASE + "/login");
    await page.getByLabel("Логин").fill("qa-admin");
    await page.getByLabel("Пароль").fill(PW_ADMIN);
    await page.getByRole("button", { name: "Войти" }).click();
    await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
    await page.goto(BASE + "/settings");
    await page.getByRole("tab", { name: "LLM" }).click();
    await page.locator(".needs--providers, table.needs").first().waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/fix_settings_llm_${theme}.png`, fullPage: true });
    await page.locator(".needs--providers, table.needs").first().screenshot({ path: `${OUT}/fix_settings_llm_prov_${theme}.png` }).catch(() => {});
    R.llm = await page.evaluate(() => {
      const acts = [...document.querySelectorAll(".prov-acts")];
      return {
        providersCount: acts.length,
        rows: acts.slice(0, 3).map((span) => {
          const btns = [...span.querySelectorAll("button")];
          const rects = btns.map((b) => {
            const r = b.getBoundingClientRect();
            const c = getComputedStyle(b);
            return {
              text: b.textContent.trim(),
              x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2),
              display: c.display, fontSize: c.fontSize, padding: c.padding, height: c.height,
            };
          });
          const cs = getComputedStyle(span);
          return {
            sameRow: rects.length > 1 && rects[0].y === rects[1].y,
            boxGapPx: rects.length > 1 ? +(rects[1].x - (rects[0].x + rects[0].w)).toFixed(2) : null,
            // зазор между ТЕКСТАМИ «Изменить» и «Удалить» (word gap): x второго текста - right первого текста
            wordGapPx: rects.length > 1 ? +((rects[1].x) - (rects[0].x + rects[0].w - rects[0].paddingRight)).toFixed(2) : null,
            spanGap: cs.gap,
            buttons: rects,
          };
        }),
      };
    });
    console.log("ok", theme, JSON.stringify(R.llm.rows[0]));
  } catch (e) {
    R.error = String(e).slice(0, 400);
    console.log("ERROR", theme, String(e).slice(0, 300));
  } finally {
    await ctx.close();
  }
  results.push(R);
}

await browser.close();
writeFileSync(`${OUT}/computed_fix.json`, JSON.stringify(results, null, 2));
console.log("DONE");

