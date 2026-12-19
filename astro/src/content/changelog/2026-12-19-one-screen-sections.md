---
title: "Home sections that fit one screen"
summary: "Home sections now fit about one screen, longer copy folds behind Show more on smaller screens, the changelog groups by month, and phone images are lighter."
date: 2026-12-19
slug: one-screen-sections
category: improvement
keywords:
  - responsive layout
  - page length
  - image weight
  - changelog
---

This continues the December 18 repair release. The design, imagery, copy and routes are unchanged.

## One screen per section

The home page's scenes, feed and links were resized so that each fits in about one screen below the header. The photo and card of each scene now share the width more evenly on desktop, the feed cards are shorter, and on a tablet or phone the feed scrolls sideways instead of stacking.

On tablets, phones and short laptop screens, each scene shows its first paragraph and a **Show more** button; the rest of the copy, the quote and the link list are one tap away. Nothing is removed from the page: the text stays in the HTML for search engines and screen readers, and the button is translated into all seven languages. On a wide, tall screen everything is shown, as before.

Measured on the local build, a section's height divided by the visible screen (1.00 is exactly one screen):

| Screen | Largest section |
| --- | --- |
| 1366 × 900 | 1.04 (feed) |
| 1280 × 720 | 1.19 (feed) |
| 768 × 1024 | 0.97 |
| 390 × 844 | 1.11 (community) |

The whole home page is now about 6,150px tall at 1366 × 900 (8,204px before December 18, 7,162px after it) and about 6,550px at 390 × 844 (11,852px, then 10,869px).

## The changelog page

The changelog listed every entry as a full card. Entries are now grouped by month: the latest month is open, and earlier months open with a tap and show how many updates they hold. The page went from 28,686px to 5,483px tall at 1366 × 900, and from 40,273px to 7,989px on a phone. Every entry keeps its own page and link.

## Lighter images on phones

On tablets and phones, the about, live and community scenes show a wide 2:1 band of their portrait. They now load a band cropped to that shape instead of the full portrait. On a 390px phone the home page's images went from 438 KB to 263 KB; the first image, the opening portrait, is unchanged.

No duplicate pages were found: the largest overlap between two pages' text was 38.5% (avatars and work), and no changelog entries share a title.
