# Lessons Learned

- Imported data is untrusted. Validate every field, use allowlists, repair unsafe identifiers, and render text without HTML injection.
- Recompute derived financial values instead of trusting stored or imported results.
- Historical discipline calculations need balance and risk snapshots from the time of each trade.
- Risk calculations must state currency conversion, rounding, estimated costs, and excluded market costs clearly.
- CSV support requires a real parser, correct quoting, and spreadsheet formula neutralization.
- Date reviews need explicit local boundaries and must exclude future records.
- Navigation, Back, Close, Escape, focus behavior, and browser history should form one consistent system.
- Animation should use transform and opacity, batch visual work, and respect reduced-motion preferences.
- Every application needs a distinct icon with safe-zone padding and complete phone launcher framing tests.
- Android release signing requires a stable owner-controlled keystore. Debug-signed builds are test builds only.
- Documentation must describe verified behavior and limitations accurately.
- Icons are transparent outside the brand frame, with glossy black only inside the frame.

## User guide and distinct experience

- Keep the complete guide both in GitHub (`GUIDE.md`) and inside the app.
- Give each app a distinct menu/animation character when needed so apps do not feel repetitive.
- Record approved rules and lessons learned, then reuse them in later apps.

## Deep bug-hunt lessons (2026-12-16)

- Declared metadata must match real files. A manifest or head link that names the wrong file, size, or type fails installability silently; test manifest, head, service-worker precache, desktop bundle, and Android copy list against one asset list.
- A strict Content Security Policy also applies to the app's own injected styles. Put all CSS in the stylesheet and verify computed styles in a real browser, not only DOM presence.
- Click handlers receive the event object. Passing a handler directly where a boolean flag is expected (`addEventListener("click", closeSettings)`) can silently disable confirmation logic; wrap handlers explicitly.
- Rollback snapshots must be copies. Keeping a reference to an array that is then mutated in place (`unshift`) makes rollback restore the mutated state.
- Financial inputs need overflow bounds, not only positivity checks: finite inputs can still multiply to Infinity and corrupt every aggregate.
- Rounding must be symmetric for gains and losses, and CSV formula neutralization must not corrupt plain negative numbers.
- An untouched default value is not user input. Required conversion rates must start empty so a default of 1 cannot silently misprice non-USD forex.
- Never deduplicate the stored journal on load; identical trades can be legitimate. Deduplication belongs to import, with the skipped count reported.
- A failed storage write must roll back in-memory state and be reported; claiming success for an unsaved change is data loss on reload.
- Canvas gauge angles need visual verification: in canvas coordinates the top semicircle runs from PI to 2PI.
- One opaque "costs" total hides cost drag. Itemize fees, spread, slippage, and funding, keep legacy records loading with zero defaults, and round-trip every component through CSV and JSON.
- Planned risk for limit checks must include known costs, while R keeps the stop-distance denominator; mixing the two either understates risk or hides cost drag. State both definitions wherever the numbers appear.
- A currency field that only appears for one market silently misprices the others. Require an explicit conversion rate for every non-USD quote, in every market.
- Header-alias mapping must run after locale decimal conversion, or converted values are shadowed by the unconverted originals.
- Step rounding needs an exact budget guard: floating-point rounding of a floored size can still land above the risk budget.

## Pro / Support lessons (2026-12-16)

- Never gate existing free features retroactively; catalogue planned Pro features separately and require both a release flag and a validated entitlement before any of them can run.
- A license-key form without a configured issuer must say activation is closed. Format validation is not proof of purchase, the raw key is never stored or transmitted, and local entitlement records are untrusted input that must be validated field by field (unverified or expired records grant nothing).
- Sponsor/crypto placeholders stay disabled with null configuration until the owner supplies real values; publish an explicit anti-scam warning instead of any invented link, price, or wallet address.
- Paid-tier copy for a trading tool must state that it adds record-keeping/reporting only — no signals, predictions, financial advice, or profit claims.

- Animate with transform and opacity only; `transition: all`, per-panel `backdrop-filter`, and `background-attachment: fixed` are scroll-jank sources on real phones even when they look fine on desktop.
- Exit animations need a closing state with pointer-events off, a reopen guard that clears the timer, page-hide timer cleanup, and an instant path under reduced motion — otherwise they create stuck overlays and orphaned timers.
- An empty required numeric field becomes 0 through `Number("")`. If 0 is a valid value in validation, the UI fabricates a result (here a total loss) and saves it. Validate required prices as greater than zero and show an explicit empty state until the field is entered.
- A ratio label must read in the same order as its value: "1 : 2" under "Reward : Risk" says the opposite of the truth. Label it "Risk : Reward" and spell out the meaning in words.
- Preserving corrupt data under a storage key is only half a recovery path; without a download button in the UI the copy is stranded where users cannot reach it.
- Local-first apps open in two tabs need a `storage` event sync, or the stale tab's next save silently clobbers the newer tab's trades. Sync saved state, keep unsaved drafts, and guard against echo loops.
- Rendering Markdown by dumping it into `textContent` shows raw `#`/`-` syntax. Render headings/lists/paragraphs with DOM text nodes only (CSP- and XSS-safe), never raw HTML strings.
- Fixed corner buttons overlap toasts, modals, and right-aligned actions. Layer them below modals, hide them while a modal is open, raise the toast above their corner, respect safe areas, and give focused controls scroll margin.
- 200% font size is a layout test, not a zoom test: fixed header rows, `flex-shrink: 0` badges, and minmax grids overflow 320px. Wrap headers/tabs/feature rows, use `minmax(min(Npx, 100%), 1fr)`, and keep labels at readable sizes.
- Packaging copy lists drift from runtime assets. Assert the staging list itself (Android `cp` line, desktop filter, service-worker precache) against one asset list in tests.
- Rendering hidden views on every change (tables, lists, canvases) is the main jank source with large local datasets; mark views dirty and render on entry.
- Loading states must clear in a `finally` path and be announced (`aria-busy`); under reduced motion the spinner stops but the state text remains.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.

## Supplementary verification lessons (2026-12-16)

- A `storage` event listener is not multi-tab safety by itself: `clear()` fires with `event.key === null`, and a debounced sync leaves a race window. Guard every commit by comparing stored bytes with the last values this tab read or wrote, and refuse a stale save instead of clobbering or resurrecting deleted data.
- Writing two storage keys is not atomic. If the second write fails, roll the first back in storage too, or the UI will report "not saved" for data a reload brings back. Show success only after the verified commit, including for theme changes.
- Blocked storage throws on read, not only on write. Guard every storage access so the app loads with an honest warning instead of crashing during startup.
- Preserving corrupt data only under one fixed key loses the second corruption. Give repeat corruptions timestamped copies, make the newest downloadable, and persist a repair only after preservation is verified. Corrupt settings deserve the same preservation as corrupt journal data.
- A modal focus trap that only includes header buttons makes body links unreachable by keyboard; include links. Modal keys must stop propagation, or Escape and shortcuts also drive the app behind the dialog.
- `history.length` cannot tell an in-app entry from a previous site. Tag app-created history entries and let Back fall back to the Dashboard on a direct deep link.
- `cache.addAll()` makes one missing optional icon fail the whole offline install. Precache the required shell strictly and optional assets with `Promise.allSettled`; delete only your own cache prefix and stay inside the worker scope so sibling apps on the same origin are untouched.
- Packaging staging must fail loudly for required runtime assets and tolerate postponed binary icons explicitly, in both the copy step and any icon-branding step.

## Back law (2026-12-17)

- Root-exit prompt was missing: Android Back / desktop close exited silently. The shipped Android shell is the manual WebView shell in `native-build/build-android-shells.py`, not Capacitor, so Capacitor `backButton` listeners never fire in the APK; the shell now delegates Back to `window.__arjBack()` and the web layer asks Stay/Exit at root, with stronger wording for unsaved data or running operations. Desktop close asks through `window.__arjRequestExit()`.
- Lesson: verify which native shell actually ships before trusting framework back handlers; test root Back, dirty-form Back, and window close on a real device/desktop before release.

## Desktop overflow audit (2026-12-17)
- No overflow found and no code change needed: with seeded long unbroken setup/emotion/mistake/notes labels, very large prices/sizes, and a near-trillion balance, Dashboard, Journal, Risk Gate, Analytics, Review, Pro & Support, Settings modal, and Guide all fit at 800x600, 1024x768, 1280x800, and 1440x900 at default and 22px root font (no document horizontal scroll, nothing beyond the viewport, no unclipped text overflow). Keep the existing min-width:0/wrap/ellipsis rules when adding panels.

## Maskable icon and Linux target (2026-12-17)
- The maskable icon had transparent corners, so launcher masks showed
  gaps around the frame. It is now full-bleed opaque glossy black
  (#0B0B0F) with the unchanged artwork scaled into the central 66/108
  safe zone (312/512); the regression test asserts every pixel is
  opaque. Checked under circle/squircle/rounded masks at 96/64/48/32 px.
- TradeForge is Android+Windows+Linux, but `desktop/package.json`
  declared only the Windows portable target, so the documented Linux
  AppImage could not be built from the repo. It now declares
  `linux` AppImage+deb targets (icon `build/icon.png`, artifact names
  matching the README), `dist:win`/`dist:linux` scripts, and a
  `desktop.yml` CI workflow building both platforms. Declared targets
  must be tested against the documented download table, or a platform
  silently disappears from the build.
