---
title: "Search inventory and selected video watch pages"
summary: "The public archives remain readable, but search sitemaps focus on useful creator pages and selected video watch pages with a discoverable player."
date: 2026-12-27
slug: creator-sitemap-quality
keywords:
  - search indexing
  - creator videos
  - sitemap
  - VRChat
---

- The public posts archive stays available even while it is empty; its search directives now exclude it from the index until it is deliberately reconsidered.
- Changelog entries and video records remain publicly accessible at their existing addresses. The search inventory is explicitly curated rather than automatically indexing every small maintenance entry and imported caption.
- Selected video watch pages have an additional description based on the original captions and a link to related first-party creator work. Their privacy-enhanced YouTube player can be discovered without requiring a click; other archived videos retain click-to-load playback. The selected pages disclose the external player request, and the privacy policy reflects this exception.
- The sitemap generator, crawler metadata, HTTP response policy, release audit and regression tests use the same selection. IndexNow's normal deployment submission does not promote pages intentionally excluded from search.

Search eligibility is not an indexing or ranking guarantee. The release checks verify delivery and policy; actual result inclusion remains the decision of each search engine.
