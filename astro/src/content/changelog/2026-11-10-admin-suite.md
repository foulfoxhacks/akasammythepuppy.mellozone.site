---
title: "The admin panel gets site controls, an SEO section and a content library"
summary: "The admin panel now has a WordPress-style sidebar with Content, SEO and Settings. Sammy can put up a site-wide announcement and close the guestbook without a rebuild, and IndexNow submissions finally use the right key."
description: "The admin panel adds Content, SEO and Settings: a site-wide announcement, a guestbook switch, an SEO audit of every page and IndexNow."
searchTitle: "Admin panel: site controls, SEO and content"
date: 2026-11-10
slug: admin-suite
keywords:
  - admin panel
  - site settings
  - SEO audit
  - IndexNow
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The admin panel grew from a dashboard into something closer to a WordPress admin, built for this
site. Its sections sit in a sidebar, grouped as Site (Overview, Content, SEO and Settings),
Community (Guestbook and Reports) and Platforms (Connections). On a phone the sidebar becomes one
scrolling row.

## Settings: site controls without a rebuild

- **An announcement bar.** Sammy can write a short message, with a link if wanted, and turn it on
  or off. It shows at the top of every page, in every language, within about 15 seconds.
- **A guestbook switch.** Closing the guestbook replaces its form with a short note and turns new
  messages away. Approved messages stay up.

These settings are kept in the site's database and added to each page as it's served. The page's
cache tag changes with them, so nobody keeps seeing a page from before a change.

## SEO: every page as search engines see it

Each build now measures every page: its title and description, whether it points to itself as the
canonical page and asks to be indexed, how many main headings it has, and whether it has a share
image and structured data. The SEO section lists all 153 pages and flags anything outside the
site's rules. The only one flagged right now is one blog post whose title is a character over
60. The post keeps the title Sammy wrote, and the section just points it out.

The same section links to Google Search Console, Bing Webmaster Tools, PageSpeed Insights and the
Rich Results Test. Its **Tell search engines** button sends recently changed pages to IndexNow,
which Bing, Yandex, Seznam and Naver read.

## IndexNow was using the wrong key

While building that button, we found that the site's automatic IndexNow submissions had always used
a key with no matching file on the site. IndexNow accepts a submission first and checks the key
afterwards, so every run looked successful while the search engines couldn't verify it. The
script and the new button now use the key the site actually serves.

## Content: every post in one place

The Content section lists every blog post and changelog entry with its date, status, search title
and description lengths, and an Edit on GitHub link. Saving there publishes the change. Editing
and publishing from inside the panel come next.

## Verification

- `tools/test-site-settings.mjs` checks that settings fall back to safe defaults, that an
  announcement's link can only be a page on this site or an https address, that everything shown
  is escaped, that a closed guestbook refuses messages, and that IndexNow uses the key whose file
  the site serves.
- `tools/test-feed-pages.mjs` runs the real Worker in Miniflare with a real database. It checks
  that pages are unchanged with the settings off, that the announcement appears in every language
  without touching anything else, that the guestbook form gives way to the note, and that the cache
  tag never lets a browser keep an old page.
- `tools/test-admin-connections.mjs` checks every new section: the report is never served as a
  file, settings need a session, a rejected setting keeps what was typed, and IndexNow is sent
  only by a button press.
- The new sections were checked in Chrome at 1280, 768, 375 and 320 pixels wide, with no sideways
  scrolling and every control at least 24 pixels.
- The committed snapshot of what search engines see, `tools/indexing-surface.json`, was refreshed
  on purpose for this entry's new page.
- The Validate sequence passed before release, including the browser and accessibility suites.
