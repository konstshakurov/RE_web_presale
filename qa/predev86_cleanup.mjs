// Pre.Dev-86: очистка тестовых bench-кандидатов через UI (кебаб строки → «Удалить» → подтверждение)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NAMES = ["Тестовый Кандидат Кью (Pre.Dev-86, с РО)", "Тестовый Кандидат Кью (Pre.Dev-86, без РО)"];
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
await page.locator("table.needs.resumes tbody tr").first().waitFor();
const log = [];
for (const name of NAMES) {
  const row = page.locator("table.needs.resumes tbody tr", { has: page.locator("td a", { hasText: name }) }).first();
  if ((await row.count()) === 0) { log.push(`${name}: нет в списке`); continue; }
  await row.locator("button.kebab").click();
  await page.locator(".menu").first().waitFor();
  await page.locator(".menu .menu__item", { hasText: "Удалить" }).first().click();
  await sleep(300);
  await page.locator(".modal button.confirm-delete__yes").click();
  await sleep(1200);
  await page.keyboard.press("Escape").catch(() => {}); // модалка/меню могли остаться открытыми
  await sleep(400);
  log.push(`${name}: удалён (строк осталось ${await page.locator("table.needs.resumes tbody tr", { has: page.locator("td a", { hasText: name }) }).count()})`);
}
console.log(JSON.stringify(log, null, 1));
await browser.close();

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
