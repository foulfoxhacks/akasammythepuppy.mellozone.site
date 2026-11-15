---
title: "The manual moved under a night sky"
summary: "A full redesign of foulfoxhacks.dev: a starfield behind every page, glass panels, a planet for each tool, a signal panel for web work and a timeline of changes. The addresses and content stay the same."
description: "foulfoxhacks.dev is redesigned under a night sky: a starfield, glass panels, a planet for each tool and a timeline of changes."
date: 2026-11-14
slug: deep-space-redesign
keywords:
  - foulfoxhacks.dev
  - The Fox Manual
  - web design
  - redesign
  - developer tools
---

Sammy asked for a full redesign and picked two space-themed developer portfolios as references. The
Fox Manual keeps its name, its numbered sections and every word of its content, but it now sits
under a night sky instead of on paper.

## What changed

- **A sky behind every page.** Stars twinkle and drift a little as you scroll, with the occasional
  shooting star, over a faint nebula. It's decoration only: screen readers skip it, it stops while
  the tab is hidden, and it stands still when your device or Display settings ask for reduced motion.
- **The home page** opens on a badge, the fox in orbit, and Sammy's question, "Why am I doing this
  manually?", over a planet's glowing horizon. The contents list is now a row of five cards.
- **Tools** are glass cards, each with its own planet over the corner, its category, status,
  screenshot, and buttons for its page and its GitHub repository.
- **Web work** is a signal panel: the Furry Con Archives case study first, then the web platforms
  that are also running.
- **Latest changes** run down a timeline beside the live Discord status.
- **The header** is a floating glass bar with the sections in the middle. On a phone the sections
  scroll sideways.
- **Inner pages** keep their reading column. The facts (status, license, source) sit on a glass
  sheet beside it on wide screens and above it on narrower ones, commands sit in a terminal window,
  and known limits sit in a caution panel.
- **Themes.** Deep space is the default. Display settings offer Daylight, High contrast and Match my
  device. They used to be named Paper and Night edition, and the site used to follow your device by
  default.
- **The type** is Instrument Serif for headlines, Inter for text and JetBrains Mono for labels and
  code, all served from this site. Vollkorn is gone.

## Under the hood

- The starfield is one small script, `src/scripts/sky.ts`, drawing on a canvas. The theme tells it
  what colour and brightness to use through two CSS custom properties, so High contrast turns it off
  without any extra code.
- Cards fade in as they scroll into view using CSS scroll-driven animations. Browsers without them
  just show the cards.
- The design adds no third-party requests, and the Content Security Policy is unchanged.

## Verification

- `npm run test:worker` (17 checks) and `npm run test:built` (110 checks) pass, as does `wrangler deploy --dry-run`.
- The home, tools, tool, About and 404 pages were checked through the Worker preview at 375, 1024,
  1280 and 1440 pixels wide, with no horizontal scrolling and no console errors.
- Two problems turned up along the way. At exactly 1024 pixels the wide tables ran past the right
  edge, so the side-sheet layout now starts at 1088 pixels. The planet horizon under the home page
  ended in a hard edge, so its surface now fades into the sky.
- Display settings were checked: Daylight applies at once and survives a reload, and Escape closes
  the panel. Deep space, Daylight and High contrast were each checked on the home page.
