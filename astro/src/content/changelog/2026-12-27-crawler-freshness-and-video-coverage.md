---
title: "Crawler freshness and video archive improvements"
summary: "Improved video thumbnail labels, conservative cross-platform consolidation, crawler validation, IndexNow updates and old English links."
date: 2026-12-27
slug: crawler-freshness-and-video-coverage
keywords:
  - creator videos
  - accessibility
  - IndexNow
  - search discovery
---

- Video thumbnails now have caption-derived alternative text. Two strong cross-platform caption matches are consolidated with the original platform links preserved and permanent redirects from their old watch pages. The remaining uncertain matches stay separate.
- The video sitemap remains intentionally curated: it lists every selected watch page with a local thumbnail and discoverable privacy-enhanced player, rather than exposing every archive caption to search. The build reports eligibility and missing thumbnails.
- Public static HTML can supply content-derived ETags and build-time Last-Modified validators; pages rewritten at request time keep revision-aware ETags without an inaccurate modification date.
- Scheduled IndexNow retains removed URL notifications and waits through incomplete sitemap reads or rate limits. Deployment submissions are batched instead of failing at eleven URLs.
- Removed the extra nonstandard content-use token from crawler signals while preserving search permission and the training restriction. The legacy English homepage now permanently redirects to the canonical root.

Release validation includes crawler metadata, HTTP conditional responses, video inventory, duplicate handling and IndexNow queue behavior. Search indexing remains a decision made by each search engine.
