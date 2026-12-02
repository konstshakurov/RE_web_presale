// Pre.Dev-68: headless-скриншоты исправленных областей (обе темы, 1280/1024/1920) на QA-стенде :18080.
// Запуск из корня репозитория: node qa/e2e/predev68_shots.mjs before|after
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || "before";
const OUT = resolve(HERE, "..", "shots_predev68", label);
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(
  readFileSync(resolve(HERE, "..", "stand", ".qa.env"), "utf-8")
    .split(/\r?\n/)
    .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const BASE = env.QA_BASE_URL || "http://127.0.0.1:18080";
const WIDTHS = [1280, 1024, 1920];

const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ baseURL: BASE, locale: "ru-RU", viewport: { width: w, height: 900 }, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.getByLabel("Логин").fill("qa-admin");
    await page.getByLabel("Пароль").fill(env.QA_LDAP_PW_ADMIN);
    await page.getByRole("button", { name: "Войти" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));

    // Потребности: страница целиком (фильтры, поиск, дата, таблица, пейджер)
    await page.goto("/needs");
    await page.locator("table.needs tbody tr").first().waitFor({ timeout: 90000 });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/needs_${theme}_${w}.png`, fullPage: true });

    // Блок кандидатов: раскрыть «N канд.» первой строки (иначе «Сопоставить» и дождаться карточек)
    const cand = page.locator("button.cand-count").first();
    if (await cand.count()) {
      await cand.click();
      await page.locator(".cand-card").first().waitFor({ timeout: 60000 });
    } else {
      await page.locator('button.btn-icon[title="Сопоставить"]').first().click();
      await page.locator(".cand-card").first().waitFor({ timeout: 120000 });
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/needs_cands_${theme}_${w}.png`, fullPage: true });

    // Резюме: bench-модалка (Редактировать у кандидата «Внешн. бэнч»)
    await page.goto("/resumes");
    await page.locator("table.needs.resumes tbody tr").first().waitFor({ timeout: 90000 });
    await page.waitForTimeout(400);
    const benchRow = page.locator("table.needs.resumes tbody tr", { hasText: "Внешн. бэнч" }).first();
    let opened = false;
    if (await benchRow.count()) {
      await benchRow.locator("button.kebab").click();
      const item = page.getByRole("menuitem", { name: "Редактировать" }).first();
      try {
        await item.click({ timeout: 3000 });
        await page.getByRole("dialog").waitFor({ timeout: 5000 });
        opened = true;
      } catch {
        await page.keyboard.press("Escape");
      }
    }
    if (!opened) {
      await page.locator("button.btn-addcv").first().click();
      await page.getByRole("dialog").waitFor({ timeout: 10000 });
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/bench_${theme}_${w}.png` });
    await ctx.close();
  }
}
await browser.close();
console.log("done", label);
