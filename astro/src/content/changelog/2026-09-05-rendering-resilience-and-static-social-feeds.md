---
title: "Rendering resilience and build-rendered social feeds"
summary: "Reveal motion now fails open, one script owns section visibility, and locally cached social cards are included in the initial Astro HTML."
date: "2026-09-05"
slug: "rendering-resilience-and-build-rendered-social-feeds"
keywords:
  - "rendered HTML"
  - "static social feeds"
  - "animation resilience"
  - "TikTok"
  - "Instagram"
  - "Bluesky"
  - "YouTube"
  - "Astro build"
---

## Reveal and loader resilience

- Removed the second overlapping reveal observer from the motion script.
- Kept reveal visibility under the main interaction script so one system controls the `reveal` state.
- Changed hidden reveal styling to activate only after the observer is installed. If either external script fails, the authored page content remains visible.
- Added a timed reveal fallback after observer setup.
- Added an idempotent loader finish state, direct completion when the Web Animations API is unavailable, and a final loader watchdog.

## Static social-feed HTML

- Added an Astro build renderer for the locally cached TikTok, Instagram, Bluesky, and YouTube data.
- Included homepage feed cards and the categorized Work feed cards in the initial rendered HTML.
- Preserved the existing platform headings, official profile links, card text, preview images, alternative text, dimensions, and dates.
- Kept the browser feed renderer as a fallback when build-rendered cards are not present.
- Stopped the browser from fetching and replacing the local feed when the complete build-rendered version is already available.

## Release verification

- Extended the release audit to require at least one build-rendered card in every social-feed container.
- Extended the audit to validate substantive Blog and Changelog entry routes along with the nine main canonical routes.
- Backfilled the public changelog from verified repository history, grouping recurring automated feed refreshes instead of creating thin duplicate entries.
- Aligned the GitHub validation workflow with `astro/public/robots.txt` as the crawler-policy source, required the built file to match it exactly, and connected CI to the Worker regression tests.

## Page-specific search topics

- Added evidence-backed Schema.org keywords to each canonical page and published content entry.
- Kept each topic set limited to subjects already present on its page without changing the visible page language.
