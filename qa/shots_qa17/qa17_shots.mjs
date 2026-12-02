// Pre.QA-17 addendum: независимая визуальная проверка (QA) — собственные скриншоты.
// Стенд re_web_presale_qa (:18080), вход qa-admin. Не коммитится (qa/shots_qa17/).
// Запуск из корня репозитория: node qa/shots_qa17/qa17_shots.mjs
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";

const BASE = "http://127.0.0.1:18080";
const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";
const OUT = `${ROOT}/qa/shots_qa17`;
const PROTO = `${OUT}/proto`;
mkdirSync(OUT, { recursive: true });
mkdirSync(PROTO, { recursive: true });
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PW_ADMIN = "S5O2BexUQ5o4ENWU";
const NEED = "ANALYTICS-1104"; // потребность с сохранённым результатом (6 канд.)

const browser = await chromium.launch({ executablePath: EXE });

const combos = [];
for (const theme of ["light", "dark"]) for (const w of [1280, 1024]) combos.push({ theme, w });

// ---------- 1. Прототипы (эталоны) ----------
const protos = [
  ["KON-166", "needs"],
  ["KON-167", "resumes"],
  ["KON-168", "settings_ros"],
];
for (const [dir, name] of protos) {
  for (const { theme, w } of combos) {
    const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
    const href = pathToFileURL(`${ROOT}/design/${dir}/variant_a.html`).href + `?w=${w}&theme=${theme}`;
    await page.goto(href);
    if (name === "settings_ros") await page.locator('[data-tab="ros"]').click().catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${PROTO}/proto_${name}_${theme}_${w}.png`, fullPage: true });
    await page.close();
    console.log("proto", name, theme, w);
  }
}

// ---------- API-хелперы (вход/выход, переключение модели для stale) ----------
async function apiLogin() {
  const r = await fetch(BASE + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: "qa-admin", password: PW_ADMIN }),
  });
  const cookie = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const me = await (await fetch(BASE + "/api/auth/me", { headers: { cookie } })).json();
  return { cookie, csrf: me.csrf_token };
}
async function patchModel(model) {
  const { cookie, csrf } = await apiLogin();
  const H = { cookie, "X-CSRF-Token": csrf, "Content-Type": "application/json" };
  const r = await fetch(BASE + "/api/admin/llm/providers/1", {
    method: "PATCH", headers: H,
    body: JSON.stringify({ name: "Qwen (внутренняя)", url: "http://fake-llm:8080/v1",
      is_external: false, is_default: true, model, timeout_sec: 120 }),
  });
  console.log("patchModel", model, "->", r.status);
}

// ---------- 2. Скриншоты приложения ----------
async function login(page) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Логин").fill("qa-admin");
  await page.getByLabel("Пароль").fill(PW_ADMIN);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForTimeout(800);
}

for (const { theme, w } of combos) {
  const tag = `${theme}_${w}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
  const page = await ctx.newPage();
  try {
    await login(page);

    // --- Потребности: раскрытый блок кандидатов (чистое состояние, не stale) ---
    await page.goto(BASE + "/needs");
    const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
    await btn.waitFor();
    await btn.click();
    await page.locator(".candidates-block .cand-card").first().waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/needs_${tag}.png`, fullPage: true });
    console.log("app needs", tag);

    // --- Настройки / ROS ---
    await page.goto(BASE + "/settings");
    await page.getByRole("tab", { name: "ROS" }).click();
    await page.locator(".ros-grid input").first().waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/settings_ros_${tag}.png`, fullPage: true });
    console.log("app settings_ros", tag);

    // --- Резюме: страница (фильтры + карточки CV) ---
    await page.goto(BASE + "/resumes");
    await page.locator(".resume-filters").waitFor();
    await page.locator(".file").first().waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/resumes_${tag}.png`, fullPage: true });
    console.log("app resumes", tag);

    // --- Модалка «Добавить кандидата внешнего бэнча» ---
    await page.locator(".btn-addcv").click();
    await page.getByRole("dialog", { name: "Добавить кандидата внешнего бэнча" }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/bench_modal_${tag}.png` });
    console.log("app bench_modal", tag);
  } catch (e) {
    console.log("ERROR", tag, String(e).slice(0, 300));
  } finally {
    await ctx.close();
  }
}

// ---------- 3. Состояние «Результат устарел!»: временно сменить модель LLM ----------
await patchModel("fake-qwen-stale");
try {
  for (const { theme, w } of combos) {
    const tag = `${theme}_${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme, locale: "ru-RU" });
    const page = await ctx.newPage();
    try {
      await login(page);
      await page.goto(BASE + "/needs");
      const btn = page.locator(`button.cand-count[aria-label*="${NEED}"]`);
      await btn.waitFor();
      await btn.click();
      await page.locator(".candidates-block .cand-card").first().waitFor();
      await page.locator(".calc-stale").waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/needs_stale_${tag}.png`, fullPage: true });
      console.log("app needs_stale", tag);
    } catch (e) {
      console.log("ERROR stale", tag, String(e).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }
} finally {
  await patchModel("fake-qwen"); // вернуть исходную модель стенда
}
await browser.close();
console.log("done");
