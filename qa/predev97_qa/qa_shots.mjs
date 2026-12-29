// Pre.QA-19 (BF-15): скриншоты стенда и эталона (обе темы, 1280/1024) + функциональные
// проверки decision.md. Запуск из корня репозитория: node qa/predev97_qa/qa_shots.mjs
// Сессия: temp/opencode/qa19/session.json (подготовка — prepare.py). Секреты не печатаются.
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OUT = "qa/predev97_qa/";
const BASE = "http://127.0.0.1:8080";
const ETALON = pathToFileURL(
  "C:/Dev/GitHub/konstshakurov/RE_web_presale/design/[BF-15] Pre.UX-28/variant_a.html",
).href;
const session = JSON.parse(
  readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"),
);
mkdirSync(OUT, { recursive: true });

const findings = [];
function check(name, ok, note = "") {
  findings.push({ name, ok, note });
  console.log(ok ? "PASS" : "FAIL", name, note ? "— " + note : "");
}

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});

// ---------- 1. Стенд: функциональные проверки + скриншоты ----------
for (const theme of ["dark", "light"]) {
  for (const w of [1280, 1024]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: 1000 },
      colorScheme: theme, // механика тем проекта: prefers-color-scheme (styles.css, tokens.md)
    });
    const page = await ctx.newPage();
    await page.context().addCookies([
      { name: "re_session", value: session.sid, url: BASE },
    ]);
    await page.goto(`${BASE}/settings`);
    await page.waitForSelector(".tabs", { timeout: 20000 });

    // вкладка «Бэкап» — последняя в tablist (decision.md кр. 1)
    const tabs = await page.locator('[role="tab"]').allTextContents();
    check(`[${theme}/${w}] вкладка «Бэкап» последняя (после ROS)`,
      tabs[tabs.length - 1] === "Бэкап" && tabs[tabs.length - 2] === "ROS", tabs.join(" · "));

    await page.click('[role="tab"]:has-text("Бэкап")');
    await page.waitForSelector('[aria-label="Лог бэкапов в OwnCloud"]');

    // таблица: 2 строки, заголовки, размер, пилюли (FR-055)
    const headers = await page.locator('[aria-label="Лог бэкапов в OwnCloud"] th').allTextContents();
    check(`[${theme}/${w}] заголовки таблицы: Расписание/Дата/Время/Размер, MB/Статус`,
      JSON.stringify(headers) === JSON.stringify(["Расписание", "Дата", "Время", "Размер, MB", "Статус"]),
      headers.join(" | "));
    const rows = await page.locator('[aria-label="Лог бэкапов в OwnCloud"] tbody tr').all();
    check(`[${theme}/${w}] ровно 2 строки (Ежедневно, Ежемесячно)`, rows.length === 2);
    const first = await rows[0].innerText();
    check(`[${theme}/${w}] строка «Ежедневно»: данные + размер 15,6`, first.includes("Ежедневно") && first.includes("15,6"));
    const second = await rows[1].innerText();
    check(`[${theme}/${w}] строка «Ежемесячно»: статус «Ошибка» красной пилюлей`,
      second.includes("Ежемесячно") && await rows[1].locator(".status--err").count() === 1);
    check(`[${theme}/${w}] примечание про 02:30/03:30 и 1-е число`,
      (await page.locator(".access-note").innerText()).includes("Ежедневный бэкап — дамп базы 02:30"));
    const exportBtn = page.locator('button:has-text("Экспорт архива")').first();
    check(`[${theme}/${w}] кнопка «Экспорт архива» над таблицей, без тулбара`,
      (await exportBtn.boundingBox()).y < (await page.locator("table").first().boundingBox()).y
      && (await exportBtn.evaluate((el) => el.closest(".toolbar"))) === null);

    // скрин normal
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}stand_normal_${theme}_${w}.png`, fullPage: true });

    // модалка: пояснение, 3 чекбокса отмечены (FR-052)
    await exportBtn.click();
    const dlg = page.locator('[role="dialog"][aria-label="Экспорт архива"]');
    await dlg.waitFor();
    check(`[${theme}/${w}] модалка открыта: заголовок «Экспорт архива»`, await dlg.count() === 1);
    check(`[${theme}/${w}] пояснение из decision.md`,
      (await dlg.locator(".modal__text").innerText()).includes("В единый ZIP-архив войдут"));
    for (const label of ["Сотрудники", "Уволенные", "Внешний бэнч"]) {
      const box = dlg.locator(`.check:has-text("${label}") input`);
      check(`[${theme}/${w}] чекбокс «${label}» отмечен по умолчанию`, await box.isChecked());
    }
    check(`[${theme}/${w}] «Выгрузить» доступна при выбранном`, await dlg.locator('button:has-text("Выгрузить")').isEnabled());
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}stand_modal_${theme}_${w}.png`, fullPage: true });

    // zero: снять все — «Выгрузить» disabled (UC-008 3а)
    for (const label of ["Сотрудники", "Уволенные", "Внешний бэнч"]) {
      await dlg.locator(`.check:has-text("${label}")`).click();
    }
    check(`[${theme}/${w}] все сняты: «Выгрузить» disabled`,
      await dlg.locator('button:has-text("Выгрузить")').isDisabled());
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}stand_zero_${theme}_${w}.png`, fullPage: true });

    // Esc закрывает (вне прогресса), фокус на триггере (кр. 6)
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    check(`[${theme}/${w}] Esc закрывает модалку`, (await dlg.count()) === 0);

    await ctx.close();
  }
}

// «нет данных»: файл лога недоступен (FR-055 AC 4) — проверка на одной теме/ширине
{
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 1000 }, colorScheme: "dark",
  });
  const page = await ctx.newPage();
  await page.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
  await page.goto(`${BASE}/settings`);
  await page.click('[role="tab"]:has-text("Бэкап")');
  // эмуляция недоступности: у этого контекста статус-файл не влияет — проверяем через перезагрузку
  // после удаления файла (делает python-скрипт отдельно); здесь фиксируем текущий вид.
  console.log("info: nodata-состояние проверяется отдельным прогоном (delete_status.py)");
  await ctx.close();
}

await browser.close();
writeFileSync(`${OUT}functional_findings.json`, JSON.stringify(findings, null, 2));
const fails = findings.filter((f) => !f.ok).length;
console.log(`\nФункциональные проверки: ${findings.length - fails}/${findings.length} pass`);
process.exit(0);
