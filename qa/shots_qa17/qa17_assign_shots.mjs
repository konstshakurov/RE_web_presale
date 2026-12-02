// Скриншот блока кандидатов с обычным (не-бэнч) кандидатом — видна кнопка «Назначить»
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_qa17";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
for (const [theme, w] of [["light", 1280], ["dark", 1280]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
  await page.goto(BASE + "/needs");
  const btn = page.locator('button.cand-count[aria-label*="ANALYTICS-1102"]');
  await btn.waitFor();
  await btn.click();
  await page.locator(".candidates-block .cand-card").first().waitFor();
  await page.getByRole("button", { name: /Назначить/ }).first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/needs_assign_${theme}_${w}.png`, fullPage: true });
  console.log("ok", theme, w);
  await ctx.close();
}
await browser.close();
