/* Complete in-app user guide from A.R.J.
   Styles live in style.css: the Content Security Policy forbids inline
   style elements, so this script must not inject its own stylesheet. */
(() => {
  const guideText = "# TradeForge User Guide\n\nTradeForge is a local trading journal and pre-trade risk calculator from A.R.J.\nIt records trades, calculates performance, and reviews discipline. It does not\nprovide financial advice and does not place trades.\n\nRepository: https://github.com/ARJ-CODEX/tradeforge\n\n<!-- download-status:start -->\n## Download\n\n**Current version:** 1.3.6 (2026-12-27)\n\n**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/tradeforge/releases) (tag `v1.3.6`)\n\nVersion 1.3.6 is a native release from A.R.J for Android, Windows, and Linux. There is no Web/PWA release.\n\n| Platform | Availability | Install |\n| --- | --- | --- |\n| Android | `TradeForge-1.3.6-android.apk`, signed with the A.R.J Android release key | Install the APK on Android. |\n| Windows x64 | `TradeForge-1.3.6-windows-x64.zip`, unsigned | Unzip and run the executable inside. Windows SmartScreen may warn because no trusted Windows code-signing certificate is configured. |\n| Linux x64 | `TradeForge-1.3.6-linux-x86_64.AppImage` or `TradeForge-1.3.6-linux-amd64.deb`, unsigned | Make the AppImage executable and run it, or install the deb package. |\n\n### Verify before installing\n\n- Download only from the official GitHub Releases page above.\n- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.\n- No Pro checkout is configured in this release and no payment is taken in the app. To support A.R.J voluntarily, use the coffee icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.\n- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.\n<!-- download-status:end -->\n\n## Getting started\n\nOn first run the Dashboard shows three starting steps as buttons. Statistics,\nthe equity curve, and the tiltmeter appear after your first recorded trade;\nAnalytics and Weekly Review likewise show a short empty state with a button\nto the Journal until there is data to show.\n\n1. Press \"1 - Set balance & risk limit\" (or open Settings) and set your\n   account balance (USD) and risk limit per trade. The risk limit is capped\n   at 10% by design.\n2. Use the Risk Gate before entry to estimate a position size. The result\n   updates automatically as you type; there is no calculate button.\n3. Log the completed trade in the Journal. Only Symbol, Entry, Exit, and\n   Size are required (marked *); emotion and mistake tags are optional.\n4. Review the Dashboard, Analytics, and Weekly Review regularly.\n5. Export a JSON backup from Settings and keep it somewhere safe.\n6. Optional: create more account profiles in Settings (for example a swing\n   account and a day-trading account). Each profile has its own journal,\n   balance, risk limit, custom tags, and daily checklists. Switch with the\n   Account profile selector under the tabs; switching never mixes or\n   deletes another profile's data.\n\n## Dashboard\n\n- Trades, win rate, total R, profit factor, and net profit and loss (USD).\n- The equity curve shows cumulative profit and loss in trade-date order, with\n  a text summary for screen readers.\n- The tiltmeter watches your latest 10 trades by date. A trade counts as a\n  rule break when it has a mistake tag or its planned risk exceeded the risk\n  limit recorded with that trade.\n- The daily checklist and day note belong to the active profile and the\n  selected date. Add your own pre-trade checks, tick them off, and save a\n  note about the day. A day holds at most 20 items and a profile stores at\n  most 730 checklist days; hitting a limit is reported, never silently\n  deleted to make room.\n\n## Journal: add, edit, duplicate, delete\n\n- Choose market (crypto, forex, stocks), symbol, and direction. Only Symbol,\n  Entry, Exit, and Size are required (marked *). Stop, setup, emotion,\n  mistakes, date, and notes are optional but recommended. Target, contract\n  size, itemized costs, and currency conversion are under the expandable\n  \"Optional: costs, contract, target & currency conversion\" section; when you\n  edit a trade that uses them, that section opens automatically so recorded\n  values are never hidden.\n- Costs are recorded item by item in USD: fees, spread cost, slippage cost,\n  and funding/other. Each is optional and defaults to zero; enter only the\n  costs you actually paid or can estimate. Costs you do not record are not\n  included anywhere, so unrecorded costs make results look better than they\n  were.\n- Profit and loss is recomputed from validated values:\n  (exit - entry) x size x contract x direction x conversion rate - total\n  costs. Short trades invert the price move. Stored profit and loss is\n  rounded to cents, half away from zero, so gains and losses round\n  symmetrically.\n- For any trade whose quote currency is not USD (for example USD/JPY, or a\n  stock priced in EUR), enter the quote currency and the USD value of one\n  quote unit (about 1 divided by the USD/JPY rate). This field is required\n  for non-USD quotes in every market; an empty field is never treated as a\n  rate of 1. Use the rate that applied to the trade; TradeForge does not\n  fetch live exchange rates.\n- Exit must be greater than zero. The live calculation shows no result\n  until Exit is entered, and an empty or zero exit is rejected on save —\n  it is never treated as a total loss. Enter the actual exit price.\n- The live calculation shows net profit and loss, the itemized costs,\n  planned risk, R multiple, and a warning when planned risk exceeds your\n  limit. Planned risk is stop-distance risk plus recorded costs, and that\n  total is compared with your risk limit. R is net profit and loss divided\n  by stop-distance risk only (1R), so a stop-out that also paid costs reads\n  below -1R; that gap is the visible cost drag. Trades without a stop have\n  no R.\n- Each trade stores a balance and risk-limit snapshot, so historical risk\n  percentages do not change when you later edit Settings.\n- Edit, Duplicate, and Delete are available on every trade. Delete offers\n  Undo. Cancelling an edit with unsaved changes asks before discarding.\n- Filter by market, result, or symbol. Large journals render in pages of 100\n  trades; use \"Show more trades\" to load the next page.\n- Custom emotion and mistake tags: add your own tags under the trade form.\n  Tags belong to the active profile (at most 30 of each kind). Removing a\n  tag from the list never rewrites trades that already use it.\n- MAE/MFE (optional, under the expandable section): the largest unrealized\n  loss/profit while the trade was open, in USD. Leave empty if you did not\n  record them; empty is excluded from averages, never treated as zero.\n- Chart screenshots: attach up to 3 PNG, JPEG, WebP, or GIF images per\n  trade. Large images are resized on this device before saving (at most\n  350 KB each and 700 KB total stored per trade). An image that cannot fit\n  is rejected with a message instead of being silently dropped. Images are\n  stored locally with the trade, shown as thumbnails in the journal (tap one to view it full-size in the app; Back or Escape closes the viewer first), and\n  included in JSON backups. They are not included in CSV exports. Local\n  storage is limited, so many large screenshots can fill it; export a\n  backup and remove images if a save reports storage is full.\n- A future-dated trade asks for confirmation before saving. Weekly Review\n  excludes future trades.\n\n## Risk Gate\n\n- Enter risk percentage, market, direction, entry, and stop (required fields\n  are marked *). The result updates automatically as you type. The balance\n  and risk limit in use are shown at the top of the form; change them in\n  Settings. Target and the itemized estimated costs stay visible; contract\n  size and currency conversion are under the expandable \"Optional: contract\n  size & currency conversion\" section.\n- The optional \"Max loss (USD, optional cap)\" field is a hard dollar\n  ceiling. When it is smaller than the percentage budget\n  (balance x risk %), the cap sets the position size instead, and the\n  result says so. Estimated costs come out of the capped budget too, so\n  planned risk never exceeds the cap. Leave it empty for no dollar cap.\n- Position size = (risk budget - estimated costs) divided by\n  (stop distance x contract size x conversion rate), rounded down to a\n  tradable step: whole shares for stocks, 0.01 lots for forex, and\n  0.00000001 units for crypto. Rounding down keeps planned risk within\n  budget, and the result shows the unused budget left over by rounding.\n- Estimated costs are entered item by item in USD: fees, spread, expected\n  slippage, and funding/other. They reduce the risk budget before sizing.\n  The result breaks the budget down into stop-distance risk, each cost item,\n  and unused budget, and shows net reward at target after estimated costs.\n  If estimated costs consume the full gross reward, that is flagged.\n  The ratio card reads \"Risk : Reward\" as 1 : N, meaning net reward at\n  target is N times the planned risk.\n  Anything you do not enter is excluded: unexpected spread widening,\n  slippage beyond your estimate, funding changes, and price gaps can still\n  make the realized loss larger than planned.\n- For a non-USD quote currency in any market, the USD-per-quote-unit rate is\n  required and is shown in the result. The estimate is only as accurate as\n  the rate, contract size, and cost estimates you enter.\n- Contract size defaults are 1 for crypto and stocks and 100,000 for forex.\n  Verify contract size and lot step against your broker specification; they\n  vary by broker and instrument.\n- A result above your Settings risk limit is flagged. The estimate is a\n  calculation aid, not a recommendation to trade.\n\n## Analytics\n\n- Current, best win, and worst loss streaks; maximum drawdown from the equity\n  peak; expectancy per trade; average win and loss; average R.\n- Expectancy is net profit and loss per trade after recorded costs\n  (win rate x average win - loss rate x average loss). Expectancy in R is\n  the average net R multiple over trades that have a stop; the sample size\n  is shown because trades without a stop cannot contribute an R. The\n  break-even win rate at the current average win/loss is also shown. These\n  figures describe the recorded sample only; they do not predict future\n  results and are not financial advice.\n- Performance tables by day of week, market, top symbols, and setup. Setup\n  names are matched case-insensitively.\n- The calendar heatmap shows each day's net profit/loss and trade count for\n  the selected month; use Prev/Next to browse. Color intensity is relative\n  to the largest daily move in that month, and every cell also carries the\n  exact numbers as text.\n- Planned vs actual R: planned R is target distance divided by stop\n  distance (before costs) for trades that record both; actual R is net of\n  recorded costs. The distribution table buckets actual R, and average\n  MAE/MFE are shown with their sample sizes.\n\n## Weekly Review\n\n- Covers Monday through today in your local timezone and excludes future\n  trades. It lists tilt events with reasons, emotion performance, and the most\n  frequent mistakes for the same window.\n- The share button downloads a PNG weekly summary card. Check the numbers\n  before sharing; the card contains your weekly performance.\n- Monthly/yearly review report: choose the period and press Generate\n  report. It covers the active profile only and includes summary metrics,\n  daily totals, emotion and setup performance, frequent mistakes, and the\n  R distribution. Print / save as PDF opens your device print dialog; if\n  printing is unavailable in the app shell, download the HTML report and\n  print it from a browser.\n\n## Import and export\n\n- JSON backup export contains every account profile (journals, settings,\n  custom tags, checklists, and chart images). Importing a full backup\n  replaces all profiles after a confirmation that states the counts.\n  Importing an older single-journal backup replaces only the active\n  profile; other profiles stay untouched. Import only files you trust;\n  every trade is validated and profit and loss is recomputed.\n- Encrypted backup: set a password of at least 8 characters in Settings\n  (twice) and press Encrypted backup. The file is encrypted on this device\n  with AES-GCM and a PBKDF2-derived key. The password is never stored or\n  sent anywhere and cannot be recovered if forgotten. To import, enter the\n  password in Settings first, then import the file; a wrong password or a\n  changed file imports nothing and says so.\n- CSV export is spreadsheet-safe: fields are quoted and text that could be\n  interpreted as a formula is neutralized, while negative numbers stay numeric.\n- CSV import appends to the active profile only, after confirmation, skips\n  invalid and duplicate rows, and reports how many were skipped. Choose a\n  generic layout in Settings (auto-detect, standard journal, statement\n  layout with open/close time/type/volume/price, fills layout, or\n  spreadsheet journal) and the market for files without a market column.\n  Common column aliases are recognized (for example instrument/pair for\n  symbol, volume/quantity for size, commission for fees, swap for funding).\n  Dates may be YYYY-MM-DD, YYYY.MM.DD with a time, or day-first\n  DD/MM/YYYY. Negative statement commissions and swaps are recorded as\n  cost magnitudes. Semicolon-delimited files with comma decimal separators\n  are also accepted. Optional columns match the export headers, including\n  spreadCost, slippageCost, fundingCost, mae, and mfe.\n- Import files are limited to 25 MB and 20,000 trades per profile. An\n  import that would exceed a limit imports nothing and deletes nothing to\n  make room.\n\n## Settings, navigation, and accessibility\n\n- Settings holds the active profile's balance, risk limit, theme, profile\n  create/rename/delete controls, local storage information, and backup\n  controls. Deleting a profile asks first and states exactly what will be\n  removed; other profiles are not touched, and the last remaining profile\n  cannot be deleted. Changing the theme previews it; Cancel or Back\n  discards unsaved settings, including the theme preview.\n- Use the tabs, the main menu (arrow keys work inside it; Tab closes it),\n  Back buttons, and browser or Android back. Back from a directly opened\n  section link returns to the Dashboard instead of leaving the app. Escape\n  closes the menu, dialogs, and this guide. Number keys 1-6 switch sections\n  when you are not typing in a field and no menu or guide is open.\n- Closing or reloading with an unsaved trade draft, edit, or settings change\n  asks for confirmation. Normal navigation does not ask, because drafts stay\n  in place.\n- The interface supports keyboard focus, 44px touch targets, light and dark\n  themes, and reduced-motion preferences.\n\n## Pro and Support\n\nOpen \"Pro & Support\" from the tabs or the main menu.\n\n- **Free is complete.** Every feature that exists in TradeForge today —\n  journal, dashboard, analytics, Risk Gate, Weekly Review, import/export,\n  and offline use — is included in Free. Nothing you use now is locked,\n  time-limited, or removed if you never pay.\n- **Pro is planned, not on sale yet.** No price has been set and there is\n  no checkout in this build. The tools previously listed as planned Pro —\n  monthly/yearly review reports, multiple account profiles,\n  password-encrypted backups, generic CSV import layouts, and custom\n  emotion/mistake tags — are built and included free, together with chart\n  attachments, the calendar heatmap, MAE/MFE, and the daily checklist. No\n  paid features are planned right now.\n- Pro would add record-keeping and reporting tools only. It does not\n  provide trading signals, predictions, or financial advice, and it\n  cannot improve or guarantee trading results. Paying for software does\n  not change market risk.\n- **License keys:** A.R.J has not issued TradeForge license keys yet, so\n  activation is not open. The activation form checks a key's format\n  (TF-PRO-XXXX-XXXX-XXXX-XXXX) on your device only; a well-formed key is\n  not proof of purchase, grants nothing until activation opens, and is\n  never stored or sent anywhere. When activation opens, a verified\n  entitlement will be stored only on the device where you activate; it is\n  not part of journal backups, so keep your key safe for reinstalls.\n- **Support A.R.J voluntarily** through the coffee icon in the menu or\n  footer — it opens the official donate page (arj-donate.pages.dev). Pro\n  checkout is not configured yet, so Pro cannot be bought. Do not send\n  money or crypto to any other address or page claiming to be TradeForge\n  or A.R.J — it is not from this app.\n- Support questions, bug reports, and feature requests go through the\n  project page. Support covers using TradeForge; it is not financial\n  advice.\n\n\n## Data safety\n\n- Data for all account profiles is stored locally in the current browser\n  or app profile. Web, desktop, and Android storage are separate unless you\n  export and import.\n- If storage is full or blocked, TradeForge reports the failure and rolls the\n  change back instead of claiming a save that a reload would lose. A partial\n  write is rolled back in storage as well, and blocked storage shows a\n  warning instead of preventing the app from loading.\n- If stored data is unreadable, a backup copy is preserved under a separate\n  local key before anything is repaired. Download it from the message shown\n  or from Settings (\"Download preserved unreadable-data copy\"), then import\n  a backup to restore. The preserved copy is the original data exactly as\n  stored, so it may be repairable by hand.\n- If TradeForge is open in two tabs of the same browser, saving in one tab\n  updates the other tab to the latest saved data instead of letting a stale\n  tab overwrite it. Unsaved form drafts in the other tab are kept. If a stale\n  tab tries to save after another tab changed or cleared the data, that save\n  is refused and the latest saved data is shown, so deleted trades are not\n  brought back.\n- Export backups regularly, especially before clearing site or app data,\n  switching devices, or reinstalling. There is no account or cloud copy.\n\n## Offline and platforms\n\n- TradeForge is a native release for Android, Windows, and Linux; there is\n  no Web/PWA release. The installed app works fully offline: your journal,\n  Risk Gate, analytics, guide, and backups need no network connection.\n- The Android, Windows, and Linux packages bundle the same app, guide, and\n  icons. The Android APK is signed with the A.R.J Android release key; the\n  Windows and Linux packages are unsigned and verified against `SHA256SUMS`.\n\n## Troubleshooting\n\n- Risk size is too small: check balance, risk percentage, the optional\n  maximum-loss cap, stop distance, estimated costs, contract size, and the\n  conversion rate.\n- A trade will not save because of Exit: exit must be the actual exit price,\n  greater than zero. An empty or zero exit is rejected, never recorded as a\n  total loss.\n- A non-USD quote is rejected: enter the USD value of one quote-currency\n  unit. This applies to crypto and stocks as well as forex.\n- Import fails: check the file type, required CSV columns, dates\n  (YYYY-MM-DD), symbols, file size, and that JSON backups came from TradeForge.\n- Totals look wrong: edit the trade and verify entry, exit, size, contract,\n  conversion rate, and each cost item. Imported profit-and-loss values are\n  ignored and recomputed. Remember that unrecorded costs are excluded.\n- A save failed: export a backup, free browser storage, and retry. The change\n  was rolled back, so re-enter it after fixing storage.\n- The guide does not open: close and reopen the app; the guide is bundled\n  inside the installed package and needs no network connection.\n\n## Bug reports and contributor credit\n\nA person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.\n\nCredit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.\n\nContributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.\n\n## License\n\nProprietary A.R.J License. All rights reserved. See `LICENSE`.\n\nA.R.J\n\n## Back button and exiting\n\nBack inside the app returns to the previous screen or closes the open dialog immediately. If a form has unsaved changes, or an operation is running, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work or a running operation would be lost.\n";
  const button = document.createElement("button");
  button.className = "arj-guide-button";
  button.type = "button";
  button.textContent = "Guide";
  button.setAttribute("aria-label", "Open complete user guide");
  let backdrop = null;
  let lastFocus = null;

  function focusable() {
    // Links in the guide body are part of the trap; trapping only the
    // header buttons made every guide link unreachable by keyboard.
    return backdrop ? [...backdrop.querySelectorAll("button, a[href]")] : [];
  }
  let closeTimer = 0;
  function close() {
    if (!backdrop || backdrop.classList.contains("closing")) return;
    const closing = backdrop;
    backdrop = null;
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    // Fade/slide out instead of vanishing; instant under reduced motion.
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      closing.remove();
      return;
    }
    closing.classList.add("closing");
    closeTimer = setTimeout(() => closing.remove(), 170);
  }
  function onKey(event) {
    // The guide is modal: its keys must not also drive the app behind it
    // (Escape cancelling an edit, number keys switching sections).
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const items = focusable();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  /* Render the guide Markdown as real headings, lists, tables, and
     paragraphs. Only DOM text nodes are created (never raw HTML strings),
     so guide text can never inject markup; links are limited to the
     official A.R.J pages and repository files. Raw Markdown (table pipes,
     [text](url) links, HTML comments) must never reach the reader. */
  function appendInline(parent, text) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https:\/\/(?:github\.com\/ARJ-CODEX|arj-donate\.pages\.dev|arj-apps\.pages\.dev)[^\s)]*)/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > last) parent.append(document.createTextNode(text.slice(last, match.index)));
      const token = match[0];
      if (token.startsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.append(strong);
      } else if (token.startsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.append(code);
      } else {
        let label = token;
        let url = token;
        const mdLink = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        if (mdLink) { label = mdLink[1]; url = mdLink[2]; }
        // Bare URLs swallow sentence punctuation; give it back as text.
        const trailing = mdLink ? "" : (url.match(/[.,;:]+$/) || [""])[0];
        if (trailing) { url = url.slice(0, -trailing.length); label = url; }
        if (/^[A-Za-z0-9_.-]+\.md$/.test(url)) {
          url = `https://github.com/ARJ-CODEX/tradeforge/blob/main/${url}`;
        }
        const allowed = /^https:\/\/(github\.com\/ARJ-CODEX|arj-donate\.pages\.dev|arj-apps\.pages\.dev)(\/|$)/.test(url);
        if (!allowed) {
          parent.append(document.createTextNode(label + trailing));
        } else {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = label;
          parent.append(link);
          if (trailing) parent.append(document.createTextNode(trailing));
        }
      }
      last = match.index + token.length;
    }
    if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
  }
  function renderGuide(body) {
    const lines = guideText.split("\n");
    let paragraph = [];
    let list = null;
    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = document.createElement("p");
      appendInline(p, paragraph.join(" "));
      body.append(p);
      paragraph = [];
    };
    const flushList = () => { list = null; };
    let tableRows = [];
    const flushTable = () => {
      if (!tableRows.length) return;
      const rows = tableRows;
      tableRows = [];
      const wrap = document.createElement("div");
      wrap.className = "arj-guide-table-wrap";
      const table = document.createElement("table");
      rows.forEach((cells, rowIndex) => {
        const tr = document.createElement("tr");
        for (const cell of cells) {
          const el = document.createElement(rowIndex === 0 ? "th" : "td");
          appendInline(el, cell);
          tr.append(el);
        }
        table.append(tr);
      });
      wrap.append(table);
      body.append(wrap);
    };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      const heading = line.match(/^(#{1,3})\s+(.*)$/);
      const bullet = line.match(/^-\s+(.*)$/);
      const numbered = line.match(/^\d+\.\s+(.*)$/);
      if (!line) { flushParagraph(); flushList(); flushTable(); continue; }
      // HTML comments (download-status markers) are build metadata, not text.
      if (/^<!--.*-->$/.test(line)) { flushParagraph(); flushList(); flushTable(); continue; }
      if (/^\|.*\|$/.test(line)) {
        flushParagraph(); flushList();
        // The | --- | separator row only marks the header; never render it.
        if (!/^[|\s:-]+$/.test(line)) {
          tableRows.push(line.slice(1, -1).split("|").map((cell) => cell.trim()));
        }
        continue;
      }
      flushTable();
      if (/^-{3,}$/.test(line)) { flushParagraph(); flushList(); body.append(document.createElement("hr")); continue; }
      if (heading) {
        flushParagraph(); flushList();
        const el = document.createElement(`h${heading[1].length + 1}`);
        appendInline(el, heading[2]);
        body.append(el);
        continue;
      }
      if (bullet || numbered) {
        flushParagraph();
        const tag = bullet ? "ul" : "ol";
        if (!list || list.tagName.toLowerCase() !== tag) {
          list = document.createElement(tag);
          body.append(list);
        }
        const item = document.createElement("li");
        appendInline(item, (bullet || numbered)[1]);
        list.append(item);
        continue;
      }
      if (list && /^\s{2,}/.test(rawLine)) {
        // Wrapped continuation of the previous list item.
        const item = list.lastElementChild;
        if (item) { item.append(document.createTextNode(" ")); appendInline(item, line); continue; }
      }
      flushList();
      paragraph.push(line);
    }
    flushParagraph();
    flushTable();
  }
  function open() {
    if (backdrop) return;
    clearTimeout(closeTimer);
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
    renderGuide(body);
    panel.append(head, body);
    backdrop.append(panel);
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
    document.body.append(backdrop);
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey, true);
    closeButton.focus();
  }
  button.addEventListener("click", open);
  document.body.append(button);
})();
