---
title: "Mobile image delivery and keyboard navigation"
summary: "Reduced homepage image transfers and unnecessary mobile header layout; aligned the non-blocking cookie notice with keyboard and assistive-technology behavior."
date: 2026-12-27
slug: mobile-performance-and-keyboard-navigation
keywords:
  - performance
  - accessibility
  - responsive images
---

- The homepage selects locally optimized WebP images for the portrait hero, a middle desktop hero size, and three responsive About image sizes. Original images and high-resolution alternatives remain available. The preloads match the picture sources.
- The mobile header skips desktop link-width measurements, and recalculates if the viewport becomes wide enough for the full navigation.
- The optional cookie banner is exposed as non-modal and permits native keyboard navigation out of the banner. The explicit preferences dialog remains modal, and the tracking and consent policy is unchanged.

Release checks include transfer-size budgets, viewport transitions, cookie keyboard navigation, structured data, and the full site regression suite. Device, network, and cache conditions influence measured loading times.
