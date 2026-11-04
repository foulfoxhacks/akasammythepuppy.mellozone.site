---
title: "The developer guides move to their own site"
summary: "Sammy's software guides and the Furry Con Archives case study now live on Sammy's developer site. Their old addresses redirect there permanently, and the translated Projects page stays here as the bridge to them."
description: "Sammy's software guides now live on foulfoxhacks.dev. Old addresses redirect permanently, and Projects stays as the translated bridge."
date: 2026-11-03
updated: "2026-11-03"
slug: developer-guides-move-to-foulfoxhacks-dev
keywords:
  - foulfoxhacks.dev
  - developer projects
  - permanent redirects
  - site structure
  - Sammy The Femboy Puppy
---

Sammy decided that this site is who Sammy is and that foulfoxhacks.dev is where the software lives.
Search Console showed people looking for specific tools and fixes, and those pages sat in positions
9 to 15 on a site mostly known for creator work, so the guides now have a home built for them.

## What changed

- **Seven guides moved.** The six software guides now live at `foulfoxhacks.dev/tools/`, and the
  Furry Con Archives case study at `foulfoxhacks.dev/case-studies/`. Each old address answers with a
  permanent redirect to its new one, keeping any query string.
- **Projects stays**, in all seven languages, as the bridge: its cards and its structured list now
  lead to the guides on the developer site.
- **Links followed them.** The Work page, Press page, Markdown versions, `llms.txt` and earlier
  changelog entries point straight at the new addresses, so no link here goes through a redirect.

## Under the hood

- The seven addresses joined `MOVED_PATHS` in the Worker and left the indexable list and the
  sitemap. `tools/test-moved-paths.mjs` allows a target on foulfoxhacks.dev, whose own build checks
  that the page exists.
- `tools/indexing-surface.json` was rewritten for this intended change.
- `PROJECT-DISCOVERY.md` records the new home. Project records stay in `src/data/projects.json`,
  which both sites read.

## Verification

- Before release: 208 delivery checks, 90 Worker checks, 1,655 built checks and the release audit;
  no failures across 52 routes in the browser suite; and 268 responsive checks, text fit and both
  themes on 130 routes in the accessibility suite.
- The accessibility suite first failed on two things this change caused, both fixed: a title too
  wide for a phone, and a rewritten code span in an earlier entry, which was restored because a
  changelog entry records the address as it was.
