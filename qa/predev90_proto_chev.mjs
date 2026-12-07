// Pre.Dev-90: эталонные chevron-геометрии dd-btn (KON-166/167/168, закрытые и открытые dd)
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
for (const kon of ["KON-166", "KON-167", "KON-168"]) {
  await page.goto(pathToFileURL(resolve("design", kon, "variant_a.html")).href + "?w=1280&theme=light", { waitUntil: "load" });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    return [...document.querySelectorAll(".dd")].slice(0, 6).map((d) => {
      const btn = d.querySelector(".dd-btn");
      if (!btn) return null;
      const b = btn.getBoundingClientRect();
      const chev = btn.querySelector(".chev");
      const svg = btn.querySelector("svg");
      const c = getComputedStyle(btn);
      const chR = chev?.getBoundingClientRect();
      const svR = svg?.getBoundingClientRect();
      return {
        label: (btn.querySelector(".dd-val")?.textContent || "").trim().slice(0, 18),
        btnW: +b.width.toFixed(1), btnH: +b.height.toFixed(1),
        padding: c.padding, justify: c.justifyContent, gap: c.gap,
        chev: chR ? { w: +chR.width.toFixed(1), h: +chR.height.toFixed(1), rightGap: +(b.right - chR.right).toFixed(1) } : null,
        svg: svR ? { w: +svR.width.toFixed(1), h: +svR.height.toFixed(1), rightGap: +(b.right - svR.right).toFixed(1) } : null,
        chevCount: btn.querySelectorAll(".chev").length, svgCount: btn.querySelectorAll("svg").length,
      };
    }).filter(Boolean);
  });
  console.log(kon, JSON.stringify(r, null, 1));
}
await browser.close();
