# Changelog

## [1.3.6] - 2026-12-27

- Back law for the chart lightbox: browser/Android Back and in-app Back now close the open chart viewer first (same-hash history entry), instead of navigating behind it, cancelling an edit, or asking to exit. Closing the viewer from its own controls consumes that history entry.
- In-app guide Markdown: the download table renders as a real table, [text](url) links render as links (official A.R.J pages and repository files only), HTML comment markers are no longer shown as text, and bare official URLs are linked without swallowing sentence punctuation.
- Deleted mid-edit: deleting the trade being edited warns when unsaved edit changes would be discarded (Undo restores the saved trade, not the unsaved edit); a trade deleted in another tab keeps the typed draft and its chart images as a new-trade draft; submitting an edit whose trade no longer exists never resurrects it or claims an update and resets the editor to an honest new-trade draft.
- Service worker cache updated.

## [1.3.5] - 2026-12-27

- Chart images open in an in-app lightbox (previous/next, arrow keys, Escape, backdrop close, focus return) from both the journal thumbnails and the attachment preview; the old data-URL new-window links were dead in the desktop/Android shells.
- Saving or cancelling an edit now resets the whole trade form, so the edited trade's quote currency and conversion rate (and symbol, market, contract, emotion, date) can no longer contaminate the next new trade. Repeat new-trade logging still keeps those fields.
- Service worker cache updated.

## [1.3.4] - 2026-12-27

- Yearly report: the Year field now actually selects the year (the pre-filled Month field no longer overwrites it).
- Equity chart: keyboard navigation starts from the last point that the slider value reports, Up/Down arrows work like Right/Left, and the inspected point is always drawn on the line even in large downsampled journals.
- Contrast: brand accent and negative stat text use the AA negative token in both themes, light-theme secondary text darkened, and the light-theme gold focus outline meets non-text contrast.
- Closing/reloading now warns for every unsaved draft field (direction, market, date, contract, custom-tag and checklist inputs, profile rename), matching the profile-switch guard.
- Windows package: the build script now produces the documented `TradeForge-<version>-windows-x64.zip` (it previously built a portable executable while the docs promised a zip); desktop Electron updated from end-of-life 33 to 45.
- Service worker cache updated.

## [1.3.3] - 2026-12-27

- CSV import appends trades without touching the unsaved trade draft or in-progress edit; replace-style imports state in their confirmation that the draft will be discarded.
- Profile switching now treats every draft field (costs, MAE/MFE, quote conversion, emotion, mistake chips, market, direction, contract, date, custom-tag and checklist inputs) as unsaved work, and discarding resets all of them so nothing leaks into another profile.
- Equity chart: plotted points keep their original spacing so the keyboard marker sits on the drawn line, a single point is centered, axis value/date labels are drawn, empty state clears stale navigation, and the canvas exposes slider semantics with the current point.
- Light-theme text colors (gold, negative red, gradient buttons, heatmap extremes, footer) now meet WCAG AA contrast.
- Downloaded HTML report contains exactly the same tables and summary rows as the on-screen/print report.
- Service worker cache updated.

## [1.3.2] - 2026-12-27

- Re-clicking Edit on the trade already being edited now asks before discarding unsaved changes.
- Switching, creating, or deleting a profile clears the whole trade draft after the discard confirmation, so nothing typed in one profile can be saved into another.
- Print/save-as-PDF no longer truncates long reports to one screen; the full report paginates.
- Equity chart keyboard navigation reaches every trade (not only plotted samples), announces points via a live region, supports PageUp/PageDown, and resets on profile change.
- Service worker cache updated.

## [1.3.1] - 2026-12-27

- Unsaved new-trade drafts now ask before Edit or profile deletion discards them.
- Equity chart is keyboard-inspectable with arrow keys and a spoken point summary.
- Print/save-as-PDF always regenerates the current report and only reports success when printing actually starts; changing month/year invalidates the old report.
- Desktop A.R.J apps and donate link icons now open in the browser like the GitHub icon.
- CSV import accepts tab-delimited files, rejects duplicate mapped columns, reports rows wider than the header instead of dropping extra cells, neutralizes BOM-prefixed formulas on export, and round-trips mistake tags containing a pipe character.
- Multi-tab sync warns when the trade being edited changed in another tab and asks before overwriting it.
- Service worker cache updated.

## [1.3.0] - 2026-12-27

- Chart screenshot attachments per trade, stored locally: up to 3 images, resized on-device with explicit size caps and honest rejection when an image cannot fit. Included in JSON backups, excluded from CSV.
- Multiple account profiles (up to 8) with separate journals, balances, risk limits, custom tags, and daily checklists. Existing data migrates into a Main account profile; profile switch/create/rename/delete never mixes or silently deletes another profile.
- Calendar heatmap of daily profit/loss and trade count, custom emotion/mistake tags, monthly/yearly review reports with print/save-as-PDF and downloadable HTML, generic CSV import layouts, password-encrypted backups (AES-GCM + PBKDF2), MAE/MFE with planned-vs-actual R distribution, and a daily checklist with day note. All included free.
- Service worker cache updated.

## [1.2.5] - 2026-12-27

- Removed the standalone author-credit text from the interface; the © A.R.J line under the A.R.J link icons remains. Service worker cache updated.

## [1.2.4] - 2026-12-26

- Added the A.R.J link icons (GitHub, A.R.J apps home, and coffee donate) in the menu/sidebar and fixed bottom footer where the layout allows, with the official donate page for voluntary support.

## [1.2.3] - 2026-12-24

- Removed remaining backdrop-filter blur for smooth 60 fps rendering on Linux and Android.

## [1.2.2] - 2026-12-19

- Backup restore preserves identical trades; import conversion-rate and snapshot handling corrected; large-value sizing loop guarded; edit/delete/import state, guide Back, canvas overflow, and packaged locale asset fixed.
- Guide corrected: offline/platforms section now describes the native Android/Windows/Linux release accurately (no Web/PWA release).

Official downloads: https://github.com/ARJ-CODEX/tradeforge/releases

## [1.2.1] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

## [1.2.0] - 2026-12-16


### Supplementary verification fixes (2026-12-16)

- Multi-tab delete-all resurrection fixed: a `storage` clear in another tab now syncs, and every commit compares stored bytes with what this tab last read or wrote. A stale tab's save after another tab changed or cleared the data is refused, the latest saved data is shown, and deleted trades are not brought back.
- Blocked/full storage honesty: storage access is guarded so blocked storage warns instead of crashing startup; partial writes roll both storage keys back; success messages (including theme changes) are shown only after a verified save; activation removal reports failure instead of claiming removal.
- Corrupt-record isolation: corrupt settings are preserved and reported instead of being silently overwritten with defaults; a repeat corruption gets its own timestamped preserved copy (the newest is downloadable); repair is persisted only after the original bytes are verifiably preserved; an oversized stored journal keeps its first supported records instead of being emptied.
- Guide, menu, history, shortcuts, and focus: the guide traps focus including its links, its Escape and number keys no longer drive the app behind it, Tab closes the main menu, number shortcuts are inactive while the menu or guide is open, Back from a directly opened section link returns to the Dashboard instead of leaving the app, the brand link navigates in-app instead of reloading, and focus moves to the new section when the focused control's section is hidden.
- Service worker (`tradeforge-v10`): the required shell installs even when binary icon files are missing from the deployment (icons cache opportunistically), only TradeForge's own caches are deleted, requests outside the worker's scope are untouched, only HTTP 200 responses are cached, and cache failures never break a successful response.
- Small text and touch targets: the smallest labels and badges were raised to readable sizes and every button, including small settings/backup buttons, has at least a 44px touch target.
- Android staging: required runtime assets (`core.js`, `guide.js`, `sw.js`, and the rest of the shell) are copied and verified, while binary icons are copied when present and skipped with a message when their upload is postponed; launcher-icon branding is skipped when `icon.png` is absent.

- Added a prominent Download section near the top of the README and guide with version 1.2.0, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.


- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.
### Second-opinion verification fixes (2026-12-16)

- Fixed the live calculation inventing a total-loss result before Exit was entered: no result is shown without Exit, and empty/zero/negative exits are rejected in the journal, imports, and stored-data repair instead of being saved as a fabricated -100% trade.
- Fixed the ratio card reading "Reward : Risk" next to a 1 : N value; it now reads "Risk : Reward" and the result text states that net reward is N times planned risk.
- Added an optional maximum-loss (USD) cap to the Risk Gate: when smaller than the percentage budget it sets the position size, estimated costs are deducted from the capped budget, and the result explains which budget bound. Invalid caps are rejected.
- Preserved unreadable-data copies are now downloadable from the warning message and from Settings instead of being stranded in local storage.
- Multi-tab safety: saving in one tab updates other open tabs to the latest saved data (unsaved drafts kept) instead of a stale tab silently overwriting newer trades.
- The in-app guide now renders as formatted headings, lists, and paragraphs (DOM text nodes only, no raw HTML) instead of raw Markdown text. The Guide button no longer covers the toast (toast sits above its corner), is hidden while Settings is open, respects safe areas, and focused controls scroll clear of it.
- Large-font (200%) and 320px layout fixes: header and tabs wrap instead of clipping, Pro feature rows and badges wrap, grids shrink to the frame, and the smallest labels were raised to readable sizes. Verified no horizontal overflow at 320px at normal and 200% font size.
- Android staging and the desktop bundle now also include `sw.js` and `GUIDE.md`; a regression test asserts the Android copy list itself names every runtime asset (`core.js`, `guide.js`, `icon.svg`, and the rest) so an APK cannot silently ship without them.
- Service worker cache bumped to `tradeforge-v8`.

### Motion and performance pass (2026-12-16)

- Audited every click, menu, panel, transition, loading, success, and error state for animation: narrowed blanket `transition: all` rules to transform/opacity/background/color, added entrance animation for calculation pills, risk results, success/error banners, license status, list items, and expandable sections, animated link/theme changes, and press feedback on all remaining controls.
- Menu, Settings modal, and in-app guide now animate out (fade/slide) instead of vanishing, with pointer-events disabled while closing, timers cleaned up on page hide, and instant close under reduced motion.
- Import shows an animated loading state (spinner, disabled button, `aria-busy`) that always clears, including on failure.
- Removed scroll-jank sources: `backdrop-filter` blur from every panel and the sticky tab bar (kept only on single short-lived overlays), and `background-attachment: fixed` gradient repainting.
- `renderAll()` now marks views dirty and renders only the visible view; hidden analytics/journal/canvas work no longer runs on every change, which was the main jank source with large journals. Hidden views render on entry as before.
- Reduced-motion preferences collapse all new animation/transition, disable smooth scrolling, make overlay closes instant, and stop the tiltmeter animation, while keeping loading/success/error state visible as text.
- Service worker cache bumped to `tradeforge-v7`.

### Pro & Support follow-up (2026-12-16)

- Added a clear English Pro & Support section (tab, main menu, `#pro`, number key 6) with Back navigation. Free is stated and kept complete: every existing feature remains free and ungated.
- Added entitlement and feature-flag architecture in `core.js`: one feature catalog, release flags, validated local entitlement state (malformed, unverified, unknown-feature, and expired records grant nothing), and `hasFeature` checks that require both release and entitlement for planned Pro features.
- Added license-key activation UI with local format/state validation (`TF-PRO-XXXX-XXXX-XXXX-XXXX`). No license issuer is configured, so activation is honestly closed: a well-formed key is reported as such, grants nothing, and is never stored or transmitted. No fake activation, price, or checkout.
- Sponsor and crypto payment entries are disabled placeholders only, with an explicit warning that no wallet address is published and crypto must not be sent to anyone claiming to be TradeForge or A.R.J.
- Copy states plainly that Pro adds record-keeping/reporting tools only, with no signals, predictions, financial advice, or profit claims.
- Documented Pro & Support in `GUIDE.md`, the in-app guide, and `README.md`; service worker cache bumped to `tradeforge-v6`.

### Usability and attribution pass (2026-12-16)

- First run now shows three tappable starting steps (set balance and risk limit, calculate position size, log a trade) instead of five blank stat cards, an empty equity panel, and a data-free tiltmeter gauge; those appear after the first recorded trade. The weekly share button is hidden until trades exist.
- Analytics and Weekly Review show a short empty state with a direct button to the Journal instead of blank tables, misleading "clean week" text, and empty panels.
- Journal form marks the only required fields (Symbol, Entry, Exit, Size) and groups optional costs, contract, target, and currency conversion under a clearly labeled expandable section that opens automatically when editing a trade that uses them. Risk Gate marks required fields, states that the result updates automatically, shows the balance and risk limit in use, and keeps itemized estimated costs visible while grouping contract and currency conversion.
- Attribution audit: A.R.J is the only person/creator name in the app and repository; visible GitHub addresses (github.com/ARJ-CODEX and github.com/ARJ-CODEX/tradeforge) were added to the footer, README, guide, share card, and package metadata. Functional third-party platform names remain only where technically necessary (for example dependency metadata in lockfiles), never as credit.
- Service worker cache bumped to `tradeforge-v5` for the changed shell.

### Risk transparency pass (2026-12-16)

- Added itemized optional USD cost inputs — fees, spread, slippage, and funding/other — to both the journal and the Risk Gate, replacing the single opaque cost total. Costs are stored per trade, included in JSON backups, and exported/imported as `spreadCost`, `slippageCost`, and `fundingCost` CSV columns (older files import with zero for missing costs).
- Fixed planned risk percentage ignoring recorded costs: the figure compared with the risk limit is now stop-distance risk plus costs. R multiples keep the conventional stop-distance denominator, so a stop-out that paid costs reads below -1R; the distinction is documented in the guide.
- Risk Gate results now break the budget down (stop-distance risk, each cost item, unused budget from rounding down), show gross and net reward at target, and flag when estimated costs consume the full gross reward. A floating-point guard steps size down if step rounding would push planned risk over budget.
- Fixed non-USD quote currencies being silently treated as USD for crypto and stocks: an explicit USD-per-quote-unit rate is now required in every market, in the journal and the Risk Gate.
- Fixed semicolon-CSV comma decimals not applying to camelCase alias columns (conversion rate, snapshots, and the new cost columns).
- Added expectancy in R with its sample size, total recorded costs, and break-even win rate to Analytics, with sample-only, no-prediction wording.
- Service worker cache bumped to `tradeforge-v4` for the changed shell.

### Deep bug-hunt pass (2026-12-16)

- Fixed manifest and document-head icons declaring PNG sizes/types for `icon.svg`; they now reference the real 192/512/maskable PNG files, the 180px Apple touch icon, and `favicon.ico`, with shortcut icons.
- Fixed the service worker precache missing `guide.js`, `icon.svg`, and `icon.png` (cache `tradeforge-v3`), and the desktop/Android packages missing `guide.js` and `icon.svg`, which broke the in-app guide outside the web build.
- Fixed the in-app guide being unstyled because its injected stylesheet violated the Content Security Policy; guide styles now live in `style.css`, the dialog traps focus, and the guide text is complete and synced with `GUIDE.md`.
- Fixed overflow-scale trade values producing Infinity profit and loss; inputs and calculated results are now bounded and rejected with a clear error.
- Fixed asymmetric rounding of losses versus gains (round half away from zero).
- Fixed CSV export turning negative profit and loss into text; plain numbers stay numeric while formula-shaped text is still neutralized. Added semicolon-delimited CSV import with comma decimal separators and a UTF-8 BOM on export.
- Fixed the Risk Gate accepting an untouched default conversion rate of 1 for non-USD forex; an explicit USD-per-quote-unit rate is now required in the Risk Gate and journal.
- Fixed silent data loss: stored identical trades are no longer deduplicated on load, corrupt stored data is preserved as a local backup before repair, and every save is checked with in-memory rollback when storage is full or blocked.
- Fixed Settings Back/Close/Cancel never asking about unsaved changes (the click event was passed as a force flag) and the theme preview not being reverted on discard.
- Fixed the tiltmeter gauge geometry (arc segments and needle direction), translucent sticky tabs over scrolling content, and a red live-calculation error appearing after a successful log.
- Added expectancy, average win/loss, and average R analytics; trade duplication; paged journal rendering (100 per page) with a visible count; equity-curve downsampling for large journals; local storage information in Settings; future-date confirmation; menu arrow-key navigation; unsaved-work warning on close/reload; and timer/animation cleanup on page hide.
- Research sources and decisions are recorded in `docs/RESEARCH.md`.

- Fixed stored cross-site scripting exposure in imported emotion and mistake values.
- Added strict validation and normalization for stored, JSON-imported, and CSV-imported trades.
- Recomputed profit and loss from validated trade fields.
- Added balance and risk-limit snapshots for historical discipline calculations.
- Corrected Weekly Review to use a Monday-to-today window.
- Improved CSV parsing, quoting, round-tripping, and spreadsheet formula neutralization.
- Strengthened Risk Gate direction validation, cost handling, market rounding, and non-USD forex conversion.
- Removed inaccurate exact-risk claims.
- Added clear menu, Back and Close controls, browser history support, keyboard navigation, and accessible modal behavior.
- Applied the glossy black, shiny gold, and glossy red FORGE identity with smooth animated interaction and reduced-motion support.
- Added a complete distinct icon set and tested phone launcher framing.
- Hardened offline, desktop, and Android build configuration.
- Replaced the license with the proprietary A.R.J License.
- Rewrote project documentation in serious, factual English with A.R.J as the only owner and credit name.
- Icons are transparent outside the brand frame, with glossy black only inside the frame.
