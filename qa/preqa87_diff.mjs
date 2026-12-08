// Pre.QA-72: по-элементное сравнение computed_proto.json ↔ computed_stand.json
// (qa/shots_qa_predev72/). Сравниваются ТОЛЬКО свойства из спеки preqa72_spec.mjs для каждого
// элемента + rect-высоты/ширины контролей. Итог — qa/preqa72_diff.md. Не коммитится до приёмки.
// Запуск из корня: node qa/preqa72_diff.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { NEEDS_PROTO, NEEDS_STAND, RESUMES_PROTO, RESUMES_STAND, SETTINGS_PROTO, SETTINGS_STAND, EMPLOYEES_PROTO, EMPLOYEES_STAND, CAL_KEYS } from "./preqa72_spec.mjs";

const proto = JSON.parse(readFileSync("qa/shots_qa_predev87/computed_proto.json", "utf8"));
const stand = JSON.parse(readFileSync("qa/shots_qa_predev87/computed_stand.json", "utf8"));

// карта: экран → ключ → список свойств (proto/stand спеки объединяются)
const SPECMAP = {};
for (const [screen, sp] of [["needs", [NEEDS_PROTO, NEEDS_STAND, CAL_KEYS]], ["resumes", [RESUMES_PROTO, RESUMES_STAND]], ["settings", [SETTINGS_PROTO, SETTINGS_STAND]], ["employees", [EMPLOYEES_PROTO, EMPLOYEES_STAND]]]) {
  SPECMAP[screen] = {};
  for (const arr of sp) for (const item of arr) {
    SPECMAP[screen][item.key] = [...new Set([...(SPECMAP[screen][item.key] || []), ...(item.props || [])])];
  }
}
const screenOf = (dumpKey) => (dumpKey.startsWith("needs") ? "needs" : dumpKey.startsWith("resumes") ? "resumes" : dumpKey.startsWith("employees") ? "employees" : "settings");

const numLike = (v) => typeof v === "string" && /^-?\d/.test(v) && /px$/.test(v);
const px = (v) => parseFloat(v);
const same = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (numLike(a) && numLike(b)) return Math.abs(px(a) - px(b)) < 0.51;
  if (/\d/.test(a) && /\d/.test(b) && a.split(" ").length === b.split(" ").length && a.split(" ").every((s) => /px$/.test(s))) {
    return a.split(" ").every((s, i) => Math.abs(px(s) - px(b.split(" ")[i])) < 0.51);
  }
  return a === b;
};

const lines = [], missing = [];
let diffCount = 0;
// Ключи, чьи rect-габариты зависят от ДАННЫХ (число строк/карточек, длина текстов) или
// от сознательно иной компоновки стенда при эквивалентном виде: rect не сравниваем,
// стилевые свойства сравниваются как обычно.
const SKIP_RECT = new Set([
  "td", "tablewrap", "cands", "cand_card", "panel", "sem_row", "chips", "toolbar",
  "grid2", "status", "pager_label", "cv_card", "note", "emp_status", "cv_links",
  "topbar", "main", "page", "filters_gap", "datebox", "date_input",
  "main_pad", "llm_table", // Pre.Dev-87: rect зависит от данных страниц (высоты списков/таблиц)
]);
// сливаем отдельные дампы стенда (модалка/меню) в базовые группы тега
for (const sKey of Object.keys(stand)) {
  const m = sKey.match(/^(needs|resumes|settings)_(modal|menu)_(.+)$/);
  if (m) Object.assign(stand[`${m[1]}_${m[3]}`] ??= {}, stand[sKey]);
}
for (const pKey of Object.keys(proto)) {
  const sKey = pKey;
  if (!(sKey in stand)) { lines.push(`### ${pKey}\n- НЕТ ПАРНОГО ДАМПА СТЕНДА\n`); continue; }
  const p = proto[pKey], s = stand[sKey];
  const screen = screenOf(pKey);
  const group = [];
  for (const key of Object.keys(p)) {
    const pv = p[key], sv = s[key];
    if (!sv) continue;
    const propList = SPECMAP[screen][key] || Object.keys(pv.css);
    if (!pv.found && !sv.found) continue;
    if (!pv.found) { missing.push(`${pKey} :: ${key} — элемента нет на СТЕНДЕ (proto sel: ${pv.sel})`); continue; }
    if (!sv.found) { missing.push(`${pKey} :: ${key} — не найден/невидим на стенде (stand sel: ${sv.sel})`); continue; }
    const diffs = [];
    for (const prop of propList) {
      const norm = prop.replace(/([A-Z])/g, (m) => "-" + m.toLowerCase());
      const a = pv.css[prop], b = sv.css[prop];
      if (a === undefined || b === undefined || a === "" || b === "") continue;
      if (!same(a, b)) diffs.push([norm, a, b]);
    }
    if (pv.rect && sv.rect && pv.sel !== sv.sel && !SKIP_RECT.has(key)) {
      if (Math.abs(pv.rect.h - sv.rect.h) > 1.5) diffs.push(["высота,px", pv.rect.h, sv.rect.h]);
      if (/^(btn_icon|badge_admin|kebab|sw$|pct|search_clr|rules_x|schip_x|date_pick|logout|brand_head|brand_word|btn_sm_icon|cands_btn|dd_btn|pager_sel|cands_sel|ro_sel|matchsel|sem_sel|modal_sel|sel|ro_dd|sel_dd)/.test(key) && Math.abs(pv.rect.w - sv.rect.w) > 1.5)
        diffs.push(["ширина,px", pv.rect.w, sv.rect.w]);
    }
    if (diffs.length) {
      diffCount += diffs.length;
      group.push(`- **${key}** (proto: \`${pv.sel}\` · stand: \`${sv.sel}\`)`);
      for (const [prop, a, b] of diffs) group.push(`  - \`${prop}\`: прототип = \`${a}\`, стенд = \`${b}\``);
    }
  }
  if (group.length) lines.push(`### ${pKey}\n${group.join("\n")}\n`);
}

const report = [
  "# Pre.Dev-72: machine-diff computed proto ↔ stand (ветка pre-dev-72)",
  "",
  `Всего расхождений свойств: **${diffCount}**`,
  "",
  ...lines,
  "## Отсутствующие / невидимые элементы",
  missing.length ? missing.map((m) => `- ${m}`).join("\n") : "(нет)",
].join("\n\n");

writeFileSync("qa/preqa87_diff.md", report);
console.log("TOTAL DIFFS:", diffCount, "MISSING:", missing.length);
