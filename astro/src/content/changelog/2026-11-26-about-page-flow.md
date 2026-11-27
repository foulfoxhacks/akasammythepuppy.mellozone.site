---
title: "The About page reads as one article"
summary: "The About page keeps every paragraph of the story but drops its full-screen moments and a dozen type styles for one rhythm, two type sizes and a date rail, and ends with Where to next? It is about half as long."
description: "The About page now reads as one continuous article on the site's shared layout, and ends with links to where to go next."
searchTitle: "The About page reads as one article"
date: 2026-11-26
slug: about-page-flow
keywords:
  - website
  - design
  - Sammy The Femboy Puppy
---

The second page of the site-wide layout rework. The home page went first on 2026-11-18; the About
page follows the same system.

## What changed

- **One article instead of a slideshow.** Each moment of the story used to have its own layout,
  its own heading size and up to a full screen of space around it. Every chapter now sits on the
  same grid: a narrow rail on the left for its date, note, photo or watermark word, and the reading
  column on the right, with the same spacing between chapters.
- **Two type sizes.** Chapter headings and the lines the story stops on ("Participation became
  belonging", "What would I build differently?", "Why am I doing this manually?") share one
  display size; everything else is body text, with weight and colour marking the emphasised lines.
- **Colours and art kept.** The December 23 and "Greatness" chapters keep their colour bands, now at
  their natural height, along with the fox portrait, the VRChat photo and the faint watermark words.
  "Curiosity became participation. Participation became belonging." now closes the December 23
  chapter inside its band instead of standing alone.
- **Where to next?** The page ends with Work, Community and Connect. These are the same three pages
  the old closing links pointed to, so those links were replaced by the shared ending rather than
  shown twice; the closing heading and sign-off stay.
- At 1440px wide the page is 8,984px tall, down from 17,491. On phones it is 12,742px, down from
  16,935.

No paragraph of the story was removed or reworded; translations need no new sentences.

Two text-fit fixes elsewhere went with it: a long link in the Mello Zone child safety standards
changelog entry now wraps on narrow phones instead of running off the screen, and the Japanese and
Chinese Live page headings no longer split "Sammy" across two lines on tablets.

## Verification

Screenshots at 1440, 1024, 768 and 375px in English and Russian with no horizontal overflow, and
the full release sequence: delivery, Worker and built-page tests, the release audit, and the
browser, accessibility, text-fit and theme suites against a local preview.
