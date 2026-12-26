# Handoff: performance work

- **Read first:** BASELINE.md (what was measured, and how), then OPTIMIZATION_REPORT.md and
  REMAINING_BLOCKERS.md.
- **Measure a build:** from `astro/`, run `node tools/profile-build.mjs <label>`. It writes
  `.astro/perf/<label>/build.json`, with per-step time and peak memory.
- **Measure pages:** start `npm run preview` (port 8787), then run
  `node tools/measure-routes.mjs http://127.0.0.1:8787 <label> [comma-separated routes]`. It writes
  `.astro/perf/<label>/routes.json`.
- **Budgets:** `tools/test-performance-budget.mjs` runs in `test:built`. Change a limit only with a
  reason in PERFORMANCE_BUDGETS.md.
- **Raw data** from this pass is in `docs/performance/data/`.
- **The stylesheet cache** lives in `tools/optimize-delivery.mjs`. If pruning changes, keep the
  cache key equal to "which of this sheet's selectors can match", or the output will differ from
  pruning each page on its own. Compare `dist/` checksums before and after, as in BUILD_PROFILE.md.
