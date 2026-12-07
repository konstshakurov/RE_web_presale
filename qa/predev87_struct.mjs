// Pre.Dev-87: структура llm-вкладки эталона — rect'ы по порядку
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(pathToFileURL(resolve("design/KON-168/variant_a.html")).href + "?w=1280&theme=light", { waitUntil: "load" });
await page.waitForTimeout(400);
const r = await page.evaluate(() => {
  const sec = document.querySelector('[data-panel="llm"]');
  const out = [];
  for (const el of sec.querySelectorAll(":scope > *")) {
    const b = el.getBoundingClientRect();
    out.push({ cls: el.className, tag: el.tagName, top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1) });
    if (el.classList.contains("panel")) {
      for (const ch of el.querySelectorAll(":scope > *")) {
        const cb = ch.getBoundingClientRect();
        out.push({ cls: "  ." + ch.className, tag: ch.tagName, top: +cb.top.toFixed(1), bottom: +cb.bottom.toFixed(1) });
      }
    }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
