// Pre.Dev-96: визуальный гейт (ui_workflow.md) — машинный автодифф «эталон variant_a.html
// (design/[BF-14] Pre.UX-26, ветка pre-ux-26) vs реализация на стенде :18080».
// Эталон в ветку НЕ коммитится: локальная копия собирается в TEMP (qa/predev96_eth/) с ассетами.
// Стенд: qa-проект re_web_presale_qa (как Pre.Dev-88/89/91), пересобран до HEAD задачи:
// бандл index-AkYLQrq6.js / index-DpqzHBpg.css (md5 343111d2faf09ffd00c6c9194f16c098 / 2395a766aff531822bbc10eef817da81).
// Состояния: menu/picker/picker_empty/progress/result/common/error (+ эталон long — только эталон:
// на стенде нет 8 сотрудников с длинными ФИО, сравнение стилевых свойств элементов states result).
// Запуск из корня: node qa/predev96_run.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev96";
// локальная копия эталона готовится ДО запуска (эталон на ветке pre-ux-26, в ветку задачи не влит):
//   git show "pre-ux-26:design/[BF-14] Pre.UX-26/variant_a.html" > %TEMP%\opencode\eth96\variant_a.html
//   + ассеты брендинга frontend/src/assets/logo_head.svg, logo_wordmark.svg в ту же папку
const ETH_DIR = resolve(process.env.TEMP ?? "qa", "opencode", "eth96");
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const W = 1280;
const THEMES = (process.env.P96_THEMES ?? "light,dark").split(",");
const STATES = ["menu", "picker", "picker_empty", "progress", "result", "common", "error", "long"];
const STAND_STATES = ["menu", "picker", "picker_empty", "progress", "result", "common", "error"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = (theme) => `[${theme}]`;

mkdirSync(OUT, { recursive: true });

// --- проверка локальной копии эталона (не коммитится) ---
const protoFile = resolve(ETH_DIR, "variant_a.html");
if (!existsSync(protoFile) || !existsSync(resolve(ETH_DIR, "logo_head.svg"))) {
  throw new Error(`нет копии эталона в ${ETH_DIR} — подготовь по комментарии выше`);
}
const PROTO_URL = pathToFileURL(protoFile).href;

// --- управление fake-llm (задержка ответа, чтобы успеть снять прогресс) ---
const qaEnv = Object.fromEntries(
  readFileSync("qa/stand/.qa.env", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const LLM_PORT = qaEnv.QA_LLM_PORT ?? "18091";
async function llmMode(mode, delay) {
  const r = await fetch(`http://127.0.0.1:${LLM_PORT}/__qa/mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, delay }),
  });
  if (!r.ok) console.log("llmMode fail", r.status);
}

const browser = await chromium.launch({ executablePath: EXE });
const protoDump = {}, standDump = {}, checks = [];

// ---------- измерение: селектор → computed (kebab-case props) + rect ----------
async function measure(page, spec) {
  return await page.evaluate((spec) => {
    const out = {};
    for (const item of spec) {
      const el = item.sel
        ? [...document.querySelectorAll(item.sel)].find((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          })
        : null;
      const entry = { sel: item.sel, found: !!el };
      if (el) {
        const r = el.getBoundingClientRect();
        entry.rect = { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
        const c = getComputedStyle(el);
        const css = {};
        for (const p of item.props) {
          const v = c.getPropertyValue(p);
          if (v) css[p] = v;
        }
        entry.css = css;
        entry.text = (el.textContent || "").trim().slice(0, 80);
      }
      out[item.key] = entry;
    }
    return out;
  }, spec);
}

const P_TXT = ["font-size", "font-weight", "line-height", "color", "white-space"];
const P_BOX = ["background-color", "border-color", "border-radius", "border-top-width", "padding", "height", "opacity", "box-shadow"];
const P_LAY = ["display", "align-items", "justify-content", "gap", "grid-template-columns", "flex-wrap", "margin-top"];

// ---------- спеки по состояниям (селекторы эталона и стенда совпадают там, где классы общие) ----------
function blockSpec(kind) {
  const resumeSel = kind === "proto" ? ".btn-sec" : ".cand-card .act";
  return [
    { key: "block_head", sel: ".candidates-block__head", props: ["display", "flex-wrap", "align-items", "gap", "margin"] },
    { key: "block_title", sel: ".candidates-block__head .hint-label strong", props: P_TXT },
    { key: "runseg", sel: ".runseg", props: [...P_LAY, ...P_BOX] },
    { key: "runseg_on", sel: ".runseg button.on", props: [...P_TXT, "background-color", "height", "padding", "border", "font-weight"] },
    { key: "runseg_off", sel: ".runseg button:not(.on)", props: [...P_TXT, "background-color", "height", "padding", "color"] },
    { key: "runseg_cnt", sel: ".runseg .runseg__cnt", props: ["font-weight", "opacity"] },
    { key: "stamp", sel: ".candidates-block__calc", props: [...P_TXT, "margin"] },
    { key: "ctl_dd", sel: ".candidates-block .dd-btn", props: [...P_TXT, "height", "padding", "background-color", "border-color", "border-radius"] },
    { key: "ctl_icon", sel: ".candidates-block .btn-icon", props: [...P_BOX, "display", "align-items"] },
    { key: "runstatus", sel: ".runstatus", props: ["font-size", "line-height", "margin"] },
    { key: "runstatus_busy", sel: ".runstatus [role=status], .runstatus p", props: [...P_TXT, "margin"] },
    { key: "runstatus_err", sel: ".runstatus .error", props: ["color", "font-size", "font-weight"] },
    { key: "runstatus_muted", sel: ".runstatus .muted", props: ["color", "font-size"] },
    { key: "runstatus_acts", sel: ".runstatus .acts", props: [...P_LAY, "margin-top"] },
    { key: "runstatus_btn_primary", sel: ".runstatus .acts button.primary", props: [...P_TXT, "background-color", "border-color", "color", "height", "padding", "border-radius"] },
    { key: "runstatus_btn", sel: ".runstatus .acts button:not(.primary)", props: [...P_TXT, "background-color", "border-color", "color", "height", "padding"] },
    { key: "card", sel: ".cand-card", props: [...P_LAY, "background-color", "border-color", "border-radius", "padding", "font-size", "line-height", "margin-top"] },
    { key: "cand_name", sel: ".cand-name", props: P_TXT },
    { key: "cand_chip", sel: ".cand-chip", props: [...P_TXT, "margin-top", "display", "padding", "border-radius", "background-color"] },
    { key: "pct", sel: ".cand-card .pct", props: ["font-size", "font-weight", "padding", "border-radius", "background-color", "color", "display", "justify-content"] },
    { key: "cand_skills", sel: ".cand-skills", props: ["color", "margin-top", "font-size"] },
    { key: "cand_prev", sel: ".cand-prev", props: ["color", "font-size", "margin-top", "line-height"] },
    { key: "cand_prev_b", sel: ".cand-prev b", props: ["color", "font-weight"] },
    { key: "rationale", sel: ".rationale", props: ["font-size", "line-height", "white-space"] },
    { key: "gaps", sel: ".gaps", props: ["margin", "font-size", "line-height"] },
    { key: "gaps_title", sel: ".gaps__title", props: ["font-weight", "font-size"] },
    { key: "gaps_li", sel: ".gaps li", props: ["font-size", "color"] },
    { key: "btn_assign", sel: ".btn-assign", props: [...P_TXT, "background", "border", "padding", "gap", "display", "align-items"] },
    { key: "btn_resume", sel: resumeSel, props: [...P_TXT, "background", "border", "padding", "gap", "display", "align-items"] },
    { key: "pager", sel: ".pager", props: [...P_LAY, "font-size", "color"] },
    { key: "pager_btn", sel: ".pager button", props: [...P_TXT, "background-color", "border-color", "border-radius", "padding"] },
  ];
}
function menuSpec() {
  return [
    { key: "kebab", sel: ".kebab", props: [...P_BOX, "display", "align-items", "justify-content"] },
    { key: "menu", sel: ".acts-menu", props: [...P_BOX, "min-width", "padding", "position", "top", "right"] },
    { key: "menu_item", sel: ".acts-menu .menu__item", props: [...P_TXT, "display", "align-items", "gap", "padding", "background-color", "border-radius", "width"] },
    { key: "menu_item_manual", sel: ".acts-menu .menu__item:nth-child(3)", props: [...P_TXT, "display", "align-items", "gap", "padding"] },
    { key: "menu_mi", sel: ".acts-menu .mi", props: ["display", "width", "height", "color", "margin"] },
  ];
}
function pickerSpec(kind) {
  const chipNav = kind === "proto" ? ".pick-chips" : ".pick-tools .filter";
  const chip = kind === "proto" ? ".pick-chips .filter__item" : ".pick-tools .filter__item";
  const chipAll = kind === "proto" ? ".pick-chips .filter__item:first-child" : ".pick-tools .filter__item:first-child";
  return [
    { key: "modal", sel: ".modal--wide", props: ["width", "max-width", "max-height", "background-color", "border-color", "border-radius", "box-shadow", "padding", "display", "flex-direction", "overflow"] },
    { key: "modal_backdrop", sel: ".modal-backdrop", props: ["background-color", "display", "align-items", "justify-content", "z-index"] },
    { key: "modal_head", sel: ".modal__head", props: [...P_LAY, "padding", "border-bottom-color", "border-bottom-width"] },
    { key: "modal_h2", sel: ".modal__head h2", props: ["font-size", "line-height", "margin", "font-weight"] },
    { key: "modal_meta", sel: ".modal__meta", props: ["margin-top", "font-size", "color"] },
    { key: "modal_x", sel: ".modal__x", props: ["width", "height", "padding", "margin", "background", "border", "color"] },
    { key: "modal_body", sel: ".modal__body", props: ["padding", "overflow-y", "overscroll-behavior"] },
    { key: "pick_tools", sel: ".pick-tools", props: [...P_LAY, "margin"] },
    { key: "pick_search", sel: ".pick-search", props: ["min-width", "flex-grow", "flex-basis", "max-width", "position"] },
    { key: "pick_input", sel: ".pick-search input", props: ["height", "font-size", "padding", "background-color", "border-color", "border-radius", "color"] },
    { key: "chip_nav", sel: chipNav, props: ["display", "flex-wrap", "gap", "margin"] },
    { key: "chip_all", sel: chipAll, props: [...P_TXT, "padding", "border-radius", "background-color", "border-color", "border"] },
    { key: "chip_on", sel: '.pick-tools .filter__item[aria-pressed="true"]', props: ["background-color", "border-color", "color", "padding", "border-radius"] },
    { key: "chip_cnt", sel: ".pick-tools .filter__count", props: ["opacity", "margin-left", "font-weight"] },
    { key: "pick_list", sel: ".pick-list", props: ["border-color", "border-radius", "background-color", "overflow"] },
    { key: "pick_row", sel: ".pick-row", props: ["grid-template-columns", "gap", "align-items", "padding", "font-size", "line-height", "border-top-color", "cursor"] },
    { key: "pick_row_first", sel: ".pick-row:first-child", props: ["border-top-width"] },
    { key: "pick_row_off", sel: ".pick-row.off", props: ["cursor"] },
    { key: "pick_row_off_name", sel: ".pick-row.off .pick-name", props: ["opacity", "color", "font-weight"] },
    { key: "pick_name", sel: ".pick-name", props: ["font-weight", "font-size"] },
    { key: "pick_role", sel: ".pick-role", props: ["color", "font-size", "display"] },
    { key: "pick_status", sel: ".pick-row .status", props: [...P_TXT, "padding", "border-radius", "background-color"] },
    { key: "pick_ro", sel: ".pick-ro", props: ["color", "font-size"] },
    { key: "pick_cv", sel: ".pick-cv", props: ["color", "font-size"] },
    { key: "pick_nocv", sel: ".pick-nocv", props: ["color", "font-size"] },
    { key: "pick_note", sel: ".pick-note", props: ["color", "font-size", "margin", "line-height"] },
    { key: "modal_foot", sel: ".modal__foot", props: [...P_LAY, "padding", "border-top-color", "background-color", "justify-content"] },
    { key: "pick_chosen", sel: ".pick-chosen", props: ["color", "font-size"] },
    { key: "pick_chosen_b", sel: ".pick-chosen b", props: ["color", "font-weight"] },
    { key: "pick_cancel", sel: ".modal__foot button:not(.primary)", props: [...P_TXT, "height", "padding", "background-color", "border-color", "border-radius"] },
    { key: "pick_submit", sel: ".modal__foot button.primary", props: [...P_TXT, "height", "padding", "background-color", "border-color", "color", "opacity"] },
  ];
}
function emptySpec() {
  return [
    { key: "pick_empty", sel: ".pick-empty", props: [...P_BOX, "text-align", "padding"] },
    { key: "pick_empty_p", sel: ".pick-empty p", props: ["margin", "font-size", "line-height"] },
    { key: "pick_empty_strong", sel: ".pick-empty strong", props: ["font-weight", "font-size"] },
    { key: "pick_empty_muted", sel: ".pick-empty .muted", props: ["color", "font-size"] },
    { key: "pick_empty_btn", sel: ".pick-empty button", props: [...P_TXT, "height", "padding", "background-color", "border-color", "border-radius"] },
  ];
}

// ---------- скриншот с повтором (React перерисовывает узлы) ----------
async function shotEl(page, loc, path) {
  try {
    await loc.screenshot({ path, timeout: 8000 });
    return true;
  } catch {
    try {
      const bb = await loc.boundingBox();
      if (bb) await page.screenshot({ path, clip: bb });
      return true;
    } catch {
      console.log("shot FAIL", path);
      return false;
    }
  }
}
async function shotPage(page, path) {
  await sleep(350);
  await page.screenshot({ path, fullPage: true });
}

// ---------- 1. ЭТАЛОН (вариант A, состояния ?st=…, темы) ----------
const SKIP_PROTO = process.env.P96_SKIP_PROTO === "1";
if (!SKIP_PROTO) for (const theme of THEMES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  for (const st of STATES) {
    try {
      await page.goto(`${PROTO_URL}?st=${st}&theme=${theme}&w=${W}`, { waitUntil: "load" });
      await page.waitForTimeout(500);
      await shotPage(page, `${OUT}/eth_${st}_${theme}_${W}.png`);
      let spec;
      if (st === "menu") spec = menuSpec();
      else if (st === "picker") spec = pickerSpec("proto");
      else if (st === "picker_empty") spec = [...pickerSpec("proto"), ...emptySpec()];
      else spec = blockSpec("proto");
      protoDump[`${st}_${theme}`] = await measure(page, spec);
      console.log("proto ok", st, theme);
    } catch (e) {
      console.log("proto ERROR", st, theme, String(e).slice(0, 200));
    }
  }
  await ctx.close();
}

// ---------- 2. СТЕНД :18080 (qa-проект, свежая сборка) ----------
const PW = qaEnv.QA_LDAP_PW_ADMIN;
async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 });
  await page.waitForTimeout(500);
}

async function api(page, url, opts) {
  return page.evaluate(
    async ({ url, opts }) => {
      const r = await fetch(url, { credentials: "same-origin", ...opts });
      return { status: r.status, body: r.status === 204 ? null : await r.json().catch(() => null) };
    },
    { url, opts },
  );
}

async function openManualDialog(page) {
  // кебаб строки → пункт «Вручную» → модалка выбора; строка ищется с полным меню
  // (ROS + Правила + Вручную, как в эталоне), чтобы третий пункт был третьим
  const rows = page.locator("table.needs > tbody > tr:not(.needs__details)");
  const n = await rows.count();
  for (let i = 0; i < Math.min(n, 10); i++) {
    const row = rows.nth(i);
    await row.locator("button.kebab").click();
    await page.locator(".acts-menu").waitFor({ timeout: 5000 });
    const items = page.locator(".acts-menu .menu__item");
    const names = (await items.allTextContents()).map((s) => s.trim());
    if (names.length === 3 && names[2] === "Вручную") {
      await items.filter({ hasText: "Вручную" }).click();
      let open = false;
      for (let attempt = 0; attempt < 3 && !open; attempt++) {
        try {
          await page.locator(".modal--wide").waitFor({ timeout: 6000, state: "attached" });
          open = true;
        } catch (e) {
          const blockEl = await page.locator(".candidates-block").count();
          const details = await page.evaluate(() => ({
            path: location.pathname,
            blocks: document.querySelectorAll(".candidates-block").length,
            modals: document.querySelectorAll(".modal-backdrop").length,
            details: document.querySelectorAll(".needs__details").length,
            blockHtml: (document.querySelector(".candidates-block")?.outerHTML ?? "").slice(0, 400),
          }));
          console.log(`OPEN FAIL (попытка ${attempt + 1}) row ${i}:`, JSON.stringify(details));
          // повторный вход: кебаб закрыт (меню закрылось) - открываем заново
          await row.locator("button.kebab").click();
          await page.locator(".acts-menu").waitFor({ timeout: 5000 });
          await items.filter({ hasText: "Вручную" }).click();
        }
      }
      if (!open) throw new Error("модалка выбора не открылась за 3 попытки");
      await sleep(400); // загрузка списка сотрудников
      return;
    }
    await page.keyboard.press("Escape");
    await sleep(250);
  }
  throw new Error("не нашлась строка с тремя пунктами кебаба (ROS/Правила/Вручную)");
}

async function runStand(theme) {
  const ctx = await browser.newContext({ viewport: { width: W, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", t0(theme), String(err).slice(0, 300)));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("Failed to load resource")) console.log("CONSOLE", t0(theme), msg.text().slice(0, 200));
  });
  const t = theme;
  try {
    await login(page);

    // --- состояние menu: кебаб открыт, третий пункт «Вручную» ---
    const rows = page.locator("table.needs > tbody > tr:not(.needs__details)");
    const rowCount = await rows.count();
    let menuRow = null, itemNames = [];
    for (let i = 0; i < Math.min(rowCount, 10); i++) {
      const row = rows.nth(i);
      await row.locator("button.kebab").click();
      await page.locator(".acts-menu").waitFor({ timeout: 5000 });
      itemNames = (await page.locator(".acts-menu .menu__item").allTextContents()).map((s) => s.trim());
      if (itemNames.length === 3 && itemNames[2] === "Вручную") { menuRow = row; break; }
      await page.keyboard.press("Escape");
      await sleep(250);
    }
    if (!menuRow) throw new Error("не нашлась строка с тремя пунктами кебаба");
    checks.push(`[${t}] кебаб пункты: ${itemNames.join(" | ")} — третий «Вручную»: ${itemNames[2] === "Вручную" ? "PASS" : "FAIL"}`);
    // критерий 1: в столбце «Кандидаты» нет третьей иконки (кебаб не в этом столбце)
    const candColIcons = await menuRow.locator("td .candcol button").count();
    checks.push(`[${t}] столбец «Кандидаты»: элементов управления ${candColIcons} (эталон: 1, без третьей иконки): ${candColIcons === 1 ? "PASS" : "CHECK"}`);
    await shotPage(page, `${OUT}/stand_menu_${t}_${W}.png`);
    standDump[`menu_${t}`] = await measure(page, menuSpec());
    await page.keyboard.press("Escape");
    await sleep(250);

    // --- состояние picker ---
    await openManualDialog(page);
    const firedCount = await page.locator(".pick-row").count();
    const noFired = (await page.locator(".pick-row .status").allTextContents()).every((s) => s.trim() !== "Уволен");
    const chipTexts = (await page.locator(".pick-tools .filter__item").allTextContents()).map((s) => s.trim());
    checks.push(`[${t}] модалка: строк ${firedCount}, уволенных в списке нет: ${noFired ? "PASS" : "FAIL"}; чипы: ${chipTexts.join(", ")}`);
    checks.push(`[${t}] чипа «Уволен» нет: ${chipTexts.some((c) => c.startsWith("Уволен")) ? "FAIL" : "PASS"}`);
    // строка без CV: чекбокс недоступен, причина текстом
    const nocvRow = page.locator(".pick-row.off").first();
    const hasNocv = (await nocvRow.count()) > 0;
    if (hasNocv) {
      const cbDisabled = await nocvRow.locator("input[type=checkbox]").isDisabled();
      const nocvText = await nocvRow.locator(".pick-nocv").textContent();
      checks.push(`[${t}] без Основного CV: чекбокс disabled: ${cbDisabled ? "PASS" : "FAIL"}; подпись «${(nocvText ?? "").trim()}»: ${(nocvText ?? "").includes("Нет Основного CV — оценка невозможна") ? "PASS" : "FAIL"}`);
    }
    await shotPage(page, `${OUT}/stand_picker_${t}_${W}.png`);
    standDump[`picker_${t}`] = await measure(page, pickerSpec("stand"));
    // 0 выбранных → кнопка недоступна; Esc закрывает
    checks.push(`[${t}] 0 выбранных: «Сопоставить выбранных» disabled: ${(await page.locator(".modal__foot button.primary").isDisabled()) ? "PASS" : "FAIL"}`);
    await page.keyboard.press("Escape");
    await sleep(300);

    // --- состояние picker_empty: поиск без результатов ---
    await openManualDialog(page);
    await page.locator(".pick-search input").fill("ззз");
    await page.locator(".pick-empty").waitFor({ timeout: 5000 });
    const emptyText = (await page.locator(".pick-empty").innerText()).replace(/\n+/g, " / ");
    checks.push(`[${t}] пустой поиск: «${emptyText.slice(0, 120)}»`);
    await shotPage(page, `${OUT}/stand_picker_empty_${t}_${W}.png`);
    standDump[`picker_empty_${t}`] = await measure(page, [...pickerSpec("stand"), ...emptySpec()]);
    await page.locator(".pick-empty button", { hasText: "Сбросить поиск" }).click();
    await sleep(300);

    // --- запуск выборочного: сотрудник с CV + bench (assignable=false) → карточки с/без «Назначить» ---
    const withCvNames = await page.locator(".pick-row:not(.off) .pick-name").allTextContents();
    const target1 = withCvNames.find((n) => !n.includes("Живой Кандидат")) ?? withCvNames[0];
    const target2 = withCvNames.find((n) => n.includes("Живой Кандидат"));
    const chosen = [target1, target2].filter(Boolean);
    for (const name of chosen) await page.locator(".pick-row", { hasText: name }).locator("input[type=checkbox]").check();
    const chosenCount = await page.locator(".pick-row input[type=checkbox]:checked").count();
    checks.push(`[${t}] выбрано: ${chosenCount} — «Выбрано: N» = ${chosenCount}: ${(await page.locator(".pick-chosen").innerText()).includes(String(chosenCount)) ? "PASS" : "FAIL"}`);
    // задержка fake-llm, чтобы успеть снять состояние progress
    await llmMode("ok", 5);
    await page.locator(".modal__foot button.primary").click();
    await page.locator(".runstatus").waitFor({ timeout: 15000 });
    await page.locator(".runseg button.on", { hasText: "Вручную" }).waitFor({ timeout: 5000 });
    checks.push(`[${t}] после запуска активна вкладка «Вручную»: PASS`);
    await shotPage(page, `${OUT}/stand_progress_${t}_${W}.png`);
    standDump[`progress_${t}`] = await measure(page, blockSpec("stand"));

    // --- ожидание завершения (внутренний провайдер, подтверждение не требуется) ---
    const blockTitle = await page.locator(".candidates-block__head .hint-label strong").first().textContent();
    const key = (blockTitle ?? "").replace(/^Кандидаты на\s*/, "").trim();
    let done = false;
    for (let i = 0; i < 60 && !done; i++) {
      await sleep(2000);
      const s = await api(page, `/api/needs/${encodeURIComponent(key)}/match/manual?limit=10&offset=0`);
      done = s.body && ["done", "partial", "failed"].includes(s.body.status);
    }
    checks.push(`[${t}] прогон завершён (status done): ${done ? "PASS" : "FAIL"} (need ${key})`);
    await page.locator(".cand-card").first().waitFor({ timeout: 30000 });
    await shotPage(page, `${OUT}/stand_result_${t}_${W}.png`);
    standDump[`result_${t}`] = await measure(page, blockSpec("stand"));
    // критерий 6/7 на стенде: штамп без «Запустил», строка сравнения, «Назначить» только у допустимых
    const stampText = await page.locator(".candidates-block__calc").first().textContent();
    checks.push(`[${t}] штамп: «${(stampText ?? "").trim()}» — без «Запустил»: ${(stampText ?? "").includes("Запустил") ? "FAIL" : "PASS"}`);
    const prevTexts = await page.locator(".cand-prev").allTextContents();
    checks.push(`[${t}] строки сравнения: ${prevTexts.map((s) => s.trim()).join(" / ")}`);
    const cards = await page.locator(".cand-card").count();
    const assigns = await page.locator(".cand-card .btn-assign").count();
    const resumes = await page.locator(".cand-card .act").count();
    checks.push(`[${t}] карточек ${cards}, «Назначить» ${assigns} (< карточек — у недопустимых скрыта): ${assigns < cards ? "PASS" : "CHECK"}; «Резюме» ${resumes}: ${resumes === cards ? "PASS" : "FAIL"}`);

    // --- состояние common: общий прогон (запуск штатного «Сопоставить») ---
    await llmMode("ok", 0);
    await page.locator(".runseg button", { hasText: "Общий" }).click();
    await sleep(400);
    const commonEmpty = await page.locator(".candidates-block").innerText();
    const noneText = commonEmpty.includes("Сопоставление ещё не выполнялось");
    if (noneText) {
      await page.locator(".candidates-block button.primary", { hasText: "Сопоставить" }).click();
      await sleep(1500);
    }
    await page.locator(".cand-card").first().waitFor({ timeout: 90000 });
    await sleep(500);
    await shotPage(page, `${OUT}/stand_common_${t}_${W}.png`);
    standDump[`common_${t}`] = await measure(page, blockSpec("stand"));

    // --- состояние error: запуск с сотрудником без CV (422 no_main_cv) ---
    // Уволенных в списке нет (CR-030), POST-отказ воспроизводим только через строку без CV:
    // снятие disabled — единственный scripted шаг, далее штатный поток UI.
    await openManualDialog(page);
    await page.evaluate(() => {
      const row = [...document.querySelectorAll(".pick-row")].find((r) => r.querySelector(".pick-nocv"));
      if (row) row.querySelector("input[type=checkbox]").disabled = false;
    });
    const nocvName = await page.locator(".pick-row.off .pick-name").first().textContent();
    await page.locator(".pick-row.off input[type=checkbox]").first().check();
    // добавить сотрудника с CV, чтобы список был непустым и корректным по составу
    await page.locator(".pick-row:not(.off) input[type=checkbox]").first().check();
    void nocvName;
    await page.locator(".modal__foot button.primary").click();
    await page.locator(".runstatus .error[role=alert]").waitFor({ timeout: 15000 });
    const errText = (await page.locator(".runstatus .error[role=alert]").textContent()) ?? "";
    checks.push(`[${t}] ошибка запуска: «${errText.trim().slice(0, 140)}» — есть «Выбранные сотрудники не оценены»: ${errText.includes("Выбранные сотрудники не оценены") ? "PASS" : "FAIL"}`);
    const muted = await page.locator(".runstatus .muted").allTextContents();
    checks.push(`[${t}] пометка общего: ${muted.map((s) => s.trim()).join(" / ").slice(0, 160)}`);
    const errCards = await page.locator(".cand-card").count();
    checks.push(`[${t}] при ошибке карточки скрыты: ${errCards === 0 ? "PASS" : "FAIL"}`);
    const btns = await page.locator(".runstatus .acts button").allTextContents();
    checks.push(`[${t}] кнопки ошибки: ${btns.map((s) => s.trim()).join(" | ")}`);
    await shotPage(page, `${OUT}/stand_error_${t}_${W}.png`);
    standDump[`error_${t}`] = await measure(page, blockSpec("stand"));
    console.log("stand ok", t);
  } catch (e) {
    console.log("stand ERROR", t, String(e).slice(0, 300));
    checks.push(`[${t}] ОШИБКА ПРОГОНА: ${String(e).slice(0, 200)}`);
  } finally {
    await llmMode("ok", 0);
    await ctx.close();
  }
}

for (const theme of THEMES) await runStand(theme);

await browser.close();
writeFileSync(`${OUT}/computed_eth.json`, JSON.stringify(protoDump, null, 1));
writeFileSync(`${OUT}/computed_stand.json`, JSON.stringify(standDump, null, 1));
writeFileSync(`${OUT}/checks.md`, checks.join("\n"));
console.log("DONE");
