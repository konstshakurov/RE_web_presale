import { readFileSync, writeFileSync } from "node:fs";
const m = readFileSync("qa/preqa8891_diff.md", "utf8");
let rect = 0, css = 0;
const cssItems = [];
let curKey = null, curTag = null;
for (const raw of m.split("\n")) {
  if (raw.startsWith("### ")) { curTag = raw.slice(4).trim(); curKey = null; continue; }
  const keyM = raw.match(/^- \*\*(\w+)/);
  if (keyM) { curKey = keyM[1]; continue; }
  const t = raw.trim();
  if (!t.startsWith("- `")) continue;
  if (/высота,px|ширина,px/.test(t)) { rect++; continue; }
  css++;
  const prop = (t.match(/^- `([\w-]+)`/) || [])[1] || "?";
  cssItems.push({ tag: curTag, key: curKey, prop, line: t });
}
console.log("rect", rect, "css", css);
const byKey = {};
for (const c of cssItems) {
  (byKey[c.key] ??= { count: 0, examples: [] });
  byKey[c.key].count++;
  if (byKey[c.key].examples.length < 3) byKey[c.key].examples.push(`${c.tag}: ${c.line}`);
}
console.log("--- CSS-расхождения по ключам ---");
for (const k of Object.keys(byKey)) {
  console.log(k, "x" + byKey[k].count);
  for (const e of byKey[k].examples) console.log("   ", e);
}
writeFileSync("qa/preqa8891_triage.json", JSON.stringify({ rect, cssItems }, null, 1));
