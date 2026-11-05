---
title: "Recently played no longer lingers in the browser"
summary: "Cached answers from /api/spotify/recent told browsers to keep them for four hours. The Worker now gives them the intended two-minute lifetime."
date: 2026-11-04
slug: spotify-browser-cache
keywords:
  - foulfoxhacks.dev
  - Spotify
  - Cache-Control
  - Cloudflare Workers
---

`/api/spotify/recent` is meant to be cached for two minutes, and a fresh answer did say
`public, max-age=120`. Every answer served from the edge cache said `public, max-age=14400` instead,
so a browser could keep showing the same plays in the ticker for up to four hours, while the ticker
asked again every two minutes and got its own stale copy.

The difference was between a cache hit and a cache miss: a hit answered `max-age=14400` to both
`GET` and `HEAD`, and only a miss said `max-age=120`. The Worker passes a hit on as
`caches.default.match()` returns it, and 14400 seconds matches Cloudflare's default Browser Cache
TTL, which overrides a shorter `Cache-Control`. The Worker's own response is what reaches the
browser, so the Worker now sets the two-minute lifetime again on every cached answer. `Age` stays on
the response, so a browser counts the time an answer already spent at the edge and the total stays
within two minutes.

## Verification

- `npm run test:worker` (17 checks) has a new check that gives the Worker a cache hit carrying
  `max-age=14400` and `Age: 45`. It requires `public, max-age=120` on the public response, with `Age`,
  the retro site's permission and the security headers intact, and no request to Spotify. It failed
  when the fix was taken out.
- `npm run build` and `npm run test:built` (95 checks) passed. `test:built` first failed on this
  entry: its title was 79 characters with the site name added, over the limit of 70, so it was
  shortened.
- Before the change, `curl` against production showed the miss and hit headers described above. A
  page served with `CF-Cache-Status: HIT` and `max-age=0` reached the visitor unchanged, which points
  to the header changing before the Worker returns, not after. The fix itself has not been checked
  on production, because this change was not deployed when this entry was written.
