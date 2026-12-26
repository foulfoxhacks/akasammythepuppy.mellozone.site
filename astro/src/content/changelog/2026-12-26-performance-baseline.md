---
title: "Faster builds, measured pages and enforced budgets"
summary: "Every page was measured on mobile and desktop, the build dropped from 39 to 13 seconds with identical output, and page budgets now fail the checks."
date: 2026-12-26
slug: performance-baseline
keywords:
  - performance
  - build time
  - Core Web Vitals
  - performance budgets
  - CSS
---

Twenty-one pages were measured in a real browser, on a phone-sized screen with a slowed CPU and on a desktop screen, each with an empty cache and again with a warm one. Layout shift was zero on every page, nothing overflowed the screen, and no outside site was contacted before a click or consent. The full figures, the method and their limits are in `docs/performance/` in the repository.

The build was profiled step by step. One step, which trims each page's stylesheet down to the rules it uses, took 26 of the build's 39 seconds, because it redid the same work for every page. It now reuses the result for pages that share a template. A build takes 13 seconds, and every page and stylesheet it makes is byte-for-byte what it made before, checked by comparing all 451 files.

Budgets now fail the site's checks if a page grows past them: 150 KB of HTML, 22 KB of stylesheets and 20 KB of scripts after compression, at most six scripts, none that block the page from showing, and a width and height on every image so nothing jumps while it loads. Each limit sits about a quarter above today's largest page. Writing the check found the one outside script the site loads without a click: the furry webring's widget on the buttons page, which the privacy policy already names. The check now allows it by name.

Not measured yet: Lighthouse scores, real visitors' figures and responsiveness to taps on the live site, which this work couldn't reach. They're listed with the other open items in the same folder.
