/* TradeForge core logic.
   Pure, dependency-free calculations and data normalization shared by the
   browser app and the Node test suite. No DOM or storage access lives here. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.TradeForgeCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MARKETS = Object.freeze({
    crypto: Object.freeze({ label: "Crypto", contract: 1, sizeUnit: "Units" }),
    forex: Object.freeze({ label: "Forex", contract: 100000, sizeUnit: "Lots" }),
    stocks: Object.freeze({ label: "Stocks", contract: 1, sizeUnit: "Shares" }),
  });
  const EMOTIONS = Object.freeze({
    focused: "🎯",
    confident: "💪",
    neutral: "😐",
    stressed: "😰",
    impulsive: "🌀",
  });
  const MISTAKE_LIST = Object.freeze([
    "FOMO",
    "Revenge",
    "Oversized",
    "Early exit",
    "No plan",
    "Chased",
  ]);
  const DEFAULT_SETTINGS = Object.freeze({ balance: 10000, riskLimit: 2, theme: "dark" });
  const MAX_RISK_PCT = 10;
  const MAX_IMPORT_TRADES = 20000;
  // Generous sanity bounds: anything beyond these is corrupt or hostile data,
  // and unbounded values overflow profit and loss to Infinity.
  const MAX_PRICE = 1e12;
  const MAX_SIZE = 1e12;
  const MAX_CONTRACT = 1e9;
  const MAX_FEES = 1e12;
  const MAX_CONVERSION_RATE = 1e9;
  const MAX_PNL = 1e15;
  const MAX_PROFILES = 8;
  const MAX_CUSTOM_TAGS = 30;
  const MAX_TRADE_TAGS = 12;
  const MAX_ATTACHMENTS_PER_TRADE = 3;
  // Stored (post-downscale) attachment budget. Local storage is small and
  // shared, so caps are explicit and enforced before a save is claimed.
  const MAX_ATTACHMENT_BYTES = 350 * 1024;
  const MAX_ATTACHMENT_TOTAL_BYTES = 700 * 1024;
  const MAX_CHECKLIST_DAYS = 730;
  const MAX_CHECKLIST_ITEMS = 20;

  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const finite = (value) => {
    if (typeof value !== "number" && typeof value !== "string") return NaN;
    if (typeof value === "string" && value.trim() === "") return NaN;
    const number = Number(value);
    return Number.isFinite(number) ? number : NaN;
  };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  // Round half away from zero so a loss and an equal gain round symmetrically.
  const round = (value, digits = 2) => {
    if (!Number.isFinite(value)) return value;
    const factor = 10 ** digits;
    const scaled = Math.abs(value) * factor;
    const corrected = scaled + Math.min(0.25, Math.max(Number.EPSILON, scaled * Number.EPSILON * 4));
    return (Math.sign(value) * Math.round(corrected)) / factor;
  };
  const cleanText = (value, maxLength) =>
    String(value ?? "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .trim()
      .slice(0, maxLength);

  function normalizeSettings(raw) {
    const source = isObject(raw) ? raw : {};
    const balance = finite(source.balance);
    const riskLimit = finite(source.riskLimit);
    return {
      balance: Number.isFinite(balance) && balance > 0 ? Math.min(balance, 1e12) : DEFAULT_SETTINGS.balance,
      riskLimit:
        Number.isFinite(riskLimit) && riskLimit > 0
          ? clamp(riskLimit, 0.01, MAX_RISK_PCT)
          : DEFAULT_SETTINGS.riskLimit,
      theme: source.theme === "light" ? "light" : "dark",
    };
  }

  function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
    const [year, month, day] = value.split("-").map(Number);
    if (year < 1970 || year > 2100) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }

  function localDateString(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
      date.getDate()
    ).padStart(2, "0")}`;
  }

  function makeId(seed = "") {
    const random =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 20)
        : Math.random().toString(36).slice(2, 12);
    return `tf-${Date.now().toString(36)}-${random}${seed ? `-${seed}` : ""}`.slice(0, 64);
  }

  // Custom tags are plain words only: markup, quotes, and control characters
  // can never survive into a tag, so a tag is always safe to render as text.
  const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _'\-]{0,39}$/u;
  function normalizeTag(raw, maxLength = 40) {
    // Over-length tags are rejected, never truncated into a different tag.
    if (String(raw ?? "").trim().length > maxLength) return "";
    const text = cleanText(raw, maxLength).replace(/\s+/g, " ");
    return text && text.length <= maxLength && TAG_PATTERN.test(text) ? text : "";
  }
  function normalizeTagList(raw, maxItems = MAX_CUSTOM_TAGS) {
    const values = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split("|") : [];
    const seen = new Set();
    const out = [];
    for (const value of values) {
      const tag = normalizeTag(value);
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= maxItems) break;
    }
    return out;
  }
  function normalizeMistakes(raw) {
    const values = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? raw.split("|")
        : [];
    const canonical = new Map(MISTAKE_LIST.map((item) => [item.toLowerCase(), item]));
    const seen = new Set();
    const out = [];
    for (const value of values) {
      const cleaned = String(value ?? "").trim();
      const tag = canonical.get(cleaned.toLowerCase()) || normalizeTag(cleaned);
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= MAX_TRADE_TAGS) break;
    }
    return out;
  }
  function normalizeEmotion(raw) {
    const cleaned = cleanText(raw, 24);
    const lower = cleaned.toLowerCase();
    if (EMOTIONS[lower]) return lower;
    const custom = normalizeTag(cleaned, 24);
    return custom || "neutral";
  }

  const ATTACHMENT_TYPES = Object.freeze(["image/png", "image/jpeg", "image/webp", "image/gif"]);
  function attachmentByteSize(dataUrl) {
    const comma = String(dataUrl || "").indexOf(",");
    if (comma < 0) return Infinity;
    const base64 = String(dataUrl).slice(comma + 1);
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    return Math.floor((base64.length * 3) / 4) - padding;
  }
  // Returns { attachments } or { error }. An invalid or oversized attachment
  // is an explicit error, never silently dropped: the user must know their
  // chart screenshot was not stored.
  function normalizeAttachments(raw) {
    if (raw == null) return { attachments: [] };
    if (!Array.isArray(raw)) return { error: "Chart attachments must be a list." };
    if (raw.length > MAX_ATTACHMENTS_PER_TRADE) {
      return { error: `A trade can hold at most ${MAX_ATTACHMENTS_PER_TRADE} chart images.` };
    }
    const attachments = [];
    let total = 0;
    for (const item of raw) {
      if (!isObject(item)) return { error: "A chart attachment is unreadable." };
      const type = cleanText(item.type, 30).toLowerCase();
      const dataUrl = typeof item.dataUrl === "string" ? item.dataUrl : "";
      if (!ATTACHMENT_TYPES.includes(type) ||
          !dataUrl.startsWith(`data:${type};base64,`) ||
          !/^[A-Za-z0-9+/=\s]+$/.test(dataUrl.slice(dataUrl.indexOf(",") + 1))) {
        return { error: "Chart attachments must be PNG, JPEG, WebP, or GIF images." };
      }
      const size = attachmentByteSize(dataUrl);
      if (!Number.isFinite(size) || size <= 0 || size > MAX_ATTACHMENT_BYTES) {
        return { error: `Each stored chart image must be at most ${Math.round(MAX_ATTACHMENT_BYTES / 1024)} KB after resizing.` };
      }
      total += size;
      if (total > MAX_ATTACHMENT_TOTAL_BYTES) {
        return { error: `Chart images for one trade must total at most ${Math.round(MAX_ATTACHMENT_TOTAL_BYTES / 1024)} KB after resizing.` };
      }
      const rawId = cleanText(item.id, 64);
      attachments.push({
        id: /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : makeId("img"),
        name: cleanText(item.name, 80) || "chart image",
        type,
        size,
        dataUrl,
      });
    }
    return { attachments };
  }

  // Optional USD cost components. Fees, spread, slippage, and funding are
  // recorded separately so cost drag stays visible instead of hiding inside
  // one opaque total. Legacy records only have `fees`; the rest default to 0.
  const COST_FIELDS = Object.freeze(["fees", "spreadCost", "slippageCost", "fundingCost"]);
  function tradeCosts(trade) {
    return COST_FIELDS.reduce((sum, field) => sum + Math.max(0, finite(trade?.[field]) || 0), 0);
  }
  function costBreakdownOf(source) {
    const breakdown = {};
    for (const field of COST_FIELDS) breakdown[field] = Math.max(0, finite(source?.[field]) || 0);
    return breakdown;
  }

  function tradePnl(trade) {
    const direction = trade.direction === "short" ? -1 : 1;
    const conversion = finite(trade.conversionRate);
    const rate = Number.isFinite(conversion) && conversion > 0 ? conversion : 1;
    return (trade.exit - trade.entry) * trade.size * trade.contract * direction * rate - tradeCosts(trade);
  }

  function tradeRiskAmount(trade) {
    if (!trade.stop) return 0;
    const conversion = finite(trade.conversionRate);
    const rate = Number.isFinite(conversion) && conversion > 0 ? conversion : 1;
    return Math.abs(trade.entry - trade.stop) * trade.size * trade.contract * rate;
  }

  // Planned loss if the stop fills: stop-distance risk plus recorded costs.
  // This is the figure compared with the risk limit. R multiples keep the
  // conventional stop-distance denominator, so a stop-out that also paid
  // costs correctly reads below -1R and the cost drag stays visible.
  function tradePlannedRisk(trade) {
    const stopRisk = tradeRiskAmount(trade);
    return stopRisk > 0 ? stopRisk + tradeCosts(trade) : 0;
  }

  function tradeRiskPct(trade, settings = DEFAULT_SETTINGS) {
    const risk = tradePlannedRisk(trade);
    const snapshot = finite(trade.balanceSnapshot);
    const balance = Number.isFinite(snapshot) && snapshot > 0 ? snapshot : finite(settings.balance);
    if (!risk || !Number.isFinite(balance) || balance <= 0) return null;
    return (risk / balance) * 100;
  }

  function tradeR(trade) {
    const risk = tradeRiskAmount(trade);
    return risk > 0 ? tradePnl(trade) / risk : null;
  }

  // Planned R from the recorded target and stop (price distance only, before
  // costs). Null when either is missing, so planned-vs-actual never invents
  // a plan the trader did not record.
  function tradePlannedR(trade) {
    if (!trade.stop || !trade.target) return null;
    const riskDistance = Math.abs(trade.entry - trade.stop);
    if (!(riskDistance > 0)) return null;
    return Math.abs(trade.target - trade.entry) / riskDistance;
  }

  function normalizeTrade(raw, options = {}) {
    if (!isObject(raw)) return { error: "Trade must be an object." };
    const settings = normalizeSettings(options.settings);
    const market = cleanText(raw.market, 20).toLowerCase();
    if (!MARKETS[market]) return { error: "Market must be crypto, forex, or stocks." };

    if (String(raw.symbol ?? "").trim().length > 16) return { error: "Symbol is too long." };
    const symbol = cleanText(raw.symbol, 16).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._/-]{0,15}$/.test(symbol)) {
      return { error: "Symbol contains unsupported characters." };
    }

    const directionRaw = cleanText(raw.direction, 10).toLowerCase();
    const direction =
      directionRaw === "short" || directionRaw === "sell"
        ? "short"
        : directionRaw === "long" || directionRaw === "buy"
          ? "long"
          : "";
    if (!direction) return { error: "Direction must be long or short." };

    const entry = finite(raw.entry);
    const exit = finite(raw.exit);
    const size = finite(raw.size);
    const contractRaw = raw.contract === "" || raw.contract == null ? MARKETS[market].contract : finite(raw.contract);
    const stop = raw.stop === "" || raw.stop == null ? 0 : finite(raw.stop);
    const target = raw.target === "" || raw.target == null ? 0 : finite(raw.target);
    const costRaw = {
      fees: raw.fees,
      spreadCost: raw.spreadCost ?? raw.spread,
      slippageCost: raw.slippageCost ?? raw.slippage,
      fundingCost: raw.fundingCost ?? raw.funding,
    };
    const costs = {};
    for (const field of COST_FIELDS) {
      const value = costRaw[field];
      costs[field] = value === "" || value == null ? 0 : finite(value);
    }
    const fees = costs.fees;
    let conversionRate =
      raw.conversionRate === "" || raw.conversionRate == null ? 1 : finite(raw.conversionRate);

    if (!Number.isFinite(entry) || entry <= 0 || entry > MAX_PRICE) return { error: "Entry must be greater than zero and within a supported range." };
    if (!Number.isFinite(exit) || exit <= 0 || exit > MAX_PRICE) return { error: "Exit must be greater than zero and within a supported range. Enter the actual exit price; an empty or zero exit is never treated as a total loss." };
    if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE) return { error: "Size must be greater than zero and within a supported range." };
    if (!Number.isFinite(contractRaw) || contractRaw <= 0 || contractRaw > MAX_CONTRACT) return { error: "Contract must be greater than zero and within a supported range." };
    if (!Number.isFinite(stop) || stop < 0 || stop > MAX_PRICE) return { error: "Stop must be zero or greater and within a supported range." };
    if (!Number.isFinite(target) || target < 0 || target > MAX_PRICE) return { error: "Target must be zero or greater and within a supported range." };
    for (const field of COST_FIELDS) {
      if (!Number.isFinite(costs[field]) || costs[field] < 0 || costs[field] > MAX_FEES) {
        return { error: "Fees, spread, slippage, and funding costs must each be zero or greater and within a supported range." };
      }
    }
    if (!Number.isFinite(conversionRate) || conversionRate <= 0 || conversionRate > MAX_CONVERSION_RATE) {
      return { error: "Conversion rate must be greater than zero and within a supported range." };
    }
    if (stop && stop === entry) return { error: "Stop cannot equal entry." };
    if (stop && direction === "long" && stop > entry) {
      return { error: "A long stop must be below entry." };
    }
    if (stop && direction === "short" && stop < entry) {
      return { error: "A short stop must be above entry." };
    }
    if (target && direction === "long" && target <= entry) {
      return { error: "A long target must be above entry." };
    }
    if (target && direction === "short" && target >= entry) {
      return { error: "A short target must be below entry." };
    }

    if (raw.date != null && String(raw.date).trim() !== "" && String(raw.date).trim().length !== 10) return { error: "Date must be a valid YYYY-MM-DD date." };
    const date = cleanText(raw.date, 10) || options.today || localDateString();
    if (!isValidDateString(date)) return { error: "Date must be a valid YYYY-MM-DD date." };

    if (raw.quoteCurrency != null && String(raw.quoteCurrency).trim() !== "" && String(raw.quoteCurrency).trim().length !== 3) return { error: "Quote currency must be a three-letter code." };
    const quoteCurrency = cleanText(raw.quoteCurrency, 3).toUpperCase() || "USD";
    if (!/^[A-Z]{3}$/.test(quoteCurrency)) return { error: "Quote currency must be a three-letter code." };
    if (quoteCurrency === "USD") conversionRate = 1;
    if (
      quoteCurrency !== "USD" && options.requireConversionRate &&
      (raw.conversionRate === "" || raw.conversionRate == null)
    ) {
      return { error: "Enter the USD value of one quote-currency unit for non-USD quote currency." };
    }

    const mae = raw.mae === "" || raw.mae == null ? null : finite(raw.mae);
    const mfe = raw.mfe === "" || raw.mfe == null ? null : finite(raw.mfe);
    if ((mae !== null && (!Number.isFinite(mae) || mae < 0 || mae > MAX_PNL)) ||
        (mfe !== null && (!Number.isFinite(mfe) || mfe < 0 || mfe > MAX_PNL))) {
      return { error: "MAE and MFE must be zero or greater (USD), or left empty." };
    }
    const attachmentResult = normalizeAttachments(raw.attachments);
    if (attachmentResult.error) return { error: attachmentResult.error };

    const rawId = cleanText(raw.id, 64);
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : makeId(options.idSeed || "");
    const emotionRaw = normalizeEmotion(raw.emotion);
    const balanceSnapshotRaw = finite(raw.balanceSnapshot);
    const riskLimitSnapshotRaw = finite(raw.riskLimitSnapshot);
    const balanceSnapshot =
      Number.isFinite(balanceSnapshotRaw) && balanceSnapshotRaw > 0
        ? Math.min(balanceSnapshotRaw, 1e12)
        : options.snapshotBalance
          ? settings.balance
          : null;
    const riskLimitSnapshot =
      Number.isFinite(riskLimitSnapshotRaw) && riskLimitSnapshotRaw > 0
        ? clamp(riskLimitSnapshotRaw, 0.01, MAX_RISK_PCT)
        : options.snapshotBalance
          ? settings.riskLimit
          : null;

    const trade = {
      id,
      date,
      market,
      symbol,
      direction,
      setup: cleanText(raw.setup, 40),
      entry,
      stop,
      target,
      exit,
      size,
      contract: contractRaw,
      quoteCurrency,
      conversionRate,
      fees,
      spreadCost: costs.spreadCost,
      slippageCost: costs.slippageCost,
      fundingCost: costs.fundingCost,
      emotion: emotionRaw,
      mae,
      mfe,
      attachments: attachmentResult.attachments,
      mistakes: normalizeMistakes(raw.mistakes),
      notes: cleanText(raw.notes, 500),
      balanceSnapshot,
      riskLimitSnapshot,
    };
    const rawPnl = tradePnl(trade);
    const rawRisk = tradePlannedRisk(trade);
    if (!Number.isFinite(rawPnl) || Math.abs(rawPnl) > MAX_PNL || !Number.isFinite(rawRisk) || rawRisk > MAX_PNL) {
      return { error: "Trade values are too large to calculate safely. Check entry, exit, size, contract, and conversion rate." };
    }
    trade.pnl = round(rawPnl, 2);
    const riskPct = tradeRiskPct(trade, settings);
    trade.riskPctSnapshot = riskPct === null ? null : round(riskPct, 4);
    return { trade };
  }

  function tradeFingerprint(trade) {
    return [
      trade.date,
      trade.market,
      trade.symbol,
      trade.direction,
      trade.entry,
      trade.stop,
      trade.target,
      trade.exit,
      trade.size,
      trade.contract,
      trade.quoteCurrency,
      trade.conversionRate,
      trade.fees,
      trade.spreadCost || 0,
      trade.slippageCost || 0,
      trade.fundingCost || 0,
      trade.setup.toLowerCase(),
      trade.notes,
      trade.emotion,
      trade.mae ?? "",
      trade.mfe ?? "",
      [...trade.mistakes].sort().join("|"),
    ].join("\u001f");
  }

  function normalizeTrades(rawList, options = {}) {
    if (!Array.isArray(rawList)) {
      return { trades: [], rejected: [{ index: -1, error: "Trades must be an array." }], duplicates: 0 };
    }
    if (rawList.length > MAX_IMPORT_TRADES) {
      return {
        trades: [],
        rejected: [{ index: -1, error: `Import exceeds ${MAX_IMPORT_TRADES} trades.` }],
        duplicates: 0,
      };
    }
    const trades = [];
    const rejected = [];
    const seenIds = new Set(options.existingIds || []);
    const seenFingerprints = new Set(options.existingFingerprints || []);
    let duplicates = 0;

    rawList.forEach((raw, index) => {
      const result = normalizeTrade(raw, { ...options, idSeed: String(index) });
      if (!result.trade) {
        rejected.push({ index, error: result.error });
        return;
      }
      let trade = result.trade;
      const fingerprint = tradeFingerprint(trade);
      // Imports deduplicate by default. Loading the stored journal must not:
      // two identical trades can both be legitimate records.
      if (options.dedupeFingerprints !== false && seenFingerprints.has(fingerprint)) {
        duplicates += 1;
        return;
      }
      if (seenIds.has(trade.id)) trade = { ...trade, id: makeId(`import-${index}`) };
      seenIds.add(trade.id);
      seenFingerprints.add(fingerprint);
      trades.push(trade);
    });
    return { trades, rejected, duplicates };
  }

  function parseCsv(text, delimiter = ",") {
    const source = String(text ?? "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      if (quoted) {
        if (char === '"') {
          if (source[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          field += char;
        }
        continue;
      }
      if (char === '"' && field === "") {
        quoted = true;
      } else if (char === delimiter) {
        row.push(field);
        field = "";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && source[i + 1] === "\n") i += 1;
        row.push(field);
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
        field = "";
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error("CSV contains an unclosed quoted field.");
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    return rows;
  }

  function csvCell(value) {
    let text = value == null ? "" : String(value);
    // Plain numbers (including negative profit and loss) are data, not
    // formulas; neutralizing them would break spreadsheet sums.
    const isPlainNumber = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text.trim());
    const firstMeaningful = text.replace(/^[\s\uFEFF\u200B\u200C\u200D]+/, "").charAt(0);
    const neutralized = !isPlainNumber &&
      (/^[=+\-@\t\r\n|%＝＋－＠]/.test(firstMeaningful) || /^[\t\r\n]/.test(text));
    if (neutralized) text = `'${text}`;
    if (neutralized || /[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  }

  const CSV_HEADERS = Object.freeze([
    "date", "market", "symbol", "direction", "setup", "entry", "stop", "target",
    "exit", "size", "contract", "quoteCurrency", "conversionRate", "fees",
    "spreadCost", "slippageCost", "fundingCost", "pnl",
    "r", "plannedR", "mae", "mfe", "emotion", "mistakes", "notes",
    "balanceSnapshot", "riskLimitSnapshot",
  ]);

  function tradesToCsv(trades) {
    const rows = chronological(trades)
      .map((trade) => {
        const r = tradeR(trade);
        return [
          trade.date, trade.market, trade.symbol, trade.direction, trade.setup,
          trade.entry, trade.stop || "", trade.target || "", trade.exit, trade.size,
          trade.contract, trade.quoteCurrency || "USD", trade.conversionRate || 1,
          trade.fees || 0, trade.spreadCost || 0, trade.slippageCost || 0,
          trade.fundingCost || 0, round(tradePnl(trade), 2), r === null ? "" : round(r, 3),
          tradePlannedR(trade) === null ? "" : round(tradePlannedR(trade), 3),
          trade.mae ?? "", trade.mfe ?? "",
          trade.emotion, (trade.mistakes || []).map((m) => String(m).replace(/\\/g, "\\\\").replace(/\|/g, "\\|")).join("|"), trade.notes,
          trade.balanceSnapshot ?? "", trade.riskLimitSnapshot ?? "",
        ].map(csvCell).join(",");
      });
    return [CSV_HEADERS.map(csvCell).join(","), ...rows].join("\r\n");
  }

  // Generic import layouts. Headers are matched through an alias table so
  // common statement/journal exports import without renaming columns. No
  // layout is tied to any named provider; the user picks the market when a
  // file does not carry one.
  const CSV_PRESETS = Object.freeze([
    Object.freeze({ id: "auto", name: "Auto-detect layout" }),
    Object.freeze({ id: "standard", name: "TradeForge / standard journal columns" }),
    Object.freeze({ id: "statement", name: "Statement layout (open/close time, type, volume, price)" }),
    Object.freeze({ id: "fills", name: "Fills layout (time, pair, side, quantity, entry/exit)" }),
    Object.freeze({ id: "journal", name: "Spreadsheet journal (trade date, instrument, long/short)" }),
  ]);
  const CSV_ALIASES = Object.freeze({
    date: ["date", "tradedate", "opentime", "opendate", "time", "datetime", "entrydate", "entrytime"],
    market: ["market"],
    symbol: ["symbol", "instrument", "pair", "item", "ticker", "asset"],
    direction: ["direction", "type", "side", "longshort", "position"],
    setup: ["setup", "strategy"],
    entry: ["entry", "entryprice", "openprice", "price"],
    stop: ["stop", "stoploss", "sl"],
    target: ["target", "takeprofit", "tp"],
    exit: ["exit", "exitprice", "closeprice", "closingprice"],
    size: ["size", "volume", "quantity", "qty", "lots", "shares", "units", "amount"],
    contract: ["contract", "contractsize"],
    quotecurrency: ["quotecurrency", "quote"],
    conversionrate: ["conversionrate", "fxrate", "rate"],
    fees: ["fees", "fee", "commission", "commissions"],
    spreadcost: ["spreadcost", "spread"],
    slippagecost: ["slippagecost", "slippage"],
    fundingcost: ["fundingcost", "funding", "swap", "rollover"],
    mae: ["mae"],
    mfe: ["mfe"],
    emotion: ["emotion"],
    mistakes: ["mistakes", "mistake", "tags"],
    notes: ["notes", "note", "comment", "comments"],
    balancesnapshot: ["balancesnapshot"],
    risklimitsnapshot: ["risklimitsnapshot"],
  });
  function normalizeImportDate(raw) {
    const text = cleanText(raw, 32);
    if (!text) return "";
    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (match) {
      const candidate = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
      return isValidDateString(candidate) ? candidate : text;
    }
    // Day-first slash/dot dates (common in localized statements).
    match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (match) {
      const candidate = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
      return isValidDateString(candidate) ? candidate : text;
    }
    return text;
  }
  function normalizeImportNumber(raw, semicolon) {
    if (typeof raw !== "string") return raw;
    let text = raw.trim();
    if (!text) return "";
    let sign = 1;
    if (/^\(.*\)$/.test(text)) { sign = -1; text = text.slice(1, -1).trim(); }
    text = text.replace(/[$€£¥\s]/g, "");
    if (semicolon && /^-?\d{1,3}(\.\d{3})*,\d+$/.test(text)) text = text.replace(/\./g, "").replace(",", ".");
    else if (semicolon && /^-?\d+,\d+$/.test(text)) text = text.replace(",", ".");
    else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, "");
    const value = Number(text);
    return Number.isFinite(value) ? String(sign * value) : raw;
  }

  function parseCsvTrades(text, options = {}) {
    // European spreadsheet locales export semicolon-delimited CSV with comma
    // decimal separators. Detect that from the header line.
    const firstLine = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] || "";
    const countOutsideQuotes = (ch) => {
      let n = 0, q = false;
      for (let i = 0; i < firstLine.length; i += 1) {
        if (firstLine[i] === '"') { if (q && firstLine[i + 1] === '"') i += 1; else q = !q; }
        else if (!q && firstLine[i] === ch) n += 1;
      }
      return n;
    };
    const delimiter = ["\t", ";", ","]
      .map((ch) => [ch, countOutsideQuotes(ch)])
      .sort((a, b) => b[1] - a[1])[0];
    const semicolon = delimiter[0] === ";" && delimiter[1] > 0;
    const rows = parseCsv(text, delimiter[1] > 0 ? delimiter[0] : ",");
    if (rows.length < 2) throw new Error("CSV must contain a header and at least one trade.");
    const headers = rows[0].map((header) =>
      cleanText(header, 40).toLowerCase().replace(/[\s_\-()/]+/g, ""));
    // Map each canonical field to the first matching column. "price" only
    // means entry in statement layouts that also carry a close price.
    const columnFor = {};
    for (const [field, aliases] of Object.entries(CSV_ALIASES)) {
      const matches = headers.map((header, index) => aliases.includes(header) ? index : -1)
        .filter((index) => index >= 0);
      if (matches.length > 1) {
        throw new Error(`CSV has duplicate ${field} columns. Remove the duplicate column and import again; nothing was imported.`);
      }
      if (matches.length === 1) columnFor[field] = matches[0];
    }
    const preset = CSV_PRESETS.some((item) => item.id === options.preset) ? options.preset : "auto";
    const required = ["date", "symbol", "direction", "entry", "exit", "size"];
    for (const name of required) {
      if (columnFor[name] === undefined) {
        throw new Error(`CSV is missing the ${name} column for the selected layout.`);
      }
    }
    const defaultMarket = MARKETS[cleanText(options.defaultMarket, 20).toLowerCase()]
      ? cleanText(options.defaultMarket, 20).toLowerCase() : "";
    if (columnFor.market === undefined && !defaultMarket) {
      throw new Error("CSV has no market column. Choose the market for this file before importing.");
    }
    const numericFields = ["entry", "stop", "target", "exit", "size", "contract",
      "conversionrate", "fees", "spreadcost", "slippagecost", "fundingcost",
      "mae", "mfe", "balancesnapshot", "risklimitsnapshot"];
    const wideRows = [];
    const rawTrades = rows.slice(1).map((cells, rowIndex) => {
      if (cells.length > headers.length) {
        wideRows.push({ index: rowIndex, error: `Row has ${cells.length} cells but the header has ${headers.length}; extra cells would be lost, so this row was not imported.` });
        return null;
      }
      const raw = {};
      for (const [field, index] of Object.entries(columnFor)) raw[field] = cells[index] ?? "";
      raw.date = normalizeImportDate(raw.date);
      if (!raw.market) raw.market = defaultMarket;
      const direction = cleanText(raw.direction, 20).toLowerCase();
      raw.direction = ["buy", "long", "b"].includes(direction) ? "long"
        : ["sell", "short", "s"].includes(direction) ? "short" : direction;
      for (const field of numericFields) {
        if (raw[field] !== undefined) raw[field] = normalizeImportNumber(raw[field], semicolon);
      }
      // Statement commissions/swaps are often negative; recorded costs are
      // magnitudes that are subtracted once, never added back as income.
      for (const field of ["fees", "spreadcost", "slippagecost", "fundingcost"]) {
        const value = finite(raw[field]);
        if (Number.isFinite(value) && value < 0) raw[field] = String(Math.abs(value));
      }
      if (typeof raw.mistakes === "string") {
        raw.mistakes = raw.mistakes.split(/(?<!\\)\|/).filter(Boolean)
          .map((m) => m.replace(/\\\|/g, "|").replace(/\\\\/g, "\\"));
      }
      raw.quoteCurrency = raw.quotecurrency;
      raw.conversionRate = raw.conversionrate;
      raw.balanceSnapshot = raw.balancesnapshot;
      raw.riskLimitSnapshot = raw.risklimitsnapshot;
      raw.spreadCost = raw.spreadcost;
      raw.slippageCost = raw.slippagecost;
      raw.fundingCost = raw.fundingcost;
      // A leading apostrophe is our spreadsheet-neutralization marker.
      for (const key of ["symbol", "setup", "notes"]) {
        if (typeof raw[key] === "string" && /^'[=+\-@\t\r\n|%]/.test(raw[key])) raw[key] = raw[key].slice(1);
      }
      return raw;
    }).filter(Boolean);
    const normalized = normalizeTrades(rawTrades, options);
    return { ...normalized, rejected: [...wideRows, ...normalized.rejected], preset };
  }

  function floorToStep(value, step) {
    return Math.floor((value + Number.EPSILON) / step) * step;
  }

  function calculateRisk(input = {}) {
    const balance = finite(input.balance);
    const riskPct = finite(input.riskPct);
    const market = cleanText(input.market, 20).toLowerCase();
    const direction = cleanText(input.direction, 10).toLowerCase() === "short" ? "short" : "long";
    const entry = finite(input.entry);
    const stop = finite(input.stop);
    const target = input.target === "" || input.target == null ? 0 : finite(input.target);
    const contract = input.contract === "" || input.contract == null
      ? MARKETS[market]?.contract
      : finite(input.contract);
    const conversionRate = input.conversionRate === "" || input.conversionRate == null
      ? 1
      : finite(input.conversionRate);
    // Optional USD cost allowance, itemized so the estimate stays auditable:
    // fees, spread, expected slippage, and funding/other. The legacy single
    // `estimatedCosts` value is still accepted and added as an extra
    // allowance; callers should use one form or the other, not both.
    const breakdownInput = isObject(input.costBreakdown) ? input.costBreakdown : input;
    const costBreakdown = {};
    for (const field of COST_FIELDS) {
      const alias = { spreadCost: "spread", slippageCost: "slippage", fundingCost: "funding" }[field];
      const value = breakdownInput[field] ?? (alias ? breakdownInput[alias] : undefined);
      costBreakdown[field] = value === "" || value == null ? 0 : finite(value);
    }
    const legacyCosts = input.estimatedCosts === "" || input.estimatedCosts == null
      ? 0
      : finite(input.estimatedCosts);
    const estimatedCosts = legacyCosts + COST_FIELDS.reduce((sum, field) => sum + costBreakdown[field], 0);
    // Optional hard dollar cap: when set, the effective budget is the
    // smaller of the percentage budget and this maximum loss in USD.
    const maxLoss = input.maxLoss === "" || input.maxLoss == null ? null : finite(input.maxLoss);
    const quoteCurrency = (cleanText(input.quoteCurrency, 3).toUpperCase() || "USD").slice(0, 3);

    if (!MARKETS[market]) return { error: "Choose a supported market." };
    if (!Number.isFinite(balance) || balance <= 0 || balance > 1e12) return { error: "Account balance must be greater than zero and within a supported range." };
    if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct > MAX_RISK_PCT) {
      return { error: `Risk must be greater than 0% and no more than ${MAX_RISK_PCT}%.` };
    }
    if (!Number.isFinite(entry) || entry <= 0 || entry > MAX_PRICE) return { error: "Entry must be greater than zero and within a supported range." };
    if (!Number.isFinite(stop) || stop <= 0 || stop > MAX_PRICE) return { error: "Stop must be greater than zero and within a supported range." };
    if (entry === stop) return { error: "Stop cannot equal entry." };
    if (direction === "long" && stop > entry) return { error: "For a long trade, stop must be below entry." };
    if (direction === "short" && stop < entry) return { error: "For a short trade, stop must be above entry." };
    if (!Number.isFinite(target) || target < 0 || target > MAX_PRICE) return { error: "Target must be zero or greater and within a supported range." };
    if (target && direction === "long" && target <= entry) return { error: "For a long trade, target must be above entry." };
    if (target && direction === "short" && target >= entry) return { error: "For a short trade, target must be below entry." };
    if (!Number.isFinite(contract) || contract <= 0 || contract > MAX_CONTRACT) return { error: "Contract size must be greater than zero and within a supported range." };
    if (!/^[A-Z]{3}$/.test(quoteCurrency)) return { error: "Quote currency must be a three-letter code." };
    if (!Number.isFinite(conversionRate) || conversionRate <= 0 || conversionRate > MAX_CONVERSION_RATE) {
      return { error: "USD conversion rate must be greater than zero and within a supported range." };
    }
    if (
      quoteCurrency !== "USD" &&
      (input.conversionRate == null || input.conversionRate === "")
    ) {
      return { error: "Enter the USD value of one quote-currency unit." };
    }
    if (!Number.isFinite(legacyCosts) || legacyCosts < 0 || legacyCosts > MAX_FEES ||
        COST_FIELDS.some((field) => !Number.isFinite(costBreakdown[field]) || costBreakdown[field] < 0 || costBreakdown[field] > MAX_FEES)) {
      return { error: "Estimated fees, spread, slippage, and funding costs must each be zero or greater and within a supported range." };
    }

    if (maxLoss !== null && (!Number.isFinite(maxLoss) || maxLoss <= 0 || maxLoss > 1e12)) {
      return { error: "Maximum loss must be greater than zero (USD), or left empty for no dollar cap." };
    }
    const pctBudget = (balance * riskPct) / 100;
    const riskBudget = maxLoss === null ? pctBudget : Math.min(pctBudget, maxLoss);
    if (estimatedCosts >= riskBudget) return { error: "Estimated costs consume the full risk budget." };
    const perUnitRisk = Math.abs(entry - stop) * contract * conversionRate;
    if (!Number.isFinite(perUnitRisk) || perUnitRisk <= 0) {
      return { error: "Stop distance is too small or too large to calculate safely." };
    }
    const rawSize = (riskBudget - estimatedCosts) / perUnitRisk;
    if (!Number.isFinite(rawSize) || rawSize > MAX_SIZE) {
      return { error: "Calculated position size is outside the supported range. Check the stop distance and conversion rate." };
    }
    let size;
    let sizeStep;
    if (market === "stocks") {
      sizeStep = 1;
      size = Math.floor(rawSize);
      if (size < 1) return { error: "Risk budget is too small for one whole share.", rawSize };
    } else if (market === "forex") {
      sizeStep = 0.01;
      size = round(floorToStep(rawSize, sizeStep), 2);
      if (size < sizeStep) return { error: "Risk budget is too small for a 0.01 lot position.", rawSize };
    } else {
      sizeStep = 0.00000001;
      size = round(floorToStep(rawSize, sizeStep), 8);
      if (size <= 0) return { error: "Risk budget is too small for a measurable position.", rawSize };
    }

    // Floating-point step rounding must never push planned risk over budget:
    // step down until the budget holds exactly.
    const decimals = market === "crypto" ? 8 : 2;
    for (let guard = 0; guard < 10000 && size > 0 && size * perUnitRisk + estimatedCosts > riskBudget + 1e-9; guard += 1) {
      const next = round(size - sizeStep, decimals);
      size = next < size ? next : round(size - sizeStep * 2, decimals);
      if (size >= rawSize + sizeStep) size = round(rawSize - sizeStep, decimals);
    }
    if (size <= 0) return { error: "Risk budget is too small for a measurable position.", rawSize };
    const stopRisk = round(size * perUnitRisk, 10);
    const plannedRisk = round(stopRisk + estimatedCosts, 10);
    const grossReward = target
      ? round(Math.abs(target - entry) * contract * conversionRate * size, 10)
      : null;
    const reward = grossReward === null ? null : round(grossReward - estimatedCosts, 10);
    return {
      direction,
      market,
      size,
      rawSize,
      sizeStep,
      sizeUnit: MARKETS[market].sizeUnit,
      riskBudget,
      pctBudget,
      maxLoss,
      budgetCappedByMaxLoss: maxLoss !== null && maxLoss < pctBudget,
      plannedRisk,
      plannedRiskPct: (plannedRisk / balance) * 100,
      estimatedCosts,
      costBreakdown,
      stopRisk,
      unusedBudget: round(Math.max(0, riskBudget - plannedRisk), 10),
      grossReward,
      reward,
      costsExceedReward: reward !== null && reward <= 0,
      rewardRisk: reward === null ? null : reward / plannedRisk,
      quoteCurrency,
      conversionRate,
      roundedDown: size < rawSize,
    };
  }

  function compareChronological(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return 0;
  }

  function chronological(trades) {
    // Input is newest-first. Reverse first so same-day insertion order survives
    // the stable date sort.
    return [...trades].reverse().sort(compareChronological);
  }

  function weekStart(date = new Date()) {
    const start = new Date(date);
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    start.setHours(0, 0, 0, 0);
    return start;
  }

  function tradesThisWeek(trades, now = new Date()) {
    const start = localDateString(weekStart(now));
    const today = localDateString(now);
    return trades.filter((trade) => trade.date >= start && trade.date <= today);
  }

  function isTiltTrade(trade, settings = DEFAULT_SETTINGS) {
    const limit = finite(trade.riskLimitSnapshot);
    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : normalizeSettings(settings).riskLimit;
    const riskPct = tradeRiskPct(trade, settings);
    return Boolean(
      (trade.mistakes && trade.mistakes.length > 0) ||
      (riskPct !== null && riskPct > effectiveLimit)
    );
  }

  function tiltScore(trades, settings = DEFAULT_SETTINGS) {
    const recent = chronological(trades).slice(-10);
    if (!recent.length) return { score: 0, violations: 0, n: 0, recent };
    const violations = recent.filter((trade) => isTiltTrade(trade, settings)).length;
    return { score: violations / recent.length, violations, n: recent.length, recent };
  }

  function computeStats(list) {
    const total = list.length;
    const wins = list.filter((trade) => trade.pnl > 0).length;
    const grossProfit = list.reduce((sum, trade) => sum + (trade.pnl > 0 ? trade.pnl : 0), 0);
    const grossLoss = Math.abs(list.reduce((sum, trade) => sum + (trade.pnl < 0 ? trade.pnl : 0), 0));
    const net = list.reduce((sum, trade) => sum + trade.pnl, 0);
    const rs = list.map(tradeR).filter((value) => value !== null);
    const losses = list.filter((trade) => trade.pnl < 0).length;
    const breakeven = total - wins - losses;
    return {
      total,
      wins,
      losses,
      breakeven,
      winRate: total ? (wins / total) * 100 : null,
      grossProfit,
      grossLoss,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null,
      net,
      expectancy: total ? net / total : null,
      avgWin: wins ? grossProfit / wins : null,
      avgLoss: losses ? grossLoss / losses : null,
      largestWin: wins ? list.reduce((best, trade) => Math.max(best, trade.pnl), 0) : null,
      largestLoss: losses ? list.reduce((worst, trade) => Math.min(worst, trade.pnl), 0) : null,
      totalR: rs.length ? rs.reduce((sum, value) => sum + value, 0) : null,
      avgR: rs.length ? rs.reduce((sum, value) => sum + value, 0) / rs.length : null,
      // Expectancy in R is the average net R multiple; only trades with a
      // stop have an R, so the sample size is reported alongside it.
      expectancyR: rs.length ? rs.reduce((sum, value) => sum + value, 0) / rs.length : null,
      rSampleSize: rs.length,
      totalCosts: list.reduce((sum, trade) => sum + tradeCosts(trade), 0),
      breakevenWinRate: wins && losses && total
        ? ((grossLoss / losses) / (grossProfit / wins + grossLoss / losses)) * ((wins + losses) / total) * 100
        : null,
    };
  }


  /* ---- Account profiles, custom tags, daily checklist ----
     A workspace holds up to MAX_PROFILES fully separate profiles. Each
     profile owns its settings (balance/risk/theme), journal, custom tags,
     and daily checklists; nothing is shared between profiles. */
  function normalizeChecklists(raw) {
    const out = {};
    if (!isObject(raw)) return { checklists: out, rejected: 0, oversized: false };
    const dates = Object.keys(raw).sort();
    const oversized = dates.length > MAX_CHECKLIST_DAYS;
    let rejected = 0;
    for (const date of dates.slice(0, MAX_CHECKLIST_DAYS)) {
      if (!isValidDateString(date) || !isObject(raw[date])) { rejected += 1; continue; }
      const items = [];
      const rawItems = Array.isArray(raw[date].items) ? raw[date].items : [];
      if (rawItems.length > MAX_CHECKLIST_ITEMS) rejected += 1;
      for (const item of rawItems.slice(0, MAX_CHECKLIST_ITEMS)) {
        if (!isObject(item)) { rejected += 1; continue; }
        const text = cleanText(item.text, 120);
        if (!text) { rejected += 1; continue; }
        const rawId = cleanText(item.id, 64);
        items.push({
          id: /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : makeId("chk"),
          text,
          done: item.done === true,
        });
      }
      out[date] = { items, note: cleanText(raw[date].note, 1000) };
    }
    return { checklists: out, rejected, oversized };
  }

  function normalizeProfile(raw, options = {}) {
    const source = isObject(raw) ? raw : {};
    const settings = normalizeSettings(source.settings);
    const rawTrades = Array.isArray(source.trades) ? source.trades : [];
    const oversized = rawTrades.length > MAX_IMPORT_TRADES;
    const normalized = normalizeTrades(
      oversized ? rawTrades.slice(0, MAX_IMPORT_TRADES) : rawTrades,
      { settings, dedupeFingerprints: false, requireConversionRate: options.requireConversionRate === true });
    const checklistResult = normalizeChecklists(source.checklists);
    const rawId = cleanText(source.id, 64);
    return {
      profile: {
        id: /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : makeId("profile"),
        name: cleanText(source.name, 40) || "Main account",
        settings,
        trades: normalized.trades,
        customEmotions: normalizeTagList(source.customEmotions)
          .filter((tag) => !EMOTIONS[tag.toLowerCase()]),
        customMistakes: normalizeTagList(source.customMistakes)
          .filter((tag) => !MISTAKE_LIST.some((item) => item.toLowerCase() === tag.toLowerCase())),
        checklists: checklistResult.checklists,
      },
      rejected: normalized.rejected.length + checklistResult.rejected,
      oversized: oversized || checklistResult.oversized,
    };
  }

  // Returns { workspace, rejected, oversized, error }. Over-cap data is
  // reported, never silently truncated away by callers: the app preserves
  // the original bytes and blocks repair-saves until the user acts.
  function normalizeWorkspace(raw, options = {}) {
    if (!isObject(raw) || !Array.isArray(raw.profiles) || !raw.profiles.length) {
      return { workspace: null, rejected: 0, oversized: false, error: "Workspace has no account profiles." };
    }
    if (raw.profiles.length > MAX_PROFILES) {
      return { workspace: null, rejected: 0, oversized: true,
        error: `A backup can hold at most ${MAX_PROFILES} account profiles.` };
    }
    const profiles = [];
    const seenIds = new Set();
    let rejected = 0;
    let oversized = false;
    for (const rawProfile of raw.profiles) {
      const result = normalizeProfile(rawProfile, options);
      rejected += result.rejected;
      oversized = oversized || result.oversized;
      let profile = result.profile;
      if (seenIds.has(profile.id)) profile = { ...profile, id: makeId("profile") };
      seenIds.add(profile.id);
      profiles.push(profile);
    }
    const activeProfileId = profiles.some((profile) => profile.id === raw.activeProfileId)
      ? raw.activeProfileId : profiles[0].id;
    return { workspace: { version: 2, activeProfileId, profiles }, rejected, oversized, error: null };
  }

  /* ---- Calendar heatmap, period reports, R distribution ---- */
  function dailyPnl(trades) {
    const byDate = new Map();
    for (const trade of trades) {
      const item = byDate.get(trade.date) || { date: trade.date, net: 0, count: 0, wins: 0 };
      item.net = round(item.net + trade.pnl, 2);
      item.count += 1;
      if (trade.pnl > 0) item.wins += 1;
      byDate.set(trade.date, item);
    }
    return byDate;
  }
  function calendarMonth(trades, year, month) {
    // month is 1-12. Weeks start on Monday; leading blanks align the grid.
    const first = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7;
    const byDate = dailyPnl(trades);
    const cells = [];
    for (let index = 0; index < lead; index += 1) cells.push(null);
    let maxAbs = 0;
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const item = byDate.get(date) || { date, net: 0, count: 0, wins: 0 };
      maxAbs = Math.max(maxAbs, Math.abs(item.net));
      cells.push({ ...item, day });
    }
    while (cells.length % 7) cells.push(null);
    return { year, month, cells, maxAbs };
  }
  function rDistribution(trades) {
    const buckets = [
      { label: "≤ -2R", min: -Infinity, max: -2, count: 0 },
      { label: "-2R to -1R", min: -2, max: -1, count: 0 },
      { label: "-1R to 0R", min: -1, max: 0, count: 0 },
      { label: "0R to 1R", min: 0, max: 1, count: 0 },
      { label: "1R to 2R", min: 1, max: 2, count: 0 },
      { label: "> 2R", min: 2, max: Infinity, count: 0 },
    ];
    let plannedSum = 0, plannedCount = 0, actualPlannedSum = 0, maeSum = 0, maeCount = 0,
      mfeSum = 0, mfeCount = 0;
    for (const trade of trades) {
      const r = tradeR(trade);
      if (r !== null) {
        const bucket = buckets.find((item) => r > item.min && r <= item.max) ||
          (r <= -2 ? buckets[0] : buckets[buckets.length - 1]);
        bucket.count += 1;
      }
      const planned = tradePlannedR(trade);
      if (planned !== null && r !== null) { plannedSum += planned; actualPlannedSum += r; plannedCount += 1; }
      if (trade.mae != null) { maeSum += trade.mae; maeCount += 1; }
      if (trade.mfe != null) { mfeSum += trade.mfe; mfeCount += 1; }
    }
    return {
      buckets: buckets.map(({ label, count }) => ({ label, count })),
      plannedAvgR: plannedCount ? plannedSum / plannedCount : null,
      plannedSample: plannedCount,
      actualAvgR: plannedCount ? actualPlannedSum / plannedCount : null,
      avgMae: maeCount ? maeSum / maeCount : null,
      maeSample: maeCount,
      avgMfe: mfeCount ? mfeSum / mfeCount : null,
      mfeSample: mfeCount,
    };
  }
  function periodReport(trades, kind, year, month = 1) {
    const prefix = kind === "year" ? `${year}-` : `${year}-${String(month).padStart(2, "0")}-`;
    const list = trades.filter((trade) => trade.date.startsWith(prefix));
    const stats = computeStats(list);
    const byKey = (keyOf) => {
      const map = new Map();
      for (const trade of list) {
        const key = keyOf(trade);
        if (!key) continue;
        const item = map.get(key) || { key, net: 0, count: 0, wins: 0 };
        item.net = round(item.net + trade.pnl, 2);
        item.count += 1;
        if (trade.pnl > 0) item.wins += 1;
        map.set(key, item);
      }
      return [...map.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
    };
    const mistakeCounts = new Map();
    for (const trade of list) {
      for (const mistake of trade.mistakes || []) {
        mistakeCounts.set(mistake, (mistakeCounts.get(mistake) || 0) + 1);
      }
    }
    const chronologicalList = chronological(list);
    return {
      kind, year, month: kind === "year" ? null : month,
      trades: list, stats,
      best: chronologicalList.length
        ? chronologicalList.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null,
      worst: chronologicalList.length
        ? chronologicalList.reduce((a, b) => (b.pnl < a.pnl ? b : a)) : null,
      byEmotion: byKey((trade) => trade.emotion),
      bySetup: byKey((trade) => (trade.setup || "").trim()),
      bySymbol: byKey((trade) => trade.symbol),
      mistakes: [...mistakeCounts.entries()].map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count),
      daily: [...dailyPnl(list).values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
      r: rDistribution(list),
    };
  }

  /* ---- Password-encrypted backup (WebCrypto AES-GCM + PBKDF2) ----
     The password never leaves the device and is never stored. A wrong
     password or a tampered file fails authentication and decrypts to
     nothing; there is no recovery path, which the UI states plainly. */
  const ENCRYPTED_BACKUP_ITERATIONS = 210000;
  const bytesToBase64 = (bytes) => {
    let binary = "";
    const view = new Uint8Array(bytes);
    for (let index = 0; index < view.length; index += 0x8000) {
      binary += String.fromCharCode(...view.subarray(index, index + 0x8000));
    }
    return btoa(binary);
  };
  const base64ToBytes = (text) => {
    const binary = atob(String(text || ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  };
  async function deriveBackupKey(password, salt, iterations) {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) throw new Error("Encrypted backups need WebCrypto, which this browser or app shell does not provide.");
    const material = await subtle.importKey(
      "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encryptBackupText(plainText, password) {
    if (typeof password !== "string" || password.length < 8) {
      throw new Error("Use a backup password of at least 8 characters.");
    }
    if (password.length > 256) throw new Error("Backup password is too long (256 characters maximum).");
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveBackupKey(password, salt, ENCRYPTED_BACKUP_ITERATIONS);
    const cipher = await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv }, key, new TextEncoder().encode(String(plainText)));
    return JSON.stringify({
      app: "TradeForge", encrypted: true, version: 1,
      kdf: "PBKDF2-SHA256", iterations: ENCRYPTED_BACKUP_ITERATIONS,
      cipher: "AES-GCM-256",
      salt: bytesToBase64(salt), iv: bytesToBase64(iv), data: bytesToBase64(cipher),
    });
  }
  async function decryptBackupText(fileText, password) {
    let payload;
    try { payload = JSON.parse(String(fileText || "")); }
    catch { throw new Error("This is not a TradeForge encrypted backup file."); }
    if (!isObject(payload) || payload.app !== "TradeForge" || payload.encrypted !== true ||
        payload.kdf !== "PBKDF2-SHA256" || payload.cipher !== "AES-GCM-256") {
      throw new Error("This is not a TradeForge encrypted backup file.");
    }
    const iterations = finite(payload.iterations);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) {
      throw new Error("Encrypted backup has unsupported key-derivation settings.");
    }
    if (typeof password !== "string" || !password) {
      throw new Error("Enter the backup password in Settings, then import the encrypted file again.");
    }
    let salt, iv, data;
    try {
      salt = base64ToBytes(payload.salt);
      iv = base64ToBytes(payload.iv);
      data = base64ToBytes(payload.data);
    } catch { throw new Error("Encrypted backup file is damaged."); }
    if (salt.length < 8 || salt.length > 64 || iv.length !== 12 || !data.length) {
      throw new Error("Encrypted backup file is damaged.");
    }
    const key = await deriveBackupKey(password, salt, iterations);
    let plain;
    try {
      plain = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    } catch {
      throw new Error("Could not decrypt: wrong password or the file was changed or damaged. Nothing was imported.");
    }
    return new TextDecoder().decode(plain);
  }

  /* ---- Pro / Support: entitlements, feature flags, license keys ----
     The free tier is complete and useful on its own: every feature that
     exists today is free and is never gated. Features are
     catalogued here so the UI, entitlement checks, and a future checkout
     all read one source of truth. A planned feature is usable only when
     BOTH its release flag is on AND the stored entitlement grants it.
     No checkout, sponsor link, crypto wallet, or license issuer is
     configured in this build: the placeholders below stay null/false
     until A.R.J supplies real values. Nothing here may invent a price,
     a wallet address, or a payment link. */
  const FEATURE_CATALOG = Object.freeze([
    Object.freeze({ id: "journal", name: "Trade journal (add, edit, duplicate, delete, filter)", tier: "free", released: true }),
    Object.freeze({ id: "dashboard", name: "Dashboard, equity curve, and discipline tiltmeter", tier: "free", released: true }),
    Object.freeze({ id: "analytics", name: "Analytics by market, setup, symbol, day, emotion, and mistake", tier: "free", released: true }),
    Object.freeze({ id: "risk-gate", name: "Risk Gate position-size calculator with itemized costs", tier: "free", released: true }),
    Object.freeze({ id: "weekly-review", name: "Weekly Review and shareable weekly summary card", tier: "free", released: true }),
    Object.freeze({ id: "import-export", name: "JSON backup and CSV import/export", tier: "free", released: true }),
    Object.freeze({ id: "offline", name: "Offline use after first load (web) and local-only data", tier: "free", released: true }),
    Object.freeze({ id: "chart-attachments", name: "Chart screenshot attachments stored locally per trade", tier: "free", released: true }),
    Object.freeze({ id: "multi-account", name: "Multiple account profiles with separate journals and balances", tier: "free", released: true }),
    Object.freeze({ id: "calendar-heatmap", name: "Calendar heatmap of daily profit/loss and trade count", tier: "free", released: true }),
    Object.freeze({ id: "advanced-reports", name: "Monthly and yearly review reports (print / save as PDF)", tier: "free", released: true }),
    Object.freeze({ id: "encrypted-backup", name: "Password-encrypted backup files", tier: "free", released: true }),
    Object.freeze({ id: "broker-import-presets", name: "Generic CSV import layouts for statement and journal files", tier: "free", released: true }),
    Object.freeze({ id: "custom-taxonomy", name: "Custom emotion and mistake tags", tier: "free", released: true }),
    Object.freeze({ id: "mae-mfe", name: "MAE/MFE recording with planned-vs-actual R distribution", tier: "free", released: true }),
    Object.freeze({ id: "daily-checklist", name: "Daily checklist and note per account profile", tier: "free", released: true }),
  ]);
  const FEATURE_FLAGS = Object.freeze({
    proSection: true,
    // Activation UI is present, but no issuer public key is configured,
    // so no key can be verified or grant Pro in this build.
    licenseActivation: true,
    checkout: false,
    sponsorLink: false,
    cryptoCheckout: false,
  });
  const PRO_CONFIG = Object.freeze({
    priceLabel: null, // No price has been set; never display an invented one.
    checkoutUrl: null,
    sponsorUrl: null,
    crypto: Object.freeze({ provider: null, walletAddress: null, network: null }),
    licenseIssuer: Object.freeze({ algorithm: "Ed25519", publicKeyJwk: null }),
  });
  const FREE_ENTITLEMENT = Object.freeze({
    tier: "free", status: "active", features: Object.freeze([]),
    activatedAt: null, expiresAt: null, keyFingerprint: null, issuerVerified: false,
  });

  // Stored entitlement is untrusted local data: validate every field and
  // fall back to Free on anything malformed. Pro requires an issuer-
  // verified record; a hand-edited local record without that flag, with
  // unknown feature ids, or past its expiry grants nothing.
  function normalizeEntitlement(raw, now = new Date()) {
    if (!isObject(raw) || raw.tier !== "pro" || raw.status !== "active") return { ...FREE_ENTITLEMENT };
    if (raw.issuerVerified !== true) return { ...FREE_ENTITLEMENT };
    const proIds = new Set(FEATURE_CATALOG.filter((f) => f.tier === "pro").map((f) => f.id));
    const features = Array.isArray(raw.features)
      ? [...new Set(raw.features.filter((id) => proIds.has(id)))]
      : [];
    const activatedAt = isValidDateString(cleanText(raw.activatedAt, 10)) ? cleanText(raw.activatedAt, 10) : null;
    const expiresAt = raw.expiresAt == null ? null
      : isValidDateString(cleanText(raw.expiresAt, 10)) ? cleanText(raw.expiresAt, 10) : undefined;
    if (expiresAt === undefined) return { ...FREE_ENTITLEMENT };
    const fingerprint = cleanText(raw.keyFingerprint, 64);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(fingerprint)) return { ...FREE_ENTITLEMENT };
    const today = localDateString(now instanceof Date && !Number.isNaN(now) ? now : new Date());
    if (expiresAt && expiresAt < today) {
      return { tier: "pro", status: "expired", features: [], activatedAt, expiresAt, keyFingerprint: fingerprint, issuerVerified: true };
    }
    return { tier: "pro", status: "active", features, activatedAt, expiresAt, keyFingerprint: fingerprint, issuerVerified: true };
  }

  function hasFeature(featureId, entitlement = FREE_ENTITLEMENT, flags = FEATURE_FLAGS) {
    const feature = FEATURE_CATALOG.find((item) => item.id === featureId);
    if (!feature || !feature.released) return false;
    if (feature.tier === "free") return true;
    if (!flags || flags.proSection !== true) return false;
    const normalized = normalizeEntitlement(entitlement);
    return normalized.tier === "pro" && normalized.status === "active" &&
      normalized.features.includes(featureId);
  }

  // License keys are issued as TF-PRO-XXXX-XXXX-XXXX-XXXX using an
  // unambiguous alphabet (no 0/O, 1/I/L). Format validation only proves
  // the key is well-formed; it never grants Pro. Granting requires
  // verifying the issuer signature (PRO_CONFIG.licenseIssuer), which is
  // not configured in this build, so activation stays honestly closed
  // instead of pretending a typed string is a purchase.
  const LICENSE_KEY_PATTERN = /^TF-PRO(?:-[A-HJ-KM-NP-Z2-9]{4}){4}$/;
  function parseLicenseKey(raw) {
    const normalized = String(raw ?? "").trim().toUpperCase().replace(/[\s_]+/g, "-");
    if (!normalized) return { valid: false, error: "Enter a license key first." };
    if (normalized.length > 64) return { valid: false, error: "That key is too long to be a TradeForge license key." };
    if (!LICENSE_KEY_PATTERN.test(normalized)) {
      return { valid: false, error: "That does not match the TradeForge license key format (TF-PRO-XXXX-XXXX-XXXX-XXXX). Check for typing errors and try again." };
    }
    return { valid: true, key: normalized };
  }
  function licenseActivationState(config = PRO_CONFIG, flags = FEATURE_FLAGS) {
    if (!flags || flags.licenseActivation !== true) return "disabled";
    if (!config?.licenseIssuer?.publicKeyJwk) return "issuer-not-configured";
    return "open";
  }

  return Object.freeze({
    MARKETS,
    EMOTIONS,
    MISTAKE_LIST,
    DEFAULT_SETTINGS,
    MAX_RISK_PCT,
    MAX_IMPORT_TRADES,
    MAX_PROFILES,
    MAX_CUSTOM_TAGS,
    MAX_ATTACHMENTS_PER_TRADE,
    MAX_ATTACHMENT_BYTES,
    MAX_ATTACHMENT_TOTAL_BYTES,
    MAX_CHECKLIST_DAYS,
    MAX_CHECKLIST_ITEMS,
    CSV_HEADERS,
    normalizeSettings,
    normalizeTrade,
    normalizeTrades,
    tradeFingerprint,
    tradePnl,
    tradeRiskAmount,
    tradePlannedRisk,
    tradeCosts,
    COST_FIELDS,
    tradeRiskPct,
    tradeR,
    tradePlannedR,
    normalizeTag,
    normalizeTagList,
    normalizeEmotion,
    normalizeMistakes,
    normalizeAttachments,
    attachmentByteSize,
    parseCsv,
    csvCell,
    tradesToCsv,
    parseCsvTrades,
    CSV_PRESETS,
    normalizeImportDate,
    normalizeWorkspace,
    normalizeProfile,
    normalizeChecklists,
    dailyPnl,
    calendarMonth,
    rDistribution,
    periodReport,
    encryptBackupText,
    decryptBackupText,
    calculateRisk,
    chronological,
    compareChronological,
    weekStart,
    tradesThisWeek,
    isTiltTrade,
    tiltScore,
    computeStats,
    isValidDateString,
    localDateString,
    round,
    FEATURE_CATALOG,
    FEATURE_FLAGS,
    PRO_CONFIG,
    FREE_ENTITLEMENT,
    normalizeEntitlement,
    hasFeature,
    parseLicenseKey,
    licenseActivationState,
  });
});
