---
title: "A new favicon, and social cards with Sammy's own art"
summary: "Sammy drew a new character portrait. It is now the site's favicon and app icon, and every main page shares with its own card instead of one generic image. /favicon.ico also exists now, which browsers and crawlers ask for by name."
description: "Sammy's new character art is now the site's favicon and app icon, and each main page gets its own social card instead of one generic image."
date: 2026-11-04
updated: "2026-11-04"
slug: favicon-and-social-cards
keywords:
  - favicon
  - Open Graph
  - social cards
  - character art
  - Sammy The Femboy Puppy
---

Sammy drew a new character portrait and asked for it to replace the favicon and the generic image
shown when a link to the site is shared.

## What changed

- **The favicon is Sammy's face,** cropped close and set in a circle, because a whole portrait turns to
  mush at 16 pixels. Candidates were compared at real tab sizes on light and dark tabs.
- **App icons use the head and ears,** where there is room for them, on a solid background, because
  phones show transparency as black.
- **Twelve social cards replace one generic image.** The home page, About, Work, Projects, Community,
  Schedule, Live, Connect, Press, Media kit, Blog and Changelog each share with their own card.
  Translated pages share their English card. Privacy, Terms and the error page use the main card.
- **`/favicon.ico` and `/apple-touch-icon.png` now exist.** Both answered 404, and browsers and crawlers
  ask for them by name.
- **Press and Media kit** used a photo as their share image, and now use their cards. The photos are
  still in the press kit.

## Under the hood

- `tools/build-brand-images.mjs` makes every icon and card from one master copy of the art, so a new
  drawing means one command. The cards use only names the site already shows.
- The old v8 icons stay in place, because foulfoxhacks.dev still uses them.

## Verification

- The favicon was compared at 16, 32, 48 and 96 pixels on light and dark tabs.
- Each card was reviewed as an image for legible text and clean edges, and each is under 100 KB.
- Every page was checked for share tags that point at a real file, and the crawler snapshot was
  reviewed before it was updated.
- The Validate sequence passed before release.
