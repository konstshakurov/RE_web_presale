// Дозамер Pre.Dev-69 #3 (фикс QA-дефекта «.primary 13.33px»): «Найти» (Резюме),
// «Сопоставить» (блок кандидатов), «Сохранить» (ROS) — computed в живом DOM, light/dark,
// + точечные скриншоты. Результаты: qa/shots_qa_predev69/fix_probe.json, fix_*.png
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const OUT = "qa/shots_qa_predev69";

const browser = await chromium.launch({ executablePath: EXE });
const results = [];

for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);

  const R = { theme, css_bundle: await page.evaluate(() => document.querySelector('link[rel="stylesheet"]')?.getAttribute("href") ?? null) };

  // 1) Резюме: «Найти» семантического поиска
  await page.goto(BASE + "/resumes");
  await page.locator(".semantic").waitFor();
  await page.locator("table.needs.resumes tbody tr").first().waitFor();
  await page.waitForTimeout(400);
  R.semantic = await page.evaluate(() => {
    const s = (el) => {
      const c = getComputedStyle(el);
      return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2), family: c.fontFamily, weight: c.fontWeight, text: el.textContent.trim().slice(0, 30), cls: el.className };
    };
    return [...document.querySelectorAll(".semantic button")].map(s);
  });
  await page.locator(".semantic").screenshot({ path: `${OUT}/fix_find_${theme}_1280.png` });

  // 2) Потребности: «Сопоставить» в блоке кандидатов (виден только при match status "none").
  //    На стенде у всех потребностей без кандидатов блок открывается с autoStart (реальный прогон LLM),
  //    поэтому состояние "none" эмулируем перехватом match-API одной потребности — реальный прогон не запускаем.
  await page.goto(BASE + "/needs");
  await page.locator(".nfilters").waitFor();
  await page.waitForTimeout(600);
  const NONE_STATE = {
    status: "none", requested_by: null, model: null, started_at: null, calculated_at: null,
    stale: false, candidates_total: 0, evaluated: 0, total: 0, tasks: [],
    batches_total: 0, batches_done: 0, batches_failed: 0, errors: [],
    need_key: "ANALYTICS-1001", items: [],
  };
  await page.route("**/api/needs/ANALYTICS-1001/match**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(NONE_STATE) }));
  await page.locator(".filter__item", { hasText: "Без кандидата" }).first().click();
  await page.locator('button[aria-label="Сопоставить ANALYTICS-1001"]').click();
  await page.locator(".candidates-block button.primary").waitFor();
  const block = page.locator(".candidates-block", { hasText: "ANALYTICS-1001" }).first();
  const matchBtn = await page.locator(".candidates-block button.primary").first().evaluate((el) => {
    const c = getComputedStyle(el);
    return {
      fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2), family: c.fontFamily, weight: c.fontWeight,
      text: el.textContent.trim().slice(0, 30), cls: el.className, h: c.height,
      need: el.closest(".candidates-block")?.querySelector("strong")?.textContent?.trim() ?? "",
    };
  });
  await block.screenshot({ path: `${OUT}/fix_match_${theme}_1280.png` });
  R.match_btn = matchBtn;

  // 3) Настройки → ROS: «Сохранить»
  await page.goto(BASE + "/settings");
  await page.getByRole("tab", { name: "ROS" }).click();
  await page.locator(".ros-actions .primary").waitFor();
  await page.waitForTimeout(400);
  R.ros_save = await page.locator(".ros-actions .primary").evaluate((el) => {
    const c = getComputedStyle(el);
    return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2), family: c.fontFamily, weight: c.fontWeight, text: el.textContent.trim(), cls: el.className, h: getComputedStyle(el).height };
  });
  await page.locator(".llm-settings form.group-card").screenshot({ path: `${OUT}/fix_ros_save_${theme}_1280.png` });

  results.push(R);
  await ctx.close();
}

console.log(JSON.stringify(results, null, 2));
writeFileSync(`${OUT}/fix_probe.json`, JSON.stringify(results, null, 2));
await browser.close();
