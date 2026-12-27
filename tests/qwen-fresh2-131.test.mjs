import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const desktop = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const H = "date,market,symbol,direction,entry,exit,size,notes\n";
const ROW = "2026-01-01,crypto,BTC,long,100,110,1,x\n";

test("A1 discard draft guards", () => {
  assert.match(app, /unsaved new-trade draft\. Discard it and edit/);
  assert.match(app, /function deleteProfile\(\) \{[\s\S]*?guardUnsavedForProfileSwitch/);
});
test("B1 chart keyboard data navigation", () => {
  assert.match(index, /equity-canvas[^>]*tabindex="0"/);
  assert.match(app, /ArrowRight/); assert.match(app, /Point \$\{equityNavIndex \+ 1\} of/);
});
test("B2 print honest, always regenerated", () => {
  assert.match(app, /function printReport\(\) \{\n  generateReport\(\);/);
  assert.match(app, /beforeprint/); assert.match(app, /print dialog did not open/);
  assert.match(app, /report-month.*report-year.*currentReport = null/s);
});
test("A3 desktop links allowlist", () => {
  assert.match(desktop, /arj-apps\.pages\.dev/); assert.match(desktop, /arj-donate\.pages\.dev/);
});
test("A4 CSV tab, duplicate header, wide row", () => {
  const tab = Core.parseCsvTrades(H.replaceAll(",", "\t") + ROW.replaceAll(",", "\t"), {});
  assert.equal(tab.trades.length, 1);
  assert.throws(() => Core.parseCsvTrades(H.replace("notes", "entry") + ROW, {}), /duplicate entry columns/);
  const wide = Core.parseCsvTrades(H + ROW.trim() + ",EXTRA\n", {});
  assert.equal(wide.trades.length, 0); assert.match(wide.rejected[0].error, /extra cells would be lost/);
});
test("A5 CSV BOM formula + pipe tag round-trip", () => {
  assert.match(Core.csvCell("\uFEFF=2+2"), /'/);
  const csv = Core.tradesToCsv([{ date: "2026-01-01", market: "crypto", symbol: "BTC",
    direction: "long", entry: 100, exit: 110, size: 1, contract: 1,
    emotion: "neutral", mistakes: ["a|b"], notes: "" }]);
  const back = Core.parseCsvTrades(csv, {});
  assert.deepEqual(back.trades[0].mistakes, []); // pipe tags are invalid; never split into two tags
});
test("A6 sync edit conflict warns and asks", () => {
  assert.match(app, /editConflictWarned/);
  assert.match(app, /changed in another tab after you started editing/);
});
