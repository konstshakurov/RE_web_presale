// Pre.QA-19: computed-стили модалки эталона vs стенда (диагностика автодиффа).
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ETALON = pathToFileURL("C:/Users/user/AppData/Local/Temp/opencode/qa19/variant_a.html").href;
const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"));
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });

const props = ["fontSize", "lineHeight", "padding", "marginTop", "fontFamily", "fontWeight", "width", "height", "gap", "marginBottom"];

async function etalon() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(`${ETALON}?st=modal&theme=dark&w=1280`);
  await p.waitForTimeout(300);
  const out = await p.evaluate((keys) => {
    const modal = document.querySelector(".modal");
    const text = modal.querySelector("p.m-text");
    const check = modal.querySelector(".check");
    const list = modal.querySelector(".m-list");
    const cs = (el) => { const s = getComputedStyle(el); const r = {}; keys.forEach((k) => (r[k] = s[k])); return r; };
    return { modal: cs(modal), text: cs(text), check: cs(check), list: cs(list) };
  }, props);
  await ctx.close();
  return out;
}

async function stand() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
  await p.goto(`${BASE}/settings`);
  await p.click('[role="tab"]:has-text("Бэкап")');
  await p.click('button:has-text("Экспорт архива")');
  const dlg = p.locator('[role="dialog"][aria-label="Экспорт архива"]');
  await dlg.waitFor();
  const out = await p.evaluate((keys) => {
    const modal = document.querySelector(".modal--adduser");
    const text = modal.querySelector("p.modal__text");
    const check = modal.querySelector(".check");
    const list = modal.querySelector(".export-sections");
    const cs = (el) => { const s = getComputedStyle(el); const r = {}; keys.forEach((k) => (r[k] = s[k])); return r; };
    return { modal: cs(modal), text: cs(text), check: cs(check), list: cs(list) };
  }, props);
  await ctx.close();
  return out;
}

const e = await etalon();
const s = await stand();
for (const k of ["modal", "text", "check", "list"]) {
  console.log(`--- ${k}`);
  for (const pr of props) {
    if (JSON.stringify(e[k][pr]) !== JSON.stringify(s[k][pr])) {
      console.log(`  ${pr}: etalon=${e[k][pr]} | stand=${s[k][pr]}`);
    }
  }
}
await browser.close();
