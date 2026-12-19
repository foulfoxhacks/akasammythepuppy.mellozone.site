---
title: "Home sections that fit one screen"
summary: "Home sections fit about one screen, inner pages share one rhythm, copy folds behind Show more on small screens, and the changelog groups by month."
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

## Inner pages on one rhythm

The work, community, live, avatars and press pages were brought onto the same proportions as the home page: section headings may run wider instead of wrapping onto three lines, cards share one padding, and pictures are capped so that no single image is taller than the screen. On phones, the card grids on the work page and the community posts scroll sideways in one row, as the home feed does; the credentials and experience cards, which hold no links, stay stacked.

Measured on the local build, page height in pixels, before and after:

| Page | 1366 × 900 | 390 × 844 |
| --- | --- | --- |
| Work | 13,501 → 13,010 | 22,066 → 17,037 |
| Community | 9,078 → 8,387 | 12,462 → 11,261 |
| Live | 4,961 → 4,888 | 5,831 → 5,689 |
| Avatars | 3,479 → 3,479 | 9,321 → 5,569 |
| Press | 6,686 → 5,880 | 10,434 → 9,409 |

Several work and community sections still run past one screen, because they hold several projects or records each; those are not claimed to fit.

No duplicate pages were found: the largest overlap between two pages' text was 38.5% (avatars and work), and no changelog entries share a title.
