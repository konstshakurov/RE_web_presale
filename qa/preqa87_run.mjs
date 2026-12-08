// Pre.QA-72: скриншоты-эталоны прототипов (design/KON-166/167/168, раунды Pre.UX-19/20/21)
// и стенда ветки pre-dev-72, обе темы × 1280/1024/1920, computed-дампы по спеке preqa72_spec.mjs.
// Копия qa/predev72_run.mjs (Dev) с QA-выводом в shots_qa_predev72. Сборка обоих стендов (:8080/:18080)
// подтверждена md5-идентичной локальной сборке HEAD: index-CVppGGR2.js / index-D-oQnXnH.css —
// сверка на :18080 (вход qa-admin) валидна для обоих.
// Скриншоты открытых dropdown — обязательны (Pre.UX-21). Не коммитится до приёмки.
// Запуск из корня: node qa/preqa72_run.mjs
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { NEEDS_PROTO, NEEDS_STAND, RESUMES_PROTO, RESUMES_STAND, SETTINGS_PROTO, SETTINGS_STAND, EMPLOYEES_PROTO, EMPLOYEES_STAND, CAL_KEYS } from "./preqa72_spec.mjs";

const BASE = "http://127.0.0.1:18080";
const OUT = "qa/shots_qa_predev87";
mkdirSync(OUT, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SPECS = {
  needs: { proto: NEEDS_PROTO, stand: NEEDS_STAND },
  resumes: { proto: RESUMES_PROTO, stand: RESUMES_STAND },
  settings: { proto: SETTINGS_PROTO, stand: SETTINGS_STAND },
  employees: { proto: EMPLOYEES_PROTO, stand: EMPLOYEES_STAND },
};

const THEMES = (process.env.P72_THEMES ?? "light,dark").split(",");
const WIDTHS = (process.env.P72_WIDTHS ?? "1280,1024,1920").split(",").map(Number);
const STAND_ONLY = process.env.P72_STAND_ONLY === "1";
const SKIP_PROTO = process.env.P72_SKIP_PROTO === "1";

const browser = await chromium.launch({ executablePath: EXE });
const protoDump = {}, standDump = {};

// Устойчивый скриншот элемента: locator.screenshot падает, если React перерисовал узел
// (polling) — тогда снимаем по boundingBox повторным запросом.
async function shotEl(page, loc, path) {
  try {
    await loc.screenshot({ path, timeout: 8000 });
    return true;
  } catch {
    try {
      const bb = await loc.boundingBox();
      if (bb) await page.screenshot({ path, clip: bb });
      return true;
    } catch {
      console.log("shot FAIL", path);
      return false;
    }
  }
}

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
      "height", "width", "marginTop", "borderTopLeftRadius",
      "left", "top", "right", "marginLeft", "minWidth", "maxWidth", "flexWrap",
      "rowGap", "columnGap", "paddingLeft", "background", "border", "minHeight",
      "borderStyle", "maxHeight", "borderBottomColor",
    ];
    const out = {};
    for (const item of spec) {
      const entry = { sel: item.sel, found: false };
      if (item.sel) {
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
  { id: "employees", kon: "KON-169" },
];
const SETTINGS_TABS = [["access", "Доступ"], ["groups", "Группы статусов"], ["llm", "LLM"], ["ros", "ROS"]];

for (const { id, kon } of PROTOS) {
  const file = resolve("design", kon, "variant_a.html");
  if (!existsSync(file)) { console.log("NO PROTO", file); continue; }
  const url = pathToFileURL(file).href;
  for (const theme of STAND_ONLY || SKIP_PROTO ? [] : THEMES) {
    for (const w of WIDTHS) {
      const tag = `${theme}_${w}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
      const page = await ctx.newPage();
      try {
        await page.goto(`${url}?w=${w}&theme=${theme}`, { waitUntil: "load" });
        await page.waitForTimeout(400);
        if (id === "settings") {
          for (const [tabKey, tabName] of SETTINGS_TABS) {
            await page.locator(`.tab[data-tab="${tabKey}"]`).click();
            await sleep(200);
            const tabLabel = tabName;
            await page.screenshot({ path: `${OUT}/proto_settings_${tabLabel.replace(/[^А-Яа-яA-Za-z]+/g, "")}_${tag}.png`, fullPage: true });
            protoDump[`settings_${tabKey}_${theme}_${w}`] = await measure(page, SPECS.settings.proto);
            // демо: первый dropdown «Выберите статус» открыт (Группы статусов)
            if (tabKey === "groups") {
              const dd = page.locator(".addrow .dd").first();
              if ((await dd.count()) > 0) await shotEl(page, dd, `${OUT}/proto_dd_groups_${tag}.png`);
            }
            if (tabKey === "access") {
              await page.locator('[data-open="#dlg-adduser"]').click();
              await sleep(200);
              await shotEl(page, page.locator("#dlg-adduser .modal"), `${OUT}/proto_adduser_${tag}.png`);
              protoDump[`settings_modal_${theme}_${w}`] = await measure(page, SPECS.settings.proto.filter((x) => x.key.startsWith("modal")));
              await page.keyboard.press("Escape");
              await sleep(150);
            }
          }
        } else {
          await page.screenshot({ path: `${OUT}/proto_${id}_${tag}.png`, fullPage: true });
          const d = await measure(page, SPECS[id].proto);
          protoDump[`${id}_${theme}_${w}`] = d;
          if (id === "employees" && theme === "light" && w === 1280) {
            // демо: открытый dropdown РО (как на стенде)
            const dd = page.locator(".field .dd").first();
            if ((await dd.count()) > 0) {
              await dd.locator(".dd-btn").click();
              await sleep(250);
              await shotEl(page, dd, `${OUT}/proto_dd_employees_${tag}.png`);
            }
          }
          if (id === "needs" && w === 1280) {
            // Pre.Dev-88: открытый popup-календарь (эталон: cal-pop демо) — вливается в дамп тега
            const cal = page.locator(".cal-pop");
            if ((await cal.count()) > 0) {
              const field = page.locator(".f-dates").first();
              await field.click();
              await sleep(250);
              protoDump[`needs_${theme}_${w}`] = Object.assign(protoDump[`needs_${theme}_${w}`], await measure(page, CAL_KEYS));
              await shotEl(page, page.locator(".cal-wrap").first(), `${OUT}/proto_cal_${tag}.png`);
            }
          }
          if (w === 1280 && theme === "light") {
            // демо: открытый dropdown эталона — скриншот пары
            const dd = page.locator(".dd").first();
            if ((await dd.count()) > 0) await shotEl(page, dd, `${OUT}/proto_dd_${id}_${tag}.png`);
          }
          if (id === "needs" && theme === "light" && w === 1280) {
            const menu = page.locator("#acts-5998");
            if (await menu.count()) await shotEl(page, menu, `${OUT}/proto_menu_acts_${tag}.png`);
            const stmenu = page.locator("#menu-5990");
            if (await stmenu.count()) await shotEl(page, stmenu, `${OUT}/proto_menu_status_${tag}.png`);
          }
          if (id === "resumes") {
            const m = page.locator(".demo-backdrop .modal");
            if (await m.count()) {
              await shotEl(page, m, `${OUT}/proto_bench_${tag}.png`);
              protoDump[`resumes_modal_${theme}_${w}`] = await measure(page, SPECS.resumes.proto.filter((x) => x.key.startsWith("modal") || ["rolchip", "rolchip_on", "rolechips", "btn", "btn_sec2"].includes(x.key)));
            }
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

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);

      // ===== Потребности =====
      await page.goto(BASE + "/needs");
      await page.locator("table.needs tbody tr").first().waitFor();
      await page.locator(".pager--page").waitFor();
      await sleep(500);
      await page.locator('.qbtn:has-text("30 дней")').click();
      await sleep(400);
      await page.locator("#needs-q").fill("аналитик");
      await sleep(800);
      const cl = page.locator("table.needs > tbody > tr:not(.needs__details) button.client-link").first();
      if ((await cl.count()) > 0) { await cl.click(); await page.locator(".rules-head").first().waitFor({ timeout: 15000 }); }
      const cc = page.locator("table.needs > tbody > tr:not(.needs__details) button.cand-count").first();
      if ((await cc.count()) > 0) {
        await cc.click();
      } else {
        const btn = page.locator('table.needs > tbody > tr:not(.needs__details) button.btn-icon[title="Сопоставить"]').first();
        if ((await btn.count()) > 0) await btn.click();
      }
      await page.locator(".candidates-block").first().waitFor({ timeout: 60000 });
      try { await page.locator(".cand-card").first().waitFor({ timeout: 20000 }); } catch { /* пусто — фиксируем как есть */ }
      await sleep(400);
      await page.screenshot({ path: `${OUT}/stand_needs_${tag}.png`, fullPage: true });
      standDump[`needs_${theme}_${w}`] = await measure(page, SPECS.needs.stand);
      // Pre.Dev-88: открытый popup-календарь (клик по полю дат) — вливается в дамп тега
      {
        const safe = async (label, fn) => {
          try {
            await fn();
          } catch (e) {
            console.log("step fail:", label, String(e).slice(0, 140));
            await page.keyboard.press("Escape").catch(() => {});
            await sleep(300);
          }
        };
        await safe("cal", async () => {
          const field = page.locator(".f-dates").first();
          await field.click();
          await page.locator(".cal-pop[role=dialog]").waitFor({ timeout: 5000 });
          // выбрать диапазон двумя кликами: первый не-out день и последний не-out день
          // (в эталоне демо: 1–30 ноября — между кнопками tint/inrange, края sel)
          const days = page.locator(".cal-grid:not(.cal-dow) button:not(.out)");
          const n = await days.count();
          if (n >= 2) {
            await days.first().click();
            await sleep(200);
            await days.last().click();
            await sleep(300);
          }
          // переоткрыть календарь с выбранным диапазоном (sel/tint/inrange видны)
          await field.click();
          await page.locator(".cal-pop[role=dialog]").waitFor({ timeout: 5000 });
          standDump[`needs_${theme}_${w}`] = Object.assign(standDump[`needs_${theme}_${w}`], await measure(page, CAL_KEYS));
          await shotEl(page, page.locator(".cal-wrap").first(), `${OUT}/stand_cal_${tag}.png`);
          await page.keyboard.press("Escape");
          await sleep(300);
        });
      }
      {
        // Устойчивые интерактивные шаги: сбой одного не валит тег, открытые меню закрываются
        const safe = async (label, fn) => {
          try {
            await fn();
          } catch (e) {
            console.log("step fail:", label, String(e).slice(0, 140));
            await page.keyboard.press("Escape").catch(() => {});
            await sleep(300);
          }
        };
        // открытый dropdown «LLM по умолчанию» блока кандидатов (пара к демо KON-166);
        // измерения открытого списка вливаются в основной дамп тега
        const candDd = page.locator(".candidates-block .dd").first();
        if ((await candDd.count()) > 0) {
          await safe("cands-dd", async () => {
            await candDd.locator(".dd-btn").click();
            await sleep(200);
            await shotEl(page, candDd, `${OUT}/stand_dd_needs_${tag}.png`);
            Object.assign(standDump[`needs_${theme}_${w}`], await measure(page, [
              { key: "cands_dd_list", sel: ".candidates-block .dd-list", props: ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"] },
              { key: "cands_dd_opt", sel: ".candidates-block .dd-opt", props: ["fontSize", "minHeight", "padding", "color"] },
              { key: "cands_dd_opt_sel", sel: '.candidates-block .dd-opt[aria-selected="true"]', props: ["backgroundColor", "color", "fontWeight"] },
            ]));
            await page.keyboard.press("Escape");
          });
        }
        const kebab = page.locator("table.needs > tbody > tr:not(.needs__details) button.kebab").nth(1);
        if ((await kebab.count()) > 0) {
          await safe("kebab", async () => {
            await kebab.click();
            await page.locator(".menu").first().waitFor({ timeout: 5000 });
            Object.assign(standDump[`needs_${theme}_${w}`], await measure(page, SPECS.needs.stand.filter((x) => x.key === "menu" || x.key === "menu_item")));
            await shotEl(page, page.locator(".menu").first(), `${OUT}/stand_menu_acts_${tag}.png`);
            await page.keyboard.press("Escape");
          });
        }
        const pill = page.locator("table.needs > tbody > tr:not(.needs__details) button.status-btn").first();
        if ((await pill.count()) > 0) {
          await safe("pill", async () => {
            await pill.click();
            await page.locator(".status-menu, .menu").first().waitFor({ timeout: 5000 });
            const m = page.locator(".status-menu:visible, .menu:visible").first();
            await shotEl(page, m, `${OUT}/stand_menu_status_${tag}.png`);
            await page.keyboard.press("Escape");
          });
        }
        // открытый dropdown пейджера «На странице»: только скриншот (в эталоне список закрыт —
        // парных computed-значений нет)
        const pgDd = page.locator(".pager-perpage .dd").first();
        if ((await pgDd.count()) > 0) {
          await safe("pager-dd", async () => {
            await pgDd.locator(".dd-btn").click();
            await sleep(200);
            await shotEl(page, pgDd, `${OUT}/stand_dd_pager_${tag}.png`);
            await page.keyboard.press("Escape");
          });
        }
      }

      // ===== Резюме =====
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.locator("table.needs.resumes tbody tr").first().waitFor();
      await sleep(500);
      await page.screenshot({ path: `${OUT}/stand_resumes_${tag}.png`, fullPage: true });
      standDump[`resumes_${theme}_${w}`] = await measure(page, SPECS.resumes.stand);
      {
        const safe = async (label, fn) => {
          try {
            await fn();
          } catch (e) {
            console.log("step fail:", label, String(e).slice(0, 140));
            await page.keyboard.press("Escape").catch(() => {});
            await sleep(300);
          }
        };
        // кебаб строки «Резюме»: меню/пункты/опасный пункт на КАЖДОМ теге
        const kebab2 = page.locator("table.needs.resumes > tbody > tr:not(.needs__details) button.kebab").first();
        if ((await kebab2.count()) > 0) {
          await safe("resumes-kebab", async () => {
            await kebab2.click();
            await page.locator(".menu").first().waitFor({ timeout: 5000 });
            Object.assign(standDump[`resumes_${theme}_${w}`], await measure(page, SPECS.resumes.stand.filter((x) => ["menu", "menu_item", "menu_danger"].includes(x.key))));
            await shotEl(page, page.locator(".menu").first(), `${OUT}/stand_menu_resumes_${tag}.png`);
            await page.keyboard.press("Escape");
            await sleep(200);
          });
        }
        // открытый dropdown «Условие» фильтров (пара к демо KON-167, где открыт «РО»:
        // на QA-стенде РО «Нет данных» — поле disabled, поэтому открытый список снимаем у «Условия»)
        const roDd = page.locator(".resume-filters .field--match .dd").first();
        if ((await roDd.count()) > 0) {
          await safe("ro-dd", async () => {
            await roDd.locator(".dd-btn").click();
            await sleep(200);
            await shotEl(page, roDd, `${OUT}/stand_dd_ro_${tag}.png`);
            Object.assign(standDump[`resumes_${theme}_${w}`], await measure(page, [
              { key: "ro_dd_list", sel: ".resume-filters .field--match .dd-list", props: ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"] },
              { key: "ro_dd_opt", sel: ".resume-filters .field--match .dd-opt", props: ["fontSize", "minHeight", "padding", "color"] },
              { key: "ro_dd_opt_sel", sel: '.resume-filters .field--match .dd-opt[aria-selected="true"]', props: ["backgroundColor", "color", "fontWeight"] },
            ]));
            await page.keyboard.press("Escape");
          });
        }
        const addcv = page.locator(".thead-addcv");
        if ((await addcv.count()) > 0) {
          await safe("bench-modal", async () => {
            await addcv.click();
            await page.locator('[role="dialog"]').first().waitFor({ timeout: 10000 });
            await sleep(500);
            const dlg = page.locator('[role="dialog"]').first();
            await shotEl(page, dlg, `${OUT}/stand_bench_${tag}.png`);
            standDump[`resumes_modal_${theme}_${w}`] = await measure(page, SPECS.resumes.stand.filter((x) => x.key.startsWith("modal") || ["rolchip", "rolchip_on", "rolechips", "btn", "btn_sec2"].includes(x.key)));
            await dlg.getByRole("button", { name: "Отмена" }).click();
            await sleep(300);
          });
        }
      }

      // ===== Сотрудники (Pre.Dev-89, KON-169) =====
      await page.goto(BASE + "/employees");
      await page.locator(".cards .card").first().waitFor({ timeout: 30000 });
      await sleep(600);
      await page.screenshot({ path: `${OUT}/stand_employees_${tag}.png`, fullPage: true });
      standDump[`employees_${theme}_${w}`] = await measure(page, SPECS.employees.stand);
      const safeEmp = async (label, fn) => {
        try {
          await fn();
        } catch (e) {
          console.log("step fail:", label, String(e).slice(0, 140));
          await page.keyboard.press("Escape").catch(() => {});
          await sleep(300);
        }
      };
      await safeEmp("emp-dd", async () => {
        await page.locator(".field .dd").first().locator(".dd-btn").click();
        await sleep(250);
        standDump[`employees_${theme}_${w}`] = Object.assign(standDump[`employees_${theme}_${w}`], await measure(page, [{ key: "ro_dd_list", sel: ".field .dd-list", props: ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"] }]));
        await shotEl(page, page.locator(".field .dd").first(), `${OUT}/stand_dd_employees_${tag}.png`);
        await page.keyboard.press("Escape");
        await sleep(300);
      });

      // ===== Настройки: вкладки по очереди =====
      await page.goto(BASE + "/settings");
      for (const [tabKey, tabName] of STAND_TABS) {
        await page.getByRole("tab", { name: tabName }).click();
        await sleep(500);
        const safe = tabName.replace(/[^А-Яа-яA-Za-z]+/g, "");
        await page.screenshot({ path: `${OUT}/stand_settings_${safe}_${tag}.png`, fullPage: true });
        standDump[`settings_${tabKey}_${theme}_${w}`] = await measure(page, SPECS.settings.stand);
        const safe2 = async (label, fn) => {
          try {
            await fn();
          } catch (e) {
            console.log("step fail:", label, String(e).slice(0, 140));
            await page.keyboard.press("Escape").catch(() => {});
            await sleep(300);
          }
        };
        if (tabKey === "groups") {
          // открытый dropdown «Выберите статус» первой группы (пара к демо KON-168);
          // измерения открытого списка вливаются в основной дамп тега
          const dd = page.locator(".group-card__add .dd").first();
          if ((await dd.count()) > 0) {
            await safe2("groups-dd", async () => {
              await dd.locator(".dd-btn").click();
              await sleep(200);
              await shotEl(page, dd, `${OUT}/stand_dd_groups_${tag}.png`);
              Object.assign(standDump[`settings_${tabKey}_${theme}_${w}`], await measure(page, [
                { key: "sel_dd_list", sel: ".group-card__add .dd-list", props: ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"] },
                { key: "sel_dd_opt", sel: ".group-card__add .dd-opt", props: ["fontSize", "minHeight", "padding", "color"] },
              ]));
              await page.keyboard.press("Escape");
            });
          }
        }
        if (tabKey === "access") {
          const add = page.locator(".access-add button");
          if ((await add.count()) > 0) {
            await safe2("adduser-modal", async () => {
              await add.click();
              await page.locator('[role="dialog"], .modal-backdrop .modal').first().waitFor({ timeout: 8000 });
              await sleep(400);
              const dlg = page.locator(".modal").first();
              // модалка измеряется ДО открытия dropdown (иначе фокус даёт синий контур кнопки)
              standDump[`settings_modal_${theme}_${w}`] = await measure(page, SPECS.settings.stand.filter((x) => x.key.startsWith("modal")));
              await shotEl(page, dlg, `${OUT}/stand_adduser_${tag}.png`);
              // открытый dropdown «Роль» в модалке — только скриншот (в эталоне список закрыт)
              const roleDd = dlg.locator(".dd").first();
              if ((await roleDd.count()) > 0) {
                await roleDd.locator(".dd-btn").click();
                await sleep(200);
                await shotEl(page, roleDd, `${OUT}/stand_dd_adduser_${tag}.png`);
                await page.keyboard.press("Escape");
                // снять фокус с кнопки (close возвращает фокус — гасим кликом по телу модалки)
                await dlg.locator("h2").click().catch(() => {});
                await sleep(200);
              }
              await page.keyboard.press("Escape");
              await sleep(200);
            });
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
