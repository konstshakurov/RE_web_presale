// Pre.UX-22 (07.12.2026): перерендер эталонных скриншотов KON-166/167/168 после
// возврата высоты шапки к 64px + кадры открытого popup-календаря (KON-166).
// Запуск из корня репозитория: node scripts/ux22_shots.mjs
import { chromium } from "../qa/e2e/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const base = "file:///" + process.cwd().replace(/\\/g, "/") + "/";

async function shot(url, path, w) {
  const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
  await page.goto(url);
  await page.waitForTimeout(250);
  await page.screenshot({ path, fullPage: true });
  await page.close();
  console.log("ok", path);
}

// Базовые экраны: обе темы × 1280/1024 (шапка 64px)
for (const [dir, page, prefix] of [
  ["design/KON-166/", "variant_a.html", "variant_a_needs"],
  ["design/KON-167/", "variant_a.html", "variant_a_resumes"],
  ["design/KON-168/", "variant_a.html", "variant_a_settings"],
]) {
  for (const theme of ["light", "dark"]) {
    for (const w of [1280, 1024]) {
      await shot(`${base}${dir}${page}?w=${w}&theme=${theme}`, `${dir}${prefix}_${theme}_${w}.png`, w);
    }
  }
}

// KON-168: состояния вкладок (light, 1280)
for (const tab of ["groups", "llm", "ros"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(`${base}design/KON-168/variant_a.html?w=1280&theme=light`);
  await page.click(`#tabbtn-${tab}`);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `design/KON-168/variant_a_settings_${tab}_light_1280.png`, fullPage: true });
  await page.close();
  console.log("ok", `design/KON-168/variant_a_settings_${tab}_light_1280.png`);
}

// Крупные планы открытого демо-dropdown (light, 1280) — состояния статично открыты
for (const [dir, out] of [
  ["design/KON-166/", "variant_a_needs_dropdown_open_light_1280.png"],
  ["design/KON-167/", "variant_a_resumes_dropdown_open_light_1280.png"],
  ["design/KON-168/", "variant_a_settings_dropdown_open_light_1280.png"],
]) {
  await shot(`${base}${dir}variant_a.html?w=1280&theme=light`, `${dir}${out}`, 1280);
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
