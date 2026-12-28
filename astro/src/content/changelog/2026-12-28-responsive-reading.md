---
title: "Responsive reading and image delivery"
summary: "Improved the sizing of public content and responsive image selection while preserving site identity and accessibility."
date: 2026-12-28
slug: responsive-reading
keywords:
  - responsive layout
  - image delivery
  - accessibility
---

- Improved the homepage's reading sizes and spacing on narrow screens, and increased shared content-card text and archive metadata.
- Bounded the language menu to the viewport and kept it scrollable on short screens.
- Added intermediate AVIF sizes with matching hero preloads and responsive scene sizing. Original assets and WebP fallbacks remain available. Newly converted social preview images use a modestly smaller WebP encoding; already optimized previews are retained without repeated encoding.
- Added image byte budgets and responsive reading and menu regression checks. The full release checks and live verification remain required before deployment.
