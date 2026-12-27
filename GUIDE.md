# TradeForge User Guide

TradeForge is a local trading journal and pre-trade risk calculator from A.R.J.
It records trades, calculates performance, and reviews discipline. It does not
provide financial advice and does not place trades.

Repository: https://github.com/ARJ-CODEX/tradeforge

<!-- download-status:start -->
## Download

**Current version:** 1.3.6 (2026-12-27)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/tradeforge/releases) (tag `v1.3.6`)

Version 1.3.6 is a native release from A.R.J for Android, Windows, and Linux. There is no Web/PWA release.

| Platform | Availability | Install |
| --- | --- | --- |
| Android | `TradeForge-1.3.6-android.apk`, signed with the A.R.J Android release key | Install the APK on Android. |
| Windows x64 | `TradeForge-1.3.6-windows-x64.zip`, unsigned | Unzip and run the executable inside. Windows SmartScreen may warn because no trusted Windows code-signing certificate is configured. |
| Linux x64 | `TradeForge-1.3.6-linux-x86_64.AppImage` or `TradeForge-1.3.6-linux-amd64.deb`, unsigned | Make the AppImage executable and run it, or install the deb package. |

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release and no payment is taken in the app. To support A.R.J voluntarily, use the coffee icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Getting started

On first run the Dashboard shows three starting steps as buttons. Statistics,
the equity curve, and the tiltmeter appear after your first recorded trade;
Analytics and Weekly Review likewise show a short empty state with a button
to the Journal until there is data to show.

1. Press "1 - Set balance & risk limit" (or open Settings) and set your
   account balance (USD) and risk limit per trade. The risk limit is capped
   at 10% by design.
2. Use the Risk Gate before entry to estimate a position size. The result
   updates automatically as you type; there is no calculate button.
3. Log the completed trade in the Journal. Only Symbol, Entry, Exit, and
   Size are required (marked *); emotion and mistake tags are optional.
4. Review the Dashboard, Analytics, and Weekly Review regularly.
5. Export a JSON backup from Settings and keep it somewhere safe.
6. Optional: create more account profiles in Settings (for example a swing
   account and a day-trading account). Each profile has its own journal,
   balance, risk limit, custom tags, and daily checklists. Switch with the
   Account profile selector under the tabs; switching never mixes or
   deletes another profile's data.

## Dashboard

- Trades, win rate, total R, profit factor, and net profit and loss (USD).
- The equity curve shows cumulative profit and loss in trade-date order, with
  a text summary for screen readers.
- The tiltmeter watches your latest 10 trades by date. A trade counts as a
  rule break when it has a mistake tag or its planned risk exceeded the risk
  limit recorded with that trade.
- The daily checklist and day note belong to the active profile and the
  selected date. Add your own pre-trade checks, tick them off, and save a
  note about the day. A day holds at most 20 items and a profile stores at
  most 730 checklist days; hitting a limit is reported, never silently
  deleted to make room.

## Journal: add, edit, duplicate, delete

- Choose market (crypto, forex, stocks), symbol, and direction. Only Symbol,
  Entry, Exit, and Size are required (marked *). Stop, setup, emotion,
  mistakes, date, and notes are optional but recommended. Target, contract
  size, itemized costs, and currency conversion are under the expandable
  "Optional: costs, contract, target & currency conversion" section; when you
  edit a trade that uses them, that section opens automatically so recorded
  values are never hidden.
- Costs are recorded item by item in USD: fees, spread cost, slippage cost,
  and funding/other. Each is optional and defaults to zero; enter only the
  costs you actually paid or can estimate. Costs you do not record are not
  included anywhere, so unrecorded costs make results look better than they
  were.
- Profit and loss is recomputed from validated values:
  (exit - entry) x size x contract x direction x conversion rate - total
  costs. Short trades invert the price move. Stored profit and loss is
  rounded to cents, half away from zero, so gains and losses round
  symmetrically.
- For any trade whose quote currency is not USD (for example USD/JPY, or a
  stock priced in EUR), enter the quote currency and the USD value of one
  quote unit (about 1 divided by the USD/JPY rate). This field is required
  for non-USD quotes in every market; an empty field is never treated as a
  rate of 1. Use the rate that applied to the trade; TradeForge does not
  fetch live exchange rates.
- Exit must be greater than zero. The live calculation shows no result
  until Exit is entered, and an empty or zero exit is rejected on save —
  it is never treated as a total loss. Enter the actual exit price.
- The live calculation shows net profit and loss, the itemized costs,
  planned risk, R multiple, and a warning when planned risk exceeds your
  limit. Planned risk is stop-distance risk plus recorded costs, and that
  total is compared with your risk limit. R is net profit and loss divided
  by stop-distance risk only (1R), so a stop-out that also paid costs reads
  below -1R; that gap is the visible cost drag. Trades without a stop have
  no R.
- Each trade stores a balance and risk-limit snapshot, so historical risk
  percentages do not change when you later edit Settings.
- Edit, Duplicate, and Delete are available on every trade. Delete offers
  Undo. Cancelling an edit with unsaved changes asks before discarding.
- Filter by market, result, or symbol. Large journals render in pages of 100
  trades; use "Show more trades" to load the next page.
- Custom emotion and mistake tags: add your own tags under the trade form.
  Tags belong to the active profile (at most 30 of each kind). Removing a
  tag from the list never rewrites trades that already use it.
- MAE/MFE (optional, under the expandable section): the largest unrealized
  loss/profit while the trade was open, in USD. Leave empty if you did not
  record them; empty is excluded from averages, never treated as zero.
- Chart screenshots: attach up to 3 PNG, JPEG, WebP, or GIF images per
  trade. Large images are resized on this device before saving (at most
  350 KB each and 700 KB total stored per trade). An image that cannot fit
  is rejected with a message instead of being silently dropped. Images are
  stored locally with the trade, shown as thumbnails in the journal (tap one to view it full-size in the app; Back or Escape closes the viewer first), and
  included in JSON backups. They are not included in CSV exports. Local
  storage is limited, so many large screenshots can fill it; export a
  backup and remove images if a save reports storage is full.
- A future-dated trade asks for confirmation before saving. Weekly Review
  excludes future trades.

## Risk Gate

- Enter risk percentage, market, direction, entry, and stop (required fields
  are marked *). The result updates automatically as you type. The balance
  and risk limit in use are shown at the top of the form; change them in
  Settings. Target and the itemized estimated costs stay visible; contract
  size and currency conversion are under the expandable "Optional: contract
  size & currency conversion" section.
- The optional "Max loss (USD, optional cap)" field is a hard dollar
  ceiling. When it is smaller than the percentage budget
  (balance x risk %), the cap sets the position size instead, and the
  result says so. Estimated costs come out of the capped budget too, so
  planned risk never exceeds the cap. Leave it empty for no dollar cap.
- Position size = (risk budget - estimated costs) divided by
  (stop distance x contract size x conversion rate), rounded down to a
  tradable step: whole shares for stocks, 0.01 lots for forex, and
  0.00000001 units for crypto. Rounding down keeps planned risk within
  budget, and the result shows the unused budget left over by rounding.
- Estimated costs are entered item by item in USD: fees, spread, expected
  slippage, and funding/other. They reduce the risk budget before sizing.
  The result breaks the budget down into stop-distance risk, each cost item,
  and unused budget, and shows net reward at target after estimated costs.
  If estimated costs consume the full gross reward, that is flagged.
  The ratio card reads "Risk : Reward" as 1 : N, meaning net reward at
  target is N times the planned risk.
  Anything you do not enter is excluded: unexpected spread widening,
  slippage beyond your estimate, funding changes, and price gaps can still
  make the realized loss larger than planned.
- For a non-USD quote currency in any market, the USD-per-quote-unit rate is
  required and is shown in the result. The estimate is only as accurate as
  the rate, contract size, and cost estimates you enter.
- Contract size defaults are 1 for crypto and stocks and 100,000 for forex.
  Verify contract size and lot step against your broker specification; they
  vary by broker and instrument.
- A result above your Settings risk limit is flagged. The estimate is a
  calculation aid, not a recommendation to trade.

## Analytics

- Current, best win, and worst loss streaks; maximum drawdown from the equity
  peak; expectancy per trade; average win and loss; average R.
- Expectancy is net profit and loss per trade after recorded costs
  (win rate x average win - loss rate x average loss). Expectancy in R is
  the average net R multiple over trades that have a stop; the sample size
  is shown because trades without a stop cannot contribute an R. The
  break-even win rate at the current average win/loss is also shown. These
  figures describe the recorded sample only; they do not predict future
  results and are not financial advice.
- Performance tables by day of week, market, top symbols, and setup. Setup
  names are matched case-insensitively.
- The calendar heatmap shows each day's net profit/loss and trade count for
  the selected month; use Prev/Next to browse. Color intensity is relative
  to the largest daily move in that month, and every cell also carries the
  exact numbers as text.
- Planned vs actual R: planned R is target distance divided by stop
  distance (before costs) for trades that record both; actual R is net of
  recorded costs. The distribution table buckets actual R, and average
  MAE/MFE are shown with their sample sizes.

## Weekly Review

- Covers Monday through today in your local timezone and excludes future
  trades. It lists tilt events with reasons, emotion performance, and the most
  frequent mistakes for the same window.
- The share button downloads a PNG weekly summary card. Check the numbers
  before sharing; the card contains your weekly performance.
- Monthly/yearly review report: choose the period and press Generate
  report. It covers the active profile only and includes summary metrics,
  daily totals, emotion and setup performance, frequent mistakes, and the
  R distribution. Print / save as PDF opens your device print dialog; if
  printing is unavailable in the app shell, download the HTML report and
  print it from a browser.

## Import and export

- JSON backup export contains every account profile (journals, settings,
  custom tags, checklists, and chart images). Importing a full backup
  replaces all profiles after a confirmation that states the counts.
  Importing an older single-journal backup replaces only the active
  profile; other profiles stay untouched. Import only files you trust;
  every trade is validated and profit and loss is recomputed.
- Encrypted backup: set a password of at least 8 characters in Settings
  (twice) and press Encrypted backup. The file is encrypted on this device
  with AES-GCM and a PBKDF2-derived key. The password is never stored or
  sent anywhere and cannot be recovered if forgotten. To import, enter the
  password in Settings first, then import the file; a wrong password or a
  changed file imports nothing and says so.
- CSV export is spreadsheet-safe: fields are quoted and text that could be
  interpreted as a formula is neutralized, while negative numbers stay numeric.
- CSV import appends to the active profile only, after confirmation, skips
  invalid and duplicate rows, and reports how many were skipped. Choose a
  generic layout in Settings (auto-detect, standard journal, statement
  layout with open/close time/type/volume/price, fills layout, or
  spreadsheet journal) and the market for files without a market column.
  Common column aliases are recognized (for example instrument/pair for
  symbol, volume/quantity for size, commission for fees, swap for funding).
  Dates may be YYYY-MM-DD, YYYY.MM.DD with a time, or day-first
  DD/MM/YYYY. Negative statement commissions and swaps are recorded as
  cost magnitudes. Semicolon-delimited files with comma decimal separators
  are also accepted. Optional columns match the export headers, including
  spreadCost, slippageCost, fundingCost, mae, and mfe.
- Import files are limited to 25 MB and 20,000 trades per profile. An
  import that would exceed a limit imports nothing and deletes nothing to
  make room.

## Settings, navigation, and accessibility

- Settings holds the active profile's balance, risk limit, theme, profile
  create/rename/delete controls, local storage information, and backup
  controls. Deleting a profile asks first and states exactly what will be
  removed; other profiles are not touched, and the last remaining profile
  cannot be deleted. Changing the theme previews it; Cancel or Back
  discards unsaved settings, including the theme preview.
- Use the tabs, the main menu (arrow keys work inside it; Tab closes it),
  Back buttons, and browser or Android back. Back from a directly opened
  section link returns to the Dashboard instead of leaving the app. Escape
  closes the menu, dialogs, and this guide. Number keys 1-6 switch sections
  when you are not typing in a field and no menu or guide is open.
- Closing or reloading with an unsaved trade draft, edit, or settings change
  asks for confirmation. Normal navigation does not ask, because drafts stay
  in place.
- The interface supports keyboard focus, 44px touch targets, light and dark
  themes, and reduced-motion preferences.

## Pro and Support

Open "Pro & Support" from the tabs or the main menu.

- **Free is complete.** Every feature that exists in TradeForge today —
  journal, dashboard, analytics, Risk Gate, Weekly Review, import/export,
  and offline use — is included in Free. Nothing you use now is locked,
  time-limited, or removed if you never pay.
- **Pro is planned, not on sale yet.** No price has been set and there is
  no checkout in this build. The tools previously listed as planned Pro —
  monthly/yearly review reports, multiple account profiles,
  password-encrypted backups, generic CSV import layouts, and custom
  emotion/mistake tags — are built and included free, together with chart
  attachments, the calendar heatmap, MAE/MFE, and the daily checklist. No
  paid features are planned right now.
- Pro would add record-keeping and reporting tools only. It does not
  provide trading signals, predictions, or financial advice, and it
  cannot improve or guarantee trading results. Paying for software does
  not change market risk.
- **License keys:** A.R.J has not issued TradeForge license keys yet, so
  activation is not open. The activation form checks a key's format
  (TF-PRO-XXXX-XXXX-XXXX-XXXX) on your device only; a well-formed key is
  not proof of purchase, grants nothing until activation opens, and is
  never stored or sent anywhere. When activation opens, a verified
  entitlement will be stored only on the device where you activate; it is
  not part of journal backups, so keep your key safe for reinstalls.
- **Support A.R.J voluntarily** through the coffee icon in the menu or
  footer — it opens the official donate page (arj-donate.pages.dev). Pro
  checkout is not configured yet, so Pro cannot be bought. Do not send
  money or crypto to any other address or page claiming to be TradeForge
  or A.R.J — it is not from this app.
- Support questions, bug reports, and feature requests go through the
  project page. Support covers using TradeForge; it is not financial
  advice.


## Data safety

- Data for all account profiles is stored locally in the current browser
  or app profile. Web, desktop, and Android storage are separate unless you
  export and import.
- If storage is full or blocked, TradeForge reports the failure and rolls the
  change back instead of claiming a save that a reload would lose. A partial
  write is rolled back in storage as well, and blocked storage shows a
  warning instead of preventing the app from loading.
- If stored data is unreadable, a backup copy is preserved under a separate
  local key before anything is repaired. Download it from the message shown
  or from Settings ("Download preserved unreadable-data copy"), then import
  a backup to restore. The preserved copy is the original data exactly as
  stored, so it may be repairable by hand.
- If TradeForge is open in two tabs of the same browser, saving in one tab
  updates the other tab to the latest saved data instead of letting a stale
  tab overwrite it. Unsaved form drafts in the other tab are kept. If a stale
  tab tries to save after another tab changed or cleared the data, that save
  is refused and the latest saved data is shown, so deleted trades are not
  brought back.
- Export backups regularly, especially before clearing site or app data,
  switching devices, or reinstalling. There is no account or cloud copy.

## Offline and platforms

- TradeForge is a native release for Android, Windows, and Linux; there is
  no Web/PWA release. The installed app works fully offline: your journal,
  Risk Gate, analytics, guide, and backups need no network connection.
- The Android, Windows, and Linux packages bundle the same app, guide, and
  icons. The Android APK is signed with the A.R.J Android release key; the
  Windows and Linux packages are unsigned and verified against `SHA256SUMS`.

## Troubleshooting

- Risk size is too small: check balance, risk percentage, the optional
  maximum-loss cap, stop distance, estimated costs, contract size, and the
  conversion rate.
- A trade will not save because of Exit: exit must be the actual exit price,
  greater than zero. An empty or zero exit is rejected, never recorded as a
  total loss.
- A non-USD quote is rejected: enter the USD value of one quote-currency
  unit. This applies to crypto and stocks as well as forex.
- Import fails: check the file type, required CSV columns, dates
  (YYYY-MM-DD), symbols, file size, and that JSON backups came from TradeForge.
- Totals look wrong: edit the trade and verify entry, exit, size, contract,
  conversion rate, and each cost item. Imported profit-and-loss values are
  ignored and recomputed. Remember that unrecorded costs are excluded.
- A save failed: export a backup, free browser storage, and retry. The change
  was rolled back, so re-enter it after fixing storage.
- The guide does not open: close and reopen the app; the guide is bundled
  inside the installed package and needs no network connection.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary A.R.J License. All rights reserved. See `LICENSE`.

A.R.J

## Back button and exiting

Back inside the app returns to the previous screen or closes the open dialog immediately. If a form has unsaved changes, or an operation is running, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work or a running operation would be lost.
