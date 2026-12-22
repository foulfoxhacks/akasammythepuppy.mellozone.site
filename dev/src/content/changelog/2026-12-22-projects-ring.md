---
title: "The projects I'm building, on a ring"
summary: "The home page's featured projects now sit on a three.js ring of picture plates you can drag, step through or scroll, with one write-up below it instead of a second list."
description: "foulfoxhacks.dev's featured projects become a draggable three.js ring of picture plates, with each project's write-up in HTML and text that slides in on scroll."
date: 2026-12-22
slug: projects-ring
keywords:
  - foulfoxhacks.dev
  - three.js
  - home page
---

At Sammy's request, "The things I'm building" on the home page is now one interactive section.

## What changed

- **A ring of plates.** Each featured project is a plate on a ring drawn with three.js
  (`src/scripts/orbit/`). The plate carries the project's own picture, the same screenshot or
  diagram as its project page, with its category, name and status under it. The plates take the
  current theme's colours, in both paper and obsidian, over the page's drafting grid.
- **Interaction in the ring.** Drag to turn it, use Previous and Next, or scroll: the ring rests on
  each plate, then turns to the next. A click turns a plate to the front; a click on the front
  plate opens its project page.
- **No second list.** The separate write-ups under the ring are gone. The write-up for the plate
  at the front (summary, status, platforms, languages, latest release and links) shows under the
  ring. All six write-ups are still in the page's HTML, so search engines, screen readers and
  keyboards get every one; without WebGL, with Save-Data on, or if the ring fails, all six are
  listed in full with their pictures.
- **Text slides in.** On the home page, section titles and text blocks slide in from the left as
  they reach the window, each lower block after the one above. With reduced motion nothing moves,
  and without JavaScript everything is simply there.

## Checks

- `npm run test:built`: 229 passed, including a new check that every featured write-up and plate
  picture is in the built page and that the projects are not listed twice.
- `npm run test:worker`: 18 passed. `npm run test:tools`: 12 passed.
- Playwright against the local Worker preview: 178 passed, including axe and phone, tablet and
  desktop widths for every route.
- Checked by eye in the preview at 1600, 1280 and 375 pixels wide, in the light theme, with no
  console errors and no sideways scrolling.
