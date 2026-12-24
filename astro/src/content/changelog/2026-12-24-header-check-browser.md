---
title: "The validation workflow runs its last browser check again"
summary: "The phone header check asked for a browser the validation workflow never installs, so every run since December 23 stopped at its last step. It now uses the same installed Chrome as the other browser checks, and the committed display stylesheet matches what the site serves."
description: "The phone header check asked for a browser CI never installs, so validation stopped at its last step. It now uses the installed Chrome."
date: 2026-12-24
slug: header-check-browser
category: fix
keywords:
  - accessibility
  - testing
  - stylesheets
---

`tools/test-header-fit.mjs`, the check added on December 18 that keeps the site name clear of the header buttons on the narrowest phones, launched Playwright's own bundled browser. The validation workflow does not download that browser: every other browser check launches the Chrome already installed on the runner. Once the December 23 title fix let `test:a11y` reach this check, every run of `Validate Astro Cloudflare Worker` ended there with "Executable doesn't exist" at its last step, after the responsive, text-fit and theme checks had passed. It now launches the installed Chrome, as the other checks do.

`public/assets/css/site-display.min.css` is generated from the site's stylesheets, and every build regenerates it before use. The committed copy listed two light and high-contrast rules for posts without a picture in an older order. The site already served the regenerated file. The committed copy now matches it, so `test:delivery` passes without a rebuild first. The site looks the same.

## Checks

- `npm run test:delivery` 266 passed, `npm run build`, `npm run test:worker` 431 passed, `npm run test:built` passed, and `tools/audit.py` passed.
- The live site's display stylesheet is byte-identical to the regenerated file committed here.
- A crawl of the 155 sitemap pages found every page answering 200 and no broken internal link or asset among 457 addresses. The nine main pages loaded with no console errors.
