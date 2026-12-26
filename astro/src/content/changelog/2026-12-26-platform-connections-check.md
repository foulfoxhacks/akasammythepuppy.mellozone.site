---
title: "TikTok posting errors now say why TikTok refused"
summary: "Each platform connection was checked against production. TikTok posting failures now say why TikTok refused, instead of a bare HTTP status."
date: 2026-12-26
slug: platform-connections-check
keywords:
  - admin console
  - platform connections
  - TikTok
  - autopost
---

Every sign-in provider, data collector and autopost target behind the admin console was checked against production: the keys saved on the site's Worker (names only), the stored connect failures, and the site clock's latest collection runs.

**TikTok posting now says why it failed.** When TikTok refused the posting app's first call, the log said only "HTTP 401". TikTok also sends a code that tells an expired token from a missing permission or a sandbox account it doesn't allow, and that code was thrown away. The log now keeps it, with the next step, for example "reconnect TikTok posting" or "the grant lacks video.publish". It never includes the token or TikTok's own message. A reply that looks successful but carries an error code now counts as a failure too.

**What the check found.** TikTok, YouTube, Bluesky and GitHub collect on schedule, and Bluesky autopost signs in. Twitch connects, but there are no archived videos to collect. Kick's keys are both saved, yet Kick still refuses them, so the saved secret doesn't belong to the saved client ID. Instagram stopped at the Meta step: no Creator or Business account is linked to the Facebook Page. X's public source is down for every account, so X has no data right now, and that is outside the site's control. Discord and Google sign-in, and Discord and Telegram autopost, are set up in code and wait for Sammy to try them or add their keys.

**Instagram says when Meta granted no Pages.** A later Connect failed with "No Instagram professional account is linked", although the Page was linked. Facebook was still acting as the Page, and a Page owns no Pages, so Meta handed over none. The console now says that Meta granted no Pages, and to switch back to the personal profile and tick the Page.

**Verification.** A new autopost test fails on the old code and passes with the fix. The site's delivery, worker, build and release checks ran before the push; the results are in the regression log.
