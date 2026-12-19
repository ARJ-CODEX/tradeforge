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

  function normalizeMistakes(raw) {
    const values = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? raw.split("|")
        : [];
    const canonical = new Map(MISTAKE_LIST.map((item) => [item.toLowerCase(), item]));
    return [...new Set(values.map((item) => canonical.get(cleanText(item, 40).toLowerCase())).filter(Boolean))];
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

    const rawId = cleanText(raw.id, 64);
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : makeId(options.idSeed || "");
    const emotionRaw = cleanText(raw.emotion, 20).toLowerCase();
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
      emotion: EMOTIONS[emotionRaw] ? emotionRaw : "neutral",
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
    const firstMeaningful = text.replace(/^ +/, "").charAt(0);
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
    "r", "emotion", "mistakes", "notes", "balanceSnapshot", "riskLimitSnapshot",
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
          trade.emotion, (trade.mistakes || []).join("|"), trade.notes,
          trade.balanceSnapshot ?? "", trade.riskLimitSnapshot ?? "",
        ].map(csvCell).join(",");
      });
    return [CSV_HEADERS.map(csvCell).join(","), ...rows].join("\r\n");
  }

  function parseCsvTrades(text, options = {}) {
    // European spreadsheet locales export semicolon-delimited CSV with comma
    // decimal separators. Detect that from the header line.
    const firstLine = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] || "";
    const semicolon = firstLine.includes(";") && !firstLine.includes(",");
    const rows = parseCsv(text, semicolon ? ";" : ",");
    if (rows.length < 2) throw new Error("CSV must contain a header and at least one trade.");
    const headers = rows[0].map((header) => cleanText(header, 40).toLowerCase());
    const required = ["date", "market", "symbol", "direction", "entry", "exit", "size"];
    for (const name of required) {
      if (!headers.includes(name)) throw new Error(`CSV is missing the ${name} column.`);
    }
    const rawTrades = rows.slice(1).map((cells) => {
      const raw = {};
      headers.forEach((header, index) => {
        if (header) raw[header] = cells[index] ?? "";
      });
      if (typeof raw.mistakes === "string") raw.mistakes = raw.mistakes.split("|").filter(Boolean);
      if (semicolon) {
        for (const key of ["entry", "stop", "target", "exit", "size", "contract", "conversionrate", "fees", "spreadcost", "slippagecost", "fundingcost", "spread", "slippage", "funding", "balancesnapshot", "risklimitsnapshot"]) {
          if (typeof raw[key] === "string" && /^-?\d+,\d+$/.test(raw[key].trim())) {
            raw[key] = raw[key].trim().replace(",", ".");
          }
        }
      }
      // Accept the exported camelCase names after header lower-casing.
      raw.quoteCurrency = raw.quotecurrency;
      raw.conversionRate = raw.conversionrate;
      raw.balanceSnapshot = raw.balancesnapshot;
      raw.riskLimitSnapshot = raw.risklimitsnapshot;
      raw.spreadCost = raw.spreadcost ?? raw.spread;
      raw.slippageCost = raw.slippagecost ?? raw.slippage;
      raw.fundingCost = raw.fundingcost ?? raw.funding;
      // A leading apostrophe is our spreadsheet-neutralization marker.
      for (const key of ["symbol", "setup", "notes"]) {
        if (typeof raw[key] === "string" && /^'[=+\-@\t\r\n|%]/.test(raw[key])) raw[key] = raw[key].slice(1);
      }
      return raw;
    });
    return normalizeTrades(rawTrades, options);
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


  /* ---- Pro / Support: entitlements, feature flags, license keys ----
     The free tier is complete and useful on its own: every feature that
     exists today is free and is never gated. Planned Pro features are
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
    Object.freeze({ id: "advanced-reports", name: "Monthly and yearly review reports", tier: "pro", released: false }),
    Object.freeze({ id: "multi-account", name: "Multiple account profiles with separate journals", tier: "pro", released: false }),
    Object.freeze({ id: "encrypted-backup", name: "Password-encrypted backup files", tier: "pro", released: false }),
    Object.freeze({ id: "broker-import-presets", name: "Broker CSV import presets", tier: "pro", released: false }),
    Object.freeze({ id: "custom-taxonomy", name: "Custom emotion and mistake tags", tier: "pro", released: false }),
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
    parseCsv,
    csvCell,
    tradesToCsv,
    parseCsvTrades,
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
