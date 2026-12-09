// Pre.Dev-90b: парные кадры эталон|стенд — панель фильтров «Резюме», light/dark × 1280/1920
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const OUT = "qa/predev90b_crops";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: EXE });
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1920]) {
    // эталон
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const p1 = await ctx.newPage();
    await p1.goto(pathToFileURL(resolve("design/KON-167/variant_a.html")).href + `?w=${w}&theme=${theme}`, { waitUntil: "load" });
    await sleep(400);
    const panel1 = p1.locator(".panel").first();
    try { await panel1.screenshot({ path: `${OUT}/eth_${theme}_${w}.png`, timeout: 8000 }); } catch { const bb = await panel1.boundingBox(); await p1.screenshot({ path: `${OUT}/eth_${theme}_${w}.png`, clip: bb }); }
    await ctx.close();
    // стенд
    const ctx2 = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const p2 = await ctx2.newPage();
    await p2.goto("http://127.0.0.1:18080/login");
    await p2.getByLabel("Логин").fill("qa-admin");
    await p2.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
    await p2.getByRole("button", { name: "Войти" }).click();
    await p2.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
    await p2.goto("http://127.0.0.1:18080/resumes");
    await p2.locator(".resume-filters").waitFor();
    await sleep(500);
    const panel2 = p2.locator(".resume-panel").first();
    try { await panel2.screenshot({ path: `${OUT}/stand_${theme}_${w}.png`, timeout: 8000 }); } catch { const bb = await panel2.boundingBox(); await p2.screenshot({ path: `${OUT}/stand_${theme}_${w}.png`, clip: bb }); }
    await ctx2.close();
    console.log(`${theme}_${w}: done`);
  }
}
await browser.close();
