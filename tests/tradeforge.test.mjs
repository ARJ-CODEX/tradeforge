import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Core = require("../core.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const baseTrade = {
  id: "trade-1",
  date: "2026-12-14",
  market: "crypto",
  symbol: "BTCUSDT",
  direction: "long",
  setup: "breakout",
  entry: 100,
  stop: 90,
  target: 130,
  exit: 120,
  size: 2,
  contract: 1,
  emotion: "focused",
  mistakes: ["FOMO"],
  notes: "clean, quoted \"note\"",
};

test("settings are normalized and risk is bounded", () => {
  assert.deepEqual(Core.normalizeSettings({ balance: -5, riskLimit: 99, theme: "light" }), {
    balance: 10000,
    riskLimit: 10,
    theme: "light",
  });
  assert.equal(Core.normalizeSettings(null).theme, "dark");
});

test("trade normalization recomputes PnL and freezes snapshots", () => {
  const { trade, error } = Core.normalizeTrade(
    { ...baseTrade, pnl: 999999, balanceSnapshot: 5000, riskLimitSnapshot: 3 },
    { settings: { balance: 99999, riskLimit: 9 } }
  );
  assert.equal(error, undefined);
  assert.equal(trade.pnl, 40);
  assert.equal(trade.balanceSnapshot, 5000);
  assert.equal(Core.tradeRiskPct(trade, { balance: 1 }), 0.4);
});

test("hostile emotion and mistake values cannot survive normalization", () => {
  const payload = '<img src=x onerror="globalThis.pwned=true">';
  const { trade } = Core.normalizeTrade({
    ...baseTrade,
    emotion: payload,
    mistakes: [payload, "fomo", "FOMO"],
    setup: payload,
    notes: payload,
  });
  assert.equal(trade.emotion, "neutral");
  assert.deepEqual(trade.mistakes, ["FOMO"]);
  const app = read("app.js");
  assert.doesNotMatch(app, /emoList[\s\S]{0,500}innerHTML\s*=\s*`/);
  assert.doesNotMatch(app, /misList[\s\S]{0,500}innerHTML\s*=\s*`/);
  assert.match(app, /left\.textContent = leftText/);
});

test("strict validation rejects malformed trades and wrong-side stops", () => {
  const invalid = [
    { ...baseTrade, market: "options" },
    { ...baseTrade, symbol: "=HYPERLINK()" },
    { ...baseTrade, direction: "sideways" },
    { ...baseTrade, entry: 0 },
    { ...baseTrade, exit: -1 },
    { ...baseTrade, size: 0 },
    { ...baseTrade, contract: -1 },
    { ...baseTrade, date: "2026-02-30" },
    { ...baseTrade, stop: 110 },
    { ...baseTrade, direction: "short", stop: 90, target: 80 },
    { ...baseTrade, target: 90 },
    { ...baseTrade, fees: -1 },
  ];
  for (const raw of invalid) assert.ok(Core.normalizeTrade(raw).error, JSON.stringify(raw));
});

test("normalizeTrades dedupes fingerprints and repairs duplicate IDs", () => {
  const result = Core.normalizeTrades([
    baseTrade,
    { ...baseTrade, id: "another-id" },
    { ...baseTrade, id: "trade-1", symbol: "ETHUSDT", notes: "different" },
    { broken: true },
  ]);
  assert.equal(result.trades.length, 2);
  assert.equal(result.duplicates, 1);
  assert.equal(result.rejected.length, 1);
  assert.notEqual(result.trades[0].id, result.trades[1].id);
});

test("CSV parser handles quoted commas, quotes, and embedded newlines", () => {
  const rows = Core.parseCsv('a,b\r\n"one, two","say ""hi""\nnext"\r\n');
  assert.deepEqual(rows, [["a", "b"], ["one, two", 'say "hi"\nnext']]);
  assert.throws(() => Core.parseCsv('a,b\n"unclosed,2'), /unclosed/);
});

test("CSV export quotes fields and neutralizes spreadsheet formulas", () => {
  const { trade } = Core.normalizeTrade({
    ...baseTrade,
    setup: "=2+2",
    notes: "@SUM(A1:A2), \"quoted\"\nnext",
  });
  const csv = Core.tradesToCsv([trade]);
  assert.match(csv, /"'=2\+2"/);
  assert.match(csv, /"'@SUM/);
  assert.match(csv, /""quoted""/);
  for (const dangerous of ["=x", "+x", "-x", "@x", "\tx", "\rx", "\nx", "|x", "%x", "＝x"]) {
    assert.ok(Core.csvCell(dangerous).replace(/^"/, "").startsWith("'"), dangerous);
  }
  const roundTrip = Core.parseCsvTrades(csv);
  assert.equal(roundTrip.trades.length, 1);
  assert.equal(roundTrip.trades[0].setup, "=2+2");
  assert.equal(roundTrip.trades[0].notes, "@SUM(A1:A2), \"quoted\"\nnext");
});

test("CSV import validates rows, allowlists tags, and dedupes against existing data", () => {
  const csv = [
    "date,market,symbol,direction,setup,entry,stop,target,exit,size,contract,emotion,mistakes,notes",
    '2026-12-14,forex,USDJPY,short,"range, fade",150,151,148,149,0.1,100000,focused,FOMO|Injected,"note, with comma"',
    "2026-02-30,crypto,BTCUSDT,long,,100,90,120,110,1,1,neutral,,bad date",
    "2026-12-14,crypto,BTCUSDT,long,,100,90,120,110,-1,1,neutral,,bad size",
  ].join("\n");
  const first = Core.parseCsvTrades(csv, { settings: { balance: 10000, riskLimit: 2 }, snapshotBalance: true });
  assert.equal(first.trades.length, 1);
  assert.equal(first.rejected.length, 2);
  assert.deepEqual(first.trades[0].mistakes, ["FOMO"]);
  const second = Core.parseCsvTrades(csv, {
    existingFingerprints: first.trades.map(Core.tradeFingerprint),
  });
  assert.equal(second.trades.length, 0);
  assert.equal(second.duplicates, 1);
});

test("forex PnL and risk use explicit quote-currency conversion", () => {
  const { trade } = Core.normalizeTrade({
    ...baseTrade,
    market: "forex",
    symbol: "USDJPY",
    direction: "short",
    entry: 150,
    stop: 151,
    target: 148,
    exit: 149,
    size: 0.1,
    contract: 100000,
    quoteCurrency: "JPY",
    conversionRate: 1 / 150,
  });
  assert.ok(Math.abs(trade.pnl - 66.67) < 0.01);
  assert.ok(Math.abs(Core.tradeRiskAmount(trade) - 66.67) < 0.01);
});

test("Risk Gate is direction-aware and bounds risk", () => {
  assert.match(Core.calculateRisk({
    balance: 10000, riskPct: 11, market: "crypto", direction: "long", entry: 100, stop: 90,
  }).error, /no more than 10%/);
  assert.match(Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "crypto", direction: "long", entry: 100, stop: 110,
  }).error, /stop must be below/);
  assert.match(Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "crypto", direction: "short", entry: 100, stop: 110, target: 120,
  }).error, /target must be below/);
});

test("Risk Gate rounds stocks to whole shares and never exceeds budget", () => {
  const result = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "stocks", direction: "long",
    entry: 100, stop: 93, target: 121, estimatedCosts: 5,
  });
  assert.equal(result.size, 13);
  assert.ok(result.plannedRisk <= 100);
  assert.ok(result.rewardRisk > 2);
  assert.match(Core.calculateRisk({
    balance: 100, riskPct: 1, market: "stocks", direction: "long", entry: 100, stop: 90,
  }).error, /one whole share/);
});

test("Risk Gate converts non-USD forex quote currency and rounds lots down", () => {
  const missing = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "forex", direction: "short",
    entry: 150, stop: 151, quoteCurrency: "JPY",
  });
  assert.match(missing.error, /USD value/);
  const result = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "forex", direction: "short",
    entry: 150, stop: 151, target: 148, quoteCurrency: "JPY", conversionRate: 1 / 150,
  });
  assert.equal(result.size, 0.15);
  assert.ok(result.plannedRisk <= 100);
  assert.ok(result.rewardRisk > 1.9);
});

test("weekly review window excludes previous week and future trades", () => {
  const trades = [
    { date: "2026-12-13" }, // Sunday before
    { date: "2026-12-14" }, // Monday
    { date: "2026-12-16" }, // today in this fixture
    { date: "2026-12-17" }, // future
  ];
  assert.deepEqual(
    Core.tradesThisWeek(trades, new Date(2026, 11, 16, 12)).map((trade) => trade.date),
    ["2026-12-14", "2026-12-16"]
  );
});

test("tilt score uses latest ten by trade date, not insertion order", () => {
  const raw = Array.from({ length: 12 }, (_, index) => ({
    ...baseTrade,
    id: `t-${index}`,
    date: `2026-12-${String(index + 1).padStart(2, "0")}`,
    symbol: `S${index}`,
    mistakes: index < 2 ? ["FOMO"] : [],
    notes: `n${index}`,
  }));
  const { trades } = Core.normalizeTrades(raw);
  const newestFirst = [...trades].reverse();
  const score = Core.tiltScore(newestFirst, { balance: 10000, riskLimit: 2 });
  assert.equal(score.n, 10);
  assert.equal(score.violations, 0);
});

test("historical risk uses snapshot, not today's balance", () => {
  const { trade } = Core.normalizeTrade({
    ...baseTrade,
    mistakes: [],
    balanceSnapshot: 1000,
    riskLimitSnapshot: 1,
  });
  assert.equal(Core.tradeRiskPct(trade, { balance: 100000 }), 2);
  assert.equal(Core.isTiltTrade(trade, { balance: 100000, riskLimit: 10 }), true);
});

test("heavy normalization and CSV workload stays responsive", () => {
  const many = Array.from({ length: 10000 }, (_, index) => ({
    ...baseTrade,
    id: `bulk-${index}`,
    symbol: `S${index % 500}`,
    notes: `bulk ${index}, with comma`,
    entry: 100 + (index % 20),
    exit: 101 + (index % 20),
  }));
  const started = performance.now();
  const normalized = Core.normalizeTrades(many);
  const csv = Core.tradesToCsv(normalized.trades.slice(0, 5000));
  const parsed = Core.parseCsv(csv);
  const elapsed = performance.now() - started;
  assert.equal(normalized.trades.length, 10000);
  assert.equal(parsed.length, 5001);
  assert.ok(elapsed < 2500, `heavy workload took ${elapsed.toFixed(1)}ms`);
});

test("brand, license, navigation, and animation contracts are present", () => {
  const html = read("index.html");
  const css = read("style.css");
  const app = read("app.js");
  const license = read("LICENSE");
  assert.match(license, /^A\.R\.J Proprietary License/);
  assert.match(license, /All rights reserved/);
  assert.doesNotMatch(html + app + css, /ARJO|ARJ Forge|Brand License|exactly your risk/);
  assert.match(html, /id="menu-btn"[^>]+aria-expanded/);
  assert.match(html, /data-back/);
  assert.match(html, /id="settings-back"/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tabpanel"/);
  assert.match(app, /history\.pushState/);
  assert.match(app, /requestAnimationFrame/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /font-size: 16px/);
});

test("PWA and Electron hardening contracts are present", () => {
  const sw = read("sw.js");
  const manifest = JSON.parse(read("manifest.json"));
  const electron = read("desktop/main.js");
  const desktopPackage = JSON.parse(read("desktop/package.json"));
  assert.match(sw, /tradeforge-v3/);
  assert.match(sw, /response\.ok/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.equal(manifest.lang, "en");
  assert.ok(manifest.shortcuts.length >= 3);
  assert.match(electron, /nodeIntegration: false/);
  assert.match(electron, /contextIsolation: true/);
  assert.match(electron, /will-navigate/);
  assert.match(electron, /EXTERNAL_ALLOWLIST/);
  assert.ok(desktopPackage.build.extraResources[0].filter.includes("LICENSE"));
  assert.ok(desktopPackage.build.extraResources[0].filter.includes("core.js"));
});

test("Android workflow separates debug testing from stable-signed releases", () => {
  const workflow = read(".github/workflows/android.yml");
  assert.match(workflow, /ANDROID_KEYSTORE_BASE64/);
  assert.match(workflow, /assembleRelease/);
  assert.match(workflow, /TradeForge-android-debug\.apk/);
  assert.match(workflow, /permissions:\s*\n\s+contents: read/);
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /android\.permission\.INTERNET/);
  assert.doesNotMatch(workflow, /ARJ Forge|zero permissions|debug-signed.*release/i);
});

test("overflow-scale trades are rejected instead of producing Infinity PnL", () => {
  for (const raw of [
    { ...baseTrade, entry: 1, exit: 1e308, size: 1e308, stop: 0.5 },
    { ...baseTrade, fees: 1e308 },
    { ...baseTrade, contract: 1e308, size: 1e308 },
    { ...baseTrade, entry: 1e12, exit: 1e12, size: 1e12, stop: 1 },
  ]) assert.ok(Core.normalizeTrade(raw).error, JSON.stringify(raw));
  assert.match(Core.calculateRisk({
    balance: 1e308, riskPct: 1, market: "crypto", direction: "long", entry: 100, stop: 90,
  }).error, /supported range/);
});

test("rounding is symmetric for gains and losses", () => {
  assert.equal(Core.round(0.125, 2), 0.13);
  assert.equal(Core.round(-0.125, 2), -0.13);
  assert.equal(Core.round(2.675, 2), 2.68);
  assert.equal(Core.round(-2.675, 2), -2.68);
});

test("CSV export keeps negative numbers numeric but neutralizes formula text", () => {
  assert.equal(Core.csvCell(-123.45), "-123.45");
  assert.equal(Core.csvCell("-123.45"), "-123.45");
  assert.ok(Core.csvCell("-2+3").replace(/^"/, "").startsWith("'"));
  const { trade } = Core.normalizeTrade({ ...baseTrade, exit: 80 });
  assert.match(Core.tradesToCsv([trade]), /,-40,/);
});

test("stored-journal load preserves identical trades; imports still dedupe", () => {
  const kept = Core.normalizeTrades([baseTrade, { ...baseTrade, id: "copy" }], { dedupeFingerprints: false });
  assert.equal(kept.trades.length, 2);
  const imported = Core.normalizeTrades([baseTrade, { ...baseTrade, id: "copy" }]);
  assert.equal(imported.trades.length, 1);
  assert.equal(imported.duplicates, 1);
});

test("semicolon CSV with comma decimals imports correctly", () => {
  const csv = "date;market;symbol;direction;entry;stop;exit;size\n2026-12-14;crypto;BTCUSDT;long;100,5;90;110,5;2";
  const result = Core.parseCsvTrades(csv);
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].pnl, 20);
});

test("Risk Gate requires an explicit non-USD conversion rate", () => {
  const missing = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "forex", direction: "short",
    entry: 150, stop: 151, quoteCurrency: "JPY", conversionRate: "",
  });
  assert.match(missing.error, /USD value/);
  const journalMissing = Core.normalizeTrade(
    { ...baseTrade, market: "forex", symbol: "USDJPY", quoteCurrency: "JPY", conversionRate: "" },
    { requireConversionRate: true }
  );
  assert.match(journalMissing.error, /USD value/);
});

test("statistics include expectancy, averages, and extremes", () => {
  const { trades } = Core.normalizeTrades([
    baseTrade,
    { ...baseTrade, id: "t2", symbol: "ETHUSDT", exit: 80, notes: "loss" },
    { ...baseTrade, id: "t3", symbol: "SOLUSDT", exit: 100, notes: "flat" },
  ]);
  const stats = Core.computeStats(trades);
  assert.equal(stats.wins, 1);
  assert.equal(stats.losses, 1);
  assert.equal(stats.breakeven, 1);
  assert.equal(stats.expectancy, 0);
  assert.equal(stats.avgWin, 40);
  assert.equal(stats.avgLoss, 40);
  assert.equal(stats.largestWin, 40);
  assert.equal(stats.largestLoss, -40);
});

test("manifest, head icons, service worker, and packages agree on real files", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const html = read("index.html");
  const sw = read("sw.js");
  const desktopPackage = JSON.parse(read("desktop/package.json"));
  const workflow = read(".github/workflows/android.yml");
  const bySrc = new Map(manifest.icons.map((icon) => [icon.src, icon]));
  assert.deepEqual(bySrc.get("icon-192.png"), { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" });
  assert.equal(bySrc.get("icon-maskable-512.png").purpose, "maskable");
  assert.equal(bySrc.get("icon.svg").type, "image/svg+xml");
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon\.png"/);
  assert.match(html, /rel="icon" type="image\/png" sizes="192x192" href="icon-192\.png"/);
  for (const asset of ["guide.js", "icon.svg", "icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"]) {
    assert.ok(sw.includes(`"${asset}"`), `service worker precaches ${asset}`);
    assert.ok(desktopPackage.build.extraResources[0].filter.includes(asset), `desktop bundles ${asset}`);
    assert.ok(workflow.includes(asset), `Android workflow copies ${asset}`);
  }
});

test("guide is CSP-safe, complete, and synced with GUIDE.md", () => {
  const guide = read("guide.js");
  const guideMd = read("GUIDE.md");
  const css = read("style.css");
  assert.doesNotMatch(guide, /createElement\(['"]style['"]\)/);
  assert.match(css, /\.arj-guide-panel/);
  assert.match(guide, /aria-modal/);
  for (const heading of ["## Getting started", "## Risk Gate", "## Import and export", "## Data safety", "## Troubleshooting", "## License"]) {
    assert.ok(guideMd.includes(heading), heading);
    assert.ok(guide.includes(heading), `in-app guide has ${heading}`);
  }
  assert.match(guideMd, /does not\s+provide financial advice/);
});

test("app guards storage failure, unsaved work, and large journals", () => {
  const app = read("app.js");
  const html = read("index.html");
  assert.match(app, /function commitState/);
  assert.match(app, /corrupt-backup/);
  assert.match(app, /dedupeFingerprints: false/);
  assert.match(app, /beforeunload/);
  assert.match(app, /pagehide/);
  assert.match(app, /journalLimit/);
  assert.match(app, /duplicateTrade/);
  assert.match(app, /risk-form.*preventDefault/s);
  assert.match(html, /id="list-more"/);
  assert.match(html, /id="a-expectancy"/);
  assert.match(html, /id="storage-info"/);
  assert.doesNotMatch(html, /id="[tr]-conversion"[^>]*value="1"/);
});
