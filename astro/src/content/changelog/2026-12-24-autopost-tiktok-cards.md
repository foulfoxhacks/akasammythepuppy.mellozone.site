---
title: "Autopost can send TikTok photo cards"
summary: "A text post marked for TikTok is drawn as a photo card at build time and sent through a separate TikTok posting connection, private until TikTok audits the app."
date: 2026-12-24
slug: autopost-tiktok-cards
keywords:
  - autopost
  - TikTok photo post
  - Content Posting API
---

TikTok has no text posts, so Autopost now sends a post that lists `tiktok` as a one-photo post. The build draws each card from the post's words (`tools/autopost-cards.mjs`, 1080×1920) into `public/autopost/`, never redraws a card that exists, and fails `npm run check:autopost` when a TikTok post has no card. The clock asks TikTok which privacy levels the account may use, and sends the card by URL with the full text and hashtags as its caption.

TikTok posting uses a new console connection, TikTok posting, with its own TikTok app and only `user.info.basic` and `video.publish`, so the existing read connection is never asked for more. Until TikTok audits that app, TikTok keeps every post private. The first week now marks seven posts for TikTok. Bluesky's publishing capability is marked supported in the integration catalogue, and its credentials point at the Autopost key group.

Verification: `test:worker` 444 of 444 (two new tests: the separate connection and its scopes, card titles and addresses, and a card for every committed TikTok post); `test:delivery` 266, `build`, `test:built` 2959, the release audit (159 pages) and the console unit tests passed. The connection has not yet been tried against TikTok.

After deploying, the admin console's validation failed on main at its dependency audit. The six high-severity `domutils` advisories, patched in the site and developer builds on 22 December, were still in the console's build tools. The console now uses the same `domutils` 4.1.2 override; `npm audit --omit=dev --audit-level=high` reports none. The console's integrations test now expects both TikTok rows when searching "tik". Console checks: `test:unit` 40, `build`, `test:built` 77 and `wrangler deploy --dry-run` passed.
