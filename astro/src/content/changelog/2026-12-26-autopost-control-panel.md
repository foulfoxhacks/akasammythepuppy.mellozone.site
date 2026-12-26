---
title: "Autopost control panel and a draft week at four times"
summary: "The console now runs autopost: posting times, switches, draft weeks to approve, an editor for every post and each Bluesky post's figures."
date: 2026-12-26
slug: autopost-control-panel
keywords:
  - autopost
  - admin console
  - posting schedule
  - Bluesky
  - TikTok
---

Autopost sent a week of posts from a JSON file in the repository, but every change meant editing that file by hand and regenerating the bundle the Worker sends from. **Engagement → Autopost** in the console now runs it.

**Switches.** Pause everything, switch Bluesky, X or TikTok off or on, and set the daily posting times. The default is 9 AM, noon, 3 PM and 6 PM New York time, and you can choose up to eight. They take effect on the site clock's next run, within five minutes, with no rebuild. A platform switched off records nothing, so turning it back on within three hours still sends the post.

**Weeks and approval.** A week can now be a draft: it's checked like any other, but nothing in it is sent until **Approve and send this week** is pressed. Each post can be switched off without deleting it. The week of January 4 is written as a draft: four posts a day at the four posting times, with the TikTok LIVE nights on Wednesday and Friday announced at 6 PM. It's waiting for Sammy's approval.

**Editing.** A week's page lists every post by day. Each post's day, time, words, hashtags and platforms can be changed, and posts can be added, switched off or deleted. **Move to posting times** lines each day's posts up with the posting times. Every save is one commit of the week's file and its regenerated bundle, checked against the same rules as before: length per platform, at most four hashtags, nothing before 8 AM, and posts at least 45 minutes apart.

**Figures.** Each sent Bluesky post shows its likes, reposts, replies and quotes, read from Bluesky's public counters and kept for 30 minutes. Bluesky doesn't publish view counts. X's counters need a paid API plan, and TikTok keeps autoposted photos private until it audits the posting app, so neither is read yet.

**Cards.** A TikTok card is now named for its post's words, so editing a post gives it a new card instead of sending the old picture. The build draws a missing card before the site deploys.

Checked with the autopost tests (14), the new console tests (8), the site Worker's tests and the console's tests and build.
