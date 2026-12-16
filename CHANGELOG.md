# Changelog

## Unreleased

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
