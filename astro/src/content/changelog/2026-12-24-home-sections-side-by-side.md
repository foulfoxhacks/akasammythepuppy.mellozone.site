---
title: "Home photos and cards sit side by side again"
summary: "On desktop each home section's card covered a third of its photo, the photo ran below the card, and the two were tilted against each other. They now sit side by side at the same height, lined up with the feed. Two headings that had drifted away from their labels are back under them."
description: "Home photos and cards no longer overlap on desktop; the feed and schedule headings sit under their labels again."
date: 2026-12-24
slug: home-sections-side-by-side
category: fix
keywords:
  - layout
  - responsive design
  - home page
---

The December 19 layout work put each home section's photo in columns 1 to 6 of a 12-column grid and its card in columns 5 to 12, so the two overlapped by design. On a laptop that read as a collage. On a wide screen it did not: at 1920px the card covered a third of the photo, the photo ran about 300px below the card's end, both were tilted by about a degree in opposite directions, and each heading was pulled out past the card's left edge. The About, Watch me live, Community and Creator projects sections all did this.

## Home sections

- The photo and the card now sit side by side, five columns of photo and seven of card, with a gutter between them and no overlap. Neither is tilted.
- The photo is exactly as tall as the card, cropped to fit, so neither runs past the other. The card's text sets the height, not the photo.
- The heading starts inside the card, level with its text.
- The four sections and the official links share the feed's width. Their edges line up with the posts above and below on every desktop screen, and they stop widening past 92rem.
- Tablets and phones are unchanged: the photo still sits above the card.

## Two headings back under their labels

- **Home, Latest creator content:** the "TikTok • Instagram • Bluesky" label sat at the top of the right-hand column while the heading sank to the bottom of the left one. The label now sits above the heading, and the intro starts level with the heading. On short laptop screens, Show more now sits under the intro, not above it.
- **Schedule, Take the schedule with you:** the gap meant to separate the two columns also applied between the label and the heading, which put about 110px of empty space between them. The heading now sits directly under its label. On phones the links keep their space below the heading.

## Checks

- The home page was rendered at 1366 × 768, 1920 × 873 and 2560 × 1300 in the dark theme, and at 1920px in the light theme. Every photo and card now starts and ends on the same lines, with no overlap. At 1920px the home page is 6,410px tall (6,229px before), because the cards are a little narrower.
- `npm run test:delivery` 266 passed, `npm run build`, `npm run test:worker` 431 passed, `npm run test:built` 2,947 passed, `tools/audit.py` (158 pages), `npm run test:a11y` (478 responsive checks, text fit and themes on 235 routes, 136 header checks) and `npm run test:browser` (157 routes, 0 failures) passed.
- On the live site after deployment, at 1920 × 873 in the dark theme, the About photo and card sit side by side and end on the same line, with the heading inside the card, and the pages load with no console errors.
