// Pre.Dev-68: кнопки «Назначить»/«Резюме» в карточке внутреннего кандидата (1102)
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "..", "shots_predev68", "after");
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(
  readFileSync(resolve(HERE, "..", "stand", ".qa.env"), "utf-8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const b = await chromium.launch();
const ctx = await b.newContext({ baseURL: env.QA_BASE_URL, locale: "ru-RU", viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.goto("/login");
await p.getByLabel("Логин").fill("qa-admin");
await p.getByLabel("Пароль").fill(env.QA_LDAP_PW_ADMIN);
await p.getByRole("button", { name: "Войти" }).click();
await p.waitForURL((u) => !u.pathname.startsWith("/login"));
await p.goto("/needs");
await p.locator("table.needs tbody tr").first().waitFor({ timeout: 60000 });
// строка 1102 - «7 канд.»
const row = p.locator("table.needs tbody tr", { hasText: "рубли без признака НДС" }).first();
await row.locator("button.cand-count").click();
await p.locator(".cand-card").first().waitFor({ timeout: 120000 });
await p.waitForTimeout(300);
const assignCard = p.locator(".cand-card", { has: p.locator("button.btn-assign") }).first();
console.log("assign cards:", await p.locator(".cand-card", { has: p.locator("button.btn-assign") }).count());
await assignCard.screenshot({ path: `${OUT}/card_assign_zoom_light.png` });
await b.close();
