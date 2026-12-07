// Pre.Dev-90b: полный перебор всех .dd-btn (эталоны KON-166/167/168 headless vs стенд :18080)
// Замеры: btnW/H, padding, justify, gap, chevron rightGap (от края кнопки), зазор текст↔шеврон.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COLLECT = () => {
  const out = [];
  for (const btn of document.querySelectorAll(".dd-btn")) {
    const b = btn.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) continue;
    const chev = btn.querySelector(".chev");
    const svg = btn.querySelector("svg");
    const val = btn.querySelector(".dd-val");
    const c = getComputedStyle(btn);
    const chR = chev?.getBoundingClientRect();
    const svR = svg?.getBoundingClientRect();
    const vaR = val?.getBoundingClientRect();
    // контекст: ближайший осмысленный предок
    let ctx = "";
    let p = btn.parentElement;
    for (let i = 0; i < 6 && p; i++) {
      if (p.classList.length) { ctx = p.className.split(" ").slice(0, 3).join("."); break; }
      p = p.parentElement;
    }
    out.push({
      label: (val?.textContent || btn.getAttribute("aria-label") || "").trim().slice(0, 30),
      ctx,
      btnW: +b.width.toFixed(1), btnH: +b.height.toFixed(1),
      padding: c.padding, justify: c.justifyContent, gap: c.gap, font: c.fontSize,
      chevW: svR ? +svR.width.toFixed(1) : null,
      chevRightGap: svR ? +(b.right - svR.right).toFixed(1) : null,
      textToChevGap: vaR && svR ? +(svR.left - vaR.right).toFixed(1) : null,
      chevCount: btn.querySelectorAll(".chev").length,
      svgCount: btn.querySelectorAll("svg").length,
      natSel: document.querySelectorAll("select").length,
    });
  }
  return out;
};

const browser = await chromium.launch({ executablePath: EXE });
const result = {};

// === Эталоны ===
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
for (const kon of ["KON-166", "KON-167", "KON-168"]) {
  await page.goto(pathToFileURL(resolve("design", kon, "variant_a.html")).href + "?w=1280&theme=light", { waitUntil: "load" });
  await sleep(300);
  if (kon === "KON-168") {
    for (const tab of ["llm", "groups", "ros", "access"]) {
      const t = page.locator(`.tab[data-tab="${tab}"]`);
      if ((await t.count()) > 0) { await t.click(); await sleep(250); }
    }
    // модалка добавления пользователя (вкладка Доступ открыта последней)
    const addBtn = page.locator('[data-open="#dlg-adduser"]');
    if ((await addBtn.count()) > 0) { await addBtn.first().click(); await sleep(300); }
  }
  result[`proto_${kon}`] = await page.evaluate(COLLECT);
}
await page.close();

// === Стенд ===
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
const page2 = await ctx.newPage();
await page2.goto("http://127.0.0.1:18080/login");
await page2.getByLabel("Логин").fill("qa-admin");
await page2.getByLabel("Пароль").fill("S5O2BexUQ5o4ENWU");
await page2.getByRole("button", { name: "Войти" }).click();
await page2.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
for (const route of ["/resumes", "/needs", "/settings", "/employees"]) {
  await page2.goto("http://127.0.0.1:18080" + route);
  await page2.waitForTimeout(900);
  if (route === "/settings") {
    for (const tabName of ["LLM", "Группы статусов", "ROS", "Доступ"]) {
      const t = page2.getByRole("tab", { name: tabName });
      if ((await t.count()) > 0) { await t.click(); await sleep(400); }
    }
    const add = page2.locator(".access-add button");
    if ((await add.count()) > 0) { await add.first().click(); await sleep(400); }
  }
  result[`stand_${route}`] = await page2.evaluate(COLLECT);
}
await ctx.close();
await browser.close();
writeFileSync("qa/predev90b_full.json", JSON.stringify(result, null, 1));
console.log("written qa/predev90b_full.json");
for (const k of Object.keys(result)) console.log(k, "->", result[k].length, "dd-btn");
