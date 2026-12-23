---
title: "The home page title no longer splits Femboy"
summary: "The home page's title kept a width sized for its old, larger lettering, so the word Femboy broke in the middle at tablet and desktop widths. Each line now holds its own words."
description: "The home page title kept a width sized for its old lettering, so Femboy broke mid-word on desktop. Each line now holds its own words."
date: 2026-12-23
slug: home-title-fit
category: fix
keywords:
  - home page
  - accessibility
  - typography
---

The home page's title, "Sammy The Femboy Puppy", is set as two lines: "Sammy The", then "Femboy Puppy", indented. Two rules capped its width in characters: 8.5 in `src/styles/site-home-v19.css` and 9 in the inlined layout-safety styles (`src/lib/layout-safety.ts`). Both were sized for the title's old lettering, up to 7rem. Since the shared heading scale of December 19 set the title at 64px on desktop, that width, less the second line's indent, was narrower than the word "Femboy". The browser broke it mid-word on every desktop page in eight languages, and at 768 and 1024px in Japanese and Chinese.

Both caps are gone. The title now takes the width of its column, and each line still holds only its own words. On a narrow screen the second line can wrap only between "Femboy" and "Puppy", never inside a word. The wording and the two-line layout are unchanged.

## Checks

- `node tools/test-text-fit.mjs`: the 12 split titles it reported in the validation workflow are gone. Run locally on Windows, it also reports nine one-pixel overflows on `/de/community/` at 320px with the largest text settings. That page has no home title, so this change cannot reach it, and the Linux run in the validation workflow, on the same community page, reported none. The workflow run after this push is the one to confirm.
- `npm run test:delivery` 266 passed, after `npm run prebuild` moved the home page's date in the sitemap. `npm run build`, `npm run test:worker` 431 passed, `npm run test:built` 2899 passed, and `tools/audit.py` passed (154 canonical pages).
