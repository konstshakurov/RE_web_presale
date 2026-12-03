// Compare19: по-элементное сравнение computed_proto.json ↔ computed_stand.json.
// Сравниваются ТОЛЬКО свойства из спеки compare19_spec.mjs для каждого элемента.
// Не коммитится. Запуск из корня: node qa/compare19_diff.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { NEEDS_PROTO, NEEDS_STAND, RESUMES_PROTO, RESUMES_STAND, SETTINGS_PROTO, SETTINGS_STAND } from "./compare19_spec.mjs";

const proto = JSON.parse(readFileSync("qa/shots_compare19/computed_proto.json", "utf8"));
const stand = JSON.parse(readFileSync("qa/shots_compare19/computed_stand.json", "utf8"));

// карта: экран → ключ → список свойств (proto/stand спеки объединяются)
const SPECMAP = {};
for (const [screen, sp] of [["needs", [NEEDS_PROTO, NEEDS_STAND]], ["resumes", [RESUMES_PROTO, RESUMES_STAND]], ["settings", [SETTINGS_PROTO, SETTINGS_STAND]]]) {
  SPECMAP[screen] = {};
  for (const arr of sp) for (const item of arr) {
    SPECMAP[screen][item.key] = [...new Set([...(SPECMAP[screen][item.key] || []), ...(item.props || [])])];
  }
}
const screenOf = (dumpKey) => (dumpKey.startsWith("needs") ? "needs" : dumpKey.startsWith("resumes") ? "resumes" : "settings");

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
// сливаем отдельные дампы стенда (модалка/меню) в базовые группы
for (const sKey of Object.keys(stand)) {
  const m = sKey.match(/^(needs|resumes)_modal_(.+)$/) || sKey.match(/^(needs|resumes)_menu_(.+)$/);
  if (m) Object.assign(stand[`${m[1]}_${m[2]}`], stand[sKey]);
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
    if (pv.rect && sv.rect && pv.sel !== sv.sel) {
      if (Math.abs(pv.rect.h - sv.rect.h) > 1.5) diffs.push(["высота,px", pv.rect.h, sv.rect.h]);
      if (/^(btn_icon|badge_admin|kebab|sw$|pct|search_clr|rules_x|schip_x|date_pick|logout|brand_head|brand_word|btn_sm_icon|cands_btn)/.test(key) && Math.abs(pv.rect.w - sv.rect.w) > 1.5)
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
  "# Compare19: machine-diff computed proto ↔ stand",
  "",
  `Всего расхождений свойств: **${diffCount}**`,
  "",
  ...lines,
  "## Отсутствующие / невидимые элементы",
  missing.length ? missing.map((m) => `- ${m}`).join("\n") : "(нет)",
].join("\n\n");

writeFileSync("qa/shots_compare19/diff_auto.md", report);
console.log("TOTAL DIFFS:", diffCount, "MISSING:", missing.length);
