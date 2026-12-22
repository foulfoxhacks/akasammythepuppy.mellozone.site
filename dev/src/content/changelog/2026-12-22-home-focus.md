---
title: "UnityCord and Ametherian join the home page"
summary: "The home page's featured work now shows UnityCord Presence and Ametherian in place of MelloCord and SEO-INDEX VariScripts, which leave the home page but keep their project pages."
description: "UnityCord Presence and Ametherian replace MelloCord and SEO-INDEX VariScripts in the featured work on the foulfoxhacks.dev home page."
date: 2026-12-22
slug: home-focus
keywords:
  - foulfoxhacks.dev
  - UnityCord Presence
  - Ametherian
---

At Sammy's request, the projects featured under "The things I'm building" changed:

- **In:** UnityCord Presence and Ametherian, marked as focus projects in the shared project records
  (`astro/src/data/projects.json`).
- **Out:** MelloCord and SEO-INDEX VariScripts. They no longer appear anywhere on the home page,
  including the collection below the featured work, but keep their pages under `/tools/` and their
  place in the project list.

The home page's description and keywords name the new pair, and the Technical SEO capability now
points to Rank Math for Next.js. The footer's Building column follows the focus projects, so it
changed with them.

## Checks

`npm run test:built` and `npm run test:tools` in `dev/`, and `npm run test:delivery` in `astro/`
(the shared records), all passed; in the preview both new projects render with their pictures.
