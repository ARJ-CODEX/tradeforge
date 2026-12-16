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
