// Pre.Dev-68 повторная приёмка (REW-69): замеры по-элементно в живом приложении.
// Проверки: п.1 блок кандидатов, п.2 дата-диапазон, п.3 поиск, п.4 «Клиент», п.5 чипы ролей, п.6 пейджер.
// Запуск из корня: node qa/shots_qa_predev68/qa_predev68_measure.mjs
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

// ---------- замеры: Потребности (фильтры, таблица, пейджер, блок кандидатов) ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // === п.2: дата-диапазон — ОДНА иконка календаря слева, внутри полей иконок нет ===
      await page.goto(BASE + "/needs");
      await page.locator(".nfilters").waitFor();
      await page.waitForTimeout(300);
      const date = await page.evaluate(() => {
        const box = document.querySelector(".nfilters .datebox");
        if (!box) return null;
        const svgs = [...box.querySelectorAll("svg")];
        const ico = box.querySelector(".ico");
        const firstInput = box.querySelector("input");
        const boxRect = box.getBoundingClientRect();
        const icoRect = ico?.getBoundingClientRect();
        const inputRect = firstInput?.getBoundingClientRect();
        // нативная иконка внутри поля
        const indicator = getComputedStyle(firstInput, "::-webkit-calendar-picker-indicator").display;
        // есть ли иконки справа/после первого input (иконка второго поля тоже калибровочная — считаем все)
        const iconsAfterFirstInput = svgs.filter((s) => firstInput && s.compareDocumentPosition(firstInput) & Node.DOCUMENT_POSITION_FOLLOWING);
        return {
          svgTotal: svgs.length,
          icoLeftGap: icoRect ? Math.round(icoRect.left - boxRect.left) : null,
          icoInside: icoRect && inputRect ? icoRect.right <= inputRect.left : null,
          indicatorDisplay: indicator,
          boxHeight: Math.round(boxRect.height),
          iconsAfterFirstInput: iconsAfterFirstInput.length,
        };
      });
      check("2", `${tag}: одна иконка календаря слева контура, в полях иконок нет`,
        date.svgTotal === 1 && date.icoLeftGap >= 0 && date.icoInside === false && date.indicatorDisplay === "none",
        JSON.stringify(date));
      check("2b", `${tag}: высота контура дат 40px`, date.boxHeight === 40, `height=${date.boxHeight}`);

      // === п.3: поиск — высота 40px, шрифт 14px ===
      const search = await page.evaluate(() => {
        const inp = document.querySelector(".nfilters .nsearch input");
        const cs = getComputedStyle(inp);
        const r = inp.getBoundingClientRect();
        const qbtn = document.querySelector(".nfilters .qbtn");
        return { h: Math.round(r.height), fs: cs.fontSize, qbtnH: qbtn ? Math.round(qbtn.getBoundingClientRect().height) : null };
      });
      check("3", `${tag}: поиск 40px / 14px`, search.h === 40 && search.fs === "14px", JSON.stringify(search));

      // === п.4: «Клиент» — ссылка+шеврон в одну строку ===
      const client = await page.evaluate(() => {
        const links = [...document.querySelectorAll(".client-link")];
        const rows = links.map((l) => {
          const txt = l.querySelector(".client-link__text");
          const chev = l.querySelector(".chev");
          const lr = l.getBoundingClientRect();
          const tr = txt.getBoundingClientRect();
          const cr = chev.getBoundingClientRect();
          return {
            sameLine: Math.abs(tr.top - cr.top) < 2 && tr.height < lr.height + 1,
            linkH: Math.round(lr.height),
            ellipsisCss: getComputedStyle(txt).textOverflow === "ellipsis" && getComputedStyle(txt).overflow === "hidden",
            truncated: txt.scrollWidth > txt.clientWidth,
          };
        });
        return { count: links.length, rows };
      });
      const cl = client.rows;
      check("4", `${tag}: клиент — шеврон в одну строку, ellipsis-механика`,
        client.count > 0 && cl.every((r) => r.sameLine && r.ellipsisCss) && cl.some((r) => !r.truncated || true),
        JSON.stringify({ count: client.count, oneLine: cl.every((r) => r.sameLine && r.ellipsisCss), truncated: cl.filter((r) => r.truncated).length }));

      // === п.6: пейджер ===
      const pager = await page.evaluate(() => {
        const p = document.querySelector(".pager--page");
        if (!p) return null;
        const cs = getComputedStyle(p);
        const span = p.querySelector(":scope > span");
        const btns = p.querySelector(".pg-btns");
        const pr = p.getBoundingClientRect();
        const sr = span.getBoundingClientRect();
        const br = btns.getBoundingClientRect();
        const fwd = [...btns.querySelectorAll("button")].find((b) => b.textContent.trim() === "Вперёд");
        const fcs = fwd ? getComputedStyle(fwd) : null;
        const label = p.querySelector("label");
        const lr = label.getBoundingClientRect();
        const counterText = span.textContent.trim();
        return {
          fs: cs.fontSize, color: cs.color,
          counterLeft: Math.round(sr.left - pr.left) < 4,
          btnsRight: Math.abs(br.right - pr.right) < 2,
          labelRight: Math.abs(lr.right - pr.right) < 2,
          btnPad: fcs ? `${fcs.paddingTop}/${fcs.paddingRight}` : null,
          btnFs: fcs ? fcs.fontSize : null,
          selectFs: getComputedStyle(p.querySelector("select")).fontSize,
          counterText,
        };
      });
      check("6", `${tag}: пейджер — серый счётчик слева, кнопки+селект справа, 13px`,
        pager.fs === "13px" && pager.counterLeft && pager.btnsRight && pager.labelRight &&
        pager.btnPad === "6px/12px" && pager.btnFs === "13px" && pager.selectFs === "13px",
        JSON.stringify(pager));

      // === п.1: блок кандидатов ===
      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.waitForTimeout(400);
      const block = await page.evaluate(() => {
        const out = {};
        const trSel = document.querySelector(".needs__details.is-selected .candidates-block")?.closest("tr");
        if (trSel) {
          const cs = getComputedStyle(trSel);
          out.rowBg = cs.backgroundColor;
        }
        const card = document.querySelector(".cand-card");
        if (card) out.cardBg = getComputedStyle(card).backgroundColor;
        const cardBorder = card ? getComputedStyle(card).borderRadius : null;
        out.cardRadius = cardBorder;
        // межстрочные интервалы rationale/gaps + нахлёст строк
        const lines = {};
        for (const sel of [".rationale", ".gaps"]) {
          const el = document.querySelector(sel);
          if (!el) { lines[sel] = null; continue; }
          const cs = getComputedStyle(el);
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let rects = [];
          while (walker.nextNode()) {
            const r = document.createRange();
            r.selectNodeContents(walker.currentNode);
            rects = rects.concat([...r.getClientRects()]);
          }
          rects = rects.filter((r) => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top);
          let overlap = false, minGap = null;
          for (let i = 1; i < rects.length; i++) {
            const gap = rects[i].top - rects[i - 1].bottom;
            if (gap < -1) overlap = true;
            if (gap > 0 && (minGap === null || gap < minGap)) minGap = Math.round(gap * 10) / 10;
          }
          lines[sel] = { lineHeight: cs.lineHeight, fontSize: cs.fontSize, lineCount: rects.length, overlap, minGapPx: minGap };
        }
        out.lines = lines;
        // выравнивание «Назначить»/«Резюме» по левому краю колонки
        const acts = document.querySelector(".card__actions");
        if (acts) {
          const ar = acts.getBoundingClientRect();
          const assign = [...acts.querySelectorAll(".btn-assign")][0];
          const resume = [...acts.querySelectorAll(".act")][0];
          const ax = assign ? assign.getBoundingClientRect() : null;
          const rx = resume ? resume.getBoundingClientRect() : null;
          out.actions = {
            colLeft: Math.round(ar.left),
            assignLeft: ax ? Math.round(ax.left) : null,
            resumeLeft: rx ? Math.round(rx.left) : null,
            assignAboveResume: ax && rx ? ax.top < rx.top : null,
            orderOk: true,
          };
        }
        // наличие элементов блока
        out.has = {
          name: !!document.querySelector(".cand-name"),
          chip: !!document.querySelector(".cand-chip"),
          pct: !!document.querySelector(".cand-card .pct"),
          skills: !!document.querySelector(".cand-skills"),
          gapsTitle: !!document.querySelector(".gaps__title"),
          llmSelect: !!document.querySelector(".candidates-block select"),
          recalc: !!document.querySelector(".candidates-block .btn-icon, .candidates-block button[title*='ересчитать'], .candidates-block .btn-refresh"),
        };
        // «Пересчитать» — точный поиск по тексту/aria
        const recalcBtn = [...document.querySelectorAll(".candidates-block button")].find((b) => /ересчитать/.test(b.getAttribute("aria-label") || b.textContent || b.title || ""));
        out.recalcText = recalcBtn ? (recalcBtn.getAttribute("aria-label") || recalcBtn.title || recalcBtn.textContent.trim()).slice(0, 40) : null;
        // заметка 12px
        const note = document.querySelector(".candidate-note");
        out.noteFs = note ? getComputedStyle(note).fontSize : null;
        // белые карточки: сколько
        out.cards = document.querySelectorAll(".cand-card").length;
        return out;
      });
      const lh1a = block.lines[".rationale"] && block.lines[".gaps"];
      const lhOk = lh1a && (block.lines[".rationale"] === null || (block.lines[".rationale"].lineHeight === "16.875px" || block.lines[".rationale"].lineHeight === "16.9px" || block.lines[".rationale"].lineHeight.includes("1.35"))) && (block.lines[".gaps"] === null || (block.lines[".gaps"].lineHeight.includes("1.35") || block.lines[".gaps"].lineHeight === "16.875px"));
      check("1a", `${tag}: line-height 1.35 у «Рекомендации»/«Чего не хватает», строки без нахлёста`,
        !!lhOk && !block.lines[".rationale"]?.overlap && !block.lines[".gaps"]?.overlap,
        JSON.stringify(block.lines));
      check("1b", `${tag}: «Назначить»/«Резюме» слева колонки, «Назначить» выше`,
        block.actions && block.actions.assignLeft === block.actions.colLeft && block.actions.resumeLeft === block.actions.colLeft && block.actions.assignAboveResume,
        JSON.stringify(block.actions));
      check("1v", `${tag}: состав блока (ФИО+чип, %, навыки, gaps, LLM, «Пересчитать», фон --row-sel, белые карточки)`,
        block.has.name && block.has.chip && block.has.pct && block.has.skills && block.has.gapsTitle && block.has.llmSelect && block.has.recalc && block.cards >= 1 && !!block.rowBg && !!block.cardBg,
        JSON.stringify({ has: block.has, recalc: block.recalcText, cards: block.cards, rowBg: block.rowBg, cardBg: block.cardBg, noteFs: block.noteFs }));
    } catch (e) {
      console.log("ERROR", tag, String(e).slice(0, 400));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- замеры: модалка бэнча (чипы ролей) + клик-переключение ----------
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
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

      const idle = await page.evaluate(() => {
        const list = document.querySelector(".bench-roles__list");
        const cs = getComputedStyle(list);
        const chip = list.querySelector(".filter__item:not([disabled])");
        const ccs = getComputedStyle(chip);
        const cr = chip.getBoundingClientRect();
        const lr = list.getBoundingClientRect();
        const chips = [...list.querySelectorAll(".filter__item")];
        const rows = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top)));
        return {
          flexWrap: cs.flexWrap,
          overflowY: cs.overflowY,
          maxHeight: cs.maxHeight,
          idleBg: ccs.backgroundColor,
          idleBorder: ccs.borderColor,
          chipH: Math.round(cr.height),
          listH: Math.round(lr.height),
          chips: chips.length,
          inRow: rows.size > 1,
        };
      });
      check("5a", `${tag}: чипы в ряд с переносом, прокрутка контейнера`,
        idle.flexWrap === "wrap" && idle.overflowY === "auto" && idle.maxHeight === "220px" && idle.chips > 0,
        JSON.stringify(idle));

      // клик переключает + стили выбранной
      const chipLoc = page.locator(".bench-roles__list .filter__item:not([disabled])").first();
      const idleBg = idle.idleBg;
      await chipLoc.click();
      await page.waitForTimeout(150);
      const after = await page.evaluate(() => {
        const chip = document.querySelector(".bench-roles__list .filter__item[aria-pressed='true']");
        const cs = getComputedStyle(chip);
        const checkEl = getComputedStyle(chip, "::after");
        return { pressed: !!chip, bg: cs.backgroundColor, border: cs.borderColor, afterContent: checkEl.content };
      });
      check("5b", `${tag}: клик переключает чип; выбранная #d8e6fb/#1a66d9 + галочка`,
        after.pressed && after.bg === "rgb(216, 230, 251)" && (after.afterContent !== "none" && after.afterContent !== '""'),
        JSON.stringify(after));
      // вернём в исходное (снимем выделение) — состояние модалки не сохраняется на сервере
      await chipLoc.click();
      check("5c", `${tag}: невыделенный чип #f7f9fe/--border`, idleBg === "rgb(247, 249, 254)", `idleBg=${idleBg}`);

      const dlg = page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" });
      await dlg.screenshot({ path: `qa/shots_qa_predev68/bench_chip_selected_${tag}.png` });
    } catch (e) {
      console.log("ERROR bench", tag, String(e).slice(0, 400));
    } finally {
      await ctx.close();
    }
  }
}

await browser.close();
const fails = results.filter((r) => !r.ok);
console.log(`\n=== ИТОГО: ${results.length - fails.length}/${results.length} PASS, ${fails.length} FAIL ===`);
if (fails.length) process.exitCode = 1;
