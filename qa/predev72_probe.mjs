// Проба: какая ячейка шапки поднимает строку (стенд, /needs light 1280)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:18080/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"));
await page.goto("http://127.0.0.1:18080/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await page.waitForTimeout(600);
const data = await page.evaluate(() => {
  return [...document.querySelectorAll("table.needs thead th")].map((th) => {
    const r = th.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(th);
    const lr = [...range.getClientRects()].map((x) => +x.height.toFixed(1));
    return { t: th.textContent.trim().slice(0, 12), h: +r.height.toFixed(1), lines: lr, inner: th.innerHTML.slice(0, 80) };
  });
});
console.log(JSON.stringify(data, null, 1));
await browser.close();
