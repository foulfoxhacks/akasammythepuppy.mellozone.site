---
title: "The admin console gets a Social feed page"
summary: "A new page in the admin console shows whether each platform in the home page's social feed is working, when the feed was last checked, and every post on the page, with buttons to refresh the feed now and to hide a post."
description: "A Social feed page in the admin console: each platform's state, a refresh button and a hide list for posts."
searchTitle: "Admin console Social feed page"
date: 2026-11-26
slug: admin-social-feed
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

The home page's social feed now refreshes itself every hour on the site's own clock. Its new page
in the admin console, under Engagement, is where Sammy can see that it's working and step in.

## What changed

- **Health at a glance.** For TikTok, Instagram, Bluesky and YouTube, the page shows whether the
  platform is working, failing or not connected, how many of its posts are on the home page, and
  the reason when one is failing. It says when the feed was last checked, and warns when that was
  more than two days ago.
- **Refresh now.** One button runs the hourly refresh immediately. It can run at most once a
  minute, and each run is recorded like a scheduled one.
- **Hide a post.** Every post on the home page has a Hide button. A hidden post is left out of
  every refresh until it's shown again from the same page.
- **Only for Sammy, and recorded.** Refreshing and hiding need the console's settings permission,
  go through the site's own backend with the signed-in session, and each one is written to the
  console's activity log.

## Verification

New tests check that the backend answers only a signed-in session, accepts only real post keys
for the hide list, waits a minute between refreshes and records each run, and that the console
and the site agree on what a post key looks like. The console's unit tests, build, built-output
tests and a Wrangler dry run passed, along with the creator site's release checks.
