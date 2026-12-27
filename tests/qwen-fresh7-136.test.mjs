import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const guide = readFileSync(new URL("../guide.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const bodyOf = (src, name, next) => src.slice(src.indexOf(`function ${name}`), src.indexOf(`function ${next}`));

test("lightbox Back law: topmost layer closes first on every Back path", () => {
  const goBack = bodyOf(app, "goBack", "openMenu");
  assert.ok(goBack.indexOf("chart-lightbox") < goBack.indexOf("settingsModal"),
    "in-app Back closes lightbox before settings/menu/edit/navigation");
  assert.match(goBack, /if \(!\$\("chart-lightbox"\)\.hidden\) return closeLightbox\(\);/);
  // Native/Android Back bridge checks the lightbox before exit.
  const bridge = app.slice(app.indexOf("window.__arjBack"));
  assert.ok(bridge.indexOf("chart-lightbox") < bridge.indexOf("showExit"),
    "hardware Back closes lightbox before exit dialog");
  assert.match(bridge, /if \(!\$\("chart-lightbox"\)\.hidden\) \{ closeLightbox\(\); return true; \}/);
  // Browser Back: opening pushes a same-hash entry, popstate closes and stays.
  const open = bodyOf(app, "openLightbox", "closeLightbox");
  assert.match(open, /history\.pushState\(\{ view: currentView, tfDepth: historyDepth, tfLightbox: true \}/);
  const close = bodyOf(app, "closeLightbox", "stepLightbox");
  assert.match(close, /if \(!fromHistory && history\.state\?\.tfLightbox\) history\.back\(\);/);
  const sync = bodyOf(app, "syncViewFromHistory", "window.addEventListener(\"hashchange\"");
  assert.match(sync, /closeLightbox\(true\);/);
  assert.match(sync, /if \(view === currentView\) return;/);
  // The click event must not reach closeLightbox as its fromHistory flag.
  assert.match(app, /chart-lightbox-close"\)\.addEventListener\("click", \(\) => closeLightbox\(\)\);/);
  assert.ok(!app.includes('addEventListener("click", closeLightbox)'));
});

test("guide markdown: tables, links, and comments render, never raw", () => {
  assert.match(guide, /arj-guide-table-wrap/);
  assert.match(guide, /document\.createElement\("table"\)/);
  assert.match(guide, /rowIndex === 0 \? "th" : "td"/);
  // Separator row and HTML comment markers are consumed, not rendered.
  assert.ok(guide.includes("/^[|\\s:-]+$/.test(line)"), "separator row consumed");
  assert.match(guide, /\/\^<!--\.\*-->\$\/\.test\(line\)/);
  // [text](url) links parsed; only official A.R.J targets become links.
  assert.match(guide, /mdLink/);
  assert.match(guide, /arj-donate\\\.pages\\\.dev/);
  assert.match(guide, /tradeforge\/blob\/main/);
  assert.match(guide, /rel = "noopener noreferrer"/);
  assert.match(css, /\.arj-guide-table-wrap \{ overflow-x: auto;/);
  assert.match(css, /\.arj-guide-body th, \.arj-guide-body td/);
});

test("deleted mid-edit: no silent draft loss, no resurrection, honest editor", () => {
  const del = bodyOf(app, "deleteTrade", "tradePassesFilters");
  assert.match(del, /deletingEdited/);
  assert.match(del, /unsaved changes; deleting also discards those changes/);
  assert.match(del, /Undo restores the saved trade, not the unsaved edit/);
  // Other-tab delete keeps draft attachments instead of dropping them.
  const sync = bodyOf(app, "syncFromStorage", "applyTheme");
  assert.ok(!sync.includes("pendingAttachments = []"),
    "other-tab delete must not silently drop chart images");
  assert.match(sync, /including chart images/);
  // Submit after deletion: no update claim, editor reset to new-trade draft.
  const submit = bodyOf(app, "submitTrade", "startEdit");
  assert.match(submit, /That trade no longer exists, so nothing was updated/);
  const missing = submit.slice(submit.indexOf("editingId && !existing"), submit.indexOf("normalizeTrade"));
  assert.match(missing, /trade-submit"\)\.textContent = "⚡ Log Trade"/);
  assert.match(missing, /trade-cancel-edit"\)\.hidden = true/);
  assert.match(missing, /editConflictWarned = false/);
});
