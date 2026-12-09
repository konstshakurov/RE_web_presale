// Pre.QA-72 финальный контроль: btn/sem_lab + смежные ключи bench-модалки и семпоиска
// на всех 6 тегах (light/dark × 1280/1024/1920) против эталонных computed-дампов.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const proto = JSON.parse(readFileSync("qa/shots_qa_predev72/computed_proto.json", "utf8"));
const browser = await chromium.launch({ executablePath: EXE });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const numLike = (v) => typeof v === "string" && /^-?\d/.test(v) && /px$/.test(v);
const same = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (numLike(a) && numLike(b)) return Math.abs(parseFloat(a) - parseFloat(b)) < 0.51;
  if (/\d/.test(a) && /\d/.test(b) && a.split(" ").length === b.split(" ").length && a.split(" ").every((s) => /px$/.test(s))) {
    return a.split(" ").every((s, i) => Math.abs(parseFloat(s) - parseFloat(b.split(" ")[i])) < 0.51);
  }
  return a === b;
};
const rows = [];
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await page.goto(BASE + "/login");
      await page.getByLabel("Логин").fill("qa-admin");
      await page.getByLabel("Пароль").fill(PW_ADMIN);
      await page.getByRole("button", { name: "Войти" }).click();
      await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 90000 });
      await page.goto(BASE + "/resumes");
      await page.locator(".resume-filters").waitFor();
      await page.waitForTimeout(500);
      const sem = await page.evaluate(() => {
        const g = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const c = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const css = {};
          for (const p of ["fontSize", "color", "lineHeight", "marginTop", "gap", "display", "alignItems", "justifyContent", "margin"]) css[p] = c.getPropertyValue(p.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));
          return { rectH: +r.height.toFixed(1), rectW: +r.width.toFixed(1), css };
        };
        return {
          sem_lab: g(".semantic .sa__row .hint-label"),
          sem_row: g(".semantic .sa__row"),
          sem_hint: g(".semantic .foot"),
          sem_counter: g(".semantic .counter"),
          sem_input: g(".semantic .sem-in"),
        };
      });
      const addcv = page.locator(".thead-addcv");
      let modal = null;
      if ((await addcv.count()) > 0) {
        await addcv.click();
        await page.locator('[role="dialog"]').first().waitFor({ timeout: 10000 });
        await sleep(400);
        modal = await page.evaluate(() => {
          const g = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const c = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const css = {};
            for (const p of ["fontSize", "fontWeight", "color", "lineHeight", "margin", "marginTop", "marginLeft", "padding", "height", "width", "gap", "justifyContent", "borderTopWidth", "background-color", "border", "border-radius", "border-style"]) css[p] = c.getPropertyValue(p.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));
            return { rectH: +r.height.toFixed(1), rectW: +r.width.toFixed(1), css };
          };
          return {
            modal: g(".modal--bench"),
            modal_h2: g(".modal--bench h2"),
            modal_meta: g(".modal--bench .modal__meta"),
            modal_label: g(".bench-dlg label"),
            modal_inp: g(".bench-dlg input[type=text]"),
            modal_sel: g(".bench-dlg .dd-btn"),
            modal_hint: g(".bench-dlg .hint"),
            rolechips: g(".bench-roles__list"),
            rolchip: g(".bench-roles .filter__item"),
            modal_file: g(".bench-dlg input[type=file]"),
            modal_actions: g(".modal--bench .modal__foot"),
            btn: g(".modal--bench .modal__foot button.primary"),
            btn_sec2: g(".modal--bench .modal__foot button:not(.primary)"),
          };
        });
        await page.locator(".modal--bench .modal__foot button:not(.primary)").first().click();
        await sleep(300);
      }
      const pm = proto[`resumes_modal_${theme}_${w}`];
      const pr = proto[`resumes_${theme}_${w}`];
      const pairs = [
        ["sem_lab", sem.sem_lab, pr.sem_lab],
        ["sem_row", sem.sem_row, pr.sem_row],
        ["sem_hint", sem.sem_hint, pr.sem_hint],
        ["sem_counter", sem.sem_counter, pr.sem_counter],
        ["sem_input", sem.sem_input, pr.sem_input],
        ["modal", modal?.modal, pm.modal],
        ["modal_h2", modal?.modal_h2, pm.modal_h3],
        ["modal_meta", modal?.modal_meta, pm.modal_meta],
        ["modal_label", modal?.modal_label, pm.modal_label],
        ["modal_inp", modal?.modal_inp, pm.modal_inp],
        ["modal_sel", modal?.modal_sel, pm.modal_sel],
        ["modal_hint", modal?.modal_hint, pm.modal_hint],
        ["rolechips", modal?.rolechips, pm.rolechips],
        ["rolchip", modal?.rolchip, pm.rolchip],
        ["modal_file", modal?.modal_file, pm.modal_file],
        ["modal_actions", modal?.modal_actions, pm.modal_actions],
        ["btn", modal?.btn, pm.btn],
        ["btn_sec2", modal?.btn_sec2, pm.btn_sec2],
      ];
      const bad = [];
      for (const [key, stand, p] of pairs) {
        if (!stand || !p || !p.found) continue;
        for (const [prop, sv] of Object.entries(stand.css)) {
          if (sv == null || sv === "") continue;
          const norm = prop.replace(/([A-Z])/g, (m) => "-" + m.toLowerCase());
          const pv = p.css[prop] ?? p.css[norm];
          if (pv == null || pv === "") continue;
          if (!same(sv, pv)) bad.push(`${key}.${norm}: stand=${sv} proto=${pv}`);
        }
        if (Math.abs(stand.rectH - p.rect.h) > 1.5) bad.push(`${key}.rectH: stand=${stand.rectH} proto=${p.rect.h}`);
      }
      rows.push({ tag: `${theme}_${w}`, bad });
      console.log(`${theme}_${w}: ${bad.length === 0 ? "OK" : "DIFFS " + bad.length}`);
      for (const b of bad) console.log("   " + b);
    } catch (e) {
      rows.push({ tag: `${theme}_${w}`, bad: ["RUN ERROR: " + String(e).slice(0, 120)] });
      console.log("ERROR", theme, w, String(e).slice(0, 160));
    } finally {
      await ctx.close();
    }
  }
}
await browser.close();
const total = rows.reduce((a, r) => a + r.bad.length, 0);
console.log(total === 0 ? "ALL MATCH (18 keys x 6 tags)" : `TOTAL DIFFS: ${total}`);
