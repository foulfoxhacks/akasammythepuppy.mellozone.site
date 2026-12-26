# Optimization report (2026-12-26)

## Done, measured

| Change | Before | After | How it was verified |
|---|---|---|---|
| Stylesheet cache in `tools/optimize-delivery.mjs`: parse each sheet once, reuse the pruned and merged result for every page with the same selector signature | 26.0 s cold, 24.6 s warm | 3.7 s | Whole build 38.8 s cold and 31.9 s warm, down to **12.9 s** warm. SHA-256 of all 451 pages and stylesheets identical before and after |
| Layout suites (responsive a11y, text fit, themes) render a fixed sample of 5 watch pages instead of all 75 | `test:a11y` past 30 minutes | About 25 minutes in the container, flat as videos are added | `test:a11y` passed: 522 checks, themes on 257 routes; `test:browser` still checks every watch page |
| Performance budgets enforced in `test:built` | Nothing failed on a regression | `tools/test-performance-budget.mjs`: 4 checks over 330 pages | Passes. It also found the webring scripts on `/buttons/`, now listed in THIRD_PARTY_AUDIT.md |
| Video archive thumbnails: missing YouTube posters filled from YouTube's own address | 66 of 75 videos in the video sitemap | Up to 71 after the next feed runs; the 4 TikTok-only videos have no thumbnail source | `tools/test-video-archive.mjs` (9 tests) |

Page output is unchanged by these: the CSS cache is byte-identical, so the route measurements in
BASELINE.md stand as the after figures too.

## Measured and fine as it is

CLS 0 everywhere, no overflow, one stylesheet request per page, deferred scripts, and no third
party before consent. Peak build memory is 688 MB, and Lightning CSS isn't needed (CSS_AUDIT.md).

## Not done, with reasons

See REMAINING_BLOCKERS.md: production Lighthouse, field data and INP; the Svelte island;
thumbnail variants; AVIF; unreferenced images; the CSP tidy-up; and profiling `dev/` and
`retro-static/`.
