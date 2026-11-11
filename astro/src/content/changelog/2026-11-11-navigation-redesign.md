---
title: "A new navigation bar"
summary: "The navigation bar was redesigned: rounded pill links in two groups, with Sammy's avatar and the two-line name, Sammy The Femboy Puppy over Creator Page, in the middle on wide screens."
description: "The navigation bar now has rounded pill links in two groups, with Sammy's avatar and name centred between them on wide screens."
searchTitle: "New navigation bar"
date: 2026-11-11
slug: navigation-redesign
keywords:
  - navigation
  - site design
  - Sammy The Femboy Puppy
---

The bar at the top of every page has a new layout, which Sammy asked for, modelled on the header
of anthropic.com with Sammy's own avatar and name in place of its wordmark.

## Wide screens

About, Work, Projects and Community sit on the left as rounded pills. Schedule, Live, Connect and
Join Discord sit on the right, followed by the language menu and display settings. Sammy's avatar
and the two-line name, **Sammy The Femboy Puppy** over **Creator Page**, sit in the middle. The
page you're on is the highlighted pill.

The name only moves to the middle when everything fits around it. That is measured in the page's
own language and at the text size chosen in display settings, so a longer translation or larger
text keeps the links in one row beside the name instead of overlapping it.

## Smaller screens

On a small laptop or a tablet held sideways the pills tighten and the avatar stands alone, with the
name still read out by screen readers. On tablets and phones the menu button and its drawer work as
before. The home page now uses the same bar as every other page on wide screens, rather than
hiding its links behind the menu button.

## Verification

- The header was checked at 320, 375, 768, 940, 1024, 1152, 1280, 1440 and 1920 pixels, in dark and
  light themes and in German and Russian, with no overlapping pills and no sideways scrolling.
- `tools/test-site-chrome.mjs` still finds the same navigation, in the same order, on every route.
- The Validate sequence passed before release, including the browser and accessibility suites.
