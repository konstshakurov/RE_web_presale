// Pre.Dev-89 (высота панели фильтров «Сотрудники»): эталон KON-169 variant_a.html vs основной стенд :8080.
// Замер .panel и его детей: filters, label, input, dd, switchrow, hint (подсказка РО), счётчик.
import { readFileSync } from "node:fs";
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PROTO = "file:///C:/Dev/GitHub/konstshakurov/RE_web_presale/design/KON-169/variant_a.html";
const BASE = "http://127.0.0.1:18080";
const env = Object.fromEntries(readFileSync("qa/stand/.qa.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const admin = "qa-admin";
const bindPw = (env.QA_ADMIN_PW || env.QA_STAND_PW || "").trim() || "S5O2BexUQ5o4ENWU";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });

const grab = () => page.evaluate(() => {
  const q = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { h: +r.height.toFixed(1), w: +r.width.toFixed(1) }; };
  return {
    panel: q(".panel"),
    filters: q(".panel .filters"),
    label: q(".panel .field .flabel, .panel .field label"),
    search_input: q(".panel .field input[type=search]"),
    ro_dd: q(".panel .field .dd-btn"),
    switch: q(".panel .switch, .panel .switchrow"),
    hint: q(".panel .rohint, .panel .hint, .panel .field--hint, .panel p.muted, .panel .hint-label"),
    counter: q(".panel .fsum, .panel .count-line"),
  };
});

await page.goto(PROTO, { waitUntil: "networkidle" });
await page.waitForTimeout(400);
const proto = await grab();

await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill(admin);
await page.getByLabel("Пароль").fill(bindPw);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 });
await page.goto(BASE + "/employees");
await page.locator(".panel .filters, .panel").first().waitFor({ timeout: 30000 });
await page.waitForTimeout(600);
const stand = await grab();

for (const k of Object.keys(proto)) {
  const a = proto[k], b = stand[k];
  const fmt = (x) => x ? `h=${x.h} w=${x.w}` : "—";
  console.log(`${k.padEnd(13)} эталон: ${fmt(a).padEnd(22)} стенд: ${fmt(b)}`);
}
await browser.close();
