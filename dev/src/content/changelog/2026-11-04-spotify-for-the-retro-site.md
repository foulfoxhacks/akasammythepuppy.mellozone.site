---
title: "Recently played now reaches the retro site"
summary: "The Spotify endpoint behind the ticker can now be read by The Foxxo Den at retro.akasammythepuppy.me, which shows the same plays in a side box."
date: 2026-11-04
slug: spotify-for-the-retro-site
keywords:
  - foulfoxhacks.dev
  - Spotify
  - CORS
  - The Foxxo Den
---

`/api/spotify/recent` now answers with `Access-Control-Allow-Origin` set to
`https://retro.akasammythepuppy.me`, so the retro site can show recent plays from the same poller
instead of running a second one. No other origin gets that permission, and no other route on this
site changed.

`npm run test:worker` covers it: the endpoint carries the header and a normal page does not.
