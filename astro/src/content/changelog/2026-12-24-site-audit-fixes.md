---
title: "Device check and design audit: seven layout faults fixed"
summary: "Every page at 15 screen sizes in both themes. The home cards no longer cover their photos, DEVELOPMENT no longer splits, and the phone menu is opaque."
date: 2026-12-24
slug: site-audit-fixes
keywords:
  - design audit
  - responsive layout
  - device testing
---

Sammy asked for desktop, tablet and phone checks and a full design audit. Thirty-five pages, the nine main ones and every other built page plus one blog post, one changelog entry, two translations and the error page, were opened at fifteen screen sizes, from a 320px phone to a 2560px monitor, in the dark and light themes: 1,050 page loads. Each was checked for sideways scrolling, cut-off or overlapping text, broken images, tap-target size, console errors and the sticky header. The cookie banner, the phone menu, the language menu and Display settings were opened at every size, and the keyboard order was walked on three pages. The findings and recommendations are in `DESIGN-AUDIT.md` in the repository.

No page scrolled sideways, no image was broken, every page has one main heading, and all 307 internal links work. Seven faults were found and fixed:

- **Home page, laptops and larger:** the About, Watch me live, Community and Projects cards covered part of their photos (by 210px at 1366px and 296px at 1920px), the overlap Sammy reported earlier today, which came back with the restored layout. Photo and card now sit side by side; the card keeps its width.
- **Home page, about 1200–1500px:** "CREATOR PROJECTS & DEVELOPMENT" broke as "DEVELOPMEN / T". The heading now shrinks only as far as the word needs, and keeps its full size wherever it fits.
- **Phone and tablet menu:** the open menu let the page behind show through its links. Its background is now solid.
- **Display settings on small phones:** the "Default" text size label ran out of its box at 320 and 360px. The button now stacks the circle above the word there.
- **Accounts, Social and Timeline pages:** the breadcrumb was hidden under the header at every size. It now sits below the header like on every other page.
- **Community page, laptops:** the fourth of the "Sometimes…" lines was cut off mid-sentence behind a scrollbar. On wide screens the four now share the row; phones keep the swipe.
- **Schedule page, phones:** "Public agenda" and "Google Calendar" touched the screen edges. They now keep a small margin.

The text-fit check now also runs at 1366px, the laptop width where the heading broke.

Verification: `test:delivery` 266, `build`, `test:worker` 444, `test:built` 2995, the release audit (162 pages), `test:a11y` (responsive 0 failures of 488, text fit and themes on 240 routes, header fit 136), the new layout guards (43 checks, now part of `test:a11y`) and `test:browser` (161 routes, 0 failures) passed. No check failed along the way; none of the existing checks had caught these faults, because none of them was sideways scrolling.

Some wording still names Twitch first or describes the feed as refreshed by GitHub Actions; that copy is Sammy's and is listed in the audit for review, not changed.
