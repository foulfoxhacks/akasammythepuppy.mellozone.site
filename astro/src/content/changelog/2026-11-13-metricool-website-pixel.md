---
title: "Metricool website tracking"
summary: "Metricool visit tracking joins the creator site's Analytics category, behind fresh consent and disabled for GPC or Do Not Track."
description: "Metricool website visit tracking is gated by Analytics consent, with updated privacy disclosures and translated cookie descriptions."
date: 2026-11-13
slug: metricool-website-pixel
keywords:
  - Metricool
  - website analytics
  - privacy
  - Astro
  - Sammy The Femboy Puppy
---

The creator site now includes the Metricool website-visit pixel supplied by Sammy.

The pixel loads through the existing Analytics-consent path rather than firing as soon as a page opens. The consent revision is now 4, which asks visitors to confirm their choice again before the additional provider loads. Global Privacy Control and Do Not Track continue to suppress optional analytics, and local previews do not send the request.

The cookie banner and privacy policy name Metricool and describe the pixel's visit and geographic-data collection, IP-based country and page detection, and no-cookie behaviour. The seven published privacy translations and client-side cookie descriptions have been updated as well.

The tracker is an image request, not a third-party JavaScript SDK. The site's existing HTTPS image policy already permits it.
