// Pre.UX-23: перерендер скриншотов эталона KON-134 variant_a («Сотрудники») после
// правки геометрии панели/счётчика по паттерну KON-167. Обновляются только
// существующие имена variant_a_*.png (набор состояний — как было).
// Запуск из корня репозитория: node scripts/ux23_shots.mjs
import { chromium } from "../qa/e2e/node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const base = "file:///" + process.cwd().replace(/\\/g, "/") + "/design/KON-134/variant_a.html";

const shots = [
  // default
  ...["light_1280", "light_1024", "dark_1280", "dark_1024"].map((s) => ({ f: "variant_a_default_" + s + ".png", q: "", ...w(s) })),
  // filtered: два статуса + РО
  ...["light_1280", "light_1024", "dark_1280", "dark_1024"].map((s) => ({ f: "variant_a_filtered_" + s + ".png", q: "st=Свободен|Коммерческий проект&ro=Павел Орлов", ...w(s) })),
  // empty (пусто при фильтрах)
  { f: "variant_a_empty_light_1024.png", q: "q=zzz&st=Свободен", w: 1024, theme: "light" },
  { f: "variant_a_empty_dark_1280.png", q: "q=zzz&st=Свободен", w: 1280, theme: "dark" },
  // error / loading списка
  { f: "variant_a_error_dark_1280.png", q: "state=error", w: 1280, theme: "dark" },
  { f: "variant_a_loading_dark_1280.png", q: "state=loading", w: 1280, theme: "dark" },
  // rofail: список РО не загрузился
  { f: "variant_a_rofail_light_1024.png", q: "romode=fail", w: 1024, theme: "light" },
  { f: "variant_a_rofail_dark_1280.png", q: "romode=fail", w: 1280, theme: "dark" },
  // noro / nonero: РО нет ни у кого
  ...["light_1280", "light_1024", "dark_1280", "dark_1024"].map((s) => ({ f: "variant_a_noro_" + s + ".png", q: "romode=none", ...w(s) })),
  { f: "variant_a_nonero_dark_1280.png", q: "romode=none", w: 1280, theme: "dark" },
  // longro: длинное имя РО
  ...["light_1280", "light_1024", "dark_1280", "dark_1024"].map((s) => ({ f: "variant_a_longro_" + s + ".png", q: "ro=Александр Константинович Вознесенский-Заречный&st=Свободен", ...w(s) })),
];

function w(s) { const [theme, ws] = s.split("_"); return { theme, w: Number(ws) }; }

for (const s of shots) {
  const params = new URLSearchParams(s.q || "");
  params.set("theme", s.theme);
  const page = await browser.newPage({ viewport: { width: s.w, height: 1000 } });
  await page.goto(base + "?" + params.toString());
  await page.waitForTimeout(300);
  await page.screenshot({ path: "design/KON-134/" + s.f, fullPage: true });
  await page.close();
  console.log("ok", s.f);
}
await browser.close();
