---
title: "Autopost can post to Reddit"
summary: "Reddit is now an autopost platform: Sammy's Reddit app collects due posts every five minutes and posts them as Sammy."
date: 2026-12-26
slug: autopost-reddit
keywords:
  - autopost
  - Reddit
  - Devvit
---

Autopost could send to Bluesky, X, TikTok, Discord and Telegram, but not Reddit. Reddit doesn't give new developers keys to post from a website, so the site can't send to Reddit directly.

**Through Sammy's Reddit app.** When a Reddit post is due, the site queues it. Sammy's Reddit app, the same one that sends Sammy's Reddit posts to the feed, collects the queue every five minutes, posts each one as Sammy in the app's subreddit, and reports back. The site records the post's address, or the reason it failed, in autopost's log, like any other platform. The app remembers what it has posted, so a post is never sent twice. A post's first line becomes its title.

**The same protections.** Collecting and reporting are signed with the same secret as the feed push, limited to five minutes, and can't be replayed. The site only records an address on reddit.com.

**In the console.** Reddit appears with the other platforms on the Autopost page. It can be switched on per post, checked, and sent a test post. Its Check says when the app last collected the queue, so a stopped app shows up before a post is missed.

**Verification.** New tests cover queuing, collecting, reporting, replays and the address check on the site, and posting, repeats and failures in the app. The site and console checks ran before the push; the results are in the regression log.
