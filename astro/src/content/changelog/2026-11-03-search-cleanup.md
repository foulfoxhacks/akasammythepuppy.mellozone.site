---
title: "A search clean-up across every language"
summary: "Search Console and an Ahrefs audit found a broken profile record on translated press pages, missing language links, an invalid blog record and snippets too long to show. All are fixed, and changelog entries now link to their neighbours."
description: "Fixes for a broken profile record on translated press pages, missing language links, an invalid blog record and over-long snippets, plus entry-to-entry links."
date: 2026-11-03
updated: "2026-11-03"
slug: search-cleanup
keywords:
  - structured data
  - hreflang
  - meta descriptions
  - Search Console
  - Sammy The Femboy Puppy
---

Sammy asked for a check that nothing is holding back any page, with a Search Console report and an
Ahrefs audit to go on.

## What was wrong, and what changed

- **"Missing field mainEntity" on `/zh-cn/press/`.** A translated page's structured data named the
  translated address, but the markup on its `<body>` still named the English one, so Google read a
  second, incomplete profile. It would have reached every translated press page. Each translated
  page now names itself in both places.
- **The invalid blog record.** `/blog/` was typed `Blog`, a type that cannot carry the primary image
  property it had. It is now a collection page as well.
- **Language links.** English-only pages named their language but no default, which is what the
  x-default warning was about. Blog posts, changelog entries, project guides, the media kit and
  the two indexes all have one. The home page and projects hub also stop declaring English twice.
- **Mello Zone's organization record** now carries the logo and profiles that mellozone.site
  publishes in its own record.
- **Snippets that ran long.** Changelog entries can now give a shorter search title and description
  while the page keeps its full title and summary, and a new entry that needs one fails the build
  without it. Three English page descriptions were trimmed with Sammy's approval, and translated
  titles and descriptions that ran long were tightened, so they show in full in search results.
- **Pages with one link in.** Each changelog entry now links the one before and after it, as well
  as being linked from the index.

## The ticker can come back

Closing the Keep Android Open ticker hides it for 30 days in that browser, and a refresh does not
bring it back. Display settings now has a **Show the Keep Android Open message** switch, and Reset
turns it back on.

## Left as they are, on purpose

- **Product schema on project guides.** They are source code, and are marked up that way. Product
  markup needs offers or ratings the projects do not have.
- **Short descriptions in Japanese and Chinese.** Ahrefs counts characters, and those scripts say
  more per character; a longer description would be cut off.
- **Noindex pages and redirects.** These are the pages meant to stay out of search, and the normal
  redirects to the canonical address.

## Verification

- A scan of all 135 built pages found no description over 160 characters, no page without x-default,
  no duplicate language links, no `itemid` that differs from its page, and no incomplete profile or
  organization record. One title is 61 characters: Sammy's own blog post title, left as written.
- `test-i18n` now fails on any translated page that names another page; it failed in all seven
  languages without this fix.
- The crawler snapshot's 196 differences were reviewed before it was updated. None touches a robots
  or canonical signal.
- The ticker switch was driven in a browser: closed, reloaded, turned on, off and on again, with the
  countdown running and the saved choice following each time.
- `test:browser` had 0 failures across 58 routes, and `test:a11y` had 0 failures across 280 responsive
  checks, with text fitting on 136 routes.
- Search Console's own validation can only run once this is live.
