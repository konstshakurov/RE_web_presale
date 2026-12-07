// Pre.Dev-90: вход на :8080 под админом (значения из .env, не публикуются) и диагностика dd
import { readFileSync } from "node:fs";
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:8080";
const env = Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const admin = (env.ADMIN_LOGINS || "").split(",")[0].trim();
const bindDn = env.LDAP_BIND_DN || "";
const bindPw = env.LDAP_BIND_PASSWORD || "";
// LDAP_BIND_TEMPLATE вида uid={login},cn=users,... — админ логин подставляем
const loginDn = bindDn.replace("{login}", admin);
import { mkdirSync } from "node:fs";
mkdirSync("qa/shots_predev90", { recursive: true });
const OUT = "qa/shots_predev90";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill(admin);
await page.getByLabel("Пароль").fill(bindPw);
await page.getByRole("button", { name: "Войти" }).click();
try {
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 });
} catch {
  console.log("LOGIN FAILED on :8080 — пропускаю живую диагностику 8080");
  await browser.close();
  process.exit(0);
}
console.log("logged in as", admin, "via", loginDn);
for (const route of ["/employees", "/resumes", "/needs"]) {
  await page.goto(BASE + route);
  await page.waitForTimeout(900);
  const data = await page.evaluate(() => {
    const selects = [...document.querySelectorAll("select")].map((s) => ({ cls: s.className, visible: s.getBoundingClientRect().width > 0, appearance: getComputedStyle(s).appearance }));
    const dds = [...document.querySelectorAll(".dd")].slice(0, 8).map((d) => {
      const btn = d.querySelector(".dd-btn");
      if (!btn) return null;
      const b = btn.getBoundingClientRect();
      const chev = btn.querySelector(".chev");
      const chR = chev?.getBoundingClientRect();
      return {
        label: (btn.querySelector(".dd-val")?.textContent || "").trim().slice(0, 22),
        btnW: +b.width.toFixed(1), btnH: +b.height.toFixed(1),
        padding: getComputedStyle(btn).padding,
        chev: chR ? { w: +chR.width.toFixed(1), rightGap: +(b.right - chR.right).toFixed(1) } : null,
        chevCount: btn.querySelectorAll(".chev").length, svgCount: btn.querySelectorAll("svg").length,
      };
    }).filter(Boolean);
    return { url: location.pathname, nativeSelects: selects, ddCount: document.querySelectorAll(".dd").length, dds };
  });
  console.log(route, JSON.stringify(data, null, 1));
  const firstDd = page.locator(".dd").first();
  if ((await firstDd.count()) > 0) {
    try {
      const bb = await firstDd.boundingBox();
      if (bb) await page.screenshot({ path: `${OUT}/diag8080_${route.replace("/", "")}_dd1.png`, clip: { x: Math.max(0, bb.x - 20), y: Math.max(0, bb.y - 20), width: Math.min(620, bb.width + 60), height: Math.min(220, bb.height + 50) } });
    } catch {}
  }
}
await browser.close();
