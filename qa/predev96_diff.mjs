// Pre.Dev-96: машинный автодифф — по-элементное сравнение computed_eth.json ↔ computed_stand.json
// (qa/shots_predev96/, дампы qa/predev96_run.mjs). Сравниваются computed-свойства спеки каждого
// состояния (menu/picker/picker_empty/progress/result/common/error) в темах light/dark, ширина 1280.
// Прямоугольники сравниваются кроме data-зависимых ключей (SKIP_RECT: высоты зависят от данных стенда).
// Итог — qa/Pre.Dev-96_autodiff.md. Запуск из корня: node qa/predev96_diff.mjs
import { readFileSync, writeFileSync } from "node:fs";

const eth = JSON.parse(readFileSync("qa/shots_predev96/computed_eth.json", "utf8"));
const stand = JSON.parse(readFileSync("qa/shots_predev96/computed_stand.json", "utf8"));
const checks = readFileSync("qa/shots_predev96/checks.md", "utf8").split("\n").filter((l) => l.trim());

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

// Высоты/ширины этих элементов зависят от ДАННЫХ (тексты стенда иные, чем в демо эталона):
// rect не сравнивается, стилевые свойства сравниваются как обычно.
// SKIP_RECT_H - только высота (ширина/габариты контейнера фиксированы эталоном).
const SKIP_RECT = new Set([
  "card", "pick_row", "pick_row_first", "pick_row_off", "pick_row_off_name",
  "pick_name", "pick_role", "pick_status", "pick_ro", "pick_empty",
  "pick_tools", "chip_nav", "modal_h2", "modal_meta", "gaps_li", "menu", "kebab",
]);
const SKIP_RECT_H = new Set([
  "modal", "modal_head", "modal_body", "pick_list", "runstatus", "runstatus_busy",
  "runstatus_err", "runstatus_muted", "pager", "gaps", "stamp", "block_head",
  "cand_prev", "cand_skills",
]);

const lines = [];
let diffsTotal = 0, missingTotal = 0;
const themes = ["light", "dark"];
const states = ["menu", "picker", "picker_empty", "progress", "result", "common", "error"];

lines.push("## Машинный автодифф «эталон variant_a.html (Pre.UX-26) ↔ реализация QA-стенд :18080»");
lines.push("");
lines.push("- Реализация: ветка pre-dev-96; сборка стенда: бандл `index-DcBLkVtE.js` / `index-CN1iC6Gv.css` — HEAD 1ac2717 + незакоммиченный styles.css (фиксы автодиффа от 21.12); web+api контейнеры пересобраны 28.12.2026.");
lines.push("- Сверка: computed-стили по спеке каждого состояния, темы light/dark, ширина 1280. Допуск чисел <0.51px.");
lines.push("- Прямоугольники data-зависимых элементов не сравниваются (тексты стенда иные): полностью - " + [...SKIP_RECT].join(", ") + "; только высота - " + [...SKIP_RECT_H].join(", ") + ".");
lines.push("");

for (const theme of themes) {
  lines.push(`## Тема ${theme}`);
  for (const st of states) {
    const eTag = `${st}_${theme}`, sTag = `${st}_${theme}`;
    const e = eth[eTag], s = stand[sTag];
    lines.push(`### ${st} (eth_${st}_${theme}_1280.png | stand_${st}_${theme}_1280.png)`);
    if (!e || !s) { lines.push("- дамп отсутствует"); missingTotal++; continue; }
    const group = [];
    for (const key of Object.keys(e)) {
      const ev = e[key], sv = s[key];
      if (!ev.found && !sv.found) continue;
      if (!ev.found) { group.push(`- **${key}** — нет на СТЕНДЕ (eth sel: ${ev.sel})`); missingTotal++; continue; }
      if (!sv.found) { group.push(`- **${key}** — не найден/невидим на стенде (eth sel: ${ev.sel})`); missingTotal++; continue; }
      const diffs = [];
      for (const prop of Object.keys(ev.css)) {
        const a = ev.css[prop], b = sv.css[prop];
        if (a === undefined || b === undefined || a === "" || b === "") continue;
        if (!same(a, b)) diffs.push([prop, a, b]);
      }
      if (ev.rect && sv.rect && !SKIP_RECT.has(key)) {
        if (!SKIP_RECT_H.has(key) && Math.abs(ev.rect.h - sv.rect.h) > 1.5) diffs.push(["высота,px", ev.rect.h, sv.rect.h]);
        if (Math.abs(ev.rect.w - sv.rect.w) > 1.5) diffs.push(["ширина,px", ev.rect.w, sv.rect.w]);
      }
      if (diffs.length) {
        diffsTotal += diffs.length;
        group.push(`- **${key}** (eth: \`${ev.sel}\` · stand: \`${sv.sel}\`)`);
        for (const [prop, a, b] of diffs) group.push(`  - \`${prop}\`: эталон = \`${a}\`, стенд = \`${b}\``);
      }
    }
    if (group.length === 0) lines.push("- расхождений нет");
    else group.forEach((l) => lines.push(l));
    lines.push("");
  }
  lines.push("");
}

lines.push("## Поведенческие проверки стенда (checks.md, критерии приёмки decision.md)");
checks.forEach((c) => lines.push("- " + c.trim()));

writeFileSync("qa/Pre.Dev-96_autodiff.md", lines.join("\n") + "\n");
console.log(`diffs: ${diffsTotal}, missing: ${missingTotal}`);
console.log("written qa/Pre.Dev-96_autodiff.md");
