# Regression report (2026-12-26)

Run on the build container, with the creator site's preview on port 8787 and the console's on 8796.

| Check | Result |
|---|---|
| `astro`: `npm run test:delivery` | 292 pass, 0 fail |
| `astro`: `npm run test:worker` | 507 pass, 0 fail |
| `astro`: `npm run build` | ok |
| `astro`: `npm run test:built` (before the budget test) | 4,078 pass, 0 fail |
| `astro`: `tools/test-performance-budget.mjs` | 4 pass after the `/buttons/` webring was allowed by name (it failed once, finding it) |
| `astro`: `python3 tools/audit.py` | passed, 252 canonical pages |
| `astro`: `npm run test:browser` | passed earlier this session: 0 failures on 249 routes. Not re-run after the CSS cache, whose output is byte-identical |
| `astro`: `npm run test:a11y` | passed: 522 checks, 0 failures; themes on 257 routes; header fit 136; layout guards 43 |
| `admin`: `test:unit`, `build`, `test:built`, `wrangler deploy --dry-run`, `test:layout` | 68, ok, 108, 1,766 KiB, 57 pages at 11 sizes |
| Build output identity after the CSS cache | 451 of 451 files identical (SHA-256) |

Failures during the work, and their fixes, are in `astro/REGRESSION-LOG.md`, entries dated 2026-12-26.
