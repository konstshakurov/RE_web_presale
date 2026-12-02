// Pre.Dev-68 повторная приёмка (REW-69): второй проход замеров — уточнённые проверки.
// Запуск из корня: node qa/shots_qa_predev68/qa_predev68_fix.mjs
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";

const BASE = "http://127.0.0.1:18080";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NEED = "ANALYTICS-1102";

const browser = await chromium.launch({ executablePath: EXE });
const results = [];
const check = (id, name, ok, detail) => {
  results.push({ id, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${id}] ${name} — ${detail}`);
};

async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

// ---------- дата-диапазон: зум-скриншоты контура (визуальная проверка единственной иконки) ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1920]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.waitForTimeout(300);
      const row = page.locator(".nfilters .gn").first();
      await row.screenshot({ path: `qa/shots_qa_predev68/filters_row_${theme}_${w}.png` });
      const datebox = page.locator(".nfilters .datebox").first();
      await datebox.screenshot({ path: `qa/shots_qa_predev68/datebox_zoom_${theme}_${w}.png` });
      console.log("zoom datebox", theme, w);
    } catch (e) {
      console.log("ERROR datebox", theme, w, String(e).slice(0, 200));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- Потребности: уточнённые замеры ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.waitForTimeout(300);

      // === п.2 (уточнение): не видно ли нативных иконок в полях дат — сравнение пикселей справа в полях ===
      // вычисляем: если бы indicator был виден, он был бы прижат к правому краю поля; проверим
      // программно, есть ли у::-webkit-calendar-picker-indicator box (getBoxQuads нет) — визуально в datebox_zoom.
      // Здесь: только факт, что svg в контуре ровно 1 и он левее первого input.
      const date = await page.evaluate(() => {
        const box = document.querySelector(".nfilters .datebox");
        const svgs = [...box.querySelectorAll("svg")];
        const firstInput = box.querySelector("input");
        const ico = box.querySelector(".ico");
        const ir = ico.getBoundingClientRect();
        const fr = firstInput.getBoundingClientRect();
        return {
          svgTotal: svgs.length,
          icoFullyLeft: ir.right <= fr.left,
          secondInputIcons: (() => {
            const inputs = [...box.querySelectorAll("input")];
            if (inputs.length < 2) return 0;
            const second = inputs[1];
            return svgs.filter((s) => {
              const r = s.getBoundingClientRect();
              return r.left >= second.getBoundingClientRect().left - 2;
            }).length;
          })(),
        };
      });
      check("2v", `${tag}: в контуре 1 svg, левее обоих полей, внутри полей иконок нет`,
        date.svgTotal === 1 && date.icoFullyLeft && date.secondInputIcons === 0, JSON.stringify(date));

      // === п.6 (уточнение): группа справа = кнопки + селект; счётчик слева ===
      const pager = await page.evaluate(() => {
        const p = document.querySelector(".pager--page");
        const pr = p.getBoundingClientRect();
        const span = p.querySelector(":scope > span");
        const btns = p.querySelector(".pg-btns");
        const label = p.querySelector("label");
        const br = btns.getBoundingClientRect();
        const lr = label.getBoundingClientRect();
        return {
          counterLeft: Math.round(span.getBoundingClientRect().left - pr.left) < 4,
          groupRight: Math.abs(lr.right - pr.right) < 2,
          btnsAdjacent: Math.abs(br.right - lr.left) < 20,
          gapCounterBtns: Math.round(br.left - span.getBoundingClientRect().right),
        };
      });
      check("6v", `${tag}: счётчик слева, «Назад/Вперёд»+«На странице» группой справа`,
        pager.counterLeft && pager.groupRight && pager.btnsAdjacent, JSON.stringify(pager));

      // === п.1: блок кандидатов (уточнённые проверки) ===
      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(400);

      // 1b: выравнивание — ищем карточку с кнопкой «Назначить» (бэнч-кандидаты её не имеют)
      const acts = await page.evaluate(() => {
        const cards = [...document.querySelectorAll(".cand-card")];
        const withAssign = cards.find((c) => c.querySelector(".btn-assign"));
        if (!withAssign) return { found: false };
        const a = withAssign.querySelector(".card__actions").getBoundingClientRect();
        const btnAssign = withAssign.querySelector(".btn-assign").getBoundingClientRect();
        const btnResume = withAssign.querySelector(".act").getBoundingClientRect();
        // левый край текста внутри кнопки: compare left of button == left of column (кнопка прижата влево)
        const assignCs = getComputedStyle(withAssign.querySelector(".card__actions"));
        return {
          found: true,
          colLeft: Math.round(a.left), assignLeft: Math.round(btnAssign.left), resumeLeft: Math.round(btnResume.left),
          assignTop: Math.round(btnAssign.top), resumeTop: Math.round(btnResume.top),
          actsAlign: assignCs.alignItems, justify: assignCs.justifyContent,
        };
      });
      check("1b2", `${tag}: «Назначить» выше «Резюме», обе у левого края колонки`,
        acts.found && acts.assignLeft === acts.colLeft && acts.resumeLeft === acts.colLeft && acts.assignTop < acts.resumeTop,
        JSON.stringify(acts));

      // 1a: перенос строк — подменяем длинные тексты (только в браузере) и меряем нахлёст
      const lines = await page.evaluate(() => {
        const LONG = "Совпадает по: общий профиль аналитика, ключевые навыки требования, доменная экспертиза в BPM-системах, опыт интеграций Jira Confluence и поддержка пресейла. Оценка фейковой LLM (тестовый прогон, строки переносятся для проверки межстрочного интервала).";
        const rationale = document.querySelector(".cand-card .rationale");
        const gapsTitle = document.querySelector(".gaps");
        rationale.textContent = LONG;
        // gaps: подменяем первый абзац .gaps--full на настоящий список
        let gaps = null;
        const gapsFull = document.querySelector(".gaps--full");
        if (gapsFull) {
          gapsFull.className = "gaps";
          gapsFull.innerHTML = '<div class="gaps__title">Чего не хватает до 100%</div><ul><li>' + LONG.slice(0, 90) + '</li><li>' + LONG.slice(30, 120) + '</li></ul>';
        }
        const out = {};
        for (const [name, el] of [["rationale", rationale], ["gaps", gapsFull || gapsTitle]]) {
          if (!el) { out[name] = null; continue; }
          const cs = getComputedStyle(el);
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let rects = [];
          while (walker.nextNode()) {
            const r = document.createRange();
            r.selectNodeContents(walker.currentNode);
            rects = rects.concat([...r.getClientRects()]);
          }
          rects = rects.filter((r) => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top);
          let overlap = false;
          for (let i = 1; i < rects.length; i++) if (rects[i].top < rects[i - 1].bottom - 1) overlap = true;
          out[name] = {
            lineHeight: cs.lineHeight, fontSize: cs.fontSize, lines: rects.length, overlap,
            gapsTitlePresent: el.querySelector(".gaps__title") != null,
            listPadLeft: el.querySelector("ul") ? getComputedStyle(el.querySelector("ul")).paddingLeft : null,
          };
        }
        return out;
      });
      const lh = (x) => x && (x.lineHeight === "16.875px" || x.lineHeight.includes("1.35"));
      check("1a2", `${tag}: перенос строк без нахлёста, line-height 1.35 (12.5px → 16.875px)`,
        lines.rationale && lines.rationale.lines > 1 && !lines.rationale.overlap && lh(lines.rationale) &&
        lines.gaps && lines.gaps.lines > 1 && !lines.gaps.overlap && lh(lines.gaps) && lines.gaps.gapsTitlePresent,
        JSON.stringify(lines));
      // вернём аккуратно: перезагрузим блок (состояние DOM только в браузере)
      await page.reload();
      await page.locator(".nfilters").waitFor();

      // зум блока кандидатов (светлая/тёмная, для попарной сверки)
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(400);
      await page.locator(".candidates-block").first().screenshot({ path: `qa/shots_qa_predev68/block_zoom_${tag}.png` });
    } catch (e) {
      console.log("ERROR needs2", tag, String(e).slice(0, 400));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- модалка бэнча: галочка ::before + базовые чипы «Резюме» для сравнения ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/resumes");
      await page.locator(".btn-addcv").click();
      await page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" }).waitFor();
      await page.locator(".bench-roles__list .filter__item").first().waitFor();
      await page.waitForTimeout(300);

      const chipLoc = page.locator(".bench-roles__list .filter__item:not([disabled])").first();
      await chipLoc.click();
      await page.waitForTimeout(150);
      const after = await page.evaluate(() => {
        const chip = document.querySelector(".bench-roles__list .filter__item[aria-pressed='true']");
        const cs = getComputedStyle(chip);
        const before = getComputedStyle(chip, "::before");
        const toggleBack = document.querySelectorAll(".bench-roles__list .filter__item");
        return {
          pressed: !!chip, bg: cs.backgroundColor, border: cs.borderColor,
          beforeContent: before.content, beforeText: before.content.includes("2713") || before.content.includes("✓"),
        };
      });
      check("5b2", `${tag}: выбранный чип #d8e6fb/#1a66d9 + галочка (::before ✓)`,
        after.pressed && after.bg === "rgb(216, 230, 251)" && after.beforeText, JSON.stringify(after));
      // вернуть состояние
      await chipLoc.click();

      // сравнение: чипы мультивыбора статусов вне модалки (Резюме-фильтр) — там idle #f7f9fe
      await page.evaluate(() => document.querySelector(".modal__x, [aria-label='Закрыть']")?.click());
      await page.waitForTimeout(300);
      const chipsPage = await page.evaluate(() => {
        const chip = document.querySelector(".resume-filters .filter__item, .filters .filter__item");
        if (!chip) return null;
        const cs = getComputedStyle(chip);
        return { bg: cs.backgroundColor, border: cs.borderColor };
      });
      console.log("page chips", tag, JSON.stringify(chipsPage));
    } catch (e) {
      console.log("ERROR bench2", tag, String(e).slice(0, 400));
    } finally {
      await ctx.close();
    }
  }
}

await browser.close();
const fails = results.filter((r) => !r.ok);
console.log(`\n=== ИТОГО: ${results.length - fails.length}/${results.length} PASS, ${fails.length} FAIL ===`);
if (fails.length) process.exitCode = 1;
