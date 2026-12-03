// Pre.Dev-71: скриншоты реализации + computed-гейт дельт Pre.UX-19 (шеврон селектов 12px,
// «Создана ▼» nowrap, пилюля статуса 14px, клиент — обрезка по символам в JS).
// Стенд re_web_presale_qa (:18080), ветка pre-dev-71. Обе темы × 1280/1024/1920.
// Не коммитится. Запуск из корня: node qa/shots_predev71.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_predev71";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";

const browser = await chromium.launch({ executablePath: EXE });
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
  await page.waitForTimeout(500);
}

// Все селекты страницы: позиция шеврона должна быть right 12px center (Pre.UX-19)
const measureSelects = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("select")].map((s) => {
      const c = getComputedStyle(s);
      const r = s.getBoundingClientRect();
      return {
        label: s.getAttribute("aria-label") || s.id || s.name || "(без метки)",
        cls: s.className,
        backgroundPosition: c.backgroundPosition,
        appearance: c.appearance,
        padding: c.padding,
        fontSize: c.fontSize,
        height: +r.height.toFixed(2),
        visible: r.width > 0 && r.height > 0,
      };
    }),
  );

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    const R = { tag };
    try {
      await login(page);

      // ===== Потребности =====
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });
      R.selects = await measureSelects(page);
      R.createdTh = await page.evaluate(() => {
        const th = document.querySelector("th.c-created");
        if (!th) return null;
        const btn = th.querySelector("button.sort");
        const c = getComputedStyle(th), cb = getComputedStyle(btn);
        const r = th.getBoundingClientRect(), rb = btn.getBoundingClientRect();
        return {
          whiteSpace: c.whiteSpace, btnWhiteSpace: cb.whiteSpace,
          thHeight: +r.height.toFixed(2), btnHeight: +rb.height.toFixed(2),
          oneLine: rb.height < 20, // одна строка 14px/1.16 ≈ 16.2px; перенос дал бы ≈32px
          text: btn.textContent.trim(),
        };
      });
      R.statusPill = await page.evaluate(() => {
        const el = document.querySelector("td .status");
        if (!el) return null;
        const c = getComputedStyle(el);
        return { text: el.textContent.trim(), fontSize: c.fontSize, fontWeight: c.fontWeight, borderRadius: c.borderRadius };
      });
      R.clients = await page.evaluate(() =>
        [...document.querySelectorAll(".client-link")].map((b) => {
          const c = getComputedStyle(b);
          return {
            text: b.textContent.trim().slice(0, 40),
            len: b.textContent.replace(/\s+$/, "").replace(/^(.*)$/, "$1").trim().length,
            title: b.getAttribute("title") || null,
            fontSize: c.fontSize, whiteSpace: c.whiteSpace,
            textOverflow: c.textOverflow, overflow: c.overflow,
            ellipsisChar: b.textContent.includes("…"),
            threeDots: b.textContent.includes("..."),
          };
        }),
      );

      // ===== Резюме =====
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await sleep(500);
      await page.screenshot({ path: `${OUT}/resumes_${tag}.png`, fullPage: true });
      R.resumesSelects = await measureSelects(page);

      // Bench-модалка: селект «РО»
      const addcv = page.locator(".btn-addcv");
      if ((await addcv.count()) > 0) {
        await addcv.click();
        await page.locator('[role="dialog"]').first().waitFor();
        await sleep(400);
        const dlg = page.locator('[role="dialog"]').first();
        await dlg.screenshot({ path: `${OUT}/bench_${tag}.png` });
        R.benchSelect = await dlg.evaluate((d) => {
          const s = d.querySelector("select");
          if (!s) return null;
          const c = getComputedStyle(s);
          return { label: s.getAttribute("aria-label") || s.id, backgroundPosition: c.backgroundPosition, padding: c.padding, appearance: c.appearance };
        });
        await dlg.getByRole("button", { name: "Отмена" }).click();
        await sleep(300);
      }

      // ===== Настройки =====
      await page.goto(BASE + "/settings");
      await page.getByRole("tab", { name: "LLM" }).click();
      await page.locator("table.needs").first().waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/settings_${tag}.png`, fullPage: true });
      R.settingsSelects = await measureSelects(page);
      // вкладки с селектами: «Доступ» (роль), «Группы статусов» (шаблон)
      for (const tab of ["Доступ", "Группы статусов"]) {
        await page.getByRole("tab", { name: tab }).click();
        await page.waitForTimeout(500);
        R[`settingsSelects_${tab}`] = await measureSelects(page);
      }

      console.log("ok", tag);
    } catch (e) {
      R.error = String(e).slice(0, 400);
      console.log("ERROR", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
    results.push(R);
  }
}

await browser.close();
writeFileSync(`${OUT}/computed_predev71.json`, JSON.stringify(results, null, 2));
console.log("DONE");
