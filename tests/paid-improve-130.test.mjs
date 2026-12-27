import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Core = require("../core.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const base = {
  id: "t1", date: "2026-12-14", market: "crypto", symbol: "BTCUSDT",
  direction: "long", entry: 100, stop: 90, target: 130, exit: 120, size: 1,
};
const pngDataUrl = (bytes) =>
  `data:image/png;base64,${Buffer.alloc(bytes, 7).toString("base64")}`;

test("custom emotion/mistake tags are kept, hostile tags are dropped", () => {
  const { trade } = Core.normalizeTrade({
    ...base, emotion: "Calm Focus",
    mistakes: ["FOMO", "Late entry", "late ENTRY", '<img src=x onerror="x">', "a".repeat(41)],
  });
  assert.equal(trade.emotion, "Calm Focus");
  assert.deepEqual(trade.mistakes, ["FOMO", "Late entry"]);
  const hostile = Core.normalizeTrade({ ...base, emotion: "<script>alert(1)</script>" }).trade;
  assert.equal(hostile.emotion, "neutral");
  assert.equal(Core.normalizeTag("  Patient   wait "), "Patient wait");
  assert.equal(Core.normalizeTag("bad;tag"), "");
  assert.equal(Core.normalizeTagList(["One", "one", "Two"]).length, 2);
});

test("MAE/MFE validate, planned R derives from target/stop, empty stays null", () => {
  const { trade } = Core.normalizeTrade({ ...base, mae: 12.5, mfe: 30 });
  assert.equal(trade.mae, 12.5);
  assert.equal(trade.mfe, 30);
  assert.equal(Core.tradePlannedR(trade), 3);
  assert.equal(Core.tradeR(trade), 2);
  const bare = Core.normalizeTrade({ ...base, target: 0 }).trade;
  assert.equal(bare.mae, null);
  assert.equal(Core.tradePlannedR(bare), null);
  assert.match(Core.normalizeTrade({ ...base, mae: -1 }).error, /MAE and MFE/);
  assert.match(Core.normalizeTrade({ ...base, mfe: "x" }).error, /MAE and MFE/);
});

test("attachments enforce type, count, per-image and total caps honestly", () => {
  const ok = Core.normalizeTrade({
    ...base,
    attachments: [{ id: "a1", name: "chart.png", type: "image/png", dataUrl: pngDataUrl(1000) }],
  });
  assert.equal(ok.trade.attachments.length, 1);
  assert.equal(ok.trade.attachments[0].size, 1000);
  const svg = Core.normalizeTrade({
    ...base,
    attachments: [{ name: "x.svg", type: "image/svg+xml", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }],
  });
  assert.match(svg.error, /PNG, JPEG, WebP, or GIF/);
  const mismatched = Core.normalizeTrade({
    ...base,
    attachments: [{ name: "x.png", type: "image/png", dataUrl: pngDataUrl(10).replace("image/png", "image/jpeg") }],
  });
  assert.match(mismatched.error, /PNG, JPEG, WebP, or GIF/);
  const tooMany = Core.normalizeTrade({
    ...base,
    attachments: Array.from({ length: 4 }, (_, i) => ({
      id: `a${i}`, name: "c.png", type: "image/png", dataUrl: pngDataUrl(10),
    })),
  });
  assert.match(tooMany.error, /at most 3/);
  const tooBig = Core.normalizeTrade({
    ...base,
    attachments: [{ name: "big.png", type: "image/png", dataUrl: pngDataUrl(Core.MAX_ATTACHMENT_BYTES + 3) }],
  });
  assert.match(tooBig.error, /at most 350 KB/);
  const total = Core.normalizeTrade({
    ...base,
    attachments: Array.from({ length: 3 }, (_, i) => ({
      id: `b${i}`, name: "c.png", type: "image/png", dataUrl: pngDataUrl(300 * 1024),
    })),
  });
  assert.match(total.error, /total at most 700 KB/);
});

test("workspace profiles stay isolated and caps are explicit", () => {
  const result = Core.normalizeWorkspace({
    version: 2, activeProfileId: "swing",
    profiles: [
      { id: "main", name: "Main", settings: { balance: 5000, riskLimit: 1, theme: "dark" },
        trades: [{ ...base, id: "m1" }], customEmotions: ["Calm"], customMistakes: [],
        checklists: { "2026-12-14": { items: [{ id: "c1", text: "Check risk", done: true }], note: "ok" } } },
      { id: "swing", name: "Swing", settings: { balance: 20000, riskLimit: 2, theme: "light" },
        trades: [{ ...base, id: "s1", symbol: "ETHUSDT" }], customEmotions: [], customMistakes: ["Late entry"],
        checklists: {} },
    ],
  });
  assert.equal(result.error, null);
  const [main, swing] = result.workspace.profiles;
  assert.equal(result.workspace.activeProfileId, "swing");
  assert.equal(main.settings.balance, 5000);
  assert.equal(swing.settings.balance, 20000);
  assert.deepEqual(main.trades.map((t) => t.id), ["m1"]);
  assert.deepEqual(swing.trades.map((t) => t.id), ["s1"]);
  assert.deepEqual(main.customEmotions, ["Calm"]);
  assert.deepEqual(swing.customMistakes, ["Late entry"]);
  assert.equal(main.checklists["2026-12-14"].note, "ok");
  assert.deepEqual(swing.checklists, {});
  const overCap = Core.normalizeWorkspace({
    profiles: Array.from({ length: Core.MAX_PROFILES + 1 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
  });
  assert.equal(overCap.workspace, null);
  assert.equal(overCap.oversized, true);
  // Duplicate profile ids are re-keyed, never merged.
  const dup = Core.normalizeWorkspace({ profiles: [{ id: "x", name: "A" }, { id: "x", name: "B" }] });
  assert.notEqual(dup.workspace.profiles[0].id, dup.workspace.profiles[1].id);
  // Corrupt checklist rows are counted, valid days survive.
  const checklists = Core.normalizeChecklists({
    "2026-12-14": { items: [{ text: "A", done: true }, { text: "" }, "junk"], note: "n" },
    "not-a-date": { items: [], note: "" },
  });
  assert.equal(checklists.checklists["2026-12-14"].items.length, 1);
  assert.ok(checklists.rejected >= 2);
});

test("calendar heatmap aggregates daily P&L and count with Monday alignment", () => {
  const trades = [
    { date: "2026-12-01", pnl: 100 }, { date: "2026-12-01", pnl: -40 },
    { date: "2026-12-03", pnl: -25 },
  ];
  const month = Core.calendarMonth(trades, 2026, 12);
  const dec1 = month.cells.find((cell) => cell?.date === "2026-12-01");
  assert.equal(dec1.net, 60);
  assert.equal(dec1.count, 2);
  assert.equal(dec1.wins, 1);
  assert.equal(month.maxAbs, 60);
  assert.equal(month.cells.length % 7, 0);
  // 2026-12-01 is a Tuesday, so exactly one leading blank (Monday).
  assert.equal(month.cells[0], null);
  assert.equal(month.cells[1].date, "2026-12-01");
});

test("period report and R distribution use recorded data only", () => {
  const mk = (patch) => Core.normalizeTrade({ ...base, ...patch }).trade;
  const trades = [
    mk({ id: "a", date: "2026-12-02", exit: 120, mae: 10, mfe: 25, emotion: "Calm", mistakes: ["FOMO"] }),
    mk({ id: "b", date: "2026-12-03", exit: 85, mae: 20, emotion: "Calm", mistakes: ["FOMO", "Late entry"] }),
    mk({ id: "c", date: "2026-11-03", exit: 110 }),
  ];
  const report = Core.periodReport(trades, "month", 2026, 12);
  assert.equal(report.stats.total, 2);
  assert.equal(report.stats.net, 5);
  assert.equal(report.best.id, "a");
  assert.equal(report.worst.id, "b");
  assert.equal(report.byEmotion[0].key, "Calm");
  assert.deepEqual(report.mistakes[0], { key: "FOMO", count: 2 });
  assert.equal(report.r.plannedSample, 2);
  assert.equal(report.r.plannedAvgR, 3);
  assert.equal(report.r.actualAvgR, 0.25);
  assert.equal(report.r.avgMae, 15);
  assert.equal(report.r.avgMfe, 25);
  assert.equal(report.r.mfeSample, 1);
  const year = Core.periodReport(trades, "year", 2026);
  assert.equal(year.stats.total, 3);
  const empty = Core.periodReport(trades, "month", 2025, 1);
  assert.equal(empty.stats.total, 0);
  assert.equal(empty.best, null);
});

test("generic CSV layouts import statement, fills, and journal files", () => {
  const statement = [
    "Ticket,Open Time,Type,Symbol,Volume,Price,Close Time,Close Price,Commission,Swap,Profit",
    "1,2026.12.01 10:15,buy,EURUSD,0.10,1.1000,2026.12.01 12:00,1.1200,-2.00,-0.50,197.50",
    "2,2026.12.02 09:00,sell,GBPUSD,0.10,1.3000,2026.12.02 10:00,1.3100,-2.00,0,-102.00",
  ].join("\n");
  const fromStatement = Core.parseCsvTrades(statement, { preset: "statement", defaultMarket: "forex" });
  assert.equal(fromStatement.trades.length, 2);
  assert.equal(fromStatement.trades[0].date, "2026-12-01");
  assert.equal(fromStatement.trades[0].direction, "long");
  assert.equal(fromStatement.trades[0].fees, 2);
  assert.equal(fromStatement.trades[0].fundingCost, 0.5);
  assert.equal(fromStatement.trades[0].pnl, 197.5);
  assert.equal(fromStatement.trades[1].direction, "short");

  const fills = [
    "Time,Pair,Side,Quantity,Entry Price,Exit Price,Fee",
    "2026-12-05T08:00:00,BTCUSDT,buy,0.5,100,110,1",
  ].join("\n");
  const fromFills = Core.parseCsvTrades(fills, { preset: "fills", defaultMarket: "crypto" });
  assert.equal(fromFills.trades[0].symbol, "BTCUSDT");
  assert.equal(fromFills.trades[0].pnl, 4);

  const journal = [
    "Trade Date,Instrument,Long/Short,Entry Price,Exit Price,Quantity,Commission,Notes",
    "05/12/2026,AAPL,Long,100,105,10,1,day-first date",
  ].join("\n");
  const fromJournal = Core.parseCsvTrades(journal, { preset: "journal", defaultMarket: "stocks" });
  assert.equal(fromJournal.trades[0].date, "2026-12-05");
  assert.equal(fromJournal.trades[0].pnl, 49);

  // Missing market with no chosen default is an explicit error.
  assert.throws(() => Core.parseCsvTrades(fills, {}), /market column/);
  // Formula-shaped notes survive import as text and re-export neutralized.
  const evil = Core.parseCsvTrades(
    "date,market,symbol,direction,entry,exit,size,notes\n2026-12-01,crypto,BTC,long,100,110,1,=2+5",
    {});
  assert.equal(evil.trades[0].notes, "=2+5");
  assert.match(Core.tradesToCsv(evil.trades), /"'=2\+5"/);
});

test("CSV round-trip keeps MAE/MFE and custom tags, excludes attachments", () => {
  const { trade } = Core.normalizeTrade({
    ...base, mae: 7, mfe: 21, emotion: "Calm Focus", mistakes: ["Late entry"],
    attachments: [{ id: "a1", name: "c.png", type: "image/png", dataUrl: pngDataUrl(50) }],
  });
  const csv = Core.tradesToCsv([trade]);
  assert.ok(!csv.includes("data:image"));
  const back = Core.parseCsvTrades(csv, {});
  assert.equal(back.trades.length, 1);
  assert.equal(back.trades[0].mae, 7);
  assert.equal(back.trades[0].mfe, 21);
  assert.equal(back.trades[0].emotion, "Calm Focus");
  assert.deepEqual(back.trades[0].mistakes, ["Late entry"]);
  assert.deepEqual(back.trades[0].attachments, []);
});

test("encrypted backup round-trips and wrong password imports nothing", async () => {
  const plain = JSON.stringify({ app: "TradeForge", secret: "journal-data" });
  const encrypted = await Core.encryptBackupText(plain, "correct horse battery");
  assert.ok(!encrypted.includes("journal-data"));
  const payload = JSON.parse(encrypted);
  assert.equal(payload.cipher, "AES-GCM-256");
  assert.equal(payload.kdf, "PBKDF2-SHA256");
  assert.ok(payload.iterations >= 100000);
  assert.equal(await Core.decryptBackupText(encrypted, "correct horse battery"), plain);
  await assert.rejects(
    () => Core.decryptBackupText(encrypted, "wrong password"),
    /wrong password or the file was changed/);
  const tampered = JSON.parse(encrypted);
  tampered.data = Buffer.from("tampered-bytes-here").toString("base64");
  await assert.rejects(
    () => Core.decryptBackupText(JSON.stringify(tampered), "correct horse battery"),
    /wrong password or the file was changed/);
  await assert.rejects(() => Core.encryptBackupText(plain, "short"), /at least 8/);
  await assert.rejects(() => Core.decryptBackupText("{}", "whatever-password"), /not a TradeForge encrypted/);
  await assert.rejects(() => Core.decryptBackupText(encrypted, ""), /Enter the backup password/);
});

test("1.3.0 UI wiring, isolation copy, and no competitor names or By-credit", () => {
  const html = read("index.html");
  const app = read("app.js");
  const css = read("style.css");
  for (const id of ["profile-select", "checklist-panel", "heatmap", "tbl-rdist",
    "t-attachments", "attachment-preview", "custom-emotion", "custom-mistake",
    "report-panel", "report-generate", "report-print", "report-download",
    "import-preset", "import-market", "backup-password", "export-encrypted",
    "profile-create", "profile-delete", "t-mae", "t-mfe"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(app, /tradeforge\.workspace\.v2/);
  assert.match(app, /Replace ALL/);
  assert.match(app, /other profiles stay untouched/);
  assert.match(app, /snapshotState\(\)/);
  assert.match(css, /@media print/);
  assert.match(css, /\.heatmap-cell/);
  const sources = [html, app, read("core.js"), read("README.md"), read("GUIDE.md")].join("\n");
  assert.doesNotMatch(sources, /by A\.R\.J/i);
  assert.match(html, /© A\.R\.J/);
  assert.equal((html.match(/arj-links/g) || []).length, 2);
});
