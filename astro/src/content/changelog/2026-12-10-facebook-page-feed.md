---
title: "Facebook Page posts can join the social feed"
summary: "The site can now connect its Facebook Page and show the Page's posts on the Social page and in the feeds, once the Page is linked."
date: 2026-12-10
slug: facebook-page-feed
category: improvement
keywords:
  - facebook
  - social feed
  - platform integrations
---

The admin console can now connect the akasammythepuppy Facebook Page. It uses the same Meta app as Instagram, with a login configuration of its own. The connection checks that the Meta app is the right one and that both Page permissions were granted. It also checks that the Page reached is this site's own Page. It then keeps only that Page's token, sealed. If any check fails, nothing is stored.

Once linked, the Page's newest posts join the social feed alongside TikTok, Instagram, Bluesky and YouTube. Until then nothing changes on the site: a platform that isn't linked stays off the Social page and the feeds. Publishing to the Page and Page insights are not part of this; they need Meta's app review first.

Verification: the delivery, Worker and built test suites, the console's tests, the build and the release audit passed. The connection has not yet been tried against the live Page.
