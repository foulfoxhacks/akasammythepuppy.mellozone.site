---
title: "Work, Projects and Avatars read as one page each, and pages style faster"
summary: "The Work page now leads with skills and the work itself, keeps the résumé together at the end and shows the three latest posts instead of four full feeds. Projects and Avatars end with Where to next?, the avatar gallery has no stranded card, and the light and high-contrast theme rules now load only for visitors who use them."
description: "Work, Projects and Avatars move onto the shared page layout, and theme overrides now load only for light or high-contrast visitors."
searchTitle: "Work, Projects and Avatars on the shared page layout"
date: 2026-12-01
slug: work-page-flow
keywords:
  - website
  - design
  - performance
  - Sammy The Femboy Puppy
---

The third part of the site-wide layout rework, after the home page (2026-11-18) and the About page
(2026-11-26).

## What changed

- **Work, in one order.** Skills and How I Build first, then the work itself: Streaming, VRChat,
  Development, Community projects and Music & Experiments. Latest Content follows, and the résumé
  (Professional Experience, Certifications & Credentials, Education) is kept together at the end on
  one tinted band. The section links under the title follow the same order.
- **Three latest posts, not four feeds.** The page used to repeat every TikTok, Instagram, Bluesky
  and YouTube post the home page has. It now shows the same three cards as the home page, the
  newest post from each source, still rendered into the page when it is built and refreshed by the
  Worker.
- **Even spacing and grids.** Every section has the same padding and a hairline between, instead of
  each its own margins. The six skills sit in two rows of three, the four smaller development
  projects in two rows of two (one used to sit alone), the three community-night photos side by
  side, and the avatar cards, Mello Zone and radio photos are held to a sensible height.
- **Avatars:** ten avatars in five even rows of two (image beside text on wide screens), instead of
  rows of three with one card left alone. **Projects:** the category buttons no longer split "03"
  over two lines on phones.
- **Where to next?** Work, Projects and Avatars now end with the shared onward links.
- At 1440px wide the Work page is 13,932px tall, down from 16,589; Avatars is 3,645px, down from
  4,322.

No sentence was reworded and none was added, so the translations need nothing new. The per-platform
feed headings ("TikTok: Sammy in Motion" and the others) and the YouTube Shorts list left the page
with the feed copies they introduced; those posts are on the home page and on each platform.

## Faster style work on every page

A profile of the Work page found the style and layout cost was not JavaScript, and of the stylesheet
features suspected (the light and high-contrast overrides, `text-wrap: pretty`, `:has()` rules,
blurs and backdrop filters, web fonts) only the theme overrides made a measurable difference: about
900 rules that every element was matched against, although a visitor on the default dark theme never
uses them. Without them, style recalculation took about 40% less time.

Each page's stylesheet is now split when the site is built: the dark design in the page's own sheet,
and the light and high-contrast rules in one small sheet each, which the display settings script
adds the moment a light or high-contrast theme is chosen (before the first paint, so the page never
shows the wrong theme). The Work page's stylesheet went from 168 KB to 78 KB for dark-theme visitors.

On a local Lighthouse run (phone, three runs each) the Work page scores 95 to 97, up from 90 to 93,
with its total blocking time down from 280–750 ms to 90–155 ms; About and Live score 97 to 99.

## Verification

Screenshots at 1440, 1024, 768 and 375px, and the full release sequence: delivery, Worker and
built-page tests, the release audit, and the browser, accessibility, text-fit and theme suites (every
page in light and high contrast) against a local preview. Lighthouse figures are in the regression
log.
