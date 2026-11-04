---
title: "YouTube videos now arrive through YouTube's own API"
summary: "YouTube's public feed began failing more than half of the site's polls in late October, so new videos appeared late and the feed health check kept failing. The site now reads the channel through the official API and keeps the feed as a fallback."
description: "The site now reads YouTube through the official API, after the public feed began failing more than half of its polls. The feed stays as a fallback."
date: 2026-11-03
updated: "2026-11-03"
slug: youtube-feed-api
keywords:
  - YouTube
  - YouTube Data API
  - social feed
  - feed reliability
  - Sammy The Femboy Puppy
---

The social feed read YouTube from the public channel feed at `youtube.com/feeds/videos.xml`. Since at
least 27 October that address has answered 404 or 500 to most requests: 12 of the last 21 recorded
polls failed.

## What was wrong

- **The cause was on YouTube's side.** The channel ID is correct, and the same address failed for
  YouTube's own channel, whichever client asked.
- **Nothing disappeared.** A failed poll keeps the cached videos, so the site always showed four. New
  videos only appeared when a poll happened to succeed, and each failure turned the health check red.

## What changed

- **The official YouTube Data API is now the source,** using the key the media kit already uses. A
  poll costs three of the key's 10,000 daily quota units.
- **The public feed stays as a fallback** if the API fails, and is the only source when no key is set.
  Both produce the same item, so the pages cannot tell them apart.
- **Shorts keep their `/shorts/` address.** The channel's Shorts playlist is undocumented, so if it
  ever goes away those videos simply use `/watch`, which opens them as well.
- **A failure message cannot carry the key.** Those messages are published in `social-feed.json`, so
  the key is removed from them. A video from another channel is refused rather than published.

## Verification

- Seven new tests cover the API path, Shorts, the missing Shorts playlist, the fallback, a video from
  another channel, an empty playlist, both sources failing, and running without a key.
- The endpoints are the ones the media kit and content samples already call successfully.
- The full Validate sequence passed, including `test:browser` and `test:a11y`.
- The API call itself could not be made before release, because the key exists only in GitHub. The
  first scheduled poll after this release is the real check.
