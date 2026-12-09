// Pre.Dev-72: точечная проверка 2 замечаний QA — btn weight и sem_lab высота
// (стенд :18080, теги light/dark × 1280/1024/1920), сравнение с эталонными computed.
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
import { readFileSync } from "node:fs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const proto = JSON.parse(readFileSync("qa/shots_qa_predev72/computed_proto.json", "utf8"));
const browser = await chromium.launch({ executablePath: EXE });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
        const el = document.querySelector(".semantic .sa__row .hint-label");
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        const btn = el.querySelector(".hint-btn");
        const br = btn.getBoundingClientRect();
        return { h: +r.height.toFixed(1), fontSize: c.fontSize, color: c.color, icon: +br.width.toFixed(1) };
      });
      const addcv = page.locator(".thead-addcv");
      let btn = null;
      if ((await addcv.count()) > 0) {
        await addcv.click();
        await page.locator('[role="dialog"]').first().waitFor({ timeout: 10000 });
        await sleep(400);
        btn = await page.evaluate(() => {
          const el = document.querySelector(".modal--bench .modal__foot button.primary");
          const c = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return { fontWeight: c.fontWeight, fontSize: c.fontSize, height: +r.height.toFixed(1), padding: c.padding, bg: c.backgroundColor, color: c.color };
        });
        await page.locator(".modal--bench .modal__foot button:not(.primary)").first().click();
        await sleep(300);
      }
      const pk = proto[`resumes_modal_${theme}_1280`];
      const pbtn = pk.btn.css;
      const plab = proto[`resumes_${theme}_1280`].sem_lab;
      rows.push({
        tag: `${theme}_${w}`,
        sem_lab: { stand: sem, proto: { h: plab.rect.h, fontSize: plab.css.fontSize, color: plab.css.color } },
        btn: { stand: btn, proto: { fontWeight: pbtn.fontWeight, fontSize: pbtn.fontSize, bg: pbtn.backgroundColor, color: pbtn.color, padding: pbtn.padding } },
      });
      console.log(JSON.stringify(rows[rows.length - 1], null, 1));
    } catch (e) {
      console.log("ERROR", theme, w, String(e).slice(0, 160));
    } finally {
      await ctx.close();
    }
  }
}
await browser.close();
let ok = true;
for (const r of rows) {
  const semOk = Math.abs(r.sem_lab.stand.h - r.sem_lab.proto.h) < 1.5 && r.sem_lab.stand.fontSize === r.sem_lab.proto.fontSize && r.sem_lab.stand.color === r.sem_lab.proto.color;
  const btnOk = r.btn.stand && r.btn.stand.fontWeight === r.btn.proto.fontWeight && r.btn.stand.fontSize === r.btn.proto.fontSize && r.btn.stand.bg === r.btn.proto.bg && r.btn.stand.color === r.btn.proto.color && r.btn.stand.padding === r.btn.proto.padding;
  if (!semOk || !btnOk) { ok = false; console.log("MISMATCH", r.tag, JSON.stringify({ semOk, btnOk })); }
}
console.log(ok ? "ALL MATCH" : "MISMATCH FOUND");
