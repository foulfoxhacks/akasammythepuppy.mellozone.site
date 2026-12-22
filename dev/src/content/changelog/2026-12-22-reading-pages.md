---
title: "Reading list entries get banners and pages"
summary: "Each reading-list entry now has its own page on the blog, and its card and page show the article's own banner, copied onto this site by the weekly feed sync."
description: "foulfoxhacks.dev's reading list gives each imported article a page under /blog/ and shows its own banner image, copied onto the site at sync time."
date: 2026-12-22
slug: reading-pages
keywords:
  - foulfoxhacks.dev
  - reading list
  - blog
---

At Sammy's request, the reading list on the blog now gives each imported article its own page, with
the article's own banner image.

## What changed

- **Banners.** The weekly feed sync (`tools/sync-feeds.mjs`) finds each entry's banner: the
  feed's Media RSS image or image enclosure, then the first picture in its summary, or else the
  article page's own share image. It copies the banner into `public/reading/` as a new WebP, no
  wider than 960 pixels and no larger than 160 KB (`tools/lib/banners.mjs`). Visitors' browsers
  load banners only from this site; the build still fetches nothing. A banner already copied is
  kept rather than fetched again, and banners no entry uses any more are removed. The first run
  copied 53 banners for 54 entries; one source refused the request, so that card keeps its striped
  cover.
- **A page for each entry.** Every entry has a page at `/blog/<slug>/` with its banner (credited to
  its source), title, source, topic and date, a button to read it on the source, and three rows to
  keep reading: more from the same source, more in the same topic, and the newest from other
  topics. The cards on the blog, the home page, posts and project pages now open these pages.
- **Only the article's title, address, date and banner are kept.** The article text stays on the
  source's site, and these pages say so and link to it. Their structured data credits the source
  as the publisher. Because the pages hold no writing of this site's own, they are `noindex,
  follow` and are not in the sitemap.
- **Rules and policy.** AGENTS.md rule 18 now allows a feed's banner image along with the title,
  address and date. The privacy policy explains that banners are copied by the scheduled job. The
  weekly workflow commits `dev/public/reading/` with the reading list.

## Checks

- `npm run test:tools`: 14 passed, including new tests for finding banners and for refusing a
  remote image address in the written list.
- `npm run test:built`: passed, including new checks that every entry has a page that links its
  source, every banner was copied into the build and is shown with its credit, every picture on
  these pages comes from this site, and the pages are `noindex` and out of the sitemap. Fixed in
  passing: the check that blog post pictures are described had their address and description
  swapped.
- Checked by eye in the preview: the banner cards on `/blog/` and an entry's page, with no console
  errors.
