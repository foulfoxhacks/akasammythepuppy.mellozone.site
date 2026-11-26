---
title: "The social feed refreshes itself again, on the site's own clock"
summary: "The home page's latest posts from TikTok, Instagram, Bluesky and YouTube stopped updating on 17 November, when the GitHub Actions workflow that refreshed them stopped running. The site now refreshes the feed itself every hour and publishes it only when something changed."
description: "The social feed moves from a GitHub Actions workflow to the site's own hourly clock, committing through the site's GitHub App."
searchTitle: "The social feed refreshes on the site's own clock"
date: 2026-11-26
slug: social-feed-site-clock
keywords:
  - website
  - social feed
  - Sammy The Femboy Puppy
---

The latest posts on the home page come from TikTok, Instagram, Bluesky and YouTube. Until now an
hourly GitHub Actions workflow collected them and committed the result. That workflow stopped
running on 17 November, so the feed has shown the same posts since then.

## What changed

- **The site refreshes the feed itself.** Every hour the site's own clock, the same one that
  publishes scheduled posts, asks each platform for its latest posts. TikTok and Instagram use the
  connections saved in the admin console; Bluesky and YouTube use their public feeds.
- **It publishes only what changed.** When the posts change, the new feed and its preview images
  are committed through the site's GitHub App and the site rebuilds. When nothing changed, it
  records the day's check once, so the feed's `polledAt` date stays honest.
- **A platform that fails keeps its posts.** If a platform errors or suddenly returns nothing, its
  last posts stay on the page and the feed records why. Anything that looks like a sign-in token is
  removed from that message before it's published.
- **Preview images stay on this site.** Each run saves a few new preview images, after checking
  they are real JPEG, PNG or WebP images under 600 KB, and the build turns them into WebP as
  before. Visitors never load images from the platforms themselves.
- **Posts can be hidden.** The refresh skips any post on a hide list, which the admin console will
  manage.

## Verification

New tests cover each platform's reply, a failing or empty platform, hidden posts, the image limits
and type check, the daily record without a rebuild every hour, and the build step that converts
images. The site's delivery, Worker, built-output and release checks passed, along with a Wrangler
dry run: the Worker is 198.4 KB compressed, up from 193.7 KB.
