// Диагностика: строки текста модалки в эталоне vs стенде.
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ETALON = pathToFileURL("C:/Users/user/AppData/Local/Temp/opencode/qa19/variant_a.html").href;
const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"));
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });

async function measure(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    const range = document.createRange();
    range.selectNodeContents(el);
    const rect = range.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      text: el.textContent.slice(0, 40),
      textLen: el.textContent.length,
      lines: Math.round(rect.height / parseFloat(cs.lineHeight)),
      rectH: Math.round(rect.height * 10) / 10,
      rectW: Math.round(rect.width * 10) / 10,
      fontSize: cs.fontSize, lineHeight: cs.lineHeight, zoom: cs.zoom,
      dpr: window.devicePixelRatio, innerW: window.innerWidth,
      fontF: cs.fontFamily.slice(0, 60),
    };
  }, sel);
}

const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const ep = await ctx1.newPage();
await ep.goto(`${ETALON}?st=modal&theme=dark&w=1280`);
await ep.waitForTimeout(300);
console.log("ETALON:", JSON.stringify(await measure(ep, ".modal p.m-text"), null, 1));
await ctx1.close();

const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const sp = await ctx2.newPage();
await sp.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
await sp.goto(`${BASE}/settings`);
await sp.click('[role="tab"]:has-text("Бэкап")');
await sp.click('button:has-text("Экспорт архива")');
await sp.locator(".modal__text").waitFor();
console.log("STAND:", JSON.stringify(await measure(sp, ".modal--adduser p.modal__text"), null, 1));
await ctx2.close();
await browser.close();
