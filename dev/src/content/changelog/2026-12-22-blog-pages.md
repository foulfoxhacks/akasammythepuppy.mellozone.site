---
title: "Blog pages, reading feeds and Mello Zone articles"
summary: "The blog pages through its reading list at /blog/2/ and on, the home page and blog open with sideways feeds, Mello Zone articles are shown in full, and Web work has a 3D model."
description: "foulfoxhacks.dev pages its reading list, adds sideways reading feeds, shows Mello Zone articles in full and draws a layered 3D model beside Web work."
date: 2026-12-22
slug: blog-pages
keywords:
  - foulfoxhacks.dev
  - blog
  - Mello Zone
  - three.js
---

## The blog's pages

The reading list now runs a dozen entries a page, newest first: `/blog/` is the first page, and
`/blog/2/`, `/blog/3/` and on hold the rest (`src/lib/blog-pages.ts`, `src/components/BlogIndex.astro`).
Each page is laid out like a documentation site. A sidebar, held in view, lists every page by the
days it covers, with the current one marked, and the topics with their counts. Under the entries, a
pager leads to the newer and older pages by their days. `/blog/1/` answers a 301 to `/blog/`. Only
the first page is indexed and in the sitemap. The later pages list entries whose own pages are kept
out of search, so they are `noindex, follow`, and crawlers still reach every entry through them. An
entry's address is never only digits, so it can never take a page's address. The build fails if two
pages ever would.

## Sideways reading feeds

The home page's "On the blog" row was three cards in a four-card grid. It is now a feed of the twelve
newest entries, one source at a time so no busy feed fills it, running the full width of the section
(`src/components/FeedRail.astro`). `/blog/` opens with two of the same feeds: the newest across every
source, and the Mello Zone community's. Every card is in the HTML. The row scrolls by swipe, by its
scrollbar, drawn in the accent colour, and by keyboard, since the row takes focus. Back and forward
buttons are added by `src/scripts/feed.ts`. Cards glide in from the right as they scroll into the row,
with CSS scroll-driven animation along the row. With reduced motion, from the device or from Display,
they are simply there.

The step-in on the home sections now also respects the site's own Reduce motion setting, not only the
device's.

## Mello Zone articles in full

With Sammy's approval on December 22, 2026, the entries from Mello Zone's own blogs (mellozone.site
and blog.mellozone.site) now carry their whole article on their page here, with an "On this page"
list of its sections and a reading time. No other source is copied. Their pages still show the title,
banner and a link to the original.

The weekly sync copies each article into `src/data/feed-articles.json`, which records `polledAt` and
is held to the reading list's ten-day budget by `npm run check:freshness`. `tools/lib/article.mjs`
rebuilds it from an allowlist. Only text structure is kept: paragraphs, headings, lists, tables,
quotes, emphasis and code, and links with a web address. Scripts, styles, images, embeds, forms and
navigation are dropped with their contents, and no attribute survives but a link's checked address.
Nothing on the article page can run or load from Mello Zone. The article's own "Table of Contents",
whose links jump around the source page, is left out in favour of this page's list. The pages stay
`noindex`, so the original is the one search engines index. The privacy policy and `AGENTS.md`, rule
18, now say so.

## Web work

The Web work section on the home page has a model beside its title: a website drawn as four
see-through layers, from the edge it is served from up to the page and its layout, in the site's ink,
copper and green on a transparent canvas (`src/scripts/layers/index.ts`). The layers pull apart as the
section scrolls through the window, as the insignia at the top of the page does. Like the projects
ring, it is decoration over content that stands on its own. The canvas is hidden from screen readers,
three.js loads only when WebGL works, the visitor has not asked to save data and the section is near
the window, and it draws only while on screen. It is left off narrow screens.

## Checks

- `npm run test:tools`: 20 passed, including new tests that the article allowlist strips scripts,
  event handlers, images, frames, classes, ids and `javascript:` links, balances stray tags, drops the
  article's own contents list, and that only the two Mello Zone sources are marked `fullText`.
- `npm run test:worker`: 19 passed, including `/blog/1/` redirecting to `/blog/`.
- `npm run build`: 114 pages. `npm run test:built`: 588 passed, including new tests that the reading
  list pages a dozen at a time with each page linking every other and its neighbours, only `/blog/`
  indexed and in the sitemap, that every Mello Zone entry shows at least nine tenths of its article's
  words with no script, image, frame or inline style, that no other source's page carries an article,
  and that the home page and blog feeds have their cards in the HTML and scroll by keyboard.
- `npm run check:freshness`: every data file, `feed-articles.json` included, inside its budget.
- Playwright against the local Worker preview: 463 passed, axe included.
- In the browser at 1440 and 375 pixels wide: the feeds scroll and their buttons switch off at the
  ends, the blog's pages and pager work, a Mello Zone article shows in full with its section list, the
  page never scrolls sideways, and the console is clean.
