# Performance budgets

Enforced on every build by `astro/tools/test-performance-budget.mjs` in `npm run test:built`, so
CI and the Cloudflare validation workflow both fail on a regression and name the page and the
figure. Each limit is about 25–30% above what was measured on 2026-12-26.

| Budget | Limit | Measured 2026-12-26 |
|---|---|---|
| HTML per page | 150 KB | 113 KB at most (`/ru/work/`) |
| Stylesheets a page loads, gzipped | 22 KB | 16.1 KB at most |
| Scripts a page names directly, gzipped | 20 KB | 13.9 KB at most |
| Script tags with a `src`, per page | 6 | 5 at most |
| Largest image a page names | 1.1 MB | 174 KB |
| Render-blocking scripts | none | none |
| Scripts from another site on first load | only the webring widget on `/buttons/` | the same |
| Images without `width` and `height` | none | none of 1,304 |

Lab targets checked by `tools/measure-routes.mjs`. They aren't enforced in CI, because they need a
browser and a running preview:

- CLS 0 on every route (measured: 0).
- LCP under 1.5 s on mobile at 4× CPU against the local preview (measured: 0.22–0.70 s, apart
  from the unreproduced `/es/` reading in BASELINE.md).
- Horizontal overflow 0 px from 320 to 3440 px. `test:a11y` covers 320–1440; the measurement
  tool checks 412 and 1350.

The build time is reported, not enforced: 12.9 s warm after the stylesheet cache. If a change
pushes it past about 25 s, profile it with `node tools/profile-build.mjs <label>` from `astro/`.
