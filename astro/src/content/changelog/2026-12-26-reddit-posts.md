---
title: "Sammy's Reddit posts join the social feed"
summary: "A small Reddit app sends Sammy's newest Reddit posts to the site, where they appear in the social feed and the content samples."
date: 2026-12-26
slug: reddit-posts
keywords:
  - Reddit
  - social feed
  - Devvit
---

Reddit now offers new developers its own app platform, Devvit, instead of an API key, so the site can't read Reddit the way it reads Bluesky or YouTube. Sammy's Reddit posts were never in the feed.

**A Reddit app that pushes.** A small Devvit app, sammy-autopost, runs on Reddit's servers. Every 30 minutes it reads u/luvzfurrz01998's newest posts with Reddit's own API and sends them to the site. It sends only Sammy's own posts, and never posts marked NSFW, removed or spam.

**The site checks every push.** Each push is signed with a secret that only the app and the site's Worker hold, and the secret itself is never sent. The site refuses a push with a wrong signature, one older than five minutes, one it has already seen, one for another account, or one that is too large. It checks each post again and drops any marked NSFW or malformed.

**Where the posts appear.** Reddit is now a platform in the social feed, with its own label, link and icon, up to four posts at a time like the others. Until the app's first push, Reddit shows as not linked and nothing appears. The content samples use the pushed posts too, with their score and comment count.

**A switch in the console.** The console's Social page lists Reddit with the other platforms, so it can be switched off and on like them.

**Verification.** New tests cover the signature, the time limit, replays, the account check, the NSFW filter, and the feed and sample output. The site checks ran before the push; the results are in the regression log.
