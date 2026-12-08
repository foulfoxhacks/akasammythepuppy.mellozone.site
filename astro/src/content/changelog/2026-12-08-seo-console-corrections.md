---
title: "Search reporting fixes"
summary: "The SEO console shows clearer authorization errors and shares the IndexNow cooldown."
description: "Fix duplicated links, improve URL inspection layout and pause manual IndexNow submissions after rate limiting."
date: 2026-12-08
slug: seo-console-corrections
keywords:
  - Search Console
  - IndexNow
  - SEO reporting
---

Google discovery and sitemap errors now distinguish a rejected authorization request or unreadable private key without exposing credentials. The SEO console removes duplicate external links and gives URL inspection a wider stacked form. Manual IndexNow submissions honor the existing scheduled-job cooldown after HTTP 429. The earlier release-monitor changelog heading is shortened to address a narrow-screen text-fit failure. Regression checks are pending in the feature pull request.

The provider-link regression now checks the three-link row separately from the Search tools list. This preserves the independent links and corrects the earlier test failure; CI verification is pending.
