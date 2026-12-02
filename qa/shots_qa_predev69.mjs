// Pre.Dev-69 (REW-70) ADDENDUM: по-элементная приёмка типографики.
// Стенд re_web_presale_qa (:18080) пересобран с веткой pre-dev-69 (бандл = локальной сборке).
// Все замеры — getComputedStyle в живом DOM Chromium (Edge), не по CSS-тексту.
// Скриншоты: обе темы × 1280/1024/1920. Не коммитится. Запуск из корня: node qa/shots_qa_predev69.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_qa_predev69";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NEED = "ANALYTICS-1102"; // потребность с карточкой, где есть «Назначить»

const browser = await chromium.launch({ executablePath: EXE });
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

// ---------- 1. Скриншоты (обе темы × 1280/1024/1920) ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });

      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_cands_${tag}.png`, fullPage: true });
      await page.locator(".candidates-block").first().screenshot({ path: `${OUT}/needs_cands_block_${tag}.png` });

      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/resumes_${tag}.png`, fullPage: true });
      await page.locator("table.needs.resumes tbody tr").first().screenshot({ path: `${OUT}/resumes_row_${tag}.png` });
      console.log("shots ok", tag);
    } catch (e) {
      console.log("ERROR shots", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- 2. По-элементные computed-замеры (обе темы, 1280) ----------
for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  const R = { theme };
  try {
    await login(page);

    // ===== Потребности: базовые замеры =====
    await page.goto(BASE + "/needs");
    await page.locator("table.needs tbody tr").first().waitFor();
    const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
    await btn.waitFor();
    await btn.click();
    await page.locator(".candidates-block .cand-card").first().waitFor();
    await page.waitForTimeout(400);

    R.needs = await page.evaluate(() => {
      const s = (el) => {
        const c = getComputedStyle(el);
        return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2) };
      };
      const q = (sel, root = document) => root.querySelector(sel);
      const qa = (sel, root = document) => [...root.querySelectorAll(sel)];
      const out = {};

      out.body = s(document.body);

      // Шапка: nav/имя
      out.topbar = {
        nav_link: q(".topbar__nav a") ? s(q(".topbar__nav a")) : null,
        name: q(".topbar__name") ? s(q(".topbar__name")) : null,
      };

      // Line-height 1.35: ячейки основной таблицы по столбцам
      const headers = qa("table.needs thead th").map((th) => th.textContent.trim().slice(0, 30));
      const firstRow = q("table.needs tbody tr");
      out.td_cells = qa("td", firstRow).map((td, i) => ({ col: i, header: headers[i] || "(действия)", ...s(td) }));
      out.th = qa("table.needs thead th").slice(0, 6).map((th) => {
        const c = getComputedStyle(th);
        return { fs: c.fontSize, weight: c.fontWeight, lh: parseFloat(c.lineHeight).toFixed(2), text: th.textContent.trim().slice(0, 25) };
      });

      // Карточка кандидата
      const card = q(".cand-card");
      out.cand_card = {
        card_base: s(card),
        name: s(q(".cand-name", card)),
        skills: q(".cand-skills", card) ? s(q(".cand-skills", card)) : null,
        rationale: s(q(".rationale", card)),
        gaps: q(".gaps", card) ? s(q(".gaps", card)) : null,
        gaps_title: q(".gaps__title", card) ? s(q(".gaps__title", card)) : null,
        note: q(".candidate-note", card) ? s(q(".candidate-note", card)) : null,
      };
      // По всем карточкам блока: есть ли заметка / список «Чего не хватает»
      const cards = qa(".cand-card");
      const withNote = cards.find((c) => c.querySelector(".candidate-note"));
      const withGaps = cards.find((c) => c.querySelector(".gaps__title"));
      out.cand_card_note_any = withNote ? s(q(".candidate-note", withNote)) : null;
      out.cand_card_gaps_title_any = withGaps ? { ...s(q(".gaps__title", withGaps)), item: q(".gaps ul li", withGaps) ? s(q(".gaps ul li", withGaps)) : null } : null;

      // Подсказки блока и второстепенные строки вне карточки
      const block = q(".candidates-block");
      out.block_outside = {
        block_base: s(block),
        calc_hint: q(".candidates-block__calc") ? s(q(".candidates-block__calc")) : null,
        pager: q(".pager") ? s(q(".pager")) : null,
        pager_link: q(".pager--page") ? s(q(".pager--page")) : null,
        head_children: qa(".candidates-block__head *").map((el) => ({
          cls: typeof el.className === "string" && el.className ? el.className.split(" ")[0] : el.tagName.toLowerCase(),
          fs: getComputedStyle(el).fontSize,
          lh: parseFloat(getComputedStyle(el).lineHeight).toFixed(2),
        })),
      };

      // Font-size 14px
      out.fs14 = {
        td: s(q("td", firstRow)),
        client_link: q(".client-link") ? s(q(".client-link")) : null,
        chip: q("nav.filter .filter__item") ? s(q("nav.filter .filter__item")) : null,
        qbtn: qa(".nfilters .qbtn")[0] ? s(qa(".nfilters .qbtn")[0]) : null,
        reset_dates: (() => { const b = qa(".nfilters .qbtn").find((b) => b.textContent.includes("Сбросить даты")); return b ? s(b) : null; })(),
        btn_assign: s(q(".btn-assign")),
        btn_resume: s(q(".cand-card .act")),
        cand_count: s(q("button.cand-count")),
        search: s(q(".nsearch input")),
        date_input: s(q(".nfilters input[type=date]")),
        sync_stamp: q(".sync__stamp") ? s(q(".sync__stamp")) : null,
      };

      // Font-size 13px
      out.fs13 = {
        rationale: s(q(".cand-card .rationale")),
        gaps: q(".cand-card .gaps") ? s(q(".cand-card .gaps")) : null,
        note: q(".cand-card .candidate-note") ? s(q(".cand-card .candidate-note")) : null,
        calc: q(".candidates-block__calc") ? s(q(".candidates-block__calc")) : null,
        block: s(q(".candidates-block")),
        pager: q(".pager") ? s(q(".pager")) : null,
      };

      // Кнопки меню (сами пункты измерим после открытия)
      out.status_btn = s(q("table.needs tbody tr .status-btn"));
      out.kebab_btn = q("table.needs tbody tr .kebab") ? s(q("table.needs tbody tr .kebab")) : null;

      // Выравнивание «Назначить»/«Резюме»
      const c2 = [...document.querySelectorAll(".cand-card")].find((c) => c.querySelector(".btn-assign"));
      if (c2) {
        const actions = q(".card__actions", c2);
        const assign = q(".btn-assign", c2);
        const resume = q("button.act", c2);
        const acs = getComputedStyle(actions);
        const a = assign.getBoundingClientRect();
        const r = resume.getBoundingClientRect();
        out.align = {
          flexDirection: acs.flexDirection, alignItems: acs.alignItems, justifyContent: acs.justifyContent,
          assignLeft: +a.left.toFixed(3), resumeLeft: +r.left.toFixed(3), actionsLeft: +actions.getBoundingClientRect().left.toFixed(3),
          aligned: a.left === r.left && r.left === actions.getBoundingClientRect().left,
        };
      }

      // Календарь: одна иконка слева; showPicker без исключений
      const pickBtn = q(".datebox .datebox__pick");
      const dateInput = q(".nfilters input[type=date]");
      const csi = getComputedStyle(dateInput, "::-webkit-calendar-picker-indicator");
      let pickerResult = "n/a";
      try { dateInput.showPicker(); pickerResult = "ok"; } catch (e) { pickerResult = String(e).slice(0, 80); }
      out.calendar = {
        pickButtonsCount: qa(".datebox .datebox__pick").length,
        pickButtonAria: pickBtn?.getAttribute("aria-label"),
        nativeIndicatorDisplay: csi.display,
        showPickerCall: pickerResult,
      };
      return out;
    });

    // Календарь: клик по иконке слева (реальный клик Playwright) + скрин
    await page.locator(".datebox .datebox__pick").first().click();
    await page.waitForTimeout(400);
    R.calendar_focused_after_click = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName);
    await page.screenshot({ path: `${OUT}/calendar_click_${theme}_1280.png` });
    await page.locator(".nfilters").screenshot({ path: `${OUT}/nfilters_${theme}_1280.png` });

    // ===== Меню статусов: открыть, замерить, закрыть =====
    await page.locator("table.needs tbody tr .status-btn").first().click();
    await page.waitForTimeout(500);
    R.status_menu = await page.evaluate(() => {
      const smi = document.querySelector(".status-menu .menu__item");
      return {
        open: !!document.querySelector(".status-menu"),
        item: smi ? { fs: getComputedStyle(smi).fontSize } : null,
      };
    });
    await page.screenshot({ path: `${OUT}/status_menu_${theme}_1280.png` });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    // ===== Меню кебаба: открыть, замерить =====
    await page.locator("table.needs tbody tr .kebab").first().click().catch(() => {});
    await page.waitForTimeout(500);
    R.kebab_menu = await page.evaluate(() => {
      const kmi = [...document.querySelectorAll(".menu .menu__item")].find((m) => !m.closest(".status-menu"));
      return {
        open: !!kmi,
        item: kmi ? { fs: getComputedStyle(kmi).fontSize } : null,
      };
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // ===== Резюме =====
    await page.goto(BASE + "/resumes");
    await page.locator(".resume-filters").waitFor();
    await page.locator("table.needs.resumes tbody tr").first().waitFor();
    await page.waitForTimeout(400);

    R.resumes = await page.evaluate(() => {
      const s = (el) => {
        const c = getComputedStyle(el);
        return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2) };
      };
      const q = (sel, root = document) => root.querySelector(sel);
      const qa = (sel, root = document) => [...root.querySelectorAll(sel)];
      const out = {};
      const tr0 = q("table.needs.resumes tbody tr");
      const tds0 = qa("td", tr0);
      out.td_cells = tds0.map((td, i) => ({ col: i, ...s(td) }));
      // строка с ролями (у некоторых сотрудников ролей нет)
      const trWithRoles = qa("table.needs.resumes tbody tr").find((r) => r.querySelector(".emp-roles"));
      const tr = trWithRoles || tr0;
      const tds = qa("td", tr);
      const td0 = tds[0];
      const nameEl = q("a", td0) || td0;
      out.emp = {
        name: s(nameEl),
        roles: q(".emp-roles", td0) ? { ...s(q(".emp-roles", td0)), display: getComputedStyle(q(".emp-roles", td0)).display } : null,
        chip: q(".emp__chip span", td0) ? s(q(".emp__chip span", td0)) : null,
        rolesFound: !!q(".emp-roles", td0),
      };
      const y = (el) => +el.getBoundingClientRect().top.toFixed(1);
      out.emp_rows_y = {
        name_y: y(nameEl),
        roles_y: q(".emp-roles", td0) ? y(q(".emp-roles", td0)) : null,
        chip_y: q(".emp__chip span", td0) ? y(q(".emp__chip span", td0)) : null,
        separate: q(".emp-roles", td0) && q(".emp__chip span", td0) ? (y(nameEl) !== y(q(".emp-roles", td0)) && y(q(".emp-roles", td0)) !== y(q(".emp__chip span", td0)) && y(nameEl) !== y(q(".emp__chip span", td0))) : false,
      };
      out.skills_cell = tds[2] ? s(tds[2].firstElementChild || tds[2]) : null;
      out.note_cell = tds[3] ? s(tds[3].firstElementChild || tds[3]) : null;

      const file = q(".file", tr) || q(".file");
      out.cv_card = file ? {
        name: q(".file__name", file) ? s(q(".file__name", file)) : null,
        kind: q(".file__kind", file) ? s(q(".file__kind", file)) : null,
        meta: q(".file__meta", file) ? s(q(".file__meta", file)) : null,
        actions: qa("a, .link", q(".file__actions", file) || file).slice(0, 3).map(s),
      } : null;
      out.add_cv = q(".btn-addcv") ? s(q(".btn-addcv")) : null;
      out.files_add = q(".files-add") ? s(q(".files-add")) : null;
      out.archive = q(".archive-link") ? s(q(".archive-link")) : null;

      const rf = q(".resume-filters");
      const gaWrap = q(".resume-filters.ga") || rf;
      out.filters = {
        input: q("input", rf) ? s(q("input", rf)) : null,
        select: q("select", rf) ? s(q("select", rf)) : null,
        button: q("button", rf) ? s(q("button", rf)) : null,
        label: q(".field > label", gaWrap) ? s(q(".field > label", gaWrap)) : null,
      };
      out.semantic = {
        hint: q(".hint") ? s(q(".hint")) : null,
        counter: q(".counter") ? s(q(".counter")) : null,
        muted: q(".semantic .muted") ? s(q(".semantic .muted")) : null,
      };
      return out;
    });
  } catch (e) {
    R.error = String(e).slice(0, 400);
  } finally {
    await ctx.close();
  }
  results.push(R);
}

await browser.close();
writeFileSync(`${OUT}/computed_addendum.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
