// Pre.Dev-87: эталонные замеры зазоров (KON-168 LLM, KON-167 panel) для точных правок
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(pathToFileURL(resolve("design/KON-168/variant_a.html")).href + "?w=1280&theme=light", { waitUntil: "load" });
await page.waitForTimeout(400);
await page.locator('.tab[data-tab="llm"]').click();
await page.waitForTimeout(200);
const k168 = await page.evaluate(() => {
  const panel = document.querySelector('[data-panel="llm"] .panel:not([hidden])');
  const tw = document.querySelector('[data-panel="llm"] .tablewrap');
  const note = document.querySelector('[data-panel="llm"] .panel:not([hidden]) .note');
  const h3 = document.querySelector('[data-panel="llm"] .panel:not([hidden]) > h3');
  const grid = document.querySelector('[data-panel="llm"] .grid2');
  const panels = [...document.querySelectorAll('[data-panel="llm"] .panel:not([hidden])')];
  const pn = panels[0].getBoundingClientRect(), pt = tw.getBoundingClientRect(), nb = note.getBoundingClientRect(), hb = h3.getBoundingClientRect(), gb = grid.getBoundingClientRect(), p1 = panels[0].getBoundingClientRect(), p2 = panels[1]?.getBoundingClientRect();
  const c = getComputedStyle(tw);
  const ch3 = h3 ? getComputedStyle(h3) : null;
  const cn = note ? getComputedStyle(note) : null;
  const cg = grid ? getComputedStyle(grid) : null;
  const cp2 = panels[1] ? getComputedStyle(panels[1]) : null;
  return {
    noteBottom_to_tableTop: +(pt.top - nb.bottom).toFixed(1),
    panelBottom_to_tableTop: +(pt.top - pn.bottom).toFixed(1),
    tablewrapMarginTop: c.marginTop,
    h3margin: ch3 ? ch3.margin : null, h3fs: ch3 ? ch3.fontSize : null,
    noteMargin: cn ? cn.margin : null,
    grid2MarginTop: cg ? cg.marginTop : null,
    panel1MarginBottom: getComputedStyle(panels[0]).marginBottom,
    panel2MarginTop: cp2 ? cp2.marginTop : null,
    panel2Top_minus_panel1Bottom: p2 ? +(p2.top - p1.bottom).toFixed(1) : null,
    panelPadding: getComputedStyle(panels[0]).padding,
  };
});
console.log("KON-168 llm:", JSON.stringify(k168, null, 1));
await page.goto(pathToFileURL(resolve("design/KON-167/variant_a.html")).href + "?w=1280&theme=light", { waitUntil: "load" });
await page.waitForTimeout(400);
const k167 = await page.evaluate(() => {
  const panel = document.querySelector(".panel");
  const row = document.querySelector(".semantic-row");
  const rows = document.querySelectorAll(".semantic-row");
  const p = panel.getBoundingClientRect();
  const pc = getComputedStyle(panel);
  // зазор между последним полем фильтров и semantic-row
  const fields = [...panel.querySelectorAll(".field")];
  let maxBottom = 0;
  for (const f of fields) { const b = f.getBoundingClientRect().bottom; if (b > maxBottom) maxBottom = b; }
  const r0 = rows[0]?.getBoundingClientRect();
  return {
    panelPadding: pc.padding, panelMarginBottom: pc.marginBottom, panelShadow: pc.boxShadow, panelBorder: pc.border,
    fieldBottom_to_semRowTop: r0 ? +(r0.top - maxBottom).toFixed(1) : null,
    semRowMarginTop: rows[0] ? getComputedStyle(rows[0]).marginTop : null,
  };
});
console.log("KON-167 panel:", JSON.stringify(k167, null, 1));
await browser.close();
