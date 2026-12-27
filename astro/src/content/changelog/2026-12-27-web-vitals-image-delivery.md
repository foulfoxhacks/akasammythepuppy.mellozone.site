---
title: "Web Vitals and responsive image delivery"
summary: "Consent-based performance measurement, local AVIF variants and reduced layout work."
date: 2026-12-27
slug: web-vitals-image-delivery
keywords:
  - Core Web Vitals
  - AVIF
  - responsive performance
---

- Homepage photos gain responsive AVIF sources generated locally from the existing imagery, with WebP fallbacks and matching hero preloads. No paid image transformation is needed.
- Core Web Vitals (LCP, INP and CLS) are measured with the pinned, locally bundled library and sent to the existing Google Analytics property only after Analytics consent. On previously untracked public pages, the loader uses Google Analytics without the other optional trackers. The shared error and restricted shell remains outside this extension.
- The countdown ticker uses browser-provided layout measurements instead of modifying the DOM and immediately querying geometry. Live indicator motion uses transform and opacity rather than animating the shadow or outline; skip links appear immediately when focused.
- The live-badge browser regression now checks the static green outline, transform/opacity pulse and reduced-motion behavior alongside its existing layout and accessibility checks.
- The release checks cover responsive sizing, image budgets and source selection, opt-out and consent boundaries, and the existing security and search policy. Field performance depends on actual visitors and cannot be established from a lab trace alone.

