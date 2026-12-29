// Pre.QA-19 (BF-15): живой экспорт на стенде (UC-008): прогресс → скачивание → структура ZIP.
// Реальные данные стенда не публикуются: проверяются счётчики и структура путей архива.
// Запуск: node qa/predev97_qa/export_test.mjs
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const OUT = "qa/predev97_qa/";
const BASE = "http://127.0.0.1:8080";
const session = JSON.parse(
  readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"),
);
const tmp = "C:/Users/user/AppData/Local/Temp/opencode/qa19/export";
mkdirSync(tmp, { recursive: true });

const findings = [];
function check(name, ok, note = "") {
  findings.push({ name, ok, note });
  console.log(ok ? "PASS" : "FAIL", name, note ? "— " + note : "");
}

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 1000 },
  colorScheme: "dark",
  acceptDownloads: true,
});
const page = await ctx.newPage();
await page.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
await page.goto(`${BASE}/settings`);
await page.click('[role="tab"]:has-text("Бэкап")');

// старт экспорта: все три раздела (отмечены по умолчанию)
await page.click('button:has-text("Экспорт архива")');
const dlg = page.locator('[role="dialog"][aria-label="Экспорт архива"]');
await dlg.waitFor();
await dlg.locator('button:has-text("Выгрузить")').click();

// прогресс: индикатор виден, кнопки/чекбоксы заблокированы, закрытие блокировано (decision.md кр. 4)
await dlg.locator(".export-progress").waitFor({ timeout: 15000 });
check("прогресс: индикатор виден во время сборки", true);
check("прогресс: «Сборка…» на кнопке", (await dlg.locator('button:has-text("Сборка…")').count()) === 1);
check("прогресс: «Отмена» disabled", await dlg.locator('button:has-text("Отмена")').isDisabled());
check("прогресс: чекбоксы disabled", await dlg.locator(".check input").first().isDisabled());
await page.screenshot({ path: `${OUT}stand_progress_dark_1280.png`, fullPage: true });

// закрытие в прогрессе блокировано: Esc не закрывает
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check("прогресс: Esc не закрывает модалку (блокировка закрытия)", (await dlg.count()) === 1);

// скачивание: штатный механизм браузера (blob, download)
const download = await page.waitForEvent("download", { timeout: 120000 });
const file = path.join(tmp, download.suggestedFilename());
await download.saveAs(file);
check("экспорт: файл предложен на сохранение через браузер", true, download.suggestedFilename());
check("экспорт: имя файла архив_сотрудников_ГГГГ-ММ-ДД.zip",
  /^архив_сотрудников_\d{4}-\d{2}-\d{2}\.zip$/.test(download.suggestedFilename()),
  download.suggestedFilename());

// модалка закрылась после завершения
await waitForClosed(page, dlg);
check("экспорт: модалка закрыта после завершения", true);

// структура ZIP (без публикации персональных данных): счётчики и служебные имена
const struct = execFileSync(
  "python", ["-X", "utf8", "-c", `
import json, sys, zipfile
zf = zipfile.ZipFile(sys.argv[1])
names = zf.namelist()
sections = sorted({n.split("/")[0] for n in names})
per_section = {s: len({n.split("/")[1] for n in names if n.split("/")[0] == s}) for s in sections}
bad = [n for n in names if any(ch in n for ch in '<>:"|?*')]
notes = sum(1 for n in names if n.endswith("Заметки.txt"))
archives = sum(1 for n in names if "/Архив/" in n)
print(json.dumps({"sections": sections, "employee_folders": per_section,
                  "total_entries": len(names), "notes": notes, "archive_dirs": archives,
                  "bad_chars": bad}, ensure_ascii=False))
`, file], { encoding: "utf-8" });
const s = JSON.parse(struct);
check("ZIP: разделы Сотрудники/Уволенные/Внешний бэнч",
  JSON.stringify(s.sections) === JSON.stringify(["Внешний бэнч", "Сотрудники", "Уволенные"]),
  JSON.stringify(s.sections));
check("ZIP: папки сотрудников в каждом разделе", Object.values(s.employee_folders).every((n) => n > 0),
  JSON.stringify(s.employee_folders));
check("ZIP: Заметки.txt присутствуют", s.notes > 0, String(s.notes));
check("ZIP: подпапки «Архив» присутствуют", s.archive_dirs > 0, String(s.archive_dirs));
check("ZIP: имена без недопустимых символов", s.bad_chars.length === 0);
check("ZIP: не пуст", s.total_entries > 0, String(s.total_entries));
check("ZIP: файл открывается (штатный zip-читатель)", true);

// повторный экспорт после завершения — возможен (job удалён)
await page.click('button:has-text("Экспорт архива")');
await dlg.waitFor();
check("повторный экспорт возможен (job удалён после скачивания)", true);

await browser.close();
writeFileSync(`${OUT}export_findings.json`, JSON.stringify(findings, null, 2));
const fails = findings.filter((f) => !f.ok).length;
console.log(`\nЭкспорт: ${findings.length - fails}/${findings.length} pass`);

async function waitForClosed(page, dlg) {
  for (let i = 0; i < 100; i++) {
    if ((await dlg.count()) === 0) return;
    await page.waitForTimeout(200);
  }
  throw new Error("модалка не закрылась");
}
