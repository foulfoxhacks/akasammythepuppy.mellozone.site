---
title: "The blog gets a reading list"
summary: "The blog now carries a reading list of recent posts and releases from VRChat, the avatar tools, Unity and the platforms the projects build on, read from their public feeds and refreshed weekly."
description: "foulfoxhacks.dev's blog adds a reading list from VRChat, avatar tools, Unity, Discord, Cloudflare and web platform feeds."
date: 2026-12-22
slug: reading-list
keywords:
  - foulfoxhacks.dev
  - blog
  - VRChat
  - RSS
  - reading list
---

The [blog](/blog/) was an empty page waiting for its first post. It now opens with a reading list:
recent posts and releases from the sources that matter to the projects here, grouped by topic.

## Sources

Every source publishes its own RSS or Atom feed for anyone to read. They are listed, with their
feeds, at the foot of the blog, and defined in `src/data/feed-sources.json`.

- **VRChat and avatars:** the VRChat blog, the VRChat Creator Companion, vrc-get and ALCOM, Modular
  Avatar, VRCFury, Poiyomi Toon Shader and lilToon.
- **Unity:** the Unity blog.
- **Platforms the projects build on:** the Discord blog (its engineering, developer and patch-note
  posts only), the Bluesky developer blog, the Cloudflare blog and the GitHub changelog.
- **Web and search:** the Astro blog, three.js releases, the Google Search Central blog and web.dev.

An entry names the projects on this site its source matters to: a Discord post links MelloGram,
MelloCord, TikCord, UnityCord and PearConnect; a Creator Companion release links UnityCord and
BetterYTS for VRChat.

## How it is kept

- `npm run sync:feeds` (`tools/sync-feeds.mjs`) reads the feeds through the site's guarded HTTP
  client (ametherian-http) and writes `src/data/feed-items.json`. The build never fetches a feed,
  so the reading list is plain HTML for every visitor and crawler, and a feed outage cannot break
  a build.
- Only a title, an https address and a date are kept from each entry, never the article. Every
  entry is checked with ametherian-schema; one without an https address or a date is dropped.
  Markup in a title, escaped or not, is removed.
- A release feed keeps stable releases only, except the Creator Companion and vrc-get, which ship
  mostly as betas. At most four entries per source, two per release feed, from the last 120 days.
- When a source fails, its last good entries stay and the blog marks it as not answering, with the
  day it last answered.
- The file records `polledAt`, the blog shows it, and `npm run check:freshness` fails when it is
  more than ten days old. The weekly "Update foulfoxhacks.dev repository list" workflow now reads
  the feeds too, and validates the site before it commits.

## Layout

- The blog is a grid of cards. A post card carries its social picture, a date pill, the title and
  the summary. A reading-list card carries a cover in the site's copper and phosphor stripes with
  the source's name and whether it is a release or an article, a date pill, the title, and chips
  linking the related projects. Topic chips at the top jump to each shelf.
- Every post and changelog entry opens with a link back to its index, the title, a date pill and,
  on a post, its picture. An entry with more than two sections gets a table of contents built from
  its own headings, beside the article on a wide screen and above it on a narrow one.

## Other changes

- Blog is in the main navigation, and the blog index is indexable and in the sitemap now that it
  has content.
- The Blog structured data no longer carries an empty list of posts, and the reading list is an
  `ItemList`.

## Checks

`npm run test:tools` adds eight tests for the feed reader (markup, missing dates, non-https
addresses, betas, narrowing a broad feed, duplicates, future dates, the committed files);
`npm run test:built` checks that every entry is linked in the built blog, that the page states when
the feeds were read, and that the blog is in the sitemap.
