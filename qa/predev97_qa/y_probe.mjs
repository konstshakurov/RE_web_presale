// Диагностика вертикали: bbox .tabs/.buttons/table на эталоне и стенде.
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ETALON = pathToFileURL("C:/Users/user/AppData/Local/Temp/opencode/qa19/variant_a.html").href;
const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"));
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });

async function boxes(page, selMap) {
  const out = {};
  for (const [name, sel] of Object.entries(selMap)) {
    const el = page.locator(sel).first();
    try { const b = await el.boundingBox(); out[name] = b && Math.round(b.y * 10) / 10; } catch { out[name] = null; }
  }
  return out;
}

const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const ep = await ctx1.newPage();
await ep.goto(`${ETALON}?st=normal&theme=dark&w=1280`);
await ep.waitForTimeout(300);
console.log("ETALON", await boxes(ep, { tabs: ".tabs", btn: '[data-panel="backup"] button.btn', table: ".tablewrap", note: '[data-panel="backup"] > *:last-child', panel: '[data-panel="backup"]', panelFirst: '[data-panel="backup"] > *:first-child' }));
await ctx1.close();

const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const sp = await ctx2.newPage();
await sp.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
await sp.goto(`${BASE}/settings`);
await sp.waitForSelector(".tabs");
await sp.click('[role="tab"]:has-text("Бэкап")');
await sp.waitForSelector('[aria-label="Лог бэкапов в OwnCloud"]');
console.log("STAND", await boxes(sp, { tabs: ".tabs", btn: 'button:has-text("Экспорт архива")', table: '[aria-label="Лог бэкапов в OwnCloud"]', note: '#panel-backup > div > *:last-child', panel: '#panel-backup', panelFirst: '#panel-backup > *:first-child' }));
await ctx2.close();
await browser.close();
