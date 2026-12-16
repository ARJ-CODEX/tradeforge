# TradeForge User Guide

TradeForge is a local trading journal and pre-trade risk calculator by A.R.J.
It records trades, calculates performance, and reviews discipline. It does not
provide financial advice and does not place trades.

## Getting started

1. Open Settings and set your account balance (USD) and risk limit per trade.
   The risk limit is capped at 10% by design.
2. Use the Risk Gate before entry to estimate a position size.
3. Log the completed trade in the Journal with emotion and mistake tags.
4. Review the Dashboard, Analytics, and Weekly Review regularly.
5. Export a JSON backup from Settings and keep it somewhere safe.

## Dashboard

- Trades, win rate, total R, profit factor, and net profit and loss (USD).
- The equity curve shows cumulative profit and loss in trade-date order, with
  a text summary for screen readers.
- The tiltmeter watches your latest 10 trades by date. A trade counts as a
  rule break when it has a mistake tag or its planned risk exceeded the risk
  limit recorded with that trade.

## Journal: add, edit, duplicate, delete

- Choose market (crypto, forex, stocks), symbol, and direction. Enter entry,
  exit, and size; stop, target, contract size, fees, setup, emotion, mistakes,
  date, and notes are optional but recommended.
- Profit and loss is recomputed from validated values:
  (exit - entry) x size x contract x direction x conversion rate - fees.
  Fees are entered in USD. Short trades invert the price move.
- For forex pairs whose quote currency is not USD (for example USD/JPY),
  enter the quote currency and the USD value of one quote unit
  (about 1 divided by the USD/JPY rate). This field is required for non-USD
  quotes; an empty field is never treated as a rate of 1.
- The live calculation shows profit and loss, planned risk, R multiple, and a
  warning when planned risk exceeds your limit. R is profit and loss divided
  by planned risk at the stop.
- Each trade stores a balance and risk-limit snapshot, so historical risk
  percentages do not change when you later edit Settings.
- Edit, Duplicate, and Delete are available on every trade. Delete offers
  Undo. Cancelling an edit with unsaved changes asks before discarding.
- Filter by market, result, or symbol. Large journals render in pages of 100
  trades; use "Show more trades" to load the next page.
- A future-dated trade asks for confirmation before saving. Weekly Review
  excludes future trades.

## Risk Gate

- Enter risk percentage, market, direction, entry, and stop. Target, contract
  size, estimated costs, and forex conversion are optional inputs described
  below.
- Position size = (balance x risk % - estimated costs) divided by
  (stop distance x contract size x conversion rate), rounded down to a
  tradable step: whole shares for stocks, 0.01 lots for forex, and
  0.00000001 units for crypto. Rounding down keeps planned risk within budget.
- Estimated costs (fees, spread, expected slippage) reduce the risk budget.
  Unexpected spread widening, slippage, funding, and price gaps can still make
  the realized loss larger than planned.
- Contract size defaults are 1 for crypto and stocks and 100,000 for forex.
  Verify contract size and lot step against your broker specification; they
  vary by broker and instrument.
- A result above your Settings risk limit is flagged. The estimate is a
  calculation aid, not a recommendation to trade.

## Analytics

- Current, best win, and worst loss streaks; maximum drawdown from the equity
  peak; expectancy per trade; average win and loss; average R.
- Performance tables by day of week, market, top symbols, and setup. Setup
  names are matched case-insensitively.

## Weekly Review

- Covers Monday through today in your local timezone and excludes future
  trades. It lists tilt events with reasons, emotion performance, and the most
  frequent mistakes for the same window.
- The share button downloads a PNG weekly summary card. Check the numbers
  before sharing; the card contains your weekly performance.

## Import and export

- JSON backup export contains settings and trades. JSON import replaces the
  journal (and settings, when present) after confirmation. Import only files
  you trust; every trade is validated and profit and loss is recomputed.
- CSV export is spreadsheet-safe: fields are quoted and text that could be
  interpreted as a formula is neutralized, while negative numbers stay numeric.
- CSV import appends after confirmation, skips invalid and duplicate rows,
  and reports how many were skipped. Required columns: date, market, symbol,
  direction, entry, exit, size. Optional columns match the export headers.
  Semicolon-delimited files with comma decimal separators are also accepted.
- Import files are limited to 5 MB and 20,000 trades.

## Settings, navigation, and accessibility

- Settings holds balance, risk limit, theme, local storage information, and
  backup controls. Changing the theme previews it; Cancel or Back discards
  unsaved settings, including the theme preview.
- Use the tabs, the main menu (arrow keys work inside it), Back buttons, and
  browser or Android back. Escape closes the menu, dialogs, and this guide.
  Number keys 1-5 switch sections when you are not typing in a field.
- Closing or reloading with an unsaved trade draft, edit, or settings change
  asks for confirmation. Normal navigation does not ask, because drafts stay
  in place.
- The interface supports keyboard focus, 44px touch targets, light and dark
  themes, and reduced-motion preferences.

## Data safety

- Data is stored locally in the current browser or app profile. Web, desktop,
  and Android storage are separate unless you export and import.
- If storage is full or blocked, TradeForge reports the failure and rolls the
  change back instead of claiming a save that a reload would lose.
- If stored data is unreadable, a backup copy is preserved under a separate
  local key before anything is repaired, and you are told to import a backup.
- Export backups regularly, especially before clearing site or app data,
  switching devices, or reinstalling. There is no account or cloud copy.

## Offline and platforms

- After the first successful load in a secure context (HTTPS or localhost),
  the web app shell, guide, and icons are cached for offline use. Updates are
  offered with a reload prompt.
- The desktop and Android packages bundle the same web app, guide, and icons.
  Android release builds require the owner's stable signing keystore; debug
  builds are for testing only and are not a stable upgrade channel.

## Troubleshooting

- Risk size is too small: check balance, risk percentage, stop distance,
  estimated costs, contract size, and the forex conversion rate.
- Non-USD forex is rejected: enter the USD value of one quote-currency unit.
- Import fails: check the file type, required CSV columns, dates
  (YYYY-MM-DD), symbols, file size, and that JSON backups came from TradeForge.
- Totals look wrong: edit the trade and verify entry, exit, size, contract,
  conversion rate, and fees. Imported profit-and-loss values are ignored and
  recomputed.
- A save failed: export a backup, free browser storage, and retry. The change
  was rolled back, so re-enter it after fixing storage.
- The guide or icons do not load offline: reconnect once so the current app
  shell can finish caching, then reload.

## License

Proprietary A.R.J License. All rights reserved. See `LICENSE`.

A.R.J
