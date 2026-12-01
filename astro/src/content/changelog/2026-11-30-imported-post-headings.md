---
title: "Imported posts keep a tidy outline"
summary: "Section headings in posts imported from another site now start right under the post's title, so screen readers and search engines read an outline with no skipped levels."
description: "Imported blog posts now start their section headings at the right level, fixing a skipped heading level in Grand Theft Fursuit Design."
searchTitle: "Imported posts keep a tidy outline"
date: 2026-11-30
slug: imported-post-headings
keywords:
  - website
  - accessibility
  - Sammy The Femboy Puppy
---

The post *Grand Theft Fursuit Design*, imported from Flayrah, went straight from its title to
fourth-level headings. The words are unchanged; only the heading levels are fixed, so its three
sections now sit directly under the title.

## What changed

- **That post's outline.** Its three section headings are now second-level headings, one step below
  the title, which is what screen readers and the accessibility checks expect.
- **Future imports.** The admin console's feed import now makes the article's top headings
  second-level and keeps the rest in order below them, whatever level the original site used.
- **A release check back to green.** A test added on 27 November for oversized social preview images
  never created the image it converted, so the site's main validation check had failed on every
  change since. The test now creates it; the image conversion itself was already correct.

## Verification

An accessibility scan of the live post found the skipped level at desktop and phone width; a new
test checks imported heading levels. The full release sequence ran before deployment.
