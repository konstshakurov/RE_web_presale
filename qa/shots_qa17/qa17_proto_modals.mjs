// Скриншоты мокапов модалок из прототипа KON-167 (элементы .scard[role=dialog])
import { chromium } from "../../qa/e2e/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";

const ROOT = "C:/Dev/GitHub/konstshakurov/RE_web_presale";
const EXE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
await page.goto(pathToFileURL(`${ROOT}/design/KON-167/archive_BF-13/variant_a.html`).href + "?w=1280&theme=light");
await page.waitForTimeout(400);
const cards = page.locator(".scard");
const n = await cards.count();
console.log("scards:", n);
for (let i = 0; i < n; i++) {
  const c = cards.nth(i);
  const label = await c.getAttribute("aria-labelledby");
  const text = (await c.innerText()).slice(0, 60).replace(/\n/g, " | ");
  console.log(i, label, text);
  await c.screenshot({ path: `qa/shots_qa17/proto/proto_kon167_modal_${label ?? i}.png` });
}
await browser.close();
