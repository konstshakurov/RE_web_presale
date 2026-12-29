// Диагностика чекбоксов: computed label/input на стенде.
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"));
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const p = await ctx.newPage();
await p.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
await p.goto(`${BASE}/settings`);
await p.click('[role="tab"]:has-text("Бэкап")');
await p.click('button:has-text("Экспорт архива")');
await p.locator(".modal__text").waitFor();
const out = await p.evaluate(() => {
  const label = document.querySelector(".export-sections .check");
  const input = label.querySelector("input");
  const cs = (el) => {
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return { h: Math.round(b.height * 10) / 10, fontSize: s.fontSize, lineHeight: s.lineHeight,
             padding: s.padding, margin: s.margin, display: s.display, accent: s.accentColor,
             width: s.width, height: s.height, fontFamily: s.fontFamily };
  };
  return { label: cs(label), input: cs(input) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
