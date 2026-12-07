// Pre.UX-22: headless-скриншоты эталонных прототипов KON-166/167/168 (обе темы, 1280/1024).
// Pre.UX-25 (шеврон dd 12px): ширины расширены до 1280/1024/1920; dropdown_open — обе темы.
// Запуск из корня репозитория: node scripts/ux22_shots.mjs
// node_modules не в git (worktree) — playwright-core из основной копии (только чтение).
import { chromium } from "file:///C:/Dev/GitHub/konstshakurov/RE_web_presale/qa/e2e/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const base = "file:///" + process.cwd().replace(/\\/g, "/") + "/";
const WIDTHS = [1280, 1024, 1920];

async function shot(url, path, w) {
  const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
  await page.goto(url);
  await page.waitForTimeout(250);
  await page.screenshot({ path, fullPage: true });
  await page.close();
  console.log("ok", path);
}

// Базовые экраны: обе темы × 1280/1024/1920 (шапка 64px, dd-шеврон 12px)
for (const [dir, page, prefix] of [
  ["design/KON-166/", "variant_a.html", "variant_a_needs"],
  ["design/KON-167/", "variant_a.html", "variant_a_resumes"],
  ["design/KON-168/", "variant_a.html", "variant_a_settings"],
]) {
  for (const theme of ["light", "dark"]) {
    for (const w of WIDTHS) {
      await shot(`${base}${dir}${page}?w=${w}&theme=${theme}`, `${dir}${prefix}_${theme}_${w}.png`, w);
    }
  }
}

// KON-168: состояния вкладок (light, 1280) — как в предыдущих пакетах
for (const tab of ["groups", "llm", "ros"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(`${base}design/KON-168/variant_a.html?w=1280&theme=light`);
  await page.click(`#tabbtn-${tab}`);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `design/KON-168/variant_a_settings_${tab}_light_1280.png`, fullPage: true });
  await page.close();
  console.log("ok", `design/KON-168/variant_a_settings_${tab}_light_1280.png`);
}

// Крупные планы открытого демо-dropdown — ОБЕ темы × 1280/1024/1920 (состояния статично открыты)
for (const [dir, prefix] of [
  ["design/KON-166/", "variant_a_needs"],
  ["design/KON-167/", "variant_a_resumes"],
  ["design/KON-168/", "variant_a_settings"],
]) {
  for (const theme of ["light", "dark"]) {
    for (const w of WIDTHS) {
      await shot(`${base}${dir}variant_a.html?w=${w}&theme=${theme}`, `${dir}${prefix}_dropdown_open_${theme}_${w}.png`, w);
    }
  }
}

// Pre.UX-22: popup-календарь открыт (клик по полю дат), обе темы, 1280
for (const theme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(`${base}design/KON-166/variant_a.html?w=1280&theme=${theme}`);
  await page.click("#calField");
  await page.waitForTimeout(250);
  await page.screenshot({ path: `design/KON-166/variant_a_needs_calendar_open_${theme}_1280.png`, fullPage: true });
  await page.close();
  console.log("ok", `design/KON-166/variant_a_needs_calendar_open_${theme}_1280.png`);
}

await browser.close();
