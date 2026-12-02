// Pre.Dev-69 (REW-70): скриншоты реализации + computed-гейт «Назначить/Резюме».
// Стенд re_web_presale_qa (:18080) пересобран с веткой pre-dev-69 (бандл = локальной сборке).
// Обе темы × 1280/1024/1920. Не коммитится. Запуск из корня: node qa/shots_predev69.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev69";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NEED = "ANALYTICS-1102"; // потребность с карточкой, где есть «Назначить»

const browser = await chromium.launch({ executablePath: EXE });

async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

// ---------- 1. Скриншоты ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // Потребности: страница целиком
      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });

      // Потребности: раскрытая карточка кандидата (есть «Назначить»)
      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_cands_${tag}.png`, fullPage: true });
      const block = page.locator(".candidates-block").first();
      await block.screenshot({ path: `${OUT}/needs_cands_block_${tag}.png` });

      // Резюме: таблица + фильтры + семантический поиск
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/resumes_${tag}.png`, fullPage: true });

      // Резюме: модалка bench
      await page.locator(".btn-addcv").click();
      await page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" }).waitFor();
      await page.locator(".bench-roles__list .filter__item").first().waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/bench_modal_${tag}.png` });
      console.log("shots ok", tag);
    } catch (e) {
      console.log("ERROR", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- 2. Computed-гейт: «Назначить»/«Резюме» выровнены влево ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
  const page = await ctx.newPage();
  await login(page);
  await page.goto(BASE + "/needs");
  await page.locator("table.needs tbody tr").first().waitFor();
  const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
  await btn.click();
  await page.locator(".candidates-block .cand-card").first().waitFor();
  await page.waitForTimeout(400);
  const gate = await page.evaluate(() => {
    const card = [...document.querySelectorAll(".cand-card")].find((c) => c.querySelector(".btn-assign"));
    if (!card) return { found: false };
    const actions = card.querySelector(".card__actions");
    const assign = card.querySelector(".btn-assign");
    const resume = card.querySelector("button.act");
    const acs = getComputedStyle(actions);
    const a = assign.getBoundingClientRect();
    const r = resume.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    return {
      found: true,
      actions: { flexDirection: acs.flexDirection, alignItems: acs.alignItems, justifyContent: acs.justifyContent },
      assignFont: getComputedStyle(assign).fontSize,
      resumeFont: getComputedStyle(resume).fontSize,
      assignLeft: a.left, resumeLeft: r.left, actionsLeft: actions.getBoundingClientRect().left,
      cardLeft: cardRect.left, aligned: a.left === r.left && r.left === actions.getBoundingClientRect().left,
      font14: getComputedStyle(assign).fontSize === "14px" && getComputedStyle(resume).fontSize === "14px",
    };
  });
  console.log("COMPUTED GATE:", JSON.stringify(gate, null, 2));
  writeFileSync(`${OUT}/computed_gate.json`, JSON.stringify(gate, null, 2));

  // Календарь: клик по иконке -> showPicker (в Chromium календарь открывается; фиксируем отсутствие ошибки и фокус)
  const pick = page.locator(".datebox .datebox__pick");
  const from = page.getByLabel("Создана с");
  await pick.click();
  await page.waitForTimeout(400);
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await page.screenshot({ path: `${OUT}/calendar_click_light_1280.png` });
  console.log("CALENDAR: focused after icon click =", focused);
  // скрин фильтров Потребностей крупно
  await page.locator(".nfilters").screenshot({ path: `${OUT}/nfilters_light_1280.png` });
  await ctx.close();
}

await browser.close();
console.log("done");
