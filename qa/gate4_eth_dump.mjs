// Гейт 4: эталонная сторона — computed-дампы эталонов KON-166/167/168/169 на ширине окна прода (912).
// Продовая сторона снимается через контролируемую вкладку владельца (tools.browser.evaluate), скрипт prod side — gate4_prod_dump.mjs.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const W = 912, H = 670;
import { writeFileSync } from "node:fs";
const b = await chromium.launch({ executablePath: EXE });
const out = {};
const grab = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const m = (sel) => { const e = q(sel); if (!e) return null; const b = e.getBoundingClientRect(); const c = getComputedStyle(e); return { h: +b.height.toFixed(1), w: +b.width.toFixed(1), css: { fontSize: c.fontSize, fontWeight: c.fontWeight, lineHeight: c.lineHeight, padding: c.padding, backgroundColor: c.backgroundColor, color: c.color, borderRadius: c.borderRadius, gap: c.gap, justifyContent: c.justifyContent, boxShadow: c.boxShadow } }; };
  return {
    topbar: m(".topbar"), nav_link: m(".topbar__nav a:not(.active)"), nav_active: m(".topbar__nav a.active"),
    page_head: m(".page-head"), h1: m(".page-head h1, h1"),
    content: m(".content, main"),
    chips_row: m(".chips, .status-chips, .needs__chips"),
    chip: m(".chips button, .status-chips button, .filter__item"),
    panel: m(".panel, .nfilters, .resume-panel"),
    filters: m(".filters, .nfilters, .resume-filters"),
    label: m(".panel .field label, .panel .field .flabel, .nfilters .flabel, .resume-filters .flabel"),
    search_input: m(".panel .field input[type=search], .nfilters input[type=search], .resume-filters input[type=search]"),
    ro_dd: m(".panel .field .dd-btn, .resume-filters .field--ro .dd-btn, .panel .fld .dd-btn"),
    ro_dd_chev: m(".panel .field .dd-btn .chev svg, .resume-filters .field--ro .dd-btn .chev svg"),
    switch: m(".switchbox, .switchrow"),
    count_line: m(".count-line, .fsum"),
    fdates: m(".f-dates"),
    qbtn: m(".qbtn"),
    th: m("table.needs thead th"),
    status: m("table.needs .status"),
    td: m("table.needs tbody td"),
    pager: m(".pager"),
    pager_dd: m(".pager .dd-btn"),
    act: m(".card__actions .act, .needs .cand-card button.act"),
    card: m(".card"),
    card_title: m(".card__title"),
    sem_row: m(".sa__row, .semantic .sa__row"),
    btn_find: m(".semantic .sa__row button.primary, .semantic button.primary"),
    tabs: m(".tabs__item"),
    gcard: m(".group-card"),
    gcard_h3: m(".group-card h3, .llm-settings .group-card > h3"),
    llm_table: m(".llm-settings table.needs"),
    tlink: m(".prov-acts button.link"),
    dd_list: m(".dd-list"),
    dd_opt: m(".dd-opt"),
    modal: m(".modal"),
    modal_btn: m(".modal button.primary, .modal__foot button.primary"),
    bench_file: m(".bench-dlg input[type=file], input[type=file]"),
  };
});
for (const [name, file] of [["needs", "KON-166"], ["resumes", "KON-167"], ["settings", "KON-168"], ["employees", "KON-169"]]) {
  for (const theme of ["light", "dark"]) {
    const page = await b.newPage({ viewport: { width: W, height: H }, colorScheme: theme });
    await page.goto(`file:///C:/Dev/GitHub/konstshakurov/RE_web_presale/design/${file}/variant_a.html?w=${W}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    out[`${name}_${theme}`] = await grab(page);
    await page.close();
  }
}
writeFileSync("qa/gate4_eth_dump.json", JSON.stringify(out, null, 1));
await b.close();
