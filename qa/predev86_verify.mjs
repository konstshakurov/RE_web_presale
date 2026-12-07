// Pre.Dev-86 (REW-88): живая верификация на стенде :18080 — добавление CV внешнему бэнчу
// С РО и БЕЗ РО через UI (форма bench, FR-042). Фикс: GROUP BY в dept_head_display (212dc31).
// Артефакты: qa/predev86_shots/*.png, qa/predev86_api_dump.txt. Не коммитится до приёмки.
// Запуск из корня: node qa/predev86_verify.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, appendFileSync } from "node:fs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const OUT = "qa/predev86_shots";
mkdirSync(OUT, { recursive: true });
const DUMP = "qa/predev86_api_dump.txt";
appendFileSync(DUMP, `\n===== run ${new Date().toISOString()} =====\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
const responses = [];
page.on("response", async (r) => {
  if (r.url().includes("/cv/employees/bench")) {
    let body = "";
    try { body = await r.text(); } catch { body = "<body unavailable>"; }
    responses.push({ url: r.url(), status: r.status(), body: body.slice(0, 500) });
    appendFileSync(DUMP, `${r.request().method()} ${r.url()} -> ${r.status()}\n${body.slice(0, 500)}\n---\n`);
  }
});
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(PW_ADMIN);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });

// === Сценарий 1: bench С РО ===
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
await page.waitForTimeout(500);
await page.locator(".btn-addcv").click();
await page.locator(".bench-dlg").waitFor();
await page.locator("#bench-name").fill("Тестовый Кандидат Кью (Pre.Dev-86, с РО)");
// РО: dropdown bench-dept — выбрать «Тестов РО Кью (QA-86)»
const roDd = page.locator(".bench-dlg .dd").first();
await roDd.locator(".dd-btn").click();
await sleep(250);
await page.screenshot({ path: `${OUT}/step2_ro_dropdown_open.png` });
await page.locator(".bench-dlg .dd-opt", { hasText: "Тестов РО Кью (QA-86)" }).click();
await sleep(200);
// роль: первый активный чип
await page.locator(".bench-roles__list button.filter__item:not([disabled])").first().click();
await sleep(150);
// файл CV
await page.locator("#bench-file").setInputFiles("qa/predev86_cv_test.docx");
await sleep(200);
await page.screenshot({ path: `${OUT}/step3_form_filled_with_ro.png` });
await page.locator(".modal--bench .modal__foot button.primary", { hasText: "Сохранить" }).click();
// ожидание: модалка закрылась, строка появилась
let benchOk = true;
try {
  await page.locator(".bench-dlg").waitFor({ state: "detached", timeout: 20000 });
} catch {
  benchOk = false;
}
await sleep(800);
await page.screenshot({ path: `${OUT}/step4_after_save_with_ro.png`, fullPage: false });
const row1 = page.locator("table.needs.resumes td a", { hasText: "Тестовый Кандидат Кью (Pre.Dev-86, с РО)" });
const row1Count = await row1.count();
let roShown = "";
if (row1Count > 0) {
  // раскрыть редактирование bench: Имя/РО редактируемы — поле РО содержит выбранное значение
  const row = page.locator("table.needs.resumes tbody tr", { has: page.locator("td a", { hasText: "Тестовый Кандидат Кью (Pre.Dev-86, с РО)" }) }).first();
  await row.locator("button.kebab").click();
  await sleep(250);
  await page.locator(".menu .menu__item", { hasText: "Редактировать" }).first().click();
  await page.locator(".bench-dlg").waitFor();
  await sleep(400);
  const roBtn = await page.locator(".bench-dlg .dd-btn").first().textContent();
  roShown = (roBtn || "").trim();
  await page.screenshot({ path: `${OUT}/step5_edit_ro_shown.png` });
  await page.locator(".modal--bench .modal__foot button:not(.primary)", { hasText: "Отмена" }).click();
  await sleep(300);
}
const serviceMsg1 = await page.locator("text=Сервис временно недоступен").count();
console.log("SCENARIO1 (bench с РО):", JSON.stringify({ dialogClosed: benchOk, rowInList: row1Count, roShown, serviceErrorVisible: serviceMsg1 }, null, 1));

// === Сценарий 2 (смоук): bench БЕЗ РО ===
await page.locator(".btn-addcv").click();
await page.locator(".bench-dlg").waitFor();
await page.locator("#bench-name").fill("Тестовый Кандидат Кью (Pre.Dev-86, без РО)");
await page.locator(".bench-roles__list button.filter__item:not([disabled])").nth(1).click();
await page.locator("#bench-file").setInputFiles("qa/predev86_cv_test.docx");
await sleep(200);
await page.screenshot({ path: `${OUT}/step6_form_no_ro.png` });
await page.locator(".modal--bench .modal__foot button.primary", { hasText: "Сохранить" }).click();
let benchOk2 = true;
try {
  await page.locator(".bench-dlg").waitFor({ state: "detached", timeout: 20000 });
} catch {
  benchOk2 = false;
}
await sleep(800);
await page.screenshot({ path: `${OUT}/step7_after_save_no_ro.png`, fullPage: false });
const row2 = page.locator("table.needs.resumes td a", { hasText: "Тестовый Кандидат Кью (Pre.Dev-86, без РО)" });
const row2Count = await row2.count();
const serviceMsg2 = await page.locator("text=Сервис временно недоступен").count();
console.log("SCENARIO2 (bench без РО):", JSON.stringify({ dialogClosed: benchOk2, rowInList: row2Count, serviceErrorVisible: serviceMsg2 }, null, 1));
console.log("API responses:", JSON.stringify(responses, null, 1));
await browser.close();
const ok =
  responses.every((r) => r.status === 201) && benchOk && benchOk2 && row1Count > 0 && row2Count > 0 && serviceMsg1 === 0 && serviceMsg2 === 0;
console.log(ok ? "VERIFY OK" : "VERIFY FAILED");
