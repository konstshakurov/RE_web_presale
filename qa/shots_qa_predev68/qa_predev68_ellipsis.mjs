import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const ctx = await browser.newContext({ viewport: { width: 1024, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:18080/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForTimeout(800);
await page.goto("http://127.0.0.1:18080/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await page.waitForTimeout(300);
await page.evaluate(() => {
  const el = document.querySelector(".client-link .client-link__text");
  if (el) el.textContent = "Программа лояльности «САМОКАТ» для постоянных клиентов, курьеров и партнёров сети в регионах присутствия — фаза 2, интеграция с ERP";
});
await page.waitForTimeout(200);
const res = await page.evaluate(() => {
  const l = document.querySelector(".client-link");
  const t = l.querySelector(".client-link__text");
  return { linkH: Math.round(l.getBoundingClientRect().height), truncated: t.scrollWidth > t.clientWidth, ellipsisCss: getComputedStyle(t).textOverflow };
});
console.log(JSON.stringify(res));
const row = page.locator("table.needs tbody tr").first();
await row.screenshot({ path: "qa/shots_qa_predev68/client_ellipsis_long_1024.png" });
await browser.close();
