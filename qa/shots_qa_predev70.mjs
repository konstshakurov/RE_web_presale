// Pre.Dev-70 (REW-71) QA-аддендум: независимая визуальная сверка (QA, свои скриншоты).
// Стенд re_web_presale_qa (:18080) пересобран с веткой pre-dev-70, HEAD 4b7752d;
// бандл стенда index-Dp9RBkmG.js / index-zQvWE1Kd.css = локальной сборке (по хэшам).
// Все замеры — getComputedStyle/getBoundingClientRect в живом DOM Chromium (Edge headless).
// Скриншоты: обе темы × 1280/1024. Не коммитится. Запуск из корня: node qa/shots_qa_predev70.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_qa_predev70";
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

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    const R = { tag };
    try {
      await login(page);

      // ===== 1. Настройки / LLM: действия провайдера в одну строку =====
      await page.goto(BASE + "/settings");
      await page.getByRole("tab", { name: "LLM" }).click();
      await page.locator(".needs--providers, table.needs").first().waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/settings_llm_${tag}.png`, fullPage: true });
      const provTable = page.locator(".needs--providers, table.needs").first();
      await provTable.screenshot({ path: `${OUT}/settings_llm_prov_${tag}.png` }).catch(() => {});
      R.llm = await page.evaluate(() => {
        const acts = [...document.querySelectorAll(".prov-acts")];
        return {
          providersCount: acts.length,
          rows: acts.slice(0, 3).map((span) => {
            const btns = [...span.querySelectorAll("button")];
            const rects = btns.map((b) => {
              const r = b.getBoundingClientRect();
              const c = getComputedStyle(b);
              return {
                text: b.textContent.trim(),
                x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2),
                display: c.display, fontSize: c.fontSize, padding: c.padding, lineHeight: c.lineHeight, whiteSpace: c.whiteSpace,
              };
            });
            const cs = getComputedStyle(span);
            return {
              sameRow: rects.length > 1 && rects[0].y === rects[1].y,
              gapPx: rects.length > 1 ? +(rects[1].x - (rects[0].x + rects[0].width)).toFixed(2) : null,
              spanDisplay: cs.display, spanGap: cs.gap, spanWhiteSpace: cs.whiteSpace,
              buttons: rects,
            };
          }),
        };
      });

      // ===== 2. Потребности: карточка дублей =====
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });
      const dupPills = page.locator('button[aria-label^="Дубли:"]');
      const dupCount = await dupPills.count();
      R.dups = { pills: dupCount };
      if (dupCount > 0) {
        await dupPills.first().click();
        await page.locator(".dup-block .dup-item").first().waitFor();
        await sleep(300);
        const block = page.locator(".dup-block").first();
        await block.screenshot({ path: `${OUT}/dups_${tag}.png` });
        await page.screenshot({ path: `${OUT}/needs_dups_open_${tag}.png`, fullPage: true });
        R.dups.measure = await page.evaluate(() => {
          const s = (el) => {
            const c = getComputedStyle(el);
            return { fs: c.fontSize, lh: c.lineHeight.includes("px") ? c.lineHeight : c.lineHeight, weight: c.fontWeight };
          };
          const q = (sel, root = document) => root.querySelector(sel);
          const items = [...document.querySelectorAll(".dup-item")];
          const first = items[0];
          return {
            items: items.length,
            first: {
              key: q(".dup-key", first) ? s(q(".dup-key", first)) : null,
              title: q(".dup-title", first) ? s(q(".dup-title", first)) : null,
              type: q(".dup-type", first) ? s(q(".dup-type", first)) : null,
              rate: q(".dup-rate", first) ? s(q(".dup-rate", first)) : null,
              texts: [...first.children].map((c) => ({ cls: c.className, text: c.textContent.trim().slice(0, 40) })),
            },
            allKeysFs: [...new Set(items.flatMap((it) => [...it.querySelectorAll(".dup-key, .dup-title")].map((e) => getComputedStyle(e).fontSize)))],
          };
        });
        // свернуть обратно
        await dupPills.first().click().catch(() => {});
        await sleep(200);
      }

      // ===== Регресс-замеры (п.6): чипы/клиент 14px, Назначить/Резюме левый край, пейджер =====
      R.regress = await page.evaluate(() => {
        const s = (el) => {
          const c = getComputedStyle(el);
          return { fs: c.fontSize, lh: parseFloat(c.lineHeight).toFixed(2) };
        };
        const q = (sel, root = document) => root.querySelector(sel);
        const chip = q("nav.filter .filter__item");
        const client = q(".client-link");
        const pager = q(".pager--page");
        return {
          chip: chip ? s(chip) : null,
          client: client ? s(client) : null,
          pager: pager ? s(pager) : null,
        };
      });

      // карточка с «Назначить»/«Резюме» — выравнивание влево
      const btn = page.locator('button.cand-count[aria-label*="ANALYTICS-1102"]');
      if ((await btn.count()) > 0) {
        await btn.click();
        await page.locator(".candidates-block .cand-card").first().waitFor();
        await sleep(400);
        R.regress.assign_align = await page.evaluate(() => {
          const c2 = [...document.querySelectorAll(".cand-card")].find((c) => c.querySelector(".btn-assign"));
          if (!c2) return null;
          const actions = c2.querySelector(".card__actions");
          const a = c2.querySelector(".btn-assign").getBoundingClientRect();
          const r = c2.querySelector("button.act").getBoundingClientRect();
          return {
            assignLeft: +a.left.toFixed(3), resumeLeft: +r.left.toFixed(3), actionsLeft: +actions.getBoundingClientRect().left.toFixed(3),
            aligned: a.left === r.left && r.left === actions.getBoundingClientRect().left,
            assignFs: getComputedStyle(c2.querySelector(".btn-assign")).fontSize,
            resumeFs: getComputedStyle(c2.querySelector("button.act")).fontSize,
          };
        });
        await page.locator(".candidates-block").first().screenshot({ path: `${OUT}/needs_cands_block_${tag}.png` });
        // календарь: без лишних иконок (нативный индикатор скрыт) — скрин фильтров
        await page.locator(".nfilters").screenshot({ path: `${OUT}/nfilters_${tag}.png` });
      }

      // ===== 3+4. Резюме: bench-модалка, кебаб, чипы ролей =====
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await sleep(500);
      await page.screenshot({ path: `${OUT}/resumes_${tag}.png`, fullPage: true });

      // 4. Кебаб у правого края колонки: замер по всем строкам (первая и последняя)
      R.kebab = await page.evaluate(() => {
        const rows = [...document.querySelectorAll("table.needs.resumes tbody tr")].filter((r) => r.querySelector(".cell-acts .kebab"));
        const cellR = (tr) => {
          const td = tr.querySelector("td.cell-acts");
          const k = tr.querySelector(".kebab");
          const cdr = td.getBoundingClientRect(), kr = k.getBoundingClientRect();
          return { cellRight: +cdr.right.toFixed(2), kebabRight: +kr.right.toFixed(2), gap: +(cdr.right - kr.right).toFixed(2), textAlign: getComputedStyle(td).textAlign };
        };
        return { rows: rows.length, first: rows[0] ? cellR(rows[0]) : null, last: rows[rows.length - 1] ? cellR(rows[rows.length - 1]) : null };
      });
      // открыть кебаб-меню для скрина
      const kebabBtn = page.locator("table.needs.resumes tbody tr .kebab").first();
      if ((await kebabBtn.count()) > 0) {
        await kebabBtn.click();
        await sleep(300);
        await page.locator("table.needs.resumes tbody tr").first().screenshot({ path: `${OUT}/resumes_kebab_menu_${tag}.png` });
        await page.keyboard.press("Escape");
        await sleep(200);
      }

      // 3. Bench-модалка (добавление, Админ)
      const addcv = page.locator(".btn-addcv");
      if ((await addcv.count()) > 0) {
        await addcv.click();
        await page.locator('[role="dialog"]').first().waitFor();
        await sleep(400);
        const dlg = page.locator('[role="dialog"]').first();
        await dlg.screenshot({ path: `${OUT}/bench_${tag}.png` });
        await page.screenshot({ path: `${OUT}/bench_full_${tag}.png` });
        const info = await dlg.evaluate((d) => {
          const meta = d.querySelector(".modal__meta");
          const hints = [...d.querySelectorAll(".hint")].map((h) => h.textContent.trim());
          const legend = d.querySelector(".bench-roles legend");
          const chips = [...d.querySelectorAll(".filter__item")];
          const csel = (el, pseudo) => {
            const c = getComputedStyle(el, pseudo || null);
            return { bg: c.backgroundColor, border: c.borderColor, color: c.color, content: pseudo ? c.content : undefined };
          };
          const un = chips.find((c) => c.getAttribute("aria-pressed") !== "true" && !c.disabled);
          return {
            title: d.getAttribute("aria-label"),
            meta: meta ? meta.textContent.trim() : null,
            hints,
            legend: legend ? legend.textContent.trim() : null,
            bodyText: d.textContent.replace(/\s+/g, " ").trim(),
            hasFrId: /(FR|CR|UC|NFR)-?\d+/.test(d.textContent),
            chipsCount: chips.length,
            unselectedChip: un ? { text: un.textContent.trim(), ...csel(un), fontSize: getComputedStyle(un).fontSize, lh: getComputedStyle(un).lineHeight } : null,
          };
        });
        R.bench = info;
        // выбрать два чипа, замерить выделенный
        const chipsLoc = dlg.locator('.filter__item:not([disabled])');
        const n = Math.min(2, await chipsLoc.count());
        for (let i = 0; i < n; i++) await chipsLoc.nth(i).click();
        await sleep(200);
        await dlg.screenshot({ path: `${OUT}/bench_selected_${tag}.png` });
        R.bench.selectedChip = await dlg.evaluate((d) => {
          const sel = [...d.querySelectorAll('.filter__item[aria-pressed="true"]')][0];
          if (!sel) return null;
          const c = getComputedStyle(sel);
          const b = sel.getBoundingClientRect();
          return {
            text: sel.textContent.trim(),
            bg: c.backgroundColor, border: c.borderColor, color: c.color,
            fontSize: c.fontSize, lh: c.lineHeight,
            before: getComputedStyle(sel, "::before").content,
            height: +b.height.toFixed(2),
          };
        });
        // закрыть
        await dlg.getByRole("button", { name: "Отмена" }).click();
        await sleep(300);
      } else {
        R.bench = { error: "кнопка «Добавить CV» не найдена" };
      }

      // Регресс: роли/клиент 14px в Резюме (кратко)
      R.regress.resumes_td = await page.evaluate(() => {
        const td = document.querySelector("table.needs.resumes tbody tr td");
        return td ? { fs: getComputedStyle(td).fontSize, lh: getComputedStyle(td).lineHeight } : null;
      });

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
writeFileSync(`${OUT}/computed_qa70.json`, JSON.stringify(results, null, 2));
console.log("DONE");
