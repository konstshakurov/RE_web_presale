// Pre.Dev-68: попарные сравнения «эталон | реализация» (qa/shots_predev68/pairs, не коммитятся).
// Эталон — design/KON-166/variant_a.html (пункты 1–4, 6) и design/KON-134/variant_a.html
// (мультичипы — референс для пункта 5). Реализация — QA-стенд :18080.
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const OUT = resolve(ROOT, "qa", "shots_predev68", "pairs");
const TMP = resolve(OUT, "_tmp");
mkdirSync(TMP, { recursive: true });
const env = Object.fromEntries(
  readFileSync(resolve(HERE, "..", "stand", ".qa.env"), "utf-8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const b = await chromium.launch();

async function newPage(theme, w, dsf = 1) {
  const ctx = await b.newContext({ baseURL: env.QA_BASE_URL, locale: "ru-RU", viewport: { width: w, height: 900 }, colorScheme: theme, deviceScaleFactor: dsf });
  const p = await ctx.newPage();
  return { ctx, p };
}

const pairs = [];

function addPair(name, title, left, right) {
  pairs.push({ name, title, left, right });
}

for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1024, 1920]) {
    // ---- Эталон ----
    {
      const { ctx, p } = await newPage(theme, w);
      await p.goto(`file:///${resolve(ROOT, "design", "KON-166", "variant_a.html").replace(/\\/g, "/")}?w=${w}`);
      await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${TMP}/eth_full_${theme}_${w}.png`, fullPage: true });
      await p.locator(".filters").screenshot({ path: `${TMP}/eth_filters_${theme}_${w}.png` });
      await p.locator("tr#cands-6009").screenshot({ path: `${TMP}/eth_cands_${theme}_${w}.png` });
      await p.locator(".pager").screenshot({ path: `${TMP}/eth_pager_${theme}_${w}.png` });
      await ctx.close();
    }
    // ---- Реализация ----
    {
      const { ctx, p } = await newPage(theme, w);
      await p.goto(env.QA_BASE_URL + "/login");
      await p.getByLabel("Логин").fill("qa-admin");
      await p.getByLabel("Пароль").fill(env.QA_LDAP_PW_ADMIN);
      await p.getByRole("button", { name: "Войти" }).click();
      await p.waitForURL((u) => !u.pathname.startsWith("/login"));
      await p.goto("/needs");
      await p.locator("table.needs tbody tr").first().waitFor({ timeout: 90000 });
      await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${TMP}/prod_full_${theme}_${w}.png`, fullPage: true });
      await p.locator(".nfilters").screenshot({ path: `${TMP}/prod_filters_${theme}_${w}.png` });
      await p.locator("button.cand-count").first().click();
      await p.locator(".cand-card").first().waitFor({ timeout: 120000 });
      await p.waitForTimeout(200);
      await p.locator("tr.needs__details", { has: p.locator(".cand-cards") }).first().screenshot({ path: `${TMP}/prod_cands_${theme}_${w}.png` });
      await p.locator(".pager--page").screenshot({ path: `${TMP}/prod_pager_${theme}_${w}.png` });
      await ctx.close();
    }
    addPair(`needs_full_${theme}_${w}`, `Потребности, целиком — ${w}px, ${theme === "light" ? "светлая" : "тёмная"} (эталон KON-166 | стенд)`, `eth_full_${theme}_${w}.png`, `prod_full_${theme}_${w}.png`);
    addPair(`filters_${theme}_${w}`, `Поиск и дата-диапазон — ${w}px, ${theme} (эталон раунд 9 | стенд)`, `eth_filters_${theme}_${w}.png`, `prod_filters_${theme}_${w}.png`);
    addPair(`cands_${theme}_${w}`, `Блок кандидатов — ${w}px, ${theme} (эталон | стенд)`, `eth_cands_${theme}_${w}.png`, `prod_cands_${theme}_${w}.png`);
    addPair(`pager_${theme}_${w}`, `Строка пейджера — ${w}px, ${theme} (эталон | стенд)`, `eth_pager_${theme}_${w}.png`, `prod_pager_${theme}_${w}.png`);
  }
}

// Пункт 5: роли-чипы против эталона семейства чипов (KON-166 «группы статусов» — те же
// утверждённые цвета: невыделенные #f7f9fe/--border, выделенные #d8e6fb/#1a66d9)
{
  const { ctx, p } = await newPage("light", 1280);
  await p.goto(`file:///${resolve(ROOT, "design", "KON-166", "variant_a.html").replace(/\\/g, "/")}?w=1280`);
  await p.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  await p.waitForTimeout(250);
  await p.locator(".chips").screenshot({ path: `${TMP}/eth_multichips_light.png` });
  await ctx.close();
  const { ctx: c2, p: p2 } = await newPage("light", 1280, 1);
  await p2.goto(env.QA_BASE_URL + "/login");
  await p2.getByLabel("Логин").fill("qa-admin");
  await p2.getByLabel("Пароль").fill(env.QA_LDAP_PW_ADMIN);
  await p2.getByRole("button", { name: "Войти" }).click();
  await p2.waitForURL((u) => !u.pathname.startsWith("/login"));
  await p2.goto("/resumes");
  await p2.locator("table.needs.resumes tbody tr").first().waitFor({ timeout: 90000 });
  const benchRow = p2.locator("table.needs.resumes tbody tr", { hasText: "Внешн. бэнч" }).first();
  await benchRow.locator("button.kebab").click();
  await p2.getByRole("menuitem", { name: "Редактировать" }).first().click();
  await p2.getByRole("dialog").waitFor({ timeout: 10000 });
  await p2.waitForTimeout(300);
  await p2.locator(".bench-roles").screenshot({ path: `${TMP}/prod_roles_light.png` });
  await p2.locator(".modal").screenshot({ path: `${TMP}/prod_bench_light.png` });
  await c2.close();
  addPair("roles_chips_light", "Пункт 5 — «Роли» чипами в ряд (референс: семейство чипов KON-166 | стенд)", "eth_multichips_light.png", "prod_roles_light.png");
  addPair("bench_modal_light", "Пункт 5 — bench-модалка целиком, светлая (стенд)", "prod_bench_light.png", "prod_bench_light.png");
}

await b.close();

// Сборка пар «эталон | реализация» — по одному PNG на пару
const pairHtml = (x) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
  body { font-family: system-ui, sans-serif; margin: 10px; background: #fff; }
  h2 { font-size: 14px; margin: 0 0 6px; }
  .imgs { display: flex; align-items: flex-start; gap: 8px; }
  img { max-width: 49.5%; border: 1px solid #999; }
</style></head><body><h2>${x.title}</h2><div class="imgs"><img src="_tmp/${x.left}"><img src="_tmp/${x.right}"></div></body></html>`;

const rb = await chromium.launch();
const rp = await (await rb.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.25 })).newPage();
for (const x of pairs) {
  const f = resolve(OUT, `p_${x.name}.html`);
  writeFileSync(f, pairHtml(x));
  await rp.goto(`file:///${f.replace(/\\/g, "/")}`);
  await rp.waitForTimeout(150);
  await rp.screenshot({ path: resolve(OUT, `${x.name}.png`), fullPage: true });
}
await rb.close();
console.log("pairs written:", pairs.length, "->", OUT);
