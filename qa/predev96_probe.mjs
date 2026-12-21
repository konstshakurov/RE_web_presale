// Pre.Dev-96: проба QA-стенда :18080 — данные для состояний эталона BF-14.
// Пароль qa-admin из qa/stand/.qa.env (QA_LDAP_PW_ADMIN); значения секретов не печатаются.
import { readFileSync } from "node:fs";
import { chromium } from "./e2e/node_modules/playwright-core/index.mjs";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:18080";
const env = Object.fromEntries(
  readFileSync("qa/stand/.qa.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const pw = env.QA_LDAP_PW_ADMIN;

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: "light", locale: "ru-RU" });
await page.goto(BASE + "/login");
await page.getByLabel("Логин").fill("qa-admin");
await page.getByLabel("Пароль").fill(pw);
await page.getByRole("button", { name: "Войти" }).click();
await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 });
console.log("logged in (login hidden)");

const info = await page.evaluate(async () => {
  const get = async (url, opts) => {
    const r = await fetch(url, { credentials: "same-origin", ...opts });
    return { status: r.status, body: await r.json() };
  };
  const needs = await get("/api/sync/needs?group=all&limit=10&offset=0");
  const picker = await get("/api/needs/match-picker");
  const providers = await get("/api/llm/providers");
  const list = Array.isArray(picker.body) ? picker.body : picker.body?.items ?? [];
  const withCv = list.filter((p) => p.has_main_cv);
  const noCv = list.filter((p) => !p.has_main_cv);
  const statuses = {};
  for (const p of list) statuses[p.status] = (statuses[p.status] ?? 0) + 1;
  return {
    needs: (needs.body?.items ?? []).map((n) => ({ key: n.jira_key, status: n.status })),
    needsTotal: needs.body?.total,
    pickerStatus: picker.status,
    pickerRaw: JSON.stringify(picker.body).slice(0, 200),
    pickerTotal: list.length,
    withCv: withCv.slice(0, 5).map((p) => ({ key: p.employee_key, name: p.full_name, status: p.status })),
    noCv: noCv.slice(0, 5).map((p) => ({ key: p.employee_key, name: p.full_name, status: p.status })),
    dismissedInList: list.some((p) => p.status === "Уволен"),
    statuses,
    providers: providers.body,
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
