<p align="center">

![App icon](icon.svg)

  <img src="icon.png" width="140" alt="TradeForge icon" />
</p>

# TradeForge

TradeForge is a local trading journal and pre-trade risk calculator from A.R.J. It records trades, calculates performance, reviews discipline, and estimates position size within a defined risk limit.

- Repository: [github.com/ARJ-CODEX/tradeforge](https://github.com/ARJ-CODEX/tradeforge)

On first run, the Dashboard shows three starting steps as buttons: set balance and risk limit, calculate position size, then log a trade. Only Symbol, Entry, Exit, and Size are required to record a trade.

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

## Back button and exiting

Back inside TradeForge works immediately: it closes the open panel, sheet, or view and returns to the previous screen. Back on the main (root) screen does not exit silently; it asks **Stay** or **Exit** first. If unsaved changes or a running operation would be lost, the prompt says so clearly, and unsaved edits ask **Discard** or **Keep editing** instead of being lost silently.

## Features

- Up to 8 account profiles, each with its own journal, balance, risk limit, custom tags, and daily checklists; switching profiles never mixes data
- Dashboard with win rate, total R, profit factor, net profit and loss, an equity curve, and a daily checklist with a day note
- Analytics by market, setup, day of week, symbol, emotion, and mistake, with expectancy in USD and in R (with R sample size), break-even win rate, average win/loss, streaks, maximum drawdown, a calendar heatmap of daily profit/loss and trade count, and planned-vs-actual R distribution with average MAE/MFE
- Trade journal with filtering, editing, duplication, deletion with undo, paged rendering for large journals, custom emotion/mistake tags, MAE/MFE recording, and up to 3 chart screenshot attachments per trade stored locally (resized on-device, explicit size caps)
- Risk Gate for crypto, forex, and stocks
- Weekly Review using a Monday-to-today window, plus monthly/yearly review reports with print / save-as-PDF and a downloadable HTML report
- JSON backup of all profiles, password-encrypted backup files (AES-GCM with PBKDF2 key derivation, password never stored), and CSV import/export with generic statement/journal layout presets and semicolon-delimited comma-decimal support
- Complete user guide in the app and in [GUIDE.md](GUIDE.md)
- Pro & Support section: Free includes every current feature, including reports, profiles, encrypted backups, import layouts, custom tags, chart attachments, heatmap, MAE/MFE, and daily checklist; license-key activation state is shown honestly with no Pro checkout or price configured yet, and voluntary support goes through the coffee icon / official donate page (arj-donate.pages.dev)
- Dark and light themes
- Clear menu, Back and Close controls, keyboard navigation, and browser history support
- Smooth animated interface with reduced-motion support
- Offline-capable bundled web shell inside the native packages
- Distinct glossy black, shiny gold, and glossy red FORGE icon set with phone launcher framing

## Risk calculation

Risk Gate validates direction, entry, stop, target, account balance, and risk percentage. An optional maximum-loss cap in USD acts as a hard dollar ceiling: when it is smaller than the percentage budget it sets the position size, and the result explains which budget bound. The ratio card reads Risk : Reward as 1 : N (net reward is N times planned risk). Optional estimated fees, spread, slippage, and funding/other costs are entered item by item in USD and deducted from the risk budget before sizing. The result breaks the budget down into stop-distance risk, each cost item, and unused budget left by rounding down to the supported market increment, and shows net reward at target after estimated costs.

Journal trades record the same four cost items. Net profit and loss subtracts total recorded costs. Planned risk (stop-distance risk plus recorded costs) is compared with the risk limit, while R multiples keep the conventional stop-distance denominator, so a stop-out that also paid costs reads below -1R and cost drag stays visible. Expectancy is reported in USD and in R with its sample size; it describes the recorded sample only.

For any non-USD quote currency, in every market, an explicit USD conversion rate is required and never assumed to be 1. Costs that are not entered are excluded, and unexpected spread widening, slippage, funding changes, and price gaps can change the realized loss. TradeForge is a record-keeping and calculation tool, not financial advice, and it makes no profit claims.

## Pro and Support

The free plan includes every feature that exists in TradeForge today; nothing current is locked or time-limited. TradeForge Pro is planned, not on sale yet: no price has been set, and this build contains no Pro checkout. The tools that were previously listed as planned Pro — monthly/yearly review reports, multiple account profiles, password-encrypted backups, generic CSV import layouts, and custom emotion/mistake tags — are built in 1.3.6 and included free, together with chart attachments, the calendar heatmap, MAE/MFE, and the daily checklist. No paid features are planned right now.

Entitlements and feature flags live in `core.js` (`FEATURE_CATALOG`, `FEATURE_FLAGS`, `PRO_CONFIG`): every catalogued feature is free and released; a future paid feature would become usable only when its release flag is on and a validated, issuer-verified entitlement stored on the device grants it. License-key format validation (`TF-PRO-XXXX-XXXX-XXXX-XXXX`) runs locally and never stores or transmits the key; because no license issuer is configured yet, activation is honestly closed and a well-formed key grants nothing. To support A.R.J voluntarily, use the coffee icon in the app or the official donate page (https://arj-donate.pages.dev) — do not send money or crypto to any other address or page claiming to be TradeForge or A.R.J.

Pro would add record-keeping and reporting tools only. It does not provide trading signals, predictions, or financial advice, and it cannot improve or guarantee trading results.


## Data

Journal data for every account profile is stored locally in the current browser or application profile. A JSON backup contains all profiles; importing a full backup replaces all profiles after confirmation, while an older single-journal backup or a CSV changes only the active profile, and the confirmation states which. Chart images are stored locally with their trade and travel in JSON backups, not in CSV exports. Web, desktop, and Android storage are separate unless data is exported and imported. Export a backup before clearing site or application data.

Imported and stored trades are validated and normalized. Profit and loss is recomputed instead of trusted from imported data, overflow-scale values are rejected, and rounding is symmetric for gains and losses. CSV export neutralizes spreadsheet formula injection in text while keeping negative numbers numeric. If local storage is full or blocked, the change is rolled back and reported instead of being claimed as saved. Unreadable stored data is preserved as a local backup copy before repair and can be downloaded from Settings. Exit prices must be greater than zero; an empty or zero exit is rejected and never recorded as a total loss. Saving in one browser tab updates other open tabs instead of letting a stale tab overwrite newer data; a stale tab's save after another tab changed or cleared the data is refused and the latest saved data is shown, so deleted trades are not brought back. Blocked storage shows a warning instead of preventing the app from loading, and partial writes are rolled back in storage. The service worker caches the app shell for offline use even if a binary icon file is missing, and it only manages TradeForge's own caches within its scope.

## Run locally

Serve the repository directory with a static web server and open it in a browser. A secure context, such as HTTPS or localhost, is required for service worker offline support.

## Android

The Android workflow builds an APK and requires tests to pass first. Manual builds are for testing. Tagged release builds require a stable owner-controlled signing keystore configured through repository secrets. A debug-signed APK is not a stable upgrade channel.

## Desktop

The desktop shell is in `desktop/`. It uses context isolation, sandboxing, disabled Node integration, restricted navigation, and denied web permissions.

## Tests

Run the automated test suite with:

```bash
node --test tests/*.test.mjs
```

## Project structure

```text
tradeforge/
├── index.html
├── style.css
├── core.js
├── app.js
├── manifest.json
├── sw.js
├── icon-192.png
├── icon-512.png
├── icon-maskable-512.png
├── apple-touch-icon.png
├── favicon.ico
├── tests/
├── desktop/
├── mobile/
├── GUIDE.md
├── CHANGELOG.md
└── docs/
    ├── LESSONS_LEARNED.md
    └── RESEARCH.md
```

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

TradeForge is proprietary software. Owner: A.R.J. See [LICENSE](LICENSE). All rights reserved.

The application icon is transparent outside its brand frame, with glossy black only inside the frame.

**Topics:** `trading-journal`, `risk-management`, `crypto`, `forex`, `stocks`, `analytics`, `offline`, `android`, `linux`, `windows`
