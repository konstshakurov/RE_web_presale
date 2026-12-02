// Финальный прогон: 1a с дедупликацией rect'ов, 5b2 с тематическими ожиданиями
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const browser = await chromium.launch({ executablePath: EXE });
const results = [];
const check = (id, name, ok, detail) => { results.push({ id, ok }); console.log(`${ok ? "PASS" : "FAIL"} [${id}] ${name} — ${detail}`); };
async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/needs");
      const btn = page.locator(`button.cand-count[aria-label*="ANALYTICS-1102"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(400);
      const lines = await page.evaluate(() => {
        const LONG = "Совпадает по: общий профиль аналитика, ключевые навыки требования, доменная экспертиза в BPM-системах, опыт интеграций Jira Confluence и поддержка пресейла. Оценка фейковой LLM (тестовый прогон, строки переносятся для проверки межстрочного интервала).";
        document.querySelector(".cand-card .rationale").textContent = LONG;
        const gapsFull = document.querySelector(".gaps--full");
        if (gapsFull) {
          gapsFull.className = "gaps";
          gapsFull.innerHTML = '<div class="gaps__title">Чего не хватает до 100%</div><ul><li>' + LONG.slice(0, 90) + '</li><li>' + LONG.slice(30, 120) + '</li></ul>';
        }
        const out = {};
        for (const [name, sel] of [["rationale", ".cand-card .rationale"], ["gaps", ".gaps"]]) {
          const el = document.querySelector(sel);
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let rects = [];
          while (walker.nextNode()) {
            const r = document.createRange();
            r.selectNodeContents(walker.currentNode);
            rects = rects.concat([...r.getClientRects()]);
          }
          rects = rects.filter((r) => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top);
          // дедупликация строк (Range может вернуть 2 rect'а одной строки)
          const dedup = [];
          for (const r of rects) if (!dedup.some((d) => Math.abs(d.top - r.top) < 2)) dedup.push(r);
          let overlap = false, minGap = null;
          for (let i = 1; i < dedup.length; i++) {
            const gap = dedup[i].top - dedup[i - 1].bottom;
            if (gap < -1) overlap = true;
            if (gap > 0 && (minGap === null || gap < minGap)) minGap = Math.round(gap * 100) / 100;
          }
          out[name] = { lines: dedup.length, overlap, minGapPx: minGap, lineHeight: getComputedStyle(el).lineHeight };
        }
        return out;
      });
      check("1a3", `${tag}: перенос без нахлёста, LH 16.875px (1.35×12.5px), зазор > 0`,
        lines.rationale.lines > 1 && !lines.rationale.overlap && !lines.gaps.overlap &&
        lines.rationale.lineHeight === "16.875px" && lines.gaps.lineHeight === "16.875px" &&
        lines.rationale.minGapPx > 0 && lines.gaps.minGapPx > 0, JSON.stringify(lines));
    } catch (e) {
      console.log("ERROR final", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}
// 5b2: тёмная тема — токены
for (const w of [1280, 1920]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: "dark", locale: "ru-RU" });
  const page = await ctx.newPage();
  try {
    await login(page);
    await page.goto(BASE + "/resumes");
    await page.locator(".btn-addcv").click();
    await page.locator(".bench-roles__list .filter__item").first().waitFor();
    await page.waitForTimeout(300);
    const chipLoc = page.locator(".bench-roles__list .filter__item:not([disabled])").first();
    await chipLoc.click();
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => {
      const chip = document.querySelector(".bench-roles__list .filter__item[aria-pressed='true']");
      const cs = getComputedStyle(chip);
      return { bg: cs.backgroundColor, border: cs.borderColor, before: getComputedStyle(chip, "::before").content };
    });
    check("5b2d", `dark_${w}: выбранный чип — токены тёмной (--n-tint-strong #232c37, --n-blue #3e8ef7) + ✓`,
      after.bg === "rgb(35, 44, 55)" && after.border === "rgb(62, 142, 247)" && after.before.includes("✓"), JSON.stringify(after));
    await chipLoc.click();
  } catch (e) {
    console.log("ERROR 5b2d", w, String(e).slice(0, 300));
  } finally {
    await ctx.close();
  }
}
await browser.close();
const fails = results.filter((r) => !r.ok);
console.log(`\n=== ИТОГО: ${results.length - fails.length}/${results.length} PASS ===`);
if (fails.length) process.exitCode = 1;
