---
title: "A tidier footer"
summary: "The footer's links are now three groups instead of one long row: the site's pages, the places Sammy publishes, and the archive and community links."
description: "The footer links are grouped into three columns on wide screens and wrapping rows on phones, with the same destinations and the same order."
searchTitle: "Footer link groups"
date: 2026-11-11
slug: footer-link-groups
keywords:
  - footer
  - site design
  - navigation
  - Sammy The Femboy Puppy
---

Sammy asked for the footer to be cleaned up. The links were one long row that wrapped wherever it
ran out of room, so related destinations could end up apart and the row was hard to scan.

## What changed

The same seventeen links, in the same order, are now three unlabelled groups of six, six and five:
the header's pages first, then the footer-only ones, so no column runs longer than the others by
more than one link. On a wide screen they
sit in three columns between the rules; on a phone each group becomes a wrapping row, so the footer
stays short instead of becoming a tall list. No headings were added, because a heading would be a new
visible string on every page in every language.

Nothing was removed: Home, About, Work, Projects, Community, Schedule, Live, Connect, Press, Media
kit, Blog, Changelog, Now, Avatars, Buttons, Guestbook and Mello Zone are all still there, and every
footer still carries the same legal links, machine-readable files, social icons, privacy signal and
copyright line.

## Also fixed: back to top on short screens

The home page's back-to-top button appears once you've scrolled past the first 650 pixels. On a
screen shorter than that, it never appeared if the page jumped past that point in one go, which is
how every scroll works with reduced motion turned on, and how a fast flick can work on a phone. The
point it watches now starts at the top of the page, so it can't be skipped.

## Verification

- `tools/test-site-chrome.mjs` still finds the same destinations, in the same order, on every route.
- The footer was checked at phone, tablet and desktop widths in dark and light themes and in the
  longer translations.
- The browser, accessibility and text-fit suites cover every built route after the change.
- `tools/test-site-floaters.mjs` waits for back-to-top to finish appearing on a 320 by 640 phone
  with reduced motion, which it never did before this fix.
