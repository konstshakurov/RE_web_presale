// Точечная проверка фиксов Pre.Dev-88/91 (финал серии): высота .nfilters 66,
// .cal-pop 272 (border-box), .candidates-block .dd-btn padding 0 12px 0 8px.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
const out = {};

await page.goto(BASE + "/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await sleep(500);
const f = await page.locator(".nfilters").first().boundingBox();
out.filters_h = f && Math.round(f.height * 100) / 100;
await page.locator(".f-dates").first().click();
await page.waitForTimeout(300);
const pop = await page.locator(".cal-pop").first().boundingBox();
out.cal_pop_w = pop && Math.round(pop.width * 100) / 100;
out.cal_day_w = await page.locator(".cal-grid button").nth(1).evaluate((e) => Math.round(e.getBoundingClientRect().width * 100) / 100);
await page.keyboard.press("Escape");

// candidates-block живёт в раскрытой строке потребности: открываем через «N канд.»
await page.goto(BASE + "/needs");
await page.locator("table.needs tbody tr").first().waitFor();
await sleep(500);
await page.locator("table.needs > tbody > tr:not(.needs__details) button.cand-count").first().click();
await page.locator(".candidates-block").first().waitFor({ timeout: 60000 });
await sleep(300);
out.cands_pad = await page.locator(".candidates-block .dd-btn").first().evaluate((e) => getComputedStyle(e).padding);
const cb = await page.locator(".candidates-block .dd-btn").first().boundingBox();
out.cands_w = cb && Math.round(cb.width * 100) / 100;

console.log(JSON.stringify(out, null, 1));
await browser.close();
