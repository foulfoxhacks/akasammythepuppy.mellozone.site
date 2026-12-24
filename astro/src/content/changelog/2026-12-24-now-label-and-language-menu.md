---
title: "About says NOW again; language list fits small phones"
summary: "On wide screens the large NOW beside the last About chapter lost its last letter and read NOV. On a 320px phone the language list opened partly off the left edge of the screen. Both fit now."
description: "The About page's NOW label lost its last letter on wide screens, and the language list ran off a 320px phone. Both fit now."
date: 2026-12-24
slug: now-label-and-language-menu
category: fix
keywords:
  - layout
  - responsive design
  - stylesheets
---

The last chapter of the About page has a large faded NOW in the left rail. The rail is 14rem wide, and from about 1,280px the word grew past it, so the clip cut off the right side of the W and it read NOV. The word's largest size is now 5.75rem, which fits the rail at every width. The faded MELLO word in the rail runs vertically and was not affected.

On phones narrower than 480px the language button sits in the middle of the header. Its list was lined up with the button's right edge, so on a 320px screen it opened 11px past the left edge of the screen and cut off the start of every language name. The list now lines up with the right edge of the header and is never wider than the header.

## Checks

- A browser scan of the 36 main pages at 320, 390, 768, 1024 and 1440px measured every element against the screen edges, every clipped line of text, every image and console errors. It found only these two problems. The two console errors on /buttons/ came from a webring image the test machine could not reach.
- Before the change, `npm run test:browser` and `npm run test:a11y` (476 responsive checks, text fit on 234 routes, themes on 234 routes, 136 header checks) passed. They did not catch either problem: the NOW word is hidden from assistive technology, and the language list was closed while they ran.
- After the change: `npm run test:delivery`, `npm run build`, `npm run test:worker`, `npm run test:built`, `tools/audit.py`, `npm run test:a11y`, and the same browser scan, with NOW measured at full width and the language list opened at 320px.
- On the live site after deployment: NOW fits its rail at 1440px, the language list opens from 88px to 304px on a 320px screen, the same scan of the 36 pages found nothing else, the main pages answer 200 with their full indexing directives, and `robots.txt` is unchanged. HTML pages still answer a repeat request with the full page instead of "not modified", because a Cloudflare zone setting removes their ETag; that predates this change.
