# Baseline (2026-12-26)

Measured, not estimated. Raw data: `data/routes-baseline.json` (routes) and
`data/build-baseline-*.json` (build). Tools: `astro/tools/measure-routes.mjs` and
`astro/tools/profile-build.mjs`.

## Conditions

- Built output from commit `562870c` plus the changes in this session, served by `npm run preview`
  (wrangler dev, the production Worker code) on the build container: Linux, 4 vCPUs, 15 GB RAM,
  Node 22.24.0.
- Headless Chromium through Playwright and the DevTools protocol.
  - Mobile: 412×823 viewport, 4× CPU slowdown.
  - Desktop: 1350×940, no slowdown.
  - **No network throttling.** The server is local, so TTFB and transfer times are far below
    production. These figures compare pages and builds with each other; they are not field data.
- Cold: a new browser context with an empty cache. Warm: the same context loaded a second time.
- TBT here is the sum of long-task time beyond 50 ms, from the Long Tasks API: the same idea as
  Lighthouse's TBT, but not Lighthouse's number.
- Not measured in this session: Lighthouse scores and INP. The production site wasn't reachable
  from the container, and requests from Sammy's computer were refused, so production
  TTFB, CrUX field data and Lighthouse remain open (REMAINING_BLOCKERS.md).

## Whole site

- `dist/`: 809 files, 34.6 MB.
  - 337 HTML pages: 15.0 MB, 45 KB on average, 113 KB the largest (`/ru/work/`).
  - 114 CSS files (99 per-page bundles and their theme sheets): 4.7 MB in total, but each page
    loads one bundle of 13–22 KB.
  - 27 JS files: 440 KB in total. Each page loads at most three site scripts plus page islands.
  - 234 WebP images: 8.4 MB. 13 PNG: 2.0 MB. 23 JPEG: 2.4 MB. No AVIF.
- Third-party requests on first load: **none** on all 21 measured routes, for a visitor who hasn't accepted the cookie bar (THIRD_PARTY_AUDIT.md). Embeds (the YouTube,
  TikTok and Instagram players on watch pages) load only on a click; the home page's Discord card contacts Lanyard once it scrolls into view, which these runs did not do.
- Horizontal overflow: 0 px on every route at 412 and 1350 px. Layout shift (CLS): 0 on every
  route.

## Routes (cold cache unless noted)

Sizes are transferred KB on mobile, cold. LCP and TBT are in ms.

| Route | KB | JS KB | CSS KB | Image KB | Requests | LCP mobile | LCP desktop | CLS | TBT mobile | LCP mobile, warm | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/` | 305 | 24.3 | 19.2 | 239 | 16 | 696 | 548 | 0 | 320 | 720 | 581 |
| `/about/` | 276 | 24.3 | 20.5 | 212 | 11 | 472 | 296 | 0 | 205 | 300 | 566 |
| `/work/` | 158 | 24.3 | 22.3 | 85 | 13 | 392 | 304 | 0 | 220 | 256 | 1163 |
| `/community/` | 183 | 24.3 | 21.9 | 117 | 10 | 284 | 308 | 0 | 100 | 248 | 644 |
| `/schedule/` | 64 | 24.3 | 19.9 | 5 | 9 | 252 | 284 | 0 | 60 | 236 | 479 |
| `/live/` | 139 | 26.1 | 19.4 | 77 | 11 | 300 | 236 | 0 | 152 | 244 | 463 |
| `/connect/` | 147 | 24.3 | 20.9 | 81 | 10 | 376 | 248 | 0 | 227 | 288 | 647 |
| `/blog/` | 121 | 9.6 | 13.5 | 83 | 7 | 472 | 272 | 0 | 127 | 284 | 380 |
| `/changelog/` | 135 | 9.6 | 13.7 | 83 | 7 | 312 | 308 | 0 | 65 | 292 | 1269 |
| `/projects/` | 276 | 8.6 | 13.7 | 235 | 9 | 252 | 180 | 0 | 125 | 220 | 649 |
| `/media-kit/` | 76 | 18.8 | 15.2 | 17 | 10 | 276 | 212 | 0 | 154 | 276 | 1421 |
| `/social/` | 332 | 8.6 | 13.2 | 287 | 18 | 260 | 212 | 0 | 138 | 212 | 1010 |
| `/avatars/` | 158 | 24.3 | 19.5 | 99 | 14 | 356 | 184 | 0 | 117 | 200 | 450 |
| `/press/` | 79 | 24.3 | 19.7 | 18 | 10 | 304 | 192 | 0 | 174 | 204 | 557 |
| `/accounts/` | 42 | 8.6 | 13.1 | 5 | 5 | 348 | 156 | 0 | 135 | 204 | 607 |
| `/timeline/` | 41 | 8.6 | 13.1 | 5 | 5 | 328 | 168 | 0 | 125 | 212 | 464 |
| `/guestbook/` | 65 | 26.1 | 19.4 | 5 | 11 | 220 | 172 | 0 | 82 | 216 | 396 |
| `/privacy/` | 68 | 24.4 | 19.4 | 5 | 9 | 400 | 200 | 0 | 171 | 248 | 546 |
| `/es/` | 308 | 24.3 | 19.2 | 239 | 16 | 1392 | 1852 | 0 | 127 | 1792 | 581 |
| `/blog/back-to-streaming/` | 44 | 9.6 | 13.1 | 5 | 6 | 340 | 160 | 0 | 126 | 172 | 404 |
| `/social/videos/wee-woo-literally-get-out-the-way/` | 59 | 8.6 | 13.3 | 22 | 6 | 348 | 168 | 0 | 134 | 176 | 390 |

### What stands out

- **Home, mobile: 320 ms of long tasks**, the highest. `/connect/`, `/work/` and `/about/` follow
  at 205–227 ms. Every page runs the same three deferred scripts. The home page adds the Svelte
  runtime for the Discord presence card: 29.9 KB (11.7 KB gzipped), loaded once the card scrolls
  into view.
- **`/es/` measured 1.05–1.5 s to first byte** against 0.14 s for `/`, so its LCP was 1.4–1.9 s.
  Re-measured with curl after the build changes, `/es/`, `/fr/` and `/es/about/` answered in
  0.1 s or less, like their English pages. The Worker does nothing different for them, so this
  is recorded as not reproduced. The production check is in REMAINING_BLOCKERS.md.
- **Image weight dominates the heavy pages.** `/social/` is 332 KB with 75 video thumbnails behind
  `loading="lazy"`. `/` and `/about/` carry 210–240 KB of hero and portrait images.
- **The largest DOM** is `/media-kit/` (1,421 nodes), then `/changelog/` (1,269) and `/work/`
  (1,163). All are under Lighthouse's 1,500-node warning.

## Build

See BUILD_PROFILE.md. Cold build 38.8 s and warm build 31.9 s, with peak memory 688 MB during `astro build`.
