# TradeForge Research Notes

Research date: 2026-12-16. Sources were reviewed before the deep bug-hunt
changes recorded in `CHANGELOG.md`. TradeForge is a record-keeping and
calculation tool. It does not provide financial advice.

## Position sizing and currency conversion

- General formula used by current position-size calculators: money at risk
  divided by loss per unit if the stop fills. For forex, one standard lot is
  commonly 100,000 units, pip value is expressed in the quote currency, and a
  non-account quote currency must be converted into the account currency.
  Sizes are rounded down to a tradable step so rounding cannot increase risk.
  Sources: Tiltnote position-size calculator
  (https://tiltnote.com/en/tools/position-size-calculator/), TraderLark
  position-size guide (https://www.traderlark.com/blog/position-size-calculation),
  JournalPlus forex calculator
  (https://journalplus.co/tools/forex-position-size-calculator/).
- Decision: keep the explicit "USD per 1 quote unit" input, require it for
  non-USD forex in both the journal and the Risk Gate (an untouched default
  must not silently act as a rate of 1), deduct estimated costs from the risk
  budget, and round stocks to whole shares, forex to 0.01 lots, and crypto to
  0.00000001 units, always rounding down.
- Decision: reject non-finite or overflow-scale inputs. A journal entry whose
  profit and loss overflows to infinity corrupts every aggregate, so bounded
  inputs and finite-result checks are part of validation, not display logic.
- Limitation: contract size, minimum lot, and lot step vary by broker and
  instrument. The defaults are estimates; users must verify them against
  their broker specification. Spread widening, slippage, funding, and gaps
  are excluded unless covered by the estimated-cost allowance.

## CSV formula injection

- OWASP CSV Injection guidance: cells beginning with `=`, `+`, `-`, `@`, tab,
  carriage return, or line feed (plus full-width forms) can be interpreted as
  formulas by spreadsheet applications; quoting alone does not stop this.
  Neutralize with a leading single quote and strip that marker on re-import.
  Source: https://community.owasp.org/attacks/CSV_Injection
- Decision: keep neutralization for text, but do not neutralize plain numbers.
  A negative profit-and-loss value such as `-123.45` is data, not a formula;
  prefixing it breaks spreadsheet sums. RFC 4180 quoting still applies to
  fields containing commas, quotes, or line breaks
  (https://www.rfc-editor.org/rfc/rfc4180).
- Decision: accept semicolon-delimited CSV (common in European spreadsheet
  locales) with comma decimal separators in numeric fields, in addition to
  comma-delimited files.

## PWA manifest, icons, and offline shell

- Installable web apps need a manifest whose declared icon sizes and types
  match real files (192x192 and 512x512 PNG, plus a maskable 512x512 icon
  whose artwork stays inside the safe zone), and a service worker that
  precaches the complete app shell so the start URL works offline.
  Sources: MDN Progressive Web Apps documentation
  (https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps) and the
  Web App Manifest specification (https://www.w3.org/TR/appmanifest/).
- Decision: declare the real PNG files with correct types in the manifest and
  document head, precache every shell asset including `guide.js`, `icon.svg`,
  all PNG icons, and `favicon.ico`, and bump the cache version whenever the
  shell changes. The same file list must be copied into desktop and Android
  packages; a missing `guide.js` there is a broken guide, not a cosmetic gap.

## Accessibility and dialogs

- WCAG 2.2 requires visible focus, keyboard operation, and pointer targets of
  at least 24x24 CSS pixels (AA), with 44x44 as the practical touch target.
  Modal dialogs move focus in, keep Tab inside, close on Escape, and return
  focus to the opener (WAI ARIA Authoring Practices dialog pattern).
  Sources: https://www.w3.org/TR/WCAG22/ and
  https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- Decision: 44px minimum targets, focus-visible rings, focus-trapped settings
  and guide dialogs with Back/Close and focus return, arrow-key tab and menu
  navigation, reduced-motion support, and text summaries for canvas charts.
- Decision: warn about unsaved changes only when data could actually be lost
  (closing/reloading with a dirty form, discarding an edit or settings
  change), not on every navigation.

## Data safety

- Browser local storage is per-origin, quota-limited, and removed when site
  data is cleared; a failed write must never be reported as success.
  Sources: MDN Web Storage API
  (https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API).
- Decision: check every persist result and roll back in-memory state on
  failure, preserve a backup copy before repairing or discarding corrupt
  stored data, never deduplicate the stored journal on load (identical trades
  can be legitimate), and keep JSON backup export as the recovery path.
  Web, desktop, and Android storage remain separate unless exported/imported.

## Competitor feature comparison (summary)

Common paid trading-journal features include setup/emotion/mistake analytics,
R-multiple statistics, expectancy, drawdown, weekly review, CSV import/export,
and position-size calculators. TradeForge includes these locally at no cost.
Broker auto-import, cloud sync, and live market data are intentionally out of
scope for this local-first release; they would require accounts, credentials,
and network permissions that the current design avoids.

## R multiples, expectancy, and cost transparency (2026-12-16 re-check)

- 1R is the initial planned monetary risk, conventionally stop distance
  multiplied by position size (and contract/conversion where applicable);
  an R multiple is net result divided by 1R. Expectancy is the average net
  result per trade, equivalently win rate x average win - loss rate x
  average loss, and expectancy in R is the average net R multiple. Costs
  must be included in net results or expectancy is overstated, and small
  samples make expectancy an unreliable estimate of any future edge.
  Sources: https://nobilora.com/trading-expectancy-strategy-edge/ and
  https://enlightenedstocktrading.com/expectancy-in-trading/
- Decision: keep the R denominator as stop-distance risk so cost drag shows
  as stop-outs below -1R, but compare planned risk (stop risk plus recorded
  fees, spread, slippage, and funding) with the risk limit. Itemize the four
  cost components in the journal, the Risk Gate, CSV, and JSON instead of one
  opaque total, and report expectancy in USD and R with the R sample size
  and break-even win rate. No profit claims or advice language is used.
- Decision: require an explicit USD conversion rate for every non-USD quote
  currency in every market, not only forex; a hidden USD assumption for
  EUR-priced stocks or crypto pairs misprices risk exactly like the earlier
  untouched-default-1 bug.
