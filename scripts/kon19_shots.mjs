// Pre.UX-19: headless-скриншоты эталонных прототипов KON-166/167/168 (обе темы, 1280/1024).
// Запуск из корня репозитория: node scripts/kon19_shots.mjs
// KON-168 дополнительно: состояния вкладок Группы статусов / LLM / ROS (light, 1280).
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
await browser.close();
