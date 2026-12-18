---
title: "Shorter sections and a phone header that fits"
summary: "Sections are sized to their content, the 320px header no longer overlaps, and two pages describe one primary image each."
date: 2026-12-18
slug: layout-density-and-mobile-header
category: improvement
keywords:
  - responsive layout
  - mobile header
  - structured data
  - page length
---

This is a repair release. The design, imagery, colours, copy and routes are unchanged; sections are sized differently, and three bugs are fixed.

## Less scrolling

The home page's opening scene filled 88% of the screen and kept 4.5rem of extra space above its heading. It now fills 74%, and the name in it is capped at 7rem instead of 8.9rem. The headings of the later sections are capped at 4.4rem instead of 5.6rem, and the space around each section's card, photo and feed is about a quarter smaller. On a tablet a section's card no longer has to be at least 70% of the screen tall, and on a phone each photo is square instead of 4:5.

Inner-page titles were as large as 9rem. They are now capped at 6rem to 6.4rem, and the page, schedule, community and live openings are shorter. The vertical rhythm every flow section shares (`site-flow.css`) dropped from up to 7.5rem to up to 5rem.

Measured on the local build, before and after, in pixels of page height:

| Page | 1366 × 900 | 390 × 844 |
| --- | --- | --- |
| Home | 8,204 → 7,162 | 11,852 → 10,869 |
| About | 9,042 → 8,907 | 12,751 → 12,748 |
| Community | 9,231 → 9,078 | 12,465 → 12,462 |
| Schedule | 5,212 → 4,960 | 5,704 → 5,669 |
| Live | 5,118 → 4,961 | 5,834 → 5,831 |

The first home button now starts at 615px on a laptop (was 703) and 522px on a phone (was 604). Most of every page's height is its text, which this release does not shorten, so the home page is not near the 3,500px and 5,000px targets suggested for it.

## The phone header

The rules that shrink the header buttons and hide the language label on narrow screens still pointed at the header as it was before the language menu and display button moved into one group. They matched nothing, so at 320px the name ran under the language button, and at 390px it broke onto three lines. They now address the group. From 320px to 1366px the name keeps at least 8px clear of the buttons and takes at most two lines; below 360px the buttons are 36px, above the 24px minimum target size.

## Room for the floating buttons

The Ko-fi and Discord buttons are fixed in the bottom corners. At the end of a page they covered the copyright line and the build number. The footer now leaves room under its last row, including the device's safe area.

## One image per primary image

The about and connect pages, in all eight languages, named their own photo as the primary image of the page, but the shared metadata layer merged that over the share card and left the card's address as `contentUrl`. Each `ImageObject` therefore described a 1920 × 1080 WebP and a 1200 × 630 JPEG at once. A page that names its own primary image now keeps it whole.

## Checked, and left alone

- `robots.txt` line 77 is the first `Content-Signal` line, in the search-engine group. Google reports directives it does not know; the line is the site's stated AI-training reservation and stays.
- The video sitemap is empty while there is no recorded stream to list. The release audit requires it to be advertised, and the live-status job fills it.
- All 92 pages that have language versions list every version, themselves and `x-default` with `hreflang`, and each listing is returned by the page it names. All 225 indexable pages are self-canonical.
- Breadcrumb lists on every built page number their items from 1, name each one and link every item but the last.

## Regression check

A new browser check, run with the accessibility suite, loads the home and about pages at 320, 360, 390 and 768px and fails if the name touches a header button, takes more than two lines, a header button is smaller than 24px, or the page scrolls sideways; it also fails if a corner button covers the footer's last row. Against the previous release it failed on both the header and the footer.

## Verification

On the local build: the delivery checks (263 passed), the build, the Worker tests, the built-output checks (2,827 passed), the release audit, the browser suite and the accessibility suite all passed. Lighthouse on all 149 sitemap pages scored 96 to 100 for performance, 100 for accessibility, 96 to 100 for best practices and 100 for SEO, with no layout shift; the slowest largest paint was the home page's, at 2.7 seconds. The interaction suite failed on this build and on the previous one, at a different step each time, and is recorded in the regression log for its own fix. The live site and Search Console cannot confirm anything until this is deployed and recrawled.
