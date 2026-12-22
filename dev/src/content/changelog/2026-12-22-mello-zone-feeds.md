---
title: "Mello Zone feeds and a new article layout"
summary: "Both Mello Zone blogs now feed the reading list, a blog without RSS is read from its sitemap, articles take the Mello Zone post layout, and project pages no longer overlap their rail."
description: "foulfoxhacks.dev reads both Mello Zone blogs into its reading list, lays out articles like Mello Zone's posts and fixes the project page rail overlap."
date: 2026-12-22
slug: mello-zone-feeds
keywords:
  - foulfoxhacks.dev
  - Mello Zone
  - reading list
---

At Sammy's request: an autofeeder for the Mello Zone blogs, the Mello Zone post layout for this
site's articles, and fixes for parts of the site that were broken or out of place.

## The autofeeder

- **Mello Zone community** is a new topic on the reading list, first on the blog. It reads the
  Mello Zone blog's RSS feed (`mellozone.site/blog/feed.xml`) and the Mello Zone Community
  Blogpost (`blog.mellozone.site`).
- **Blogs without a feed.** The Mello Zone Community Blogpost publishes no RSS, so a source can
  now be read from its sitemap (`format: "sitemap"`). The weekly sync takes the six newest post
  pages under the source's path and reads only each page's share tags: its title, publication
  date and banner image. Like every other source, no article text is kept.
- **Evergreen sources.** Community guides stay worth reading, so a source marked `evergreen` keeps
  its entries past the reading list's 120-day limit. Both Mello Zone sources are evergreen.
- The first run read 23 of 23 sources: 62 entries, 61 with banners.

## The article layout

Blog posts and changelog entries now follow the Mello Zone community blog's posts: back link,
title and date pill in one column, the banner across the full width with rounded corners, then
"On this page" in a sticky column beside the article (sections and their subsections), and
Recommended at the end. On narrow screens the list sits above the article. The styles now live in
one stylesheet (`src/styles/entry.css`), shared with the reading list's pages.

## Fixes

- **Project pages:** the wide screenshot on a project page reached left under the sticky rail, and
  the rail scrolled inside its own box. The screenshot now stays in its column. Only the Contents
  list is sticky; it sits below the facts, which scroll away, so nothing slides under it.
- **Home page, regression from the same day:** the project collection and web work sections
  below the projects ring stayed invisible. The slide-in measured where each block sat when the
  page loaded; the ring then hid five of its six write-ups, the page grew shorter, and the blocks
  waited for a scroll position that no longer existed. The slide-in now measures again whenever
  the page's height changes, and leaves list rows to the CSS step-in, so no element runs two
  animations. A new browser test draws the ring, scrolls to each section below it and fails if any
  is hidden. The page's HTML had all the content throughout, so crawlers were not affected.
- **Accessibility check:** axe now measures each page with reduced motion, so a card caught
  halfway through its step-in fade at the window's edge is not read as low contrast.
- **Blog:** the page described "write-ups from Sammy" when no post is published yet; its
  description now says what is there. The sources note said each card opens on its source; it
  now says the page keeps titles, links, dates and banners and that each card opens a page here.

## Checks

- `npm run test:tools`: 16 passed, including new tests for reading a sitemap source and for
  evergreen sources.
- `npm run test:built`: 555 passed. `npm run test:worker`: 18 passed.
- Playwright against the local Worker preview: 438 passed, including axe and three widths on
  every route and the new home-page test. One run failed because the site was rebuilt while it
  ran; another timed out on the internal-link sweep under load, which passed when run alone.
- Crawlers: every page in the sitemap (44) was loaded as Googlebot with JavaScript turned off.
  Each had one visible H1, at least 177 words of content in the HTML, index and follow, a
  self-canonical and alt text on every image.
- SEO and E-E-A-T pass over the built pages: unique titles and descriptions, the shared Person
  on every page, dates and author on every article, links to About and the privacy policy from
  every page, and at least two internal links into every indexable page. The 62 reading-list
  pages are `noindex` and out of the sitemap, as intended.
