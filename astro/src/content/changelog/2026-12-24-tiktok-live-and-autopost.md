---
title: "TikTok LIVE twice a week, and text posts sent by the site's clock"
searchTitle: "TikTok LIVE schedule and autopost"
summary: "The live, schedule and connect pages now name TikTok LIVE every Wednesday and Friday at 9 PM Eastern as the main live home, and the site's own clock can send a reviewed week of text posts to Bluesky and X."
description: "TikTok LIVE becomes the main live home across the live, schedule and connect pages, and a new site-clock job sends a reviewed week of text posts."
date: 2026-12-24
slug: tiktok-live-and-autopost
keywords:
  - TikTok LIVE schedule
  - live page
  - autopost
  - Bluesky
  - site clock
---

TikTok LIVE is now Sammy's main live home, with regular streams every Wednesday and Friday at 9 PM Eastern. The live page opens with a TikTok LIVE button, says when the next regular stream is, and describes Twitch and Kick as official profiles for occasional broadcasts. The schedule's introduction and its streams card name the same two nights. The connect page and the accounts list describe TikTok and Twitch the same way. Titles and descriptions changed with the copy. The live-status updater now writes the new offline sentence, and all seven translations carry the new sentences.

Text posts can now be sent by the site's own clock. A week of posts is one reviewed JSON file in `src/data/autopost/`. The build checks it and bundles it into the Worker: lengths as each platform counts them, well-formed hashtags, spacing, a daily cap and no early-morning times. The `autopost` job runs every five minutes, sends each post once to Bluesky (and to X once its keys are saved), and records each send in a new `autopost_log` table. It drains a backlog two posts at a time, skips anything more than three hours late, retries failures after twenty minutes, and can be paused from the admin console. Bluesky and X keys go on the console's Keys page under Autopost and are never stored in the repository. The first week, 28 December to 3 January, has 33 posts.

Verification: `test:delivery` 266 of 266, `build`, `test:worker` 442 of 442 (11 new autopost tests: week rules, New York times across daylight saving, Bluesky byte-offset facets, the X authorization header, send-once claims, the per-run cap, late skips, retries, pause, missing keys and the missing-table wait), `test:built` 2935 of 2935 and the release audit (157 pages) passed. `test:browser` and `test:a11y` were not run locally. The crawler-signal snapshot was rewritten deliberately for the new live, schedule and connect titles and descriptions. Migration 0010 must be applied to the remote `creator-site` database before this deploys.
