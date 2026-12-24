---
title: "December 18 layout: photos and cards no longer overlap"
summary: "With the December 18 layout restored, each home photo still sat under part of its card on desktop. The photo and card now sit side by side, at their December 18 sizes. Two headings that sat away from their labels are back under them."
description: "Home photos and cards no longer overlap on the restored December 18 layout; two headings sit under their labels again."
date: 2026-12-24
slug: dec-18-layout-overlap
category: fix
keywords:
  - layout
  - home page
  - responsive design
---

The restored December 18 layout gave each home section's photo columns 1 to 7 of a 12-column grid and its card columns 6 to 12, so at 1920px the card covered about 300px of the photo, and each heading was pulled out to the card's left edge. This is the overlap in Sammy's screenshot.

Only that changed. The photo now takes five columns and the card the same seven as before, with a gutter between them. The headings, text, spacing and photo sizes are all December 18's: the photo still stays in view while you scroll past its taller card, and keeps its slight tilt. The heading starts with the card's text. The home page is the same height as before, 8,789px at 1920 × 873. Tablets and phones are unchanged.

Two headings also sat away from their labels:

- **Home, Latest creator content:** the "TikTok • Instagram • Bluesky" label sat at the top of the right-hand column while the heading sank to the bottom of the left. The label now sits above the heading, and the intro starts level with it.
- **Schedule, Take the schedule with you:** the gap between the two columns also applied between the label and the heading. The heading now sits directly under its label.

## Checks

- Rendered at 1920 × 873 and 1366 × 768: no photo and card overlap in any of the four sections.
- `npm run test:delivery` 266 passed, `npm run build`, `npm run test:built` 2,983 passed, `tools/audit.py` (161 pages) passed.
