// Числовые замеры стиля: высоты полей/кнопок, цвета текстовых кнопок
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForTimeout(800);

const box = async (sel) => {
  const el = page.locator(sel).first();
  return (await el.boundingBox())?.height ?? null;
};

// 1. Блок кандидатов
await page.goto(BASE + "/needs");
await page.locator('button.cand-count[aria-label*="ANALYTICS-1102"]').click();
await page.locator(".candidates-block .cand-card").first().waitFor();
const s1 = await page.evaluate(() => {
  const g = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]]));
  };
  return {
    select_llm: g(".candidates-block select", ["height", "fontSize", "backgroundColor"]),
    btn_icon_refresh: g(".candidates-block .btn-icon", ["height", "width", "borderWidth", "backgroundColor"]),
    btn_assign: g(".btn-assign", ["fontSize", "fontWeight", "color", "backgroundColor", "borderWidth", "height"]),
    act_resume: g(".candidates .act", ["fontSize", "color", "backgroundColor", "borderWidth"]),
    block_bg: g(".needs__details .candidates-block", ["backgroundColor", "padding"]),
    row_sel: getComputedStyle(document.documentElement).getPropertyValue("--row-sel").trim(),
    stale_el: !!document.querySelector(".calc-stale"),
    cand_badge_stale: [...document.querySelectorAll(".cand-card .badge")].length,
  };
});
console.log("needs:", JSON.stringify(s1, null, 1));

// 2. Модалка бэнча
await page.goto(BASE + "/resumes");
await page.locator(".btn-addcv").click();
await page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" }).waitFor();
const s2 = await page.evaluate(() => {
  const g = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]]));
  };
  return {
    input_name: g('.bench-dlg input[type="text"]', ["height", "backgroundColor"]),
    select_dh: g(".bench-dlg select", ["height", "backgroundColor"]),
    file_input: g('.bench-dlg input[type="file"]', ["height", "backgroundColor"]),
    roles_item: g(".bench-roles__item", ["flexDirection"]),
    roles_list: g(".bench-roles__list", ["flexDirection", "maxHeight"]),
    btn_cancel: g(".modal__acts button:not(.primary)", ["height", "backgroundColor", "borderWidth"]),
    btn_save: g(".modal__acts button.primary", ["height", "backgroundColor"]),
  };
});
console.log("bench_modal:", JSON.stringify(s2, null, 1));
await page.keyboard.press("Escape");

// 3. ROS-вкладка
await page.goto(BASE + "/settings");
await page.getByRole("tab", { name: "ROS" }).click();
await page.locator(".ros-grid input").first().waitFor();
const s3 = await page.evaluate(() => {
  const g = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]]));
  };
  return {
    input: g('.ros-grid input[type="number"]', ["height", "backgroundColor"]),
    label: g(".ros-grid label", ["fontSize", "color"]),
    grid_cols: g(".ros-grid", ["gridTemplateColumns", "maxWidth"]),
    save_btn: g(".group-card .primary", ["height", "backgroundColor", "borderRadius"]),
  };
});
console.log("ros:", JSON.stringify(s3, null, 1));

// 4. Резюме: ширины фильтров
await page.goto(BASE + "/resumes");
await page.locator(".resume-filters").waitFor();
const s4 = await page.evaluate(() => {
  const w = (sel) => document.querySelector(sel)?.getBoundingClientRect().width ?? null;
  return {
    search: w(".field--search input"),
    ro_select: w(".field--ro select"),
    tech_flex: getComputedStyle(document.querySelector(".field--tech")).flex,
    panel_radius: getComputedStyle(document.querySelector(".resume-panel")).borderRadius,
    panel_shadow: getComputedStyle(document.querySelector(".resume-panel")).boxShadow.slice(0, 40),
  };
});
console.log("resumes:", JSON.stringify(s4, null, 1));
await browser.close();
