/* Complete in-app user guide by A.R.J.
   Styles live in style.css: the Content Security Policy forbids inline
   style elements, so this script must not inject its own stylesheet. */
(() => {
  const guideText = "# TradeForge User Guide\n\nTradeForge is a local trading journal and pre-trade risk calculator by A.R.J.\nIt records trades, calculates performance, and reviews discipline. It does not\nprovide financial advice and does not place trades.\n\n## Getting started\n\n1. Open Settings and set your account balance (USD) and risk limit per trade.\n   The risk limit is capped at 10% by design.\n2. Use the Risk Gate before entry to estimate a position size.\n3. Log the completed trade in the Journal with emotion and mistake tags.\n4. Review the Dashboard, Analytics, and Weekly Review regularly.\n5. Export a JSON backup from Settings and keep it somewhere safe.\n\n## Dashboard\n\n- Trades, win rate, total R, profit factor, and net profit and loss (USD).\n- The equity curve shows cumulative profit and loss in trade-date order, with\n  a text summary for screen readers.\n- The tiltmeter watches your latest 10 trades by date. A trade counts as a\n  rule break when it has a mistake tag or its planned risk exceeded the risk\n  limit recorded with that trade.\n\n## Journal: add, edit, duplicate, delete\n\n- Choose market (crypto, forex, stocks), symbol, and direction. Enter entry,\n  exit, and size; stop, target, contract size, fees, setup, emotion, mistakes,\n  date, and notes are optional but recommended.\n- Profit and loss is recomputed from validated values:\n  (exit - entry) x size x contract x direction x conversion rate - fees.\n  Fees are entered in USD. Short trades invert the price move.\n- For forex pairs whose quote currency is not USD (for example USD/JPY),\n  enter the quote currency and the USD value of one quote unit\n  (about 1 divided by the USD/JPY rate). This field is required for non-USD\n  quotes; an empty field is never treated as a rate of 1.\n- The live calculation shows profit and loss, planned risk, R multiple, and a\n  warning when planned risk exceeds your limit. R is profit and loss divided\n  by planned risk at the stop.\n- Each trade stores a balance and risk-limit snapshot, so historical risk\n  percentages do not change when you later edit Settings.\n- Edit, Duplicate, and Delete are available on every trade. Delete offers\n  Undo. Cancelling an edit with unsaved changes asks before discarding.\n- Filter by market, result, or symbol. Large journals render in pages of 100\n  trades; use \"Show more trades\" to load the next page.\n- A future-dated trade asks for confirmation before saving. Weekly Review\n  excludes future trades.\n\n## Risk Gate\n\n- Enter risk percentage, market, direction, entry, and stop. Target, contract\n  size, estimated costs, and forex conversion are optional inputs described\n  below.\n- Position size = (balance x risk % - estimated costs) divided by\n  (stop distance x contract size x conversion rate), rounded down to a\n  tradable step: whole shares for stocks, 0.01 lots for forex, and\n  0.00000001 units for crypto. Rounding down keeps planned risk within budget.\n- Estimated costs (fees, spread, expected slippage) reduce the risk budget.\n  Unexpected spread widening, slippage, funding, and price gaps can still make\n  the realized loss larger than planned.\n- Contract size defaults are 1 for crypto and stocks and 100,000 for forex.\n  Verify contract size and lot step against your broker specification; they\n  vary by broker and instrument.\n- A result above your Settings risk limit is flagged. The estimate is a\n  calculation aid, not a recommendation to trade.\n\n## Analytics\n\n- Current, best win, and worst loss streaks; maximum drawdown from the equity\n  peak; expectancy per trade; average win and loss; average R.\n- Performance tables by day of week, market, top symbols, and setup. Setup\n  names are matched case-insensitively.\n\n## Weekly Review\n\n- Covers Monday through today in your local timezone and excludes future\n  trades. It lists tilt events with reasons, emotion performance, and the most\n  frequent mistakes for the same window.\n- The share button downloads a PNG weekly summary card. Check the numbers\n  before sharing; the card contains your weekly performance.\n\n## Import and export\n\n- JSON backup export contains settings and trades. JSON import replaces the\n  journal (and settings, when present) after confirmation. Import only files\n  you trust; every trade is validated and profit and loss is recomputed.\n- CSV export is spreadsheet-safe: fields are quoted and text that could be\n  interpreted as a formula is neutralized, while negative numbers stay numeric.\n- CSV import appends after confirmation, skips invalid and duplicate rows,\n  and reports how many were skipped. Required columns: date, market, symbol,\n  direction, entry, exit, size. Optional columns match the export headers.\n  Semicolon-delimited files with comma decimal separators are also accepted.\n- Import files are limited to 5 MB and 20,000 trades.\n\n## Settings, navigation, and accessibility\n\n- Settings holds balance, risk limit, theme, local storage information, and\n  backup controls. Changing the theme previews it; Cancel or Back discards\n  unsaved settings, including the theme preview.\n- Use the tabs, the main menu (arrow keys work inside it), Back buttons, and\n  browser or Android back. Escape closes the menu, dialogs, and this guide.\n  Number keys 1-5 switch sections when you are not typing in a field.\n- Closing or reloading with an unsaved trade draft, edit, or settings change\n  asks for confirmation. Normal navigation does not ask, because drafts stay\n  in place.\n- The interface supports keyboard focus, 44px touch targets, light and dark\n  themes, and reduced-motion preferences.\n\n## Data safety\n\n- Data is stored locally in the current browser or app profile. Web, desktop,\n  and Android storage are separate unless you export and import.\n- If storage is full or blocked, TradeForge reports the failure and rolls the\n  change back instead of claiming a save that a reload would lose.\n- If stored data is unreadable, a backup copy is preserved under a separate\n  local key before anything is repaired, and you are told to import a backup.\n- Export backups regularly, especially before clearing site or app data,\n  switching devices, or reinstalling. There is no account or cloud copy.\n\n## Offline and platforms\n\n- After the first successful load in a secure context (HTTPS or localhost),\n  the web app shell, guide, and icons are cached for offline use. Updates are\n  offered with a reload prompt.\n- The desktop and Android packages bundle the same web app, guide, and icons.\n  Android release builds require the owner's stable signing keystore; debug\n  builds are for testing only and are not a stable upgrade channel.\n\n## Troubleshooting\n\n- Risk size is too small: check balance, risk percentage, stop distance,\n  estimated costs, contract size, and the forex conversion rate.\n- Non-USD forex is rejected: enter the USD value of one quote-currency unit.\n- Import fails: check the file type, required CSV columns, dates\n  (YYYY-MM-DD), symbols, file size, and that JSON backups came from TradeForge.\n- Totals look wrong: edit the trade and verify entry, exit, size, contract,\n  conversion rate, and fees. Imported profit-and-loss values are ignored and\n  recomputed.\n- A save failed: export a backup, free browser storage, and retry. The change\n  was rolled back, so re-enter it after fixing storage.\n- The guide or icons do not load offline: reconnect once so the current app\n  shell can finish caching, then reload.\n\n## License\n\nProprietary A.R.J License. All rights reserved. See `LICENSE`.\n\nA.R.J\n";
  const button = document.createElement("button");
  button.className = "arj-guide-button";
  button.type = "button";
  button.textContent = "Guide";
  button.setAttribute("aria-label", "Open complete user guide");
  let backdrop = null;
  let lastFocus = null;

  function focusable() {
    return backdrop ? [...backdrop.querySelectorAll("button")] : [];
  }
  function close() {
    if (!backdrop) return;
    backdrop.remove();
    backdrop = null;
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const items = focusable();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  function open() {
    if (backdrop) return;
    lastFocus = document.activeElement;
    backdrop = document.createElement("div");
    backdrop.className = "arj-guide-backdrop";
    const panel = document.createElement("section");
    panel.className = "arj-guide-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Complete user guide");
    const head = document.createElement("div");
    head.className = "arj-guide-head";
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "\u2190 Back";
    back.addEventListener("click", close);
    const title = document.createElement("strong");
    title.textContent = "Complete Guide";
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "Close \u2715";
    closeButton.addEventListener("click", close);
    head.append(back, title, closeButton);
    const body = document.createElement("div");
    body.className = "arj-guide-body";
    body.textContent = guideText;
    panel.append(head, body);
    backdrop.append(panel);
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
    document.body.append(backdrop);
    document.addEventListener("keydown", onKey, true);
    closeButton.focus();
  }
  button.addEventListener("click", open);
  document.body.append(button);
})();
