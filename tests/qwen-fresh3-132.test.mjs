import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("same-id Edit asks before discarding unsaved changes", () => {
  assert.match(app, /editingId === trade\.id && tradeFormSnapshot\(\) !== editSnapshot/);
  assert.match(app, /Discard unsaved changes to this edit and reload the saved trade\?/);
});
test("profile change clears whole trade draft", () => {
  const body = app.slice(app.indexOf("function afterProfileChange"), app.indexOf("function switchProfile"));
  assert.match(body, /clearTradeDraft\(\)/);
  const clear = app.slice(app.indexOf("function clearTradeDraft"), app.indexOf("function clearVolatileFields"));
  for (const id of ["t-symbol","t-entry","t-exit","t-size","t-notes","t-setup"]) assert.ok(clear.includes(`"${id}"`), id);
  assert.match(body, /equityNavIndex = -1/);
});
test("deleteProfile only-profile check runs before discard guard", () => {
  const body = app.slice(app.indexOf("function deleteProfile"), app.indexOf("function checklistEntry"));
  assert.ok(body.indexOf("profiles.length <= 1") < body.indexOf("guardUnsavedForProfileSwitch"));
});
test("print CSS un-truncates scroll containers", () => {
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /html, body \{ height: auto !important/);
  assert.match(print, /\.app \{[^}]*overflow: visible !important/);
  assert.match(print, /break-inside: avoid/);
});
test("chart nav reaches every point with live region", () => {
  assert.match(app, /equityPlotted = points;/);
  assert.match(app, /Point \$\{equityNavIndex \+ 1\} of \$\{points\.length\}/);
  assert.match(app, /PageDown/); assert.match(app, /PageUp/);
  assert.match(index, /id="equity-summary" aria-live="polite"/);
});
