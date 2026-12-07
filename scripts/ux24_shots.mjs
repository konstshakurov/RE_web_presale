// Pre.UX-24: рендер эталонных скриншотов KON-169 («Сотрудники») —
// обе темы × 1280/1024/1920 × состояния default/filtered/empty/loading/error/longro
// + крупный план открытого dropdown «РО» (light, 1280).
// Запуск из корня репозитория/воркtree: node scripts/ux24_shots.mjs
// node_modules не в git — playwright-core берём из основной рабочей копии (только чтение).
import { chromium } from "file:///C:/Dev/GitHub/konstshakurov/RE_web_presale/qa/e2e/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const base = "file:///" + process.cwd().replace(/\\/g, "/") + "/design/KON-169/variant_a.html";

const STATES = [
  { name: "default", q: "" },
  { name: "filtered", q: "st=Свободен|Коммерческий проект&ro=Павел Орлов" },
  { name: "empty", q: "q=zzz&st=Свободен" },
  { name: "loading", q: "state=loading" },
  { name: "error", q: "state=error" },
  { name: "longro", q: "ro=Александр Константинович Вознесенский-Заречный&st=Свободен|Программа обучения|Внутренний проект|Выход новичка|Декрет" },
];
const WIDTHS = [1280, 1024, 1920];
const THEMES = ["light", "dark"];

for (const st of STATES) {
  for (const theme of THEMES) {
    for (const w of WIDTHS) {
      const params = new URLSearchParams(st.q);
      params.set("theme", theme);
      params.set("w", String(w));
      const file = `design/KON-169/variant_a_${st.name}_${theme}_${w}.png`;
      const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
      await page.goto(base + "?" + params.toString());
      await page.waitForTimeout(300);
      await page.screenshot({ path: file, fullPage: true });
      await page.close();
      console.log("ok", file);
    }
  }
}

// Крупный план: dropdown «РО» открыт (клик по кнопке), light, 1280
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(base + "?theme=light&w=1280");
  await page.waitForTimeout(300);
  await page.click("#roDD .dd-btn");
  await page.waitForTimeout(200);
  await page.screenshot({ path: "design/KON-169/variant_a_dd_open_light_1280.png", fullPage: true });
  await page.close();
  console.log("ok", "design/KON-169/variant_a_dd_open_light_1280.png");
}

await browser.close();
