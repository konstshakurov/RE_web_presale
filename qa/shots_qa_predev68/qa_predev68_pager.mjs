// Крупные скриншоты пейджера: приложение vs эталон KON-166
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
const BASE = "http://127.0.0.1:18080";
const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1920]) {
    // приложение
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    await page.goto(BASE + "/login");
    await page.getByLabel("Логин").fill("qa-admin");
    await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
    await page.getByRole("button", { name: "Войти" }).click();
    await page.waitForTimeout(800);
    await page.goto(BASE + "/needs");
    await page.locator(".pager--page").waitFor();
    await page.waitForTimeout(300);
    await page.locator(".pager--page").screenshot({ path: `qa/shots_qa_predev68/pager_app_${theme}_${w}.png` });
    await ctx.close();
    // эталон
    const ctx2 = await browser.newPage({ viewport: { width: w, height: 1000 } });
    await ctx2.goto(pathToFileURL(`${ROOT}/design/KON-166/variant_a.html`).href + `?w=${w}&theme=${theme}`);
    await ctx2.waitForTimeout(400);
    await ctx2.locator(".pager").screenshot({ path: `qa/shots_qa_predev68/pager_proto_${theme}_${w}.png` });
    await ctx2.close();
    console.log("pager pair", theme, w);
  }
}
await browser.close();
