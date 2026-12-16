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
