// Pre.Dev-90: диагностика шевронов dropdown — DOM/computed на стенде :18080
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = process.env.P90_BASE || "http://127.0.0.1:18080";
const OUT = "qa/shots_predev90";
import { mkdirSync } from "node:fs";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });

for (const route of ["/resumes", "/needs", "/settings", "/employees"]) {
  await page.goto(BASE + route);
  await page.waitForTimeout(900);
  const data = await page.evaluate(() => {
    const selects = [...document.querySelectorAll("select")].map((s) => ({
      cls: s.className, visible: s.getBoundingClientRect().width > 0,
      w: +s.getBoundingClientRect().width.toFixed(1),
      rect: (() => { const r = s.getBoundingClientRect(); return { t: +r.top.toFixed(0), l: +r.left.toFixed(0) }; })(),
      computedAppearance: getComputedStyle(s).appearance,
      parentCls: s.parentElement?.className,
    }));
    const dds = [...document.querySelectorAll(".dd")].slice(0, 12).map((d) => {
      const btn = d.querySelector(".dd-btn");
      if (!btn) return null;
      const b = btn.getBoundingClientRect();
      const chev = btn.querySelector(".chev");
      const svg = btn.querySelector("svg");
      const val = btn.querySelector(".dd-val");
      const c = getComputedStyle(btn);
      const chevR = chev?.getBoundingClientRect();
      const svgR = svg?.getBoundingClientRect();
      return {
        label: (val?.textContent || "").trim().slice(0, 22),
        btn: { w: +b.width.toFixed(1), h: +b.height.toFixed(1), l: +b.left.toFixed(0), t: +b.top.toFixed(0) },
        padding: c.padding, font: c.fontSize, display: c.display,
        chev: chevR ? { w: +chevR.width.toFixed(1), h: +chevR.height.toFixed(1), rightGap: +(b.right - chevR.right).toFixed(1), leftGap: +(chevR.left - b.left).toFixed(1) } : null,
        svg: svgR ? { w: +svgR.width.toFixed(1), h: +svgR.height.toFixed(1), rightGap: +(b.right - svgR.right).toFixed(1) } : null,
        chevCount: btn.querySelectorAll(".chev").length,
        svgCount: btn.querySelectorAll("svg").length,
      };
    }).filter(Boolean);
    return { url: location.pathname, nativeSelects: selects, ddCount: document.querySelectorAll(".dd").length, dds };
  });
  console.log(route, JSON.stringify(data, null, 1));
  // крупный скриншот области фильтров (первый dd)
  const firstDd = page.locator(".dd").first();
  if ((await firstDd.count()) > 0) {
    try {
      const bb = await firstDd.boundingBox();
      if (bb) await page.screenshot({ path: `${OUT}/diag_${route.replace("/", "")}_dd1.png`, clip: { x: Math.max(0, bb.x - 20), y: Math.max(0, bb.y - 20), width: Math.min(600, bb.width + 60), height: Math.min(220, bb.height + 50) } });
    } catch {}
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// === ROS-окно (кебаб строки потребности): нативные select'ы валюты/единицы ===
await page.goto(BASE + "/needs");
await page.waitForTimeout(900);
const kebab = page.locator("table.needs > tbody > tr:not(.needs__details) button.kebab").first();
if ((await kebab.count()) > 0) {
  await kebab.click();
  await page.locator(".menu").first().waitFor({ timeout: 5000 });
  await page.locator(".menu .menu__item", { hasText: "ROS" }).first().click();
  await sleep(600);
  const ros = await page.evaluate(() => {
    const selects = [...document.querySelectorAll(".modal select")].map((s) => {
      const b = s.getBoundingClientRect();
      const c = getComputedStyle(s);
      return { visible: b.width > 0, w: +b.width.toFixed(1), appearance: c.appearance, padding: c.padding, bgImage: c.backgroundImage.slice(0, 40) !== "none" ? "chevron-bg" : "none" };
    });
    const dds = [...document.querySelectorAll(".modal .dd")].length;
    return { nativeSelectsInModal: selects, ddsInModal: dds };
  });
  console.log("ROS modal:", JSON.stringify(ros, null, 1));
  await page.screenshot({ path: `${OUT}/diag_ros_modal.png` });
  await page.keyboard.press("Escape");
  await sleep(300);
}
await browser.close();
