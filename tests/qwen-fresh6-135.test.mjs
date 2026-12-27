import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const bodyOf = (name, next) => app.slice(app.indexOf(`function ${name}`), app.indexOf(`function ${next}`));

test("chart lightbox: in-app dialog, no dead data-URL new-window links", () => {
  assert.ok(!app.includes("link.href = attachment.dataUrl"), "no data-url anchor");
  assert.ok(!/target\s*=\s*"_blank"[^;]*attachment/.test(app));
  for (const id of ["chart-lightbox", "chart-lightbox-img", "chart-lightbox-close",
    "chart-lightbox-prev", "chart-lightbox-next", "chart-lightbox-caption"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="chart-lightbox-title"/);
  // Both entry points open it: journal thumbnails and attachment preview.
  assert.equal((app.match(/openLightbox\(/g) || []).length >= 3, true);
  assert.match(app, /openLightbox\(trade\.attachments, index, view\)/);
  assert.match(app, /openLightbox\(pendingAttachments, index, view\)/);
  const open = bodyOf("openLightbox", "closeLightbox");
  assert.match(open, /lightboxReturnFocus/);
  assert.match(open, /chart-lightbox-close"\)\.focus\(\)/);
  const close = bodyOf("closeLightbox", "stepLightbox");
  assert.match(close, /removeAttribute\("src"\)/);
  assert.match(close, /lightboxReturnFocus\?\.focus/);
  // Escape closes lightbox before cancel-edit; arrows step; backdrop closes.
  const esc = app.slice(app.indexOf('document.addEventListener("keydown"'));
  assert.ok(esc.indexOf("closeLightbox") < esc.indexOf("cancelEdit"), "Escape priority");
  assert.match(app, /event\.target === \$\("chart-lightbox"\)\) closeLightbox/);
  assert.match(css, /\.chart-lightbox-card img \{[^}]*max-height: calc\(100dvh - 210px\)/);
  assert.match(css, /\.chart-lightbox\[hidden\] \{ display: none; \}/);
});

test("edit stale quote: save/cancel of an edit resets whole form incl quote", () => {
  const submit = bodyOf("submitTrade", "startEdit");
  assert.match(submit, /if \(existing\) clearTradeDraft\(\); else clearVolatileFields\(\);/);
  const cancel = bodyOf("cancelEdit", "duplicateTrade");
  assert.match(cancel, /clearTradeDraft\(\)/);
  assert.ok(!cancel.includes("clearVolatileFields"), "cancel must not keep stale quote");
  const clear = bodyOf("clearTradeDraft", "clearVolatileFields");
  assert.match(clear, /\$\("t-quote"\)\.value = "USD"/);
  assert.ok(clear.includes('"t-conversion"'), "conversion cleared");
  assert.ok(clear.includes('"t-symbol"'), "symbol cleared");
});
