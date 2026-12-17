/* MiniMax-lesson regression tests (2026-12-17 audit).
   Grading, honestly:
   - REAL: real PNG bytes / real files on disk.
   - STATIC: source-text contracts only; they cannot prove runtime
     behaviour (computed styles, focus, overflow need a Chromium run;
     the Windows portable build needs a Windows host).
   - TODO: known gaps reproduced by these tests; they run and report
     as todo instead of failing the suite until fixed.
   TradeForge's desktop shell spawns no child processes, so the
   process-group/grandchild lessons are guarded by asserting that
   stays true; if spawning is ever added, real-spawn tests must
   come with it. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("STATIC back law: desktop close asks Stay/Exit, double-close guarded, dirty work warned, focus restored", () => {
  const main = read("desktop/main.js");
  assert.match(main, /w\.on\("close"/, "desktop window close intercepted");
  assert.match(main, /event\.preventDefault\(\)/, "close held until the user chooses");
  assert.match(main, /exitPromptOpen/, "second close while prompt is open is ignored, not stacked");
  assert.match(main, /allowClose = true/, "window closes only after Exit resolves true (or renderer failure)");
  assert.match(main, /__arjRequestExit/, "desktop shell asks the page first");
  assert.match(main, /will-prevent-unload/, "beforeunload cannot veto a confirmed Exit");
  const app = read("app.js");
  assert.match(app, /window\.__arjRequestExit/, "in-page exit prompt");
  assert.match(app, /window\.__arjBack/, "Android hardware Back handler");
  assert.match(app, /"Stay", "Exit"/, "Stay/Exit options");
  assert.match(app, /hasUnsavedWork\(\)/, "exit prompt warns when unsaved work would be lost");
  assert.match(app, /if \(open\) return Promise\.resolve\(false\)/,
    "double-open of the exit dialog resolves as Stay, never as Exit");
  assert.match(app, /lastFocus\.focus/, "focus returns to the pre-dialog element on Stay");
  assert.match(app, /event\.key === "Escape"|e\.key === "Escape"/, "Escape dismisses as Stay");
});

test("STATIC: desktop shell spawns no child processes (no zombie/orphan surface)", () => {
  const main = read("desktop/main.js");
  assert.doesNotMatch(main, /child_process|\bspawn\s*\(|\bexecFile\s*\(|\bexec\s*\(/,
    "if this ever fails, add real-spawn process-group/grandchild tests before shipping");
  assert.match(main, /window-all-closed[\s\S]*app\.quit\(\)/, "app quits when the last window closes");
  assert.match(main, /sandbox: true/);
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /nodeIntegration: false/);
});

test("STATIC: CSP forbids inline styles and no shipped JS/HTML uses style attributes", () => {
  const html = read("index.html");
  assert.match(html, /style-src 'self'/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
  // A style="width:37%" attribute is dropped by this CSP and the bar
  // renders at 100% — the GameBoostForge lesson. CSSOM writes
  // (el.style.width, cssText) are not parsed as attributes and are
  // the only permitted route; computed-style proof needs Chromium.
  for (const file of fs.readdirSync(root).filter((f) => /\.(js|html)$/.test(f))) {
    assert.doesNotMatch(read(file), /style\s*=\s*["']/, `${file} must not emit inline style attributes`);
  }
});

test("STATIC adversarial: import is busy-guarded against double-click and always re-enabled", () => {
  const app = read("app.js");
  assert.match(app, /importButton\.disabled = true/, "import disabled while busy");
  assert.match(app, /setAttribute\("aria-busy", "true"\)/);
  assert.match(app, /finally \{[\s\S]{0,400}classList\.remove\("is-busy"\)/,
    "busy state cleared in finally, even on failure");
  assert.match(app, /pagehide[\s\S]{0,300}clearTimeout\(toastTimer\)/,
    "timers cleared on pagehide so nothing fires into a dead page");
});

/* Minimal PNG alpha decoder (8-bit RGBA, the shipped icon format) so
   icon framing is verified from real pixels, not file names. */
function pngAlpha(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.readUInt32BE(0), 0x89504e47, `${file} is a PNG`);
  let offset = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (offset < data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.toString("ascii", offset + 4, offset + 8);
    const chunk = data.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = chunk.readUInt32BE(0); height = chunk.readUInt32BE(4);
      bitDepth = chunk[8]; colorType = chunk[9];
    } else if (type === "IDAT") idat.push(chunk);
    offset += 12 + length;
  }
  assert.equal(bitDepth, 8); assert.equal(colorType, 6, "expected RGBA icon");
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const alpha = new Uint8Array(width * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? line[x - 4] : 0, b = prev[x], c = x >= 4 ? prev[x - 4] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = (line[x] + predictor) & 0xff;
    }
    for (let x = 0; x < width; x++) alpha[y * width + x] = line[x * 4 + 3];
    prev = line;
  }
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha[y * width + x] > 8) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return { width, height, alpha, bbox: { minX, minY, maxX, maxY } };
}

test("REAL pixels: any-purpose and desktop icons are uncropped, centred, transparent-cornered", () => {
  for (const name of ["icon-192.png", "icon-512.png", "apple-touch-icon.png", "desktop/build/icon.png"]) {
    const icon = pngAlpha(path.join(root, name));
    assert.equal(icon.width, icon.height, `${name} square`);
    const { minX, minY, maxX, maxY } = icon.bbox;
    assert.ok(minX >= icon.width * 0.02 && minY >= icon.height * 0.02 &&
      maxX <= icon.width * 0.98 && maxY <= icon.height * 0.98,
      `${name} content keeps a margin so masks cannot crop it (bbox ${minX},${minY}-${maxX},${maxY}/${icon.width})`);
    assert.ok(Math.abs((minX + maxX) / 2 - icon.width / 2) <= icon.width * 0.03, `${name} centred horizontally`);
    assert.ok(Math.abs((minY + maxY) / 2 - icon.height / 2) <= icon.height * 0.03, `${name} centred vertically`);
    assert.equal(icon.alpha[0], 0, `${name} transparent corner (no white/off-white surround)`);
  }
});

test("REAL pixels: maskable icon is full-bleed opaque (fixed 2026-12-17)",
  () => {
    const maskable = pngAlpha(path.join(root, "icon-maskable-512.png"));
    assert.equal(maskable.width, 512);
    for (const corner of [0, 511, 511 * 512, 512 * 512 - 1]) {
      assert.equal(maskable.alpha[corner], 255,
        "maskable icon must be full-bleed so circle/squircle masks show no transparent gaps");
    }
    assert.ok(maskable.alpha.every((a) => a === 255),
      "maskable icon fully opaque; artwork sits in the central 66/108 safe zone on glossy black");
  });

test("REAL read-back: every desktop extraResource exists and the Windows target is declared", () => {
  const pkg = JSON.parse(read("desktop/package.json"));
  for (const file of pkg.build.files) {
    assert.ok(fs.existsSync(path.join(root, "desktop", file)), `desktop/${file} exists`);
  }
  for (const entry of pkg.build.extraResources) {
    for (const name of entry.filter || []) {
      assert.ok(fs.existsSync(path.resolve(root, "desktop", entry.from, name)),
        `extraResource ${name} exists`);
    }
  }
  assert.ok(pkg.build.win, "Windows desktop target declared");
  assert.ok(fs.existsSync(path.join(root, "desktop/build/icon.png")), "desktop icon exists");
});

test("Linux desktop target and Windows/Linux CI workflow declared (fixed 2026-12-17)",
  () => {
    const pkg = JSON.parse(read("desktop/package.json"));
    assert.ok(pkg.build.linux, "Linux desktop target declared (TradeForge is Android+Windows+Linux)");
    assert.deepEqual(pkg.build.linux.target, ["AppImage", "deb"],
      "Linux builds AppImage and deb");
    assert.ok(fs.existsSync(path.join(root, "desktop", pkg.build.linux.icon)),
      "Linux icon exists");
    assert.match(pkg.scripts["dist:linux"], /electron-builder --linux AppImage deb/);
    assert.ok(pkg.build.win, "Windows target still declared");
    const workflows = fs.readdirSync(path.join(root, ".github/workflows"));
    assert.ok(workflows.some((f) => /windows|linux|desktop/i.test(f)),
      "a CI workflow builds/tests the desktop shell");
  });
