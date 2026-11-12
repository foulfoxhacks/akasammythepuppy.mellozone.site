---
title: "app-ads.txt for the Y2K9 Android app"
summary: "The site now publishes app-ads.txt, which names Google as the authorized seller for the opt-in ads in the Y2K9 Android app."
date: 2026-11-11
slug: app-ads-txt
keywords:
  - app-ads.txt
  - Google AdMob
  - Y2K9
  - Sammy The Femboy Puppy
---

A small text file now sits at the root of akasammythepuppy.me. Ad networks only pay for ads that
an app has authorized, and AdMob's crawler looks for the list on the domain named as the
developer website in the app's Google Play listing.

`/app-ads.txt` names Google as the seller for the Y2K9 Android app, where a short video ad only
plays when a player taps WATCH AN AD. It is served as plain text and kept out of search results,
like `/ads.txt`, which does the same for the [AdSense spaces](/changelog/adsense-ad-spaces/) on
this site's blog and changelog pages.

## Verification

- `tools/test-ads-txt.mjs`, now part of `npm run test:delivery`, checks that both files name
  Google with a real publisher ID and is served as plain text with `noindex`. It fails if a
  placeholder ID is left in it.
