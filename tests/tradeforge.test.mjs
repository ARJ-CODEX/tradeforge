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
  assert.match(sw, /tradeforge-v14/);
  assert.match(sw, /response\.status !== 200/);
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
  for (const asset of ["core.js", "app.js", "guide.js", "sw.js", "style.css", "index.html", "manifest.json", "icon.svg", "icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"]) {
    if (asset !== "sw.js") assert.ok(sw.includes(`"${asset}"`), `service worker precaches ${asset}`);
    assert.ok(desktopPackage.build.extraResources[0].filter.includes(asset), `desktop bundles ${asset}`);
    assert.ok(workflow.includes(asset), `Android workflow copies ${asset}`);
  }
  assert.ok(desktopPackage.build.extraResources[0].filter.includes("GUIDE.md"), "desktop bundles GUIDE.md");
  assert.ok(workflow.includes("GUIDE.md"), "Android workflow copies GUIDE.md");
  // The Android staging copy list itself must name every runtime asset, so a
  // future edit cannot silently ship an APK missing core/guide/icon files.
  const copyLine = workflow.split("\n").find((line) => line.includes("mobile/www/"));
  for (const asset of ["index.html", "style.css", "core.js", "app.js", "guide.js", "sw.js", "icon.svg", "manifest.json", "GUIDE.md"]) {
    assert.ok(copyLine.includes(asset), `Android staging copies ${asset}`);
  }
});

test("guide is CSP-safe, complete, and synced with GUIDE.md", () => {
  const guide = read("guide.js");
  const guideMd = read("GUIDE.md");
  const css = read("style.css");
  assert.doesNotMatch(guide, /createElement\(['"]style['"]\)/);
  assert.match(css, /\.arj-guide-panel/);
  assert.match(guide, /aria-modal/);
  for (const heading of ["## Getting started", "## Risk Gate", "## Import and export", "## Pro and Support", "## Data safety", "## Troubleshooting", "## License"]) {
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

test("itemized costs flow into PnL, planned risk percent, and R", () => {
  const { trade } = Core.normalizeTrade({
    ...baseTrade, exit: 90, fees: 2, spreadCost: 1, slippageCost: 1.5, fundingCost: 0.5,
    balanceSnapshot: 1000,
  });
  assert.equal(Core.tradeCosts(trade), 5);
  assert.equal(trade.pnl, -25); // -20 price move - 5 costs
  assert.equal(Core.tradeRiskAmount(trade), 20); // stop-distance risk (1R)
  assert.equal(Core.tradePlannedRisk(trade), 25); // stop + costs
  assert.equal(Core.tradeRiskPct(trade), 2.5); // limit comparison includes costs
  assert.equal(Core.tradeR(trade), -1.25); // stop-out plus costs reads below -1R
  for (const field of ["spreadCost", "slippageCost", "fundingCost"]) {
    assert.ok(Core.normalizeTrade({ ...baseTrade, [field]: -1 }).error, field);
    assert.ok(Core.normalizeTrade({ ...baseTrade, [field]: 1e308 }).error, field);
  }
  // Legacy records without the new fields still load with zero extra costs.
  const legacy = Core.normalizeTrade({ ...baseTrade, fees: 3 }).trade;
  assert.equal(legacy.spreadCost, 0);
  assert.equal(Core.tradeCosts(legacy), 3);
});

test("CSV round-trips itemized costs, including semicolon decimals", () => {
  const { trade } = Core.normalizeTrade({
    ...baseTrade, fees: 1.25, spreadCost: 0.5, slippageCost: 0.75, fundingCost: 0.25,
  });
  const csv = Core.tradesToCsv([trade]);
  assert.match(csv.split("\r\n")[0], /fees,spreadCost,slippageCost,fundingCost,pnl/);
  const back = Core.parseCsvTrades(csv).trades[0];
  assert.equal(Core.tradeCosts(back), 2.75);
  assert.equal(back.pnl, trade.pnl);
  const eu = "date;market;symbol;direction;entry;stop;exit;size;fees;spreadcost;slippagecost;fundingcost\n" +
    "2026-12-14;crypto;BTCUSDT;long;100;90;110;1;0,5;0,25;0,25;1";
  const parsed = Core.parseCsvTrades(eu).trades[0];
  assert.equal(Core.tradeCosts(parsed), 2);
  assert.equal(parsed.pnl, 8);
});

test("Risk Gate itemizes costs and reports budget transparency", () => {
  const result = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "stocks", direction: "long",
    entry: 100, stop: 93, target: 121,
    costBreakdown: { fees: 2, spreadCost: 1, slippageCost: 1.5, fundingCost: 0.5 },
  });
  assert.equal(result.estimatedCosts, 5);
  assert.deepEqual(result.costBreakdown, { fees: 2, spreadCost: 1, slippageCost: 1.5, fundingCost: 0.5 });
  assert.equal(result.size, 13);
  assert.equal(result.stopRisk, 91);
  assert.equal(result.plannedRisk, 96);
  assert.equal(result.unusedBudget, 4);
  assert.equal(result.grossReward, 273);
  assert.equal(result.reward, 268);
  assert.equal(result.costsExceedReward, false);
  // Legacy single-value allowance still works.
  const legacy = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "stocks", direction: "long",
    entry: 100, stop: 93, estimatedCosts: 5,
  });
  assert.equal(legacy.plannedRisk, 96);
  // Costs that consume the reward are flagged, and negative costs rejected.
  const eaten = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "crypto", direction: "long",
    entry: 100, stop: 90, target: 101, costBreakdown: { fundingCost: 50 },
  });
  assert.equal(eaten.costsExceedReward, true);
  assert.match(Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "crypto", direction: "long",
    entry: 100, stop: 90, costBreakdown: { spreadCost: -1 },
  }).error, /zero or greater/);
});

test("planned risk never exceeds budget across markets and cost mixes", () => {
  let checked = 0;
  for (const market of ["crypto", "forex", "stocks"]) {
    for (const balance of [137, 1000, 9999.99, 250000]) {
      for (const riskPct of [0.1, 0.33, 1, 2.5, 10]) {
        for (const costs of [0, 0.01, 3.33]) {
          const result = Core.calculateRisk({
            balance, riskPct, market, direction: "long",
            entry: 123.45, stop: 117.89, target: 140,
            costBreakdown: { fees: costs },
          });
          if (result.error) continue;
          checked += 1;
          assert.ok(result.plannedRisk <= result.riskBudget + 1e-9,
            `${market} ${balance} ${riskPct} ${costs}: ${result.plannedRisk} > ${result.riskBudget}`);
          assert.ok(Math.abs(result.stopRisk + result.estimatedCosts - result.plannedRisk) < 1e-9);
          assert.ok(Math.abs(result.plannedRisk + result.unusedBudget - result.riskBudget) < 1e-6);
        }
      }
    }
  }
  assert.ok(checked > 100, `checked ${checked}`);
});

test("non-USD quote conversion is required for every market", () => {
  for (const market of ["crypto", "stocks", "forex"]) {
    assert.match(Core.calculateRisk({
      balance: 10000, riskPct: 1, market, direction: "long",
      entry: 100, stop: 90, quoteCurrency: "EUR",
    }).error, /USD value/, market);
    assert.match(Core.normalizeTrade(
      { ...baseTrade, market, quoteCurrency: "EUR", conversionRate: "" },
      { requireConversionRate: true }
    ).error, /USD value/, market);
  }
  const converted = Core.calculateRisk({
    balance: 10000, riskPct: 1, market: "stocks", direction: "long",
    entry: 100, stop: 90, quoteCurrency: "EUR", conversionRate: 1.1,
  });
  assert.equal(converted.size, 9); // 100 budget / (10 x 1.1) = 9.09 -> 9 shares
  assert.ok(converted.plannedRisk <= 100);
});

test("expectancy in R, total costs, and break-even win rate are reported", () => {
  const { trades } = Core.normalizeTrades([
    { ...baseTrade, fees: 5 }, // +40 - 5 = +35, R = 35/20 = 1.75
    { ...baseTrade, id: "t2", symbol: "ETHUSDT", exit: 80, notes: "loss", spreadCost: 5 }, // -45, R=-2.25
    { ...baseTrade, id: "t3", symbol: "SOLUSDT", exit: 100, stop: 0, notes: "flat, no stop" },
  ]);
  const stats = Core.computeStats(trades);
  assert.equal(stats.expectancy, -10 / 3);
  assert.equal(stats.rSampleSize, 2); // no-stop trade has no R
  assert.equal(stats.expectancyR, -0.25);
  assert.equal(stats.avgR, stats.expectancyR);
  assert.equal(stats.totalCosts, 10);
  assert.ok(Math.abs(stats.breakevenWinRate - (45 / 80) * (2 / 3) * 100) < 1e-9);
  const empty = Core.computeStats([]);
  assert.equal(empty.expectancy, null);
  assert.equal(empty.expectancyR, null);
  assert.equal(empty.breakevenWinRate, null);
});

test("first run is immediately usable with clear empty states", () => {
  const html = read("index.html");
  const app = read("app.js");
  // Tappable starting steps instead of instructions to hunt for icons.
  for (const id of ["gs-settings", "gs-risk", "gs-journal"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(app, /gs-settings.*openSettings/s);
  // Blank dashboard/analytics/review clutter is hidden until data exists.
  for (const id of ["dash-stats", "equity-panel", "tilt-panel", "analytics-empty", "analytics-content", "review-empty", "review-content"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(app, /analytics-content.*trades\.length === 0/s);
  assert.match(app, /review-content.*weekTrades\.length === 0/s);
  assert.match(html, /data-goto="journal"/);
  // Required fields are marked; optional groups are labeled, not hidden silently.
  assert.match(html, /Only <b>Symbol<\/b>, <b>Entry<\/b>, <b>Exit<\/b>, and <b>Size<\/b> are required/);
  assert.match(html, /id="t-advanced"/);
  assert.match(html, /Optional: costs, contract, target/);
  assert.match(app, /t-advanced.*open = Boolean/s);
  assert.match(html, /id="r-balance-line"/);
  assert.match(html, /updates automatically as you type/);
  // Itemized estimated costs stay visible in the Risk Gate (not collapsed).
  const riskSection = html.slice(html.indexOf('id="view-risk"'), html.indexOf('id="view-review"'));
  assert.ok(riskSection.indexOf('id="r-cost-fees"') < riskSection.indexOf('id="r-advanced"'));
});

test("attribution names only A.R.J and shows the repository address", () => {
  const html = read("index.html");
  const readme = read("README.md");
  const guideMd = read("GUIDE.md");
  assert.match(html, /<meta name="author" content="A\.R\.J" \/>/);
  for (const text of [html, readme, guideMd]) {
    assert.ok(text.includes("https://github.com/ARJ-CODEX/tradeforge"), "repository URL");
  }
  assert.ok(!html.includes(">github.com/ARJ-CODEX<"), "no duplicate visible profile address");
  assert.ok(html.includes(">github.com/ARJ-CODEX/tradeforge<"), "visible repository address");
  for (const pkg of ["desktop/package.json", "mobile/package.json"]) {
    const parsed = JSON.parse(read(pkg));
    assert.equal(parsed.author, "A.R.J", pkg);
    assert.equal(parsed.homepage, "https://github.com/ARJ-CODEX/tradeforge", pkg);
  }
});

test("Pro catalog keeps every released feature free and planned Pro locked", () => {
  const released = Core.FEATURE_CATALOG.filter((feature) => feature.released);
  assert.ok(released.length >= 7);
  for (const feature of released) {
    assert.equal(feature.tier, "free", feature.id);
    assert.equal(Core.hasFeature(feature.id), true, feature.id);
    assert.equal(Core.hasFeature(feature.id, Core.FREE_ENTITLEMENT), true, feature.id);
  }
  const planned = Core.FEATURE_CATALOG.filter((feature) => feature.tier === "pro");
  assert.ok(planned.length >= 4);
  for (const feature of planned) {
    assert.equal(feature.released, false, feature.id);
    assert.equal(Core.hasFeature(feature.id), false, feature.id);
    // Even a verified entitlement cannot unlock an unreleased feature.
    assert.equal(Core.hasFeature(feature.id, {
      tier: "pro", status: "active", issuerVerified: true,
      features: [feature.id], activatedAt: "2026-12-16", expiresAt: null,
      keyFingerprint: "test-fingerprint",
    }), false, feature.id);
  }
  assert.equal(Core.hasFeature("does-not-exist"), false);
  assert.equal(new Set(Core.FEATURE_CATALOG.map((f) => f.id)).size, Core.FEATURE_CATALOG.length);
});

test("entitlement state validation rejects tampered, unverified, and expired records", () => {
  const valid = {
    tier: "pro", status: "active", issuerVerified: true,
    features: ["advanced-reports", "journal", "injected-feature", "advanced-reports"],
    activatedAt: "2026-12-01", expiresAt: "2027-12-01", keyFingerprint: "abc12345",
  };
  const normalized = Core.normalizeEntitlement(valid, new Date(2026, 11, 16));
  assert.equal(normalized.tier, "pro");
  assert.deepEqual(normalized.features, ["advanced-reports"]); // free/unknown ids dropped, deduped
  for (const raw of [
    null, "pro", [], { ...valid, tier: "free" }, { ...valid, status: "trial" },
    { ...valid, issuerVerified: false }, { ...valid, issuerVerified: "true" },
    { ...valid, keyFingerprint: "" }, { ...valid, keyFingerprint: "<script>" },
    { ...valid, expiresAt: "not-a-date" }, { ...valid, expiresAt: "2026-02-30" },
  ]) {
    const result = Core.normalizeEntitlement(raw, new Date(2026, 11, 16));
    assert.equal(result.tier, "free", JSON.stringify(raw));
    assert.deepEqual(result.features, []);
  }
  const expired = Core.normalizeEntitlement(
    { ...valid, expiresAt: "2026-12-15" }, new Date(2026, 11, 16));
  assert.equal(expired.status, "expired");
  assert.deepEqual(expired.features, []);
  // Expiry day itself is still active.
  assert.equal(Core.normalizeEntitlement(
    { ...valid, expiresAt: "2026-12-16" }, new Date(2026, 11, 16)).status, "active");
});

test("license key format validation is strict and grants nothing by itself", () => {
  assert.equal(Core.parseLicenseKey("").valid, false);
  assert.equal(Core.parseLicenseKey("   ").valid, false);
  assert.match(Core.parseLicenseKey("").error, /Enter a license key/);
  // Format sample built from placeholders only; it is not a real key.
  const sample = ["TF", "PRO", "XXXX", "XXXX", "XXXX", "XXXX"].join("-");
  assert.deepEqual(Core.parseLicenseKey(`  ${sample.toLowerCase()}  `), { valid: true, key: sample });
  for (const bad of [
    "TF-PRO-XXXX-XXXX-XXXX", "TF-PRO-XXXX-XXXX-XXXX-XXXX-XXXX",
    "TF-FREE-XXXX-XXXX-XXXX-XXXX", "TF-PRO-0000-XXXX-XXXX-XXXX",
    "TF-PRO-OOOO-XXXX-XXXX-XXXX", "TF-PRO-1111-XXXX-XXXX-XXXX",
    "TF-PRO-<script>-XXXX-XXXX", "x".repeat(65), null, undefined, 42,
  ]) assert.equal(Core.parseLicenseKey(bad).valid, false, String(bad));
  // No issuer is configured, so activation is honestly closed.
  assert.equal(Core.licenseActivationState(), "issuer-not-configured");
  assert.equal(Core.PRO_CONFIG.licenseIssuer.publicKeyJwk, null);
});

test("support uses the official donate page; Pro checkout stays unconfigured", () => {
  assert.equal(Core.FEATURE_FLAGS.checkout, false);
  assert.equal(Core.FEATURE_FLAGS.sponsorLink, false);
  assert.equal(Core.FEATURE_FLAGS.cryptoCheckout, false);
  assert.equal(Core.PRO_CONFIG.priceLabel, null);
  assert.equal(Core.PRO_CONFIG.checkoutUrl, null);
  assert.equal(Core.PRO_CONFIG.sponsorUrl, null);
  assert.equal(Core.PRO_CONFIG.crypto.provider, null);
  assert.equal(Core.PRO_CONFIG.crypto.walletAddress, null);
  assert.equal(Core.PRO_CONFIG.crypto.network, null);
  const html = read("index.html");
  const app = read("app.js");
  // No wallet-address-shaped strings or payment links anywhere in the shell.
  assert.doesNotMatch(html + app, /\b(0x[a-fA-F0-9]{40}|bc1[a-z0-9]{20,}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/);
  assert.doesNotMatch(html, /href="https:\/\/(?!github\.com\/ARJ-CODEX|arj-apps\.pages\.dev"|arj-donate\.pages\.dev")/);
  assert.doesNotMatch(html, /Crypto checkout — not configured|Sponsor link — coming soon/);
  assert.match(html, /coffee icon/);
  assert.match(html, /arj-donate\.pages\.dev/);
  assert.match(html, /Do not send money or crypto to any other address or page claiming to be TradeForge or A\.R\.J/);
});

test("Pro & Support UI is clear, honest, and makes no profit claims", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("style.css");
  const guideMd = read("GUIDE.md");
  const readme = read("README.md");
  for (const id of ["tab-pro", "view-pro", "pro-plan-badge", "pro-free-list", "pro-planned-list",
    "license-form", "license-key", "license-status", "license-activate", "license-remove"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /data-menu-view="pro"/);
  assert.match(app, /"dashboard", "analytics", "journal", "risk", "review", "pro"/);
  assert.match(app, /normalizeEntitlement\(loadJSON\("tradeforge\.entitlement"/);
  assert.match(app, /licenseActivationState\(PRO_CONFIG, FEATURE_FLAGS\)/);
  // The raw key is never persisted: only the entitlement key is written/removed.
  assert.doesNotMatch(app, /localStorage\.setItem\([^)]*license/i);
  assert.doesNotMatch(app, /saveJSON\("tradeforge\.entitlement"/);
  assert.match(css, /\.pro-feature-badge\.planned/);
  assert.match(css, /\.license-status\[data-kind="error"\]/);
  for (const text of [html, guideMd, readme]) {
    assert.match(text, /not on sale yet/);
    assert.match(text, /cannot improve or guarantee trading results/);
    assert.doesNotMatch(text, /guaranteed profit|profit guarantee|will make you|winning signals|beat the market/i);
  }
  assert.match(html, /nothing you use now is locked/i);
  assert.match(guideMd, /## Pro and Support/);
  assert.match(readme, /## Pro and Support/);
});

test("motion is smooth, compositor-friendly, and reduced-motion safe", () => {
  const css = read("style.css");
  const app = read("app.js");
  const guide = read("guide.js");
  // No layout-thrashing blanket transitions or scroll-repaint traps.
  assert.doesNotMatch(css, /transition:\s*all/);
  assert.doesNotMatch(css, /background-attachment:\s*fixed/);
  // Backdrop blur only on single short-lived overlays (menu, modal), never
  // on every panel or the sticky tab bar.
  const panelBlock = css.match(/\.panel \{[^}]*\}/)[0];
  assert.doesNotMatch(panelBlock, /backdrop-filter/);
  assert.ok((css.match(/backdrop-filter/g) || []).length <= 4); // menu + modal, each with -webkit- prefix
  // Animated states exist for clicks, menus, panels, loading, success/error.
  for (const pattern of [/\.btn\.is-busy::after/, /@keyframes busy-spin/, /\.license-status\[data-kind="error"\]/,
    /\.calc-pill, \.risk-card/, /details\.advanced\[open\]/, /\.arj-guide-backdrop\.closing/,
    /\.view\.active \{ animation: view-in/, /\.toast\.show/]) {
    assert.match(css, pattern, String(pattern));
  }
  // Reduced motion collapses animation/transition and smooth scrolling.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*scroll-behavior: auto/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*animation: none !important/);
  assert.match(app, /prefersReducedMotion\(\)/);
  assert.match(guide, /prefers-reduced-motion: reduce/);
  // Exit animations with timer cleanup; no orphaned timers on page hide.
  assert.match(app, /menuCloseTimer/);
  assert.match(app, /settingsCloseTimer/);
  assert.match(app, /pagehide[\s\S]*clearTimeout\(menuCloseTimer\)/);
  // Loading state is announced and always cleared.
  assert.match(app, /aria-busy/);
  assert.match(app, /finally \{[\s\S]*classList\.remove\("is-busy"\)/);
  // Hidden views are not re-rendered on every change (jank with big journals).
  assert.match(app, /dirtyViews/);
  assert.match(app, /scheduleRender\(currentView\)/);
  assert.doesNotMatch(app, /function renderAll\(\) \{\s*renderDashboard\(\);\s*renderAnalytics\(\);/);
});


test("empty or zero exit is rejected, never a fabricated total loss", () => {
  for (const exit of [0, "", null, undefined, -5, "abc"]) {
    const { trade, error } = Core.normalizeTrade({ ...baseTrade, exit });
    assert.equal(trade, undefined, `exit=${String(exit)}`);
    assert.match(error, /Exit must be greater than zero/);
  }
  const app = read("app.js");
  assert.match(app, /Enter Exit to see net P&L — no result is shown without it/);
  assert.match(app, /const exitEntered = \$\("t-exit"\)\.value\.trim\(\) !== ""/);
});

test("Risk Gate maximum-loss dollar cap binds below the percentage budget", () => {
  const base = { balance: 10000, riskPct: 2, market: "crypto", direction: "long", entry: 100, stop: 90, target: 120 };
  const uncapped = Core.calculateRisk(base);
  assert.equal(uncapped.riskBudget, 200);
  assert.equal(uncapped.budgetCappedByMaxLoss, false);
  const capped = Core.calculateRisk({ ...base, maxLoss: 50 });
  assert.equal(capped.riskBudget, 50);
  assert.equal(capped.pctBudget, 200);
  assert.equal(capped.budgetCappedByMaxLoss, true);
  assert.ok(capped.plannedRisk <= 50, `planned ${capped.plannedRisk} <= cap 50`);
  assert.equal(capped.size, 5);
  const loose = Core.calculateRisk({ ...base, maxLoss: 500 });
  assert.equal(loose.riskBudget, 200);
  assert.equal(loose.budgetCappedByMaxLoss, false);
  for (const maxLoss of [0, -10, "abc", Infinity]) {
    assert.match(Core.calculateRisk({ ...base, maxLoss }).error, /Maximum loss must be greater than zero/);
  }
  // Costs come out of the capped budget too; planned risk never exceeds it.
  const withCosts = Core.calculateRisk({ ...base, maxLoss: 60, costBreakdown: { fees: 10, spreadCost: 5 } });
  assert.ok(withCosts.plannedRisk <= 60);
  const html = read("index.html");
  const app = read("app.js");
  assert.match(html, /id="r-max-loss"/);
  assert.match(app, /maxLoss: \$\("r-max-loss"\)/);
});

test("risk-to-reward label reads in the same order as its 1 : N value", () => {
  const app = read("app.js");
  assert.match(app, /"Risk : Reward"/);
  assert.doesNotMatch(app, /"Reward : Risk"/);
  assert.match(app, /net reward is \$\{fmtNum\(result\.rewardRisk, 2\)\} times the planned risk/);
});

test("preserved unreadable data is downloadable and tabs stay in sync", () => {
  const app = read("app.js");
  const html = read("index.html");
  assert.match(html, /id="download-preserved-backup"/);
  assert.match(app, /function downloadPreservedBackup/);
  assert.match(app, /tradeforge-preserved-unreadable-data-/);
  assert.match(app, /Download preserved copy/);
  assert.match(app, /window\.addEventListener\("storage"/);
  assert.match(app, /Updated in another tab/);
  // Toast actions must be clickable despite the shell ignoring pointers.
  assert.match(app, /classList\.toggle\("has-action"/);
  assert.match(read("style.css"), /\.toast\.show\.has-action \{ pointer-events: auto; \}/);
});

test("guide renders Markdown as DOM and cannot cover toast or modal", () => {
  const guide = read("guide.js");
  const css = read("style.css");
  assert.match(guide, /function renderGuide/);
  assert.doesNotMatch(guide, /body\.textContent = guideText/);
  assert.doesNotMatch(guide, /innerHTML/);
  assert.match(css, /\.arj-guide-body h3/);
  assert.match(css, /body\.modal-open \.arj-guide-button \{ display: none; \}/);
  assert.match(css, /\.toast \{[^}]*bottom: calc\(78px/);
  assert.match(css, /scroll-margin-bottom: 96px/);
});

test("large-font and 320px layout contracts wrap instead of clipping", () => {
  const css = read("style.css");
  assert.match(css, /\.header \{ flex-wrap: wrap/);
  assert.match(css, /\.tab-btn \{\s*min-width: 0; white-space: normal/);
  assert.match(css, /\.pro-feature-item \{ flex-wrap: wrap; \}/);
  assert.match(css, /minmax\(min\(240px, 100%\), 1fr\)/);
  assert.match(css, /\.stat-label[^{]*\{ font-size: \.8rem; \}/);
});

test("multi-tab commits cannot clobber or resurrect deleted data", () => {
  const app = read("app.js");
  // Commit guard compares stored bytes with what this tab last read/wrote.
  assert.match(app, /lastKnownRaw/);
  assert.match(app, /return "conflict"/);
  assert.match(app, /Data changed in another tab, so this change was not saved/);
  // A clear()/delete-all in another tab (event.key === null) must sync.
  assert.match(app, /event\.key !== null/);
  // Partial writes roll both keys back; success toasts follow the commit.
  assert.match(app, /Partial write: restore both keys/);
  assert.ok(app.indexOf('commitState(previousTrades, null,') <
    app.indexOf('toast(`Updated ${result.trade.symbol}'), "edit success toast after commit");
});

test("blocked storage degrades honestly instead of crashing or claiming saves", () => {
  const app = read("app.js");
  assert.match(app, /function safeGet/);
  assert.match(app, /Browser storage is blocked, so changes cannot be saved/);
  assert.match(app, /Theme was not saved because storage is full or blocked/);
  assert.match(app, /Activation could not be removed because storage is blocked/);
  // No unguarded localStorage reads outside the safe helpers/scan.
  assert.doesNotMatch(app, /localStorage\.getItem\("tradeforge\./);
});

test("corrupt settings and repeat corruption are preserved, records isolated", () => {
  const app = read("app.js");
  assert.match(app, /tradeforge\.settings\.corrupt-backup/);
  assert.match(app, /Stored settings were unreadable and were reset to defaults/);
  // A newer corruption gets its own timestamped preserved copy.
  assert.match(app, /\$\{key\}\.\$\{Date\.now\(\)\}/);
  assert.match(app, /repairSafe/);
  assert.match(app, /oversized/);
});

test("guide is modal for keys and focus; menu and history behave", () => {
  const app = read("app.js");
  const guide = read("guide.js");
  assert.match(guide, /querySelectorAll\("button, a\[href\]"\)/);
  assert.match(guide, /event\.stopPropagation\(\)/);
  assert.match(app, /document\.querySelector\("\.arj-guide-backdrop"\)/);
  assert.match(app, /if \(event\.key === "Tab"\) \{ closeMenu\(false\); return; \}/);
  // Back distinguishes in-app entries from a direct deep link.
  assert.match(app, /tfDepth/);
  assert.match(app, /if \(historyDepth > 0\) history\.back\(\)/);
  assert.doesNotMatch(app, /history\.length > 1/);
});

test("service worker tolerates missing binary icons and stays in scope", () => {
  const sw = read("sw.js");
  assert.match(sw, /tradeforge-v14/);
  assert.match(sw, /CORE_ASSETS/);
  assert.match(sw, /OPTIONAL_ASSETS/);
  assert.match(sw, /Promise\.allSettled\(OPTIONAL_ASSETS/);
  assert.doesNotMatch(sw, /cache\.addAll\(ASSETS\)/);
  // Only this app's caches are deleted; sibling apps keep theirs.
  assert.match(sw, /key\.startsWith\(CACHE_PREFIX\) && key !== CACHE/);
  assert.match(sw, /url\.pathname\.startsWith\(scopePath\)/);
  assert.match(sw, /response\.status !== 200/);
});

test("readable text and 44px touch targets, Android staging tolerance", () => {
  const css = read("style.css");
  assert.match(css, /\.market-chip \{ font-size: \.78rem; \}/);
  assert.match(css, /\.btn \{ min-height: 44px; \}/);
  assert.match(css, /\.panel-title, \.form-row label/);
  const workflow = read(".github/workflows/android.yml");
  // Required assets are verified after copying; binary icons are optional.
  assert.match(workflow, /Missing staged runtime asset/);
  assert.match(workflow, /Optional icon not present, skipping/);
  for (const asset of ["core.js", "guide.js", "sw.js", "icon.png", "icon-192.png",
    "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"]) {
    assert.ok(workflow.includes(asset), `Android staging names ${asset}`);
  }
});
