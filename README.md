<p align="center">

![App icon](icon.svg)

  <img src="icon.png" width="140" alt="TradeForge icon" />
</p>

# TradeForge

TradeForge is a local trading journal and pre-trade risk calculator by A.R.J. It records trades, calculates performance, reviews discipline, and estimates position size within a defined risk limit.

## Features

- Dashboard with win rate, total R, profit factor, net profit and loss, and an equity curve
- Analytics by market, setup, day of week, symbol, emotion, and mistake, with expectancy, average win/loss, average R, streaks, and maximum drawdown
- Trade journal with filtering, editing, duplication, deletion with undo, and paged rendering for large journals
- Risk Gate for crypto, forex, and stocks
- Weekly Review using a Monday-to-today window
- JSON backup and CSV import and export, including semicolon-delimited CSV with comma decimal separators
- Complete user guide in the app and in [GUIDE.md](GUIDE.md)
- Dark and light themes
- Clear menu, Back and Close controls, keyboard navigation, and browser history support
- Smooth animated interface with reduced-motion support
- Installable web application with offline support after the first successful load
- Distinct glossy black, shiny gold, and glossy red FORGE icon set with phone launcher framing

## Risk calculation

Risk Gate validates direction, entry, stop, target, account balance, and risk percentage. Estimated costs can be deducted from the risk budget. Position sizes are rounded down to the supported market increment.

For non-USD forex quote currencies, an explicit USD conversion rate is required. Unexpected fees, spread widening, slippage, funding, and price gaps can change the realized loss. TradeForge is a record-keeping and calculation tool, not financial advice.

## Data

Journal data is stored locally in the current browser or application profile. Web, desktop, and Android storage are separate unless data is exported and imported. Export a backup before clearing site or application data.

Imported and stored trades are validated and normalized. Profit and loss is recomputed instead of trusted from imported data, overflow-scale values are rejected, and rounding is symmetric for gains and losses. CSV export neutralizes spreadsheet formula injection in text while keeping negative numbers numeric. If local storage is full or blocked, the change is rolled back and reported instead of being claimed as saved. Unreadable stored data is preserved as a local backup copy before repair.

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

## License

TradeForge is proprietary software owned by A.R.J. See [LICENSE](LICENSE). All rights reserved.

The application icon is transparent outside its brand frame, with glossy black only inside the frame.

**Topics:** `trading-journal`, `risk-management`, `crypto`, `forex`, `stocks`, `analytics`, `offline`, `pwa`
