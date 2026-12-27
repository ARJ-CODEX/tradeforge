import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

function bodyOf(name, next) {
  return app.slice(app.indexOf(`function ${name}`), app.indexOf(`function ${next}`));
}
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("B1: CSV append import preserves the unsaved draft and edit state", () => {
  const body = bodyOf("importFile", "shareWeekly");
  assert.match(body, /mode === "csv"\s*\?\s*" Your unsaved trade draft is kept exactly as typed\."/);
  assert.match(body, /Your unsaved trade draft will be discarded\./);
  const reset = body.slice(body.indexOf('if (mode !== "csv")'));
  assert.ok(reset.indexOf("clearTradeDraft()") > 0, "draft reset only inside non-CSV branch");
  assert.ok(!body.includes('mode !== "append"'), "dead append mode must not gate draft clearing");
});

test("B2: profile guard sees every draft field and discard resets all of them", () => {
  const dirty = bodyOf("isTradeDraftDirty", "guardUnsavedForProfileSwitch");
  for (const id of ["t-mae", "t-mfe", "t-conversion", "t-fees", "t-spread",
    "t-slippage", "t-funding", "t-market", "t-emotion", "t-date", "t-quote", "t-contract"]) {
    assert.ok(dirty.includes(`"${id}"`), `dirty check covers ${id}`);
  }
  assert.match(dirty, /selectedMistakes\.size/);
  assert.match(dirty, /currentDir !== "long"/);
  const guard = bodyOf("guardUnsavedForProfileSwitch", "afterProfileChange");
  assert.match(guard, /isTradeDraftDirty\(\)/);
  assert.match(guard, /custom-emotion/);
  assert.match(guard, /checklist-new/);
  const clear = bodyOf("clearTradeDraft", "clearVolatileFields");
  for (const id of ["t-conversion", "custom-emotion", "custom-mistake", "t-quote",
    "t-emotion", "t-market", "t-attachments"]) {
    assert.ok(clear.includes(`"${id}"`), `clear resets ${id}`);
  }
  assert.match(clear, /setDirection\("long"\)/);
  assert.match(clear, /delete \$\("t-contract"\)\.dataset\.touched/);
});

test("M1: chart marker uses original index, labels drawn, empty clears nav, slider semantics", () => {
  const draw = bodyOf("drawEquity", "drawTilt");
  assert.match(draw, /\.map\(\(point, index\) => \(\{ \.\.\.point, index \}\)\)/);
  assert.match(draw, /point\.index % step === 0/);
  assert.match(draw, /arc\(X\(equityNavIndex\)/);
  assert.match(draw, /points\.length === 1/);
  assert.match(draw, /equityPlotted = \[\];/);
  assert.match(draw, /fillText\(fmtMoney\(max\)/);
  assert.match(draw, /fillText\(points\[0\]\.date/);
  assert.match(draw, /aria-valuenow/);
  assert.match(draw, /aria-valuetext/);
  assert.match(index, /id="equity-canvas"[^>]*role="slider"/);
});

test("M2: light-theme text tokens and gradient buttons meet WCAG AA 4.5:1", () => {
  const light = css.slice(css.indexOf('[data-theme="light"]'), css.indexOf("/* ---------- Base"));
  const token = (name) => light.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`))[1];
  for (const name of ["--accent", "--gold-deep", "--success", "--neg"]) {
    assert.ok(contrast(token(name), "#F4F4F6") >= 4.5, `${name} on light bg`);
    assert.ok(contrast(token(name), "#FFFFFF") >= 4.5, `${name} on white`);
  }
  assert.ok(!css.includes("#FF1E3C"), "white-on-gradient start must not be 3.82:1 red");
  assert.ok(contrast("#FFFFFF", "#E50914") >= 4.5);
  assert.ok(!/color: #FF4D57/.test(css), "negative text uses theme token");
  assert.match(css, /\.arj-copy\{[^}]*color:var\(--text-2\)/);
});

test("M3: downloaded HTML report shares the exact table model with screen/print", () => {
  assert.match(app, /function reportTables\(report\)/);
  const gen = bodyOf("generateReport", "downloadReport");
  assert.match(gen, /for \(const table of reportTables\(report\)\) addTable\(table\);/);
  const dl = bodyOf("downloadReport", "printReport");
  assert.match(dl, /reportTables\(report\)\.map/);
  assert.ok(!dl.includes("stats.winRate"), "download must not hand-roll a partial summary");
  const model = bodyOf("reportTables", "generateReport");
  for (const title of ["Summary", "Daily totals", "Emotion performance",
    "Setup performance", "Most frequent mistakes", "Actual R distribution"]) {
    assert.ok(model.includes(`"${title}"`), title);
  }
  for (const row of ["Wins / losses / breakeven", "Profit factor", "Average R",
    "Recorded costs", "Best trade", "Worst trade", "Planned vs actual R", "Average MAE / MFE"]) {
    assert.ok(model.includes(`"${row}"`), row);
  }
});
