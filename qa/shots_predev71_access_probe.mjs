// Разовый замер: селект «Роль» в диалоге «Добавить пользователя» (вкладка «Доступ» Настроек)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
await page.goto(BASE + "/settings");
await page.getByRole("tab", { name: "Доступ" }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: "qa/shots_predev71/settings_access_light_1280.png", fullPage: true });
const addBtn = page.locator(".access-add button.primary").first();
await addBtn.click();
const dlg = page.locator('[role="dialog"]').first();
await dlg.waitFor();
await page.waitForTimeout(300);
await dlg.screenshot({ path: "qa/shots_predev71/settings_access_adduser_light_1280.png" });
const m = await dlg.evaluate((d) => {
  const s = d.querySelector("select");
  if (!s) return null;
  const c = getComputedStyle(s);
  return { backgroundPosition: c.backgroundPosition, appearance: c.appearance, padding: c.padding, height: +s.getBoundingClientRect().height.toFixed(2) };
});
console.log(JSON.stringify(m));
await browser.close();
