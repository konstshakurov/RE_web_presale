// Compare19: скриншоты-эталоны прототипов (design/KON-166/167/168) и стенда (:18080),
// обе темы × 1280/1920, computed-дампы по спеке compare19_spec.mjs.
// Бандл стенда ранее подтверждён идентичным localhost:8080 (index-B-nkMTsV.js / index-vJebyBpu.css).
// Не коммитится. Запуск из корня: node qa/compare19_run.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { NEEDS_PROTO, NEEDS_STAND, RESUMES_PROTO, RESUMES_STAND, SETTINGS_PROTO, SETTINGS_STAND } from "./compare19_spec.mjs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_compare19";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SPECS = {
  needs: { proto: NEEDS_PROTO, stand: NEEDS_STAND },
  resumes: { proto: RESUMES_PROTO, stand: RESUMES_STAND },
  settings: { proto: SETTINGS_PROTO, stand: SETTINGS_STAND },
};

const browser = await chromium.launch({ executablePath: EXE });
const protoDump = {}, standDump = {};

// Измерение: селектор → computed + rect; null, если элемент не найден/невидим
async function measure(page, spec) {
  return await page.evaluate((spec) => {
    const PROPS = [
      "fontSize", "fontWeight", "lineHeight", "color", "backgroundColor",
      "borderColor", "borderTopWidth", "borderBottomWidth", "borderRadius",
      "padding", "margin", "gap", "display", "alignItems", "justifyContent",
      "boxShadow", "letterSpacing", "whiteSpace", "textDecorationLine",
      "textUnderlineOffset", "opacity", "gridTemplateColumns", "appearance",
      "backgroundPosition", "verticalAlign", "textAlign", "textOverflow",
      "height", "width", "marginTop", "borderRadius2", "borderTopLeftRadius",
      "left", "top", "right", "marginLeft", "minWidth", "maxWidth", "flexWrap",
      "rowGap", "columnGap", "paddingLeft", "background", "border", "marginTop2",
    ];
    const out = {};
    for (const item of spec) {
      const entry = { sel: item.sel, found: false };
      if (item.sel) {
        // первый ВИДИМЫЙ элемент (на вкладках прототипа скрытые панели идут раньше в DOM)
        const el = [...document.querySelectorAll(item.sel)].find((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        if (el) {
          const r = el.getBoundingClientRect();
          entry.found = true;
          entry.rect = { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
          const c = getComputedStyle(el);
          const css = {};
          for (const p of new Set([...(item.props || []), ...PROPS])) {
            try {
              const v = c.getPropertyValue(
                p.replace(/2$/, "").replace(/([A-Z])/g, (m) => "-" + m.toLowerCase()),
              );
              if (v) css[p] = v;
            } catch { /* unknown prop */ }
          }
          entry.css = css;
          entry.text = (el.textContent || "").trim().slice(0, 60);
        }
      }
      out[item.key] = entry;
    }
    return out;
  }, spec);
}

// ============ 1. ПРОТОТИПЫ (эталоны) ============
const PROTOS = [
  { id: "needs", kon: "KON-166" },
  { id: "resumes", kon: "KON-167" },
  { id: "settings", kon: "KON-168" },
];
const SETTINGS_TABS = [["access", "Доступ"], ["groups", "Группы статусов"], ["llm", "LLM"], ["ros", "ROS"]];

for (const { id, kon } of PROTOS) {
  const file = resolve("design", kon, "variant_a.html");
  if (!existsSync(file)) { console.log("NO PROTO", file); continue; }
  const url = pathToFileURL(file).href;
  for (const theme of ["light", "dark"]) {
    for (const w of [1280, 1920]) {
      const tag = `${theme}_${w}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
      const page = await ctx.newPage();
      try {
        await page.goto(`${url}?w=${w}&theme=${theme}`, { waitUntil: "load" });
        await page.waitForTimeout(400);
        if (id === "settings") {
          for (const [tabKey, tabName] of SETTINGS_TABS) {
            const tabLabel = tabName;
            await page.locator(`.tab[data-tab="${tabKey}"]`).click();
            await sleep(200);
            await page.screenshot({ path: `${OUT}/proto_settings_${tabLabel.replace(/[^А-Яа-яA-Za-z]+/g, "")}_${tag}.png`, fullPage: true });
            if (w === 1280) {
              const d = await measure(page, SPECS.settings.proto);
              protoDump[`settings_${tabKey}_${theme}_1280`] = d;
            }
            // модалка «Добавить пользователя» — только на вкладке Доступ, один раз
            if (tabKey === "access" && theme === "light" && w === 1280) {
              await page.locator('[data-open="#dlg-adduser"]').click();
              await sleep(200);
              await page.locator("#dlg-adduser .modal").screenshot({ path: `${OUT}/proto_adduser_${tag}.png` });
              const dm = await measure(page, SPECS.settings.proto.filter((x) => x.key.startsWith("modal")));
              protoDump[`settings_modal_${theme}_1280`] = dm;
              await page.keyboard.press("Escape");
              await sleep(150);
            }
          }
        } else {
          await page.screenshot({ path: `${OUT}/proto_${id}_${tag}.png`, fullPage: true });
          const d = await measure(page, SPECS[id].proto);
          protoDump[`${id}_${theme}_${w}`] = d;
          // элементные скриншоты демо-меню (кебаб/статус открыты в демо KON-166)
          if (id === "needs" && theme === "light" && w === 1280) {
            const menu = page.locator("#acts-5998");
            if (await menu.count()) await menu.screenshot({ path: `${OUT}/proto_menu_acts_${tag}.png` });
            const stmenu = page.locator("#menu-5990");
            if (await stmenu.count()) await stmenu.screenshot({ path: `${OUT}/proto_menu_status_${tag}.png` });
          }
          if (id === "resumes" && theme === "light" && w === 1280) {
            const m = page.locator(".demo-backdrop .modal");
            if (await m.count()) await m.screenshot({ path: `${OUT}/proto_bench_${tag}.png` });
          }
        }
        console.log("proto ok", id, tag);
      } catch (e) {
        console.log("proto ERROR", id, tag, String(e).slice(0, 200));
      } finally {
        await ctx.close();
      }
    }
  }
}

// ============ 2. СТЕНД :18080 ============
async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
  await page.waitForTimeout(600);
}

const STAND_TABS = [["access", "Доступ"], ["groups", "Группы статусов"], ["llm", "LLM"], ["ros", "ROS"]];

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1920]) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // ===== Потребности: правила (клиент) + кандидаты (реальная потребность с кандидатами) =====
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await sleep(500);
      // демо-состояние по эталону KON-166: активная «30 дней», непустой поиск (виден крестик)
      await page.locator('.qbtn:has-text("30 дней")').click();
      await sleep(400);
      await page.locator("#needs-q").fill("аналитик");
      await sleep(800);
      // раскрыть блок правил по гиперссылке клиента
      const cl = page.locator("table.needs > tbody > tr:not(.needs__details) button.client-link").first();
      if ((await cl.count()) > 0) { await cl.click(); await page.locator(".rules-head").first().waitFor({ timeout: 15000 }); }
      // раскрыть карточку кандидатов (реальная потребность с кандидатами)
      const cc = page.locator("table.needs > tbody > tr:not(.needs__details) button.cand-count").first();
      if ((await cc.count()) > 0) {
        await cc.click();
      } else {
        const btn = page.locator('table.needs > tbody > tr:not(.needs__details) button.btn-icon[title="Сопоставить"]').first();
        if ((await btn.count()) > 0) await btn.click();
      }
      await page.locator(".candidates-block").first().waitFor({ timeout: 60000 });
      // дождаться карточек кандидатов, если расчёт/результат подгрузятся
      try { await page.locator(".cand-card").first().waitFor({ timeout: 20000 }); } catch { /* пусто — фиксируем как есть */ }
      await sleep(400);
      await page.screenshot({ path: `${OUT}/stand_needs_${tag}.png`, fullPage: true });
      if (w === 1280) standDump[`needs_${theme}_1280`] = await measure(page, SPECS.needs.stand);
      // элементные скриншоты меню (кебаб + статус)
      if (theme === "light" && w === 1280) {
        const kebab = page.locator("table.needs > tbody > tr:not(.needs__details) button.kebab").nth(1);
        if ((await kebab.count()) > 0) {
          await kebab.click();
          await page.locator(".menu").first().waitFor({ timeout: 5000 });
          await page.locator(".menu").first().screenshot({ path: `${OUT}/stand_menu_acts_${tag}.png` });
          const mm = await measure(page, SPECS.needs.stand.filter((x) => x.key === "menu" || x.key === "menu_item"));
          standDump[`needs_menu_${theme}_1280`] = mm;
          await page.keyboard.press("Escape");
        }
        const pill = page.locator("table.needs > tbody > tr:not(.needs__details) button.status-btn").first();
        if ((await pill.count()) > 0) {
          await pill.click();
          await page.locator(".status-menu, .menu").first().waitFor({ timeout: 5000 });
          const m = page.locator(".status-menu, .menu").first();
          await m.screenshot({ path: `${OUT}/stand_menu_status_${tag}.png` });
          await page.keyboard.press("Escape");
        }
      }

      // ===== Резюме =====
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await sleep(500);
      await page.screenshot({ path: `${OUT}/stand_resumes_${tag}.png`, fullPage: true });
      if (w === 1280) standDump[`resumes_${theme}_1280`] = await measure(page, SPECS.resumes.stand);
      // модалка bench
      if (theme === "light" && w === 1280) {
        const addcv = page.locator(".btn-addcv");
        if ((await addcv.count()) > 0) {
          await addcv.click();
          await page.locator('[role="dialog"]').first().waitFor({ timeout: 10000 });
          await sleep(500);
          const dlg = page.locator('[role="dialog"]').first();
          await dlg.screenshot({ path: `${OUT}/stand_bench_${tag}.png` });
          standDump[`resumes_modal_${theme}_1280`] = await measure(page, SPECS.resumes.stand.filter((x) => x.key.startsWith("modal") || ["rolchip", "rolchip_on", "rolechips", "btn", "btn_sec2"].includes(x.key)));
          await dlg.getByRole("button", { name: "Отмена" }).click();
          await sleep(300);
        }
      }

      // ===== Настройки: вкладки по очереди =====
      await page.goto(BASE + "/settings");
      for (const [tabKey, tabName] of STAND_TABS) {
        await page.getByRole("tab", { name: tabName }).click();
        await sleep(500);
        const safe = tabName.replace(/[^А-Яа-яA-Za-z]+/g, "");
        await page.screenshot({ path: `${OUT}/stand_settings_${safe}_${tag}.png`, fullPage: true });
        if (w === 1280) standDump[`settings_${tabKey}_${theme}_1280`] = await measure(page, SPECS.settings.stand);
        // модалка «Добавить пользователя» на вкладке Доступ
        if (tabKey === "access" && theme === "light" && w === 1280) {
          const add = page.locator(".access-add button");
          if ((await add.count()) > 0) {
            await add.click();
            await page.locator('[role="dialog"], .modal-backdrop .modal').first().waitFor({ timeout: 8000 });
            await sleep(400);
            const dlg = page.locator(".modal").first();
            await dlg.screenshot({ path: `${OUT}/stand_adduser_${tag}.png` });
            standDump[`settings_modal_${theme}_1280`] = await measure(page, SPECS.settings.stand.filter((x) => x.key.startsWith("modal")));
            await page.keyboard.press("Escape");
            await sleep(200);
          }
        }
      }
      console.log("stand ok", tag);
    } catch (e) {
      console.log("stand ERROR", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
}

await browser.close();
writeFileSync(`${OUT}/computed_proto.json`, JSON.stringify(protoDump, null, 1));
writeFileSync(`${OUT}/computed_stand.json`, JSON.stringify(standDump, null, 1));
console.log("DONE");
