// Pre.Dev-70 (REW-71): визуальный гейт — 4 правки UI по прод-скринам владельца.
// Стенд re_web_presale_qa (:18080) пересобран с веткой pre-dev-70 (бандл = локальной сборке).
// Скриншоты исправленных областей (обе темы × 1280/1024) попарно с прототипами
// design/KON-168 (LLM-таб), design/KON-165 (карточка дублей), design/KON-167 (кебаб).
// ВАЖНО: element/clip-скриншоты этого Edge пере-растеризуются без prefers-color-scheme
// (тёмная тема подменяется светлой), поэтому области снимаются обычным viewport-скриншотом
// (живая поверхность, тема корректна — проверено probe5). Не коммитится.
// Запуск из корня: node qa/shots_predev70.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev70";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";
const PROTO_LLM = pathToFileURL(`${ROOT}/design/KON-168/variant_a.html`).href;
const PROTO_DUP = pathToFileURL(`${ROOT}/design/KON-165/variant_a_row_disclosure.html`).href;
const PROTO_ROW = pathToFileURL(`${ROOT}/design/KON-167/variant_a.html`).href;
const DUP_NEED = "ANALYTICS-1003"; // дубли засеяны в app.need_duplicate перед прогоном

const browser = await chromium.launch({ executablePath: EXE });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL("**/needs", { timeout: 30000 });
}

// --- Скриншоты: приложение (обе темы × 1280/1024) + попарно прототипы ---
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // 1. Настройки / LLM: действия «Изменить»/«Удалить» в одну строку
      await page.goto(BASE + "/settings");
      await page.getByRole("tab", { name: "LLM" }).click();
      await page.locator(".needs--providers tbody tr").first().waitFor({ timeout: 20000 });
      await sleep(500);
      await page.screenshot({ path: `${OUT}/llm_providers_${tag}.png` });

      // 2. Потребности: карточка дублей (обе части 13px)
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor({ timeout: 20000 });
      const pill = page.locator(`button.dup-pill[aria-label*="${DUP_NEED}"]`).first();
      await pill.waitFor({ timeout: 20000 });
      await pill.click();
      const dupRow = page.locator("tr.needs__details.dup-block").first();
      await dupRow.waitFor({ timeout: 10000 });
      await sleep(400);
      await page.screenshot({ path: `${OUT}/dups_${tag}.png` });

      // 3. Резюме: bench-модалка без FR-ID; 4. кебаб у правого края колонки
      await page.goto(BASE + "/resumes");
      await page.locator("table.needs.resumes tbody tr").first().waitFor({ timeout: 20000 });
      await sleep(500);
      await page.screenshot({ path: `${OUT}/resumes_row_${tag}.png` });
      await page.getByRole("button", { name: "Добавить CV" }).click();
      const modal = page.locator(".modal");
      await modal.waitFor({ timeout: 10000 });
      await sleep(400);
      await page.screenshot({ path: `${OUT}/bench_modal_${tag}.png` });
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "detached", timeout: 10000 });

      // Прототипы — те же области (element-скриншот безопасен: тема прототипа не через media query)
      const proto = await ctx.newPage();

      await proto.goto(PROTO_LLM);
      await proto.locator("#themeSel").selectOption(theme === "light" ? "light" : "dark");
      await proto.locator('[data-tab="llm"]').click();
      await proto.locator('[data-panel="llm"]:not([hidden]) .tablewrap').waitFor();
      await proto.locator('[data-panel="llm"] .tablewrap').first().screenshot({ path: `${OUT}/proto_llm_providers_${tag}.png` });

      await proto.goto(PROTO_DUP);
      await proto.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await proto.locator("tr.dup-row").first().waitFor();
      await proto.locator("tr.dup-row").first().screenshot({ path: `${OUT}/proto_dups_${tag}.png` });

      await proto.goto(PROTO_ROW);
      await proto.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await proto.locator("tbody tr").first().waitFor();
      await proto.locator("tbody tr").first().screenshot({ path: `${OUT}/proto_resumes_row_${tag}.png` });

      console.log("shots ok", tag);
    } catch (e) {
      console.log("ERROR", tag, String(e).slice(0, 400));
    } finally {
      await ctx.close();
    }
  }
}

await browser.close();
console.log("done");
