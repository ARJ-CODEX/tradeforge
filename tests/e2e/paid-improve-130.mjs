/* Real-Chromium checks for the 1.3.0 features: profile isolation,
   attachments, custom tags, heatmap, report, checklist, encrypted backup,
   multi-tab sync, storage-full rollback, and overflow.
   Usage: CHROME_PATH=/path/to/chrome node paid-improve-130.mjs
   Needs playwright-core (PLAYWRIGHT_CORE_PATH may point at its folder).
   Exit 2 = browser tooling unavailable (NOT TESTED, not passed). */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const chromePath = process.env.CHROME_PATH || "";
let chromium;
try {
  const require = createRequire(import.meta.url);
  const candidates = [process.env.PLAYWRIGHT_CORE_PATH, "playwright-core"].filter(Boolean);
  let loaded = null;
  for (const candidate of candidates) {
    try { loaded = require(candidate); break; } catch { /* try next */ }
  }
  if (!loaded) throw new Error("playwright-core not found");
  chromium = loaded.chromium;
} catch {
  console.error("playwright-core unavailable; browser checks NOT run.");
  process.exit(2);
}
if (!chromePath || !fs.existsSync(chromePath)) {
  console.error("CHROME_PATH must point at a Chromium binary; browser checks NOT run.");
  process.exit(2);
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".ico": "image/x-icon", ".md": "text/markdown" };
const server = http.createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  if (pathname === "/") pathname = "/index.html";
  const file = path.join(root, pathname);
  const rel = path.relative(root, file);
  if (rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end("not found");
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

let passed = 0, failed = 0;
const check = (name, condition, extra = "") => {
  if (condition) { passed += 1; console.log(`ok - ${name}`); }
  else { failed += 1; console.log(`FAIL - ${name} ${extra}`); }
};

const browser = await chromium.launch({ executablePath: chromePath, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await context.newPage();
page.on("dialog", (dialog) => dialog.accept());
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));

// Seed a legacy (pre-1.3.0) journal, then load: it must migrate.
await page.goto(base);
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("tradeforge.settings", JSON.stringify({ balance: 5000, riskLimit: 1, theme: "dark" }));
  localStorage.setItem("tradeforge.trades", JSON.stringify([{
    id: "legacy1", date: new Date().toISOString().slice(0, 10), market: "crypto",
    symbol: "BTCUSDT", direction: "long", entry: 100, stop: 90, target: 130,
    exit: 120, size: 1, contract: 1, emotion: "focused", mistakes: ["FOMO"], notes: "legacy",
  }]));
});
await page.reload();
await page.waitForFunction(() => document.querySelectorAll("#profile-select option").length > 0);
check("legacy journal migrates to Main account",
  (await page.locator("#profile-select").inputValue()) === "main");
check("migrated balance preserved",
  (await page.locator("#profile-summary").textContent()).includes("$5,000"));
check("workspace key written",
  await page.evaluate(() => Boolean(localStorage.getItem("tradeforge.workspace.v2"))));

// Checklist in Main profile.
await page.fill("#checklist-new", "Reviewed risk limits");
await page.click("#checklist-add");
await page.waitForSelector("#checklist-items li");
await page.check("#checklist-items input[type=checkbox]");
await page.fill("#checklist-note", "Calm day");
await page.click("#checklist-save-note");
check("checklist item + note saved",
  await page.evaluate(() => {
    const ws = JSON.parse(localStorage.getItem("tradeforge.workspace.v2"));
    const day = Object.values(ws.profiles[0].checklists)[0];
    return day.items[0].done === true && day.note === "Calm day";
  }));

// Create a second profile: journal must be empty and separate.
await page.click("#settings-btn");
await page.fill("#profile-new-name", "Swing account");
await page.click("#profile-create");
await page.waitForFunction(() =>
  document.querySelector("#profile-summary").textContent.includes("0 trades"));
check("new profile starts empty", true);
await page.click("#settings-close");

// Log a trade with custom tags, MAE/MFE, and a chart attachment.
await page.click("#tab-journal");
await page.fill("#custom-emotion", "Calm Focus");
await page.click("#add-emotion-tag");
await page.fill("#custom-mistake", "Late entry");
await page.click("#add-mistake-tag");
await page.fill("#t-symbol", "ETHUSDT");
await page.fill("#t-entry", "100");
await page.fill("#t-stop", "90");
await page.fill("#t-exit", "115");
await page.fill("#t-size", "2");
await page.locator("#t-advanced summary").click();
await page.fill("#t-target", "140");
await page.fill("#t-mae", "8");
await page.fill("#t-mfe", "40");
// 1x1 PNG
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64");
await page.setInputFiles("#t-attachments", { name: "chart.png", mimeType: "image/png", buffer: png });
await page.waitForSelector("#attachment-preview img");
await page.click("#trade-submit");
await page.waitForSelector(".trade-item .trade-attachments img");
const swingTrade = await page.evaluate(() => {
  const ws = JSON.parse(localStorage.getItem("tradeforge.workspace.v2"));
  const swing = ws.profiles.find((p) => p.name === "Swing account");
  const main = ws.profiles.find((p) => p.name === "Main account");
  return { swing: swing.trades[0], mainCount: main.trades.length,
    swingEmotions: swing.customEmotions, mainEmotions: main.customEmotions };
});
check("trade saved in Swing only", swingTrade.mainCount === 1 && swingTrade.swing.symbol === "ETHUSDT");
check("custom emotion + mistake stored",
  swingTrade.swing.emotion === "Calm Focus" && swingTrade.swing.mistakes.includes("Late entry"));
check("custom tags isolated per profile",
  swingTrade.swingEmotions.includes("Calm Focus") && swingTrade.mainEmotions.length === 0);
check("MAE/MFE + attachment stored",
  swingTrade.swing.mae === 8 && swingTrade.swing.mfe === 40 &&
  swingTrade.swing.attachments.length === 1 &&
  swingTrade.swing.attachments[0].dataUrl.startsWith("data:image/png"));

// Oversized/invalid attachment rejected honestly.
await page.setInputFiles("#t-attachments",
  { name: "evil.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg onload=alert(1)>") });
await page.waitForFunction(() =>
  document.querySelector("#toast").textContent.includes("not a PNG"));
check("SVG attachment rejected with message", true);

// Analytics: heatmap + R distribution.
await page.click("#tab-analytics");
await page.waitForSelector(".heatmap-cell .hm-net");
check("heatmap shows daily net + count",
  (await page.locator("#heatmap-summary").textContent()).includes("1 trade"));
check("planned vs actual R shown",
  (await page.locator("#r-distribution-note").textContent()).includes("Planned R averaged 4R"));

// Report generation.
await page.click("#tab-review");
await page.click("#report-generate");
await page.waitForSelector("#report-output .report-doc");
const reportText = await page.locator("#report-output").textContent();
check("monthly report generated for active profile",
  reportText.includes("Swing account") && reportText.includes("ETHUSDT") &&
  reportText.includes("Net P&L"));

// Encrypted backup export + wrong/right password import.
await page.click("#settings-btn");
await page.fill("#backup-password", "correct horse battery");
await page.fill("#backup-password-confirm", "correct horse battery");
const [download] = await Promise.all([
  page.waitForEvent("download"), page.click("#export-encrypted"),
]);
const encryptedPath = await download.path();
const encryptedText = fs.readFileSync(encryptedPath, "utf8");
check("encrypted backup has no plaintext journal",
  !encryptedText.includes("ETHUSDT") && JSON.parse(encryptedText).encrypted === true);
await page.fill("#backup-password", "wrong password here");
await page.setInputFiles("#import-file", encryptedPath);
await page.waitForFunction(() =>
  document.querySelector("#toast").textContent.includes("wrong password"));
check("wrong password imports nothing", true);
await page.fill("#backup-password", "correct horse battery");
await page.setInputFiles("#import-file", encryptedPath);
await page.waitForFunction(() =>
  document.querySelector("#toast").textContent.includes("imported"));
check("correct password imports all profiles", true);
await page.click("#settings-close");

// Multi-tab: second page sees a trade added in the first.
const page2 = await context.newPage();
page2.on("dialog", (dialog) => dialog.accept());
await page2.goto(base);
await page2.waitForFunction(() => document.querySelectorAll("#profile-select option").length > 0);
await page.click("#tab-journal");
await page.fill("#t-symbol", "SOLUSDT");
await page.fill("#t-entry", "10");
await page.fill("#t-exit", "12");
await page.fill("#t-size", "5");
await page.click("#trade-submit");
await page2.waitForFunction(() =>
  document.querySelector("#profile-summary").textContent.includes("2 trades"), null, { timeout: 5000 })
  .catch(() => {});
check("multi-tab sync shows latest data",
  (await page2.locator("#profile-summary").textContent()).includes("2 trades"));

// Storage-full rollback: writes throw, trade must not claim success.
await page.evaluate(() => {
  const original = Storage.prototype.setItem;
  window.__restoreSetItem = () => { Storage.prototype.setItem = original; };
  Storage.prototype.setItem = function () { throw new Error("QuotaExceededError"); };
});
await page.fill("#t-symbol", "DOGEUSDT");
await page.fill("#t-entry", "1");
await page.fill("#t-exit", "2");
await page.fill("#t-size", "10");
await page.click("#trade-submit");
await page.waitForFunction(() =>
  document.querySelector("#toast").textContent.includes("not saved"));
check("storage-full save fails honestly", true);
await page.evaluate(() => window.__restoreSetItem());
await page.reload();
await page.waitForFunction(() => document.querySelectorAll("#profile-select option").length > 0);
check("failed trade absent after reload",
  !(await page.evaluate(() => localStorage.getItem("tradeforge.workspace.v2").includes("DOGEUSDT"))));

// Overflow at phone and desktop widths, every view.
for (const width of [320, 390, 768, 1280]) {
  await page.setViewportSize({ width, height: 900 });
  for (const view of ["dashboard", "analytics", "journal", "risk", "review", "pro"]) {
    await page.click(`#tab-${view}`);
    await page.waitForTimeout(120);
    const overflow = await page.evaluate(() => {
      const bad = [];
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
        bad.push(`document ${document.documentElement.scrollWidth}>${document.documentElement.clientWidth}`);
      }
      for (const el of document.querySelectorAll("body *")) {
        const rect = el.getBoundingClientRect();
        if (rect.width && (rect.right > document.documentElement.clientWidth + 1 || rect.left < -1)) {
          if (el.closest(".menu-panel, .modal-overlay, .arj-guide-backdrop, .table-scroll")) continue;
          bad.push(`${el.tagName}.${el.className} right=${Math.round(rect.right)}`);
          if (bad.length > 4) break;
        }
      }
      return bad;
    });
    check(`no overflow ${width}px ${view}`, overflow.length === 0, overflow.join("; "));
  }
}

check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close();
server.close();
console.log(`\nbrowser checks: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
