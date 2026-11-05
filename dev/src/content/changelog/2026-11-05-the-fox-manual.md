---
title: "The site became a printed manual"
summary: "foulfoxhacks.dev now reads like a printed field manual, with numbered sections, figures, margin notes and a contents page in place of the dark panels."
description: "foulfoxhacks.dev is now The Fox Manual: a printed field manual with numbered sections, figures and margin notes."
date: 2026-11-05
slug: the-fox-manual
keywords:
  - foulfoxhacks.dev
  - The Fox Manual
  - developer tools
  - web design
  - Sammy The Femboy Puppy
---

The last design still looked like a lot of other sites: gradient headlines, small uppercase labels,
chips and cards. Sammy chose a printed field manual instead, so the site now reads as one book, The
Fox Manual.

## What changed

- **Numbered sections.** Tools, case studies, About, the blog and the changelog are sections 1 to 5,
  and each tool has its own number inside section 1. The numbers come from one list, so the contents,
  headings and figure captions can't disagree.
- **The home page** is a title page with a real contents list, then the manual's first section. It
  still opens on Sammy's own question, "Why am I doing this manually?"
- **Tool pages** keep their addresses, install steps and known limits. Facts like status, license and
  source now sit in a margin note beside the text.
- **About** is shorter. It keeps the developer record and links to the
  [creator site](https://akasammythepuppy.me/about/) for the whole story, so less of it repeats that
  page.
- **Paper or night.** The site follows your device, and Display settings offer Paper, Night edition
  and High contrast. Images print in grey to suit the page.
- **The type** is Vollkorn, served from this site.

## Under the hood

- The stylesheet is now part of each page, which removes the one request that held up rendering.
- The bento grid is gone, along with the component that built it.
- The portrait on the home and About pages picks a larger image when it's shown large. Lighthouse
  caught the 192-pixel file being stretched to 356 pixels on About.

## Verification

- `npm run test:worker` (17 checks), `npm run test:built` (100 checks) and `wrangler deploy --dry-run`.
- `test:built` failed twice on the way. A slash I hadn't escaped stopped the test file from loading,
  and its language check still expected `en` after the pages moved to `en-US`, matching the creator
  site.
- Eleven page types were checked in Chrome at 1280, 768, 375 and 320 pixels wide, in Paper and Night
  edition, with no console errors and no horizontal scrolling.
- The Display settings panel was checked in Chrome: it opens, a theme change applies and survives a
  reload, and Escape closes it. The first Tab stop is the skip link.
