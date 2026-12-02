// Pre.Dev-68 повторная приёмка (REW-69): визуальный гейт QA по-элементно.
// Собственные скриншоты QA (не Dev). Стенд re_web_presale_qa (:18080), вход qa-admin.
// Ширины 1280/1024/1920 (1920 — ширина владельца), обе темы. Не коммитится.
// Запуск из корня: node qa/shots_qa_predev68/qa_predev68_shots.mjs
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";
const OUT = `${ROOT}/qa/shots_qa_predev68`;
const PROTO = `${OUT}/proto`;
mkdirSync(OUT, { recursive: true });
mkdirSync(PROTO, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NEED = "ANALYTICS-1102"; // потребность с сохранённым результатом (7 канд., есть «Назначить»)

const browser = await chromium.launch({ executablePath: EXE });

// ---------- 1. Эталон KON-166 (нужен для п.1 блока кандидатов и п.6 пейджера) ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
    const href = pathToFileURL(`${ROOT}/design/KON-166/variant_a.html`).href + `?w=${w}&theme=${theme}`;
    await page.goto(href);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${PROTO}/proto_needs_${theme}_${w}.png`, fullPage: true });
    await page.close();
    console.log("proto needs", theme, w);
  }
}

// ---------- 2. Скриншоты приложения ----------
async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // --- Потребности: страница целиком (фильтры: дата-диапазон, поиск, 40px; таблица; пейджер) ---
      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });
      console.log("app needs", tag);

      // --- Блок кандидатов (раскрытая строка, есть «Назначить») ---
      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_cands_${tag}.png`, fullPage: true });
      // крупно: сам блок кандидатов (для сверки типографики по-элементно)
      const block = page.locator(".candidates-block").first();
      await block.screenshot({ path: `${OUT}/needs_cands_block_${tag}.png` });
      console.log("app needs_cands", tag);

      // --- Модалка «Добавить кандидата внешнего бэнча» (чипы ролей) ---
      await page.goto(BASE + "/resumes");
      await page.locator(".btn-addcv").click();
      await page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" }).waitFor();
      await page.locator(".bench-roles__list .filter__item").first().waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/bench_modal_${tag}.png` });
      console.log("app bench_modal", tag);
    } catch (e) {
      console.log("ERROR", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- 3. Усечение «Клиент» с ellipsis: длинное имя эпика (только DOM, без записи) ----------
for (const theme of ["light"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.waitForTimeout(300);
      // подменяем текст первой ссылки клиента в клоне страницы (только в браузере, на стенде не сохраняется)
      await page.evaluate(() => {
        const el = document.querySelector(".client-link .client-link__text");
        if (el) el.textContent = "САМОКАТ. Программа лояльности для постоянных клиентов и партнёров";
      });
      await page.waitForTimeout(200);
      const firstRow = page.locator("table.needs tbody tr").first();
      await firstRow.screenshot({ path: `${OUT}/client_ellipsis_${tag}.png` });
      console.log("app client_ellipsis", tag);
    } catch (e) {
      console.log("ERROR ellipsis", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}

await browser.close();
console.log("done");
