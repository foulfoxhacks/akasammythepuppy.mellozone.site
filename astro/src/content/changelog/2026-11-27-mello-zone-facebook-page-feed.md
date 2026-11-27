---
title: "Facebook Page posts join the Mello Zone social feed"
summary: "The hourly site-owned feed can now collect recent posts from the configured, verified Facebook Page."
description: "Facebook Page posts are fetched with the encrypted Page grant, normalized and validated, then shown in the Work feed and admin Social moderation view."
date: 2026-11-27
slug: facebook-page-social-feed
keywords:
  - Facebook Pages
  - social feed
  - Mello Zone Control
---

The Facebook Pages connection now has its first read-only data integration.

The site's hourly social-feed job uses the encrypted Page grant created during OAuth. It requests recent Page posts from the exact verified Page ID, sends the token in an authorization header, and validates post IDs, timestamps, HTTPS permalinks and preview-image URLs before accepting records.

Facebook posts are now recognized by the Work feed renderer and the admin Social moderation page. They can be hidden or restored using the existing moderation controls. The homepage's current three-source layout is intentionally unchanged.

This is not yet a complete Facebook integration. Page Insights, historical analytics and publishing remain separate milestones. A connected Page or a visible post does not imply those capabilities are available.

The feature remains on `feature/mello-zone-control-expansion`. Regression tests have been added, but GitHub Actions runner startup remains blocked; no passing test/build result or production deployment is claimed.
