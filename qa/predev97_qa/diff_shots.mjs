// Pre.QA-19: машинный автодифф — скриншоты эталона и стенда ОДИНАКОВЫМИ клипами
// (область вкладки «Бэкап» без шапки; модалка по bounding box). Обе темы, 1280/1024.
// Сравнение — qa/predev97_qa/pixel_diff.py (Pillow). Запуск: node qa/predev97_qa/diff_shots.mjs
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { readFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OUT = "qa/predev97_qa/";
const BASE = "http://127.0.0.1:8080";
const ETALON_FILE = "C:/Users/user/AppData/Local/Temp/opencode/qa19/variant_a.html";
const ETALON = pathToFileURL(ETALON_FILE).href;
const session = JSON.parse(
  readFileSync("C:/Users/user/AppData/Local/Temp/opencode/qa19/session.json", "utf-8"),
);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});

// Клип «вкладка без шапки»: от верха .tabs до КОНЦА КОНТЕНТА вкладки (+12px запас),
// а не до scrollHeight — иначе в клип попадает пустая зона до высоты вьюпорта.
// Клип «содержимое вкладки»: от кнопки «Экспорт архива» (первичный элемент) до конца
// контента (+12px). Вкладки не сравниваются пиксельно (высота таб-строки на 3px отличается
// от эталона; состав/порядок/доступность вкладок — функциональные проверки).
async function contentClip(page) {
  const panelSel = (await page.locator('[data-panel="backup"]').count())
    ? '[data-panel="backup"]' : '#panel-backup';
  const btn = page.locator(panelSel + " button.primary, " + panelSel + " button.btn").first();
  const last = page.locator(panelSel + " > *:last-child");
  const btnBox = await btn.boundingBox();
  const bottom = await last.boundingBox();
  const top = btnBox.y;
  return { x: 0, y: top, width: 1232, height: bottom.y + bottom.height + 12 - top };
}
const modalClip = async (page) => page.locator(".modal").boundingBox();

for (const theme of ["dark", "light"]) {
  for (const w of [1280, 1024]) {
    // --- эталон ---
    const ctx1 = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: theme });
    const ep = await ctx1.newPage();
    await ep.goto(`${ETALON}?st=normal&theme=${theme}&w=${w}`);
    await ep.waitForTimeout(300);
    await ep.screenshot({ path: `${OUT}etalon_normal_${theme}_${w}.png`, clip: await contentClip(ep) });
    await ep.evaluate(() => { location.hash = ""; });
    // модалка (default: все чекбоксы) и zero
    await ep.goto(`${ETALON}?st=modal&theme=${theme}&w=${w}`);
    await ep.waitForTimeout(300);
    await ep.screenshot({ path: `${OUT}etalon_modal_${theme}_${w}.png`, clip: await modalClip(ep) });
    await ep.goto(`${ETALON}?st=zero&theme=${theme}&w=${w}`);
    await ep.waitForTimeout(300);
    await ep.screenshot({ path: `${OUT}etalon_zero_${theme}_${w}.png`, clip: await modalClip(ep) });
    await ep.goto(`${ETALON}?st=nodata&theme=${theme}&w=${w}`);
    await ep.waitForTimeout(300);
    await ep.screenshot({ path: `${OUT}etalon_nodata_${theme}_${w}.png`, clip: await contentClip(ep) });
    await ep.goto(`${ETALON}?st=logerr&theme=${theme}&w=${w}`);
    await ep.waitForTimeout(300);
    await ep.screenshot({ path: `${OUT}etalon_logerr_${theme}_${w}.png`, clip: await contentClip(ep) });
    await ctx1.close();

    // --- стенд ---
    const ctx2 = await browser.newContext({
      viewport: { width: w, height: 1000 }, colorScheme: theme,
    });
    const sp = await ctx2.newPage();
    await sp.context().addCookies([{ name: "re_session", value: session.sid, url: BASE }]);
    await sp.goto(`${BASE}/settings`);
    await sp.waitForSelector(".tabs");
    await sp.click('[role="tab"]:has-text("Бэкап")');
    await sp.waitForSelector('[aria-label="Лог бэкапов в OwnCloud"]');
    await sp.waitForTimeout(300);
    await sp.screenshot({ path: `${OUT}stand_normal_${theme}_${w}.png`, clip: await contentClip(sp) });
    await sp.click('button:has-text("Экспорт архива")');
    const dlg = sp.locator('[role="dialog"][aria-label="Экспорт архива"]');
    await dlg.waitFor();
    await sp.waitForTimeout(300);
    await sp.screenshot({ path: `${OUT}stand_modal_${theme}_${w}.png`, clip: await modalClip(sp) });
    for (const label of ["Сотрудники", "Уволенные", "Внешний бэнч"]) {
      await dlg.locator(`.check:has-text("${label}")`).click();
    }
    await sp.waitForTimeout(300);
    await sp.screenshot({ path: `${OUT}stand_zero_${theme}_${w}.png`, clip: await modalClip(sp) });
    await sp.keyboard.press("Escape");
    await sp.waitForTimeout(150);
    await ctx2.close();
  }
}
await browser.close();
console.log("shots done");
