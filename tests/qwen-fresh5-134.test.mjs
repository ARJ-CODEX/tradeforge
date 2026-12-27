import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const desktop = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
const lock = JSON.parse(readFileSync(new URL("../desktop/package-lock.json", import.meta.url), "utf8"));

function bodyOf(name, next) {
  return app.slice(app.indexOf(`function ${name}`), app.indexOf(`function ${next}`));
}
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

test("yearly report: pre-filled month must not overwrite chosen year", () => {
  const body = bodyOf("reportPeriod", "reportTitle");
  assert.match(body, /kind === "month" && \/\^\\d\{4\}-\\d\{2\}\$\/\.test\(monthValue\)/);
  assert.match(body, /let year = Number\(\$\("report-year"\)\.value\)/);
});

test("chart nav: starts at reported last point, Up/Down, nav point drawn", () => {
  const draw = bodyOf("drawEquity", "drawTilt");
  assert.match(draw, /point\.index === equityNavIndex/);
  const handler = app.slice(app.indexOf('$("equity-canvas").addEventListener'));
  assert.match(handler, /const current = equityNavIndex < 0 \? equityPlotted\.length - 1 : equityNavIndex/);
  assert.match(handler, /"ArrowRight" \|\| event\.key === "ArrowUp"/);
  assert.match(handler, /"ArrowLeft" \|\| event\.key === "ArrowDown"/);
  assert.ok(!handler.slice(0, 900).includes("equityNavIndex + 1"), "Right must not jump from unset to point 1 via -1+1");
});

test("contrast: brand/negative text AA both themes, light secondary + gold outline", () => {
  assert.match(css, /\.brand-accent \{ color: var\(--neg\); \}/);
  assert.match(css, /\.stat-value\.negative \{ background: none; color: var\(--neg\); \}/);
  assert.ok(contrast("#FF4D57", "#16161B") >= 4.5, "dark neg on dark bg");
  assert.ok(contrast("#B00020", "#F4F4F6") >= 4.5, "light neg on light bg");
  const light = css.slice(css.indexOf('[data-theme="light"]'), css.indexOf("/* ---------- Base"));
  const token = (n) => light.match(new RegExp(`${n}:\\s*(#[0-9A-Fa-f]{6})`))[1];
  assert.ok(contrast(token("--text-2"), "#E8E8EC") >= 4.5, "light text-2 on bg-2");
  assert.ok(contrast(token("--text-2"), "#FFFFFF") >= 4.5);
  assert.ok(contrast(token("--gold"), "#F4F4F6") >= 3, "light gold focus outline non-text");
  assert.ok(contrast("#16161C", token("--gold")) >= 4.5, "dark text on light gold bg");
});

test("beforeunload: hasUnsavedWork reuses full draft check", () => {
  const body = bodyOf("hasUnsavedWork", "renderAll");
  assert.match(body, /isTradeDraftDirty\(\)/);
  for (const id of ["custom-emotion", "custom-mistake", "checklist-new", "profile-name"]) {
    assert.ok(body.includes(`"${id}"`), `covers ${id}`);
  }
  assert.match(app, /addEventListener\("beforeunload"[\s\S]{0,120}hasUnsavedWork\(\)/);
});

test("windows asset: zip target + artifact name matches docs, Electron not EOL", () => {
  assert.match(desktop.scripts["dist:win"], /electron-builder --win zip/);
  assert.ok(!desktop.scripts["dist:win"].includes("portable"));
  assert.deepEqual(desktop.build.win.target, ["zip"]);
  assert.equal(desktop.build.win.artifactName, "TradeForge-${version}-windows-x64.${ext}");
  assert.equal(desktop.build.portable, undefined);
  const major = Number(lock.packages["node_modules/electron"].version.split(".")[0]);
  assert.ok(major >= 45, `electron ${major} must not be EOL 33`);
  assert.equal(desktop.version, "1.3.6");
  assert.equal(lock.version, "1.3.6");
});
