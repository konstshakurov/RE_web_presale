// Pre.QA-19: «нет данных» (FR-055 AC 4) на живом стенде + 403 не-админа (FR-051 AC 2–3).
// Статус-файл временно переносится, вкладка снимается, файл возвращается.
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const OUT = "qa/predev97_qa/";
const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"));
const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";

const apiUser = execFileSync("docker", ["compose", "exec", "-T", "api", "id", "-un"], { cwd: ROOT, encoding: "utf-8" }).trim();
const mv = (arg) => execFileSync("docker", ["compose", "exec", "-T", "-u", "root", "api", "sh", "-c",
  `sh -c "${arg.replace(/"/g, '\\"')}"`], { cwd: ROOT, encoding: "utf-8" });
// убрать файл (в root-каталог) и вернуть
execFileSync("docker", ["compose", "exec", "-T", "-u", "root", "api", "sh", "-c",
  "mkdir -p /opt/status_tmp && mv /opt/re_web_presale/app/backup_status.json /opt/status_tmp/"], { cwd: ROOT });

const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const findings = [];
function check(name, ok, note = "") { findings.push({ name, ok, note }); console.log(ok ? "PASS" : "FAIL", name, note); }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: "dark" });
const page = await ctx.newPage();
await page.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
await page.goto(`${BASE}/settings`);
await page.click('[role="tab"]:has-text("Бэкап")');
const stub = page.locator("text=Данные лога бэкапов недоступны");
await stub.waitFor({ timeout: 10000 });
check("«нет данных»: заглушка с объяснением показана", true);
check("«нет данных»: таблицы нет", (await page.locator('[aria-label="Лог бэкапов в OwnCloud"]').count()) === 0);
check("«нет данных»: кнопка экспорта работает", await page.locator('button:has-text("Экспорт архива")').isEnabled());
await page.screenshot({ path: `${OUT}stand_nodata_dark_1280.png`, fullPage: true });
await ctx.close();
await browser.close();

// вернуть файл (права api-пользователя)
execFileSync("docker", ["compose", "exec", "-T", "-u", "root", "api", "sh", "-c",
  `mv /opt/status_tmp/backup_status.json /opt/re_web_presale/app/ && chown -R ${apiUser} /opt/re_web_presale/app`], { cwd: ROOT });
console.log("status file restored");

// 403: сессия пользователя role=user (test_user_1) — прямой запрос к API
import { createHash, createHmac } from "node:crypto";
import { readFileSync as rf } from "node:fs";
import { Buffer } from "node:buffer";
const envLine = rf(`${ROOT}/.env`, "utf-8")
  .split(/\r?\n/)
  .find((l) => l.startsWith("APP_ENC_KEY="));
const enc = Buffer.from(envLine.split("=").slice(1).join("=").trim(), "base64");
const sid2 = "qa_user_session_" + Date.now();
const hash = createHash("sha256").update(sid2).digest("hex");
execFileSync("docker", ["compose", "exec", "-T", "db", "psql", "-U", "postgres", "-d", "app_db", "-c",
  `INSERT INTO app.app_session (session_hash, ldap_login, expires_at) VALUES (decode('${hash}','hex'), 'test_user_1', now() + interval '2 hours')`], { cwd: ROOT });
const res = await fetch(`${BASE}/api/cv/backup/status`, { headers: { Cookie: `re_session=${sid2}` } });
check("403 не-админу на GET /cv/backup/status (require_admin)", res.status === 403, String(res.status));
const res2 = await fetch(`${BASE}/api/cv/backup/export`, { method: "POST", headers: { Cookie: `re_session=${sid2}`, "Content-Type": "application/json", "X-CSRF-Token": createHmac("sha256", enc).update("csrf:" + sid2).digest("hex") }, body: JSON.stringify({ sections: ["employees"] }) });
check("403 не-админу на POST /cv/backup/export", res2.status === 403, String(res2.status));
execFileSync("docker", ["compose", "exec", "-T", "db", "psql", "-U", "postgres", "-d", "app_db", "-c",
  `DELETE FROM app.app_session WHERE session_hash = decode('${hash}','hex')`], { cwd: ROOT });

writeFileSync(`${OUT}nodata_findings.json`, JSON.stringify(findings, null, 2));
console.log(`\nNodata+403: ${findings.filter((f) => f.ok).length}/${findings.length} pass`);
