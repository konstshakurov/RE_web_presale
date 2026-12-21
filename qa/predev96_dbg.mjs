// Pre.Dev-96: отладка модалки выбора на стенде
import { readFileSync } from "node:fs";
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const qaEnv = Object.fromEntries(
  readFileSync("qa/stand/.qa.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
page.on("console", (msg) => { if (msg.type() === "error" || msg.type() === "warning") console.log("CONSOLE", msg.type(), msg.text().slice(0, 300)); });
page.on("pageerror", (err) => console.log("PAGEERROR", String(err).slice(0, 500)));
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(qaEnv.QA_LDAP_PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 });
await page.goto(BASE + "/needs");
await page.locator("table.needs > tbody > tr:not(.needs__details)").first().waitFor();
const rows = page.locator("table.needs > tbody > tr:not(.needs__details)");
const n = await rows.count();
let opened = false;
// повторяем последовательность раннера: меню открыто → СКРИНШОТ fullPage → measure → Esc → снова кебаб → «Вручную»
await rows.nth(0).locator("button.kebab").click();
await page.locator(".acts-menu").waitFor({ timeout: 5000 });
await page.screenshot({ path: "qa/shots_predev96/dbg_menu.png", fullPage: true });
await page.evaluate(() => {
  const el = document.querySelector(".acts-menu .menu__item");
  return el ? getComputedStyle(el).fontSize : null;
});
await page.keyboard.press("Escape");
await sleep();
await rows.nth(0).locator("button.kebab").click();
await page.locator(".acts-menu").waitFor({ timeout: 5000 });
const names = (await page.locator(".acts-menu .menu__item").allTextContents()).map((s) => s.trim());
console.log("menu again:", names.join(" | "));
if (names.length === 3 && names[2] === "Вручную") {
  await page.locator(".acts-menu .menu__item").filter({ hasText: "Вручную" }).click();
  opened = true;
}
function sleep(ms = 300) { return new Promise((r) => setTimeout(r, ms)); }
if (!opened) console.log("NOT OPENED");
else {
  try {
    await page.locator(".modal--wide").waitFor({ timeout: 6000, state: "attached" });
    console.log("MODAL OPEN");
  } catch {
    console.log("MODAL MISSING");
  }
  await sleep(500);
  const html = await page.evaluate(() => {
    const m = document.querySelector(".modal--wide");
    return m ? "MODAL: " + m.outerHTML.slice(0, 300) : "NO MODAL NODE";
  });
  console.log(html);
  const block = await page.evaluate(() => (document.querySelector(".candidates-block")?.textContent ?? "").slice(0, 200));
  console.log("BLOCK:", block);
}
await page.screenshot({ path: "qa/shots_predev96/dbg.png", fullPage: true });
console.log("console errors above (if any)");
await browser.close();
