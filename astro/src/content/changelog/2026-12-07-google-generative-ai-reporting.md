---
title: "Google Generative AI reporting and Search Analytics segments"
searchTitle: "Google Generative AI reporting"
summary: "The SEO console imports official Search Console Generative AI CSV tables and separates them from API-derived multimodal and branded search metrics."
description: "Manual Generative AI report imports, longer-range date history, and eligibility-aware Search Analytics API segments are stored in the existing encrypted Google reporting namespace."
date: 2026-12-07
slug: google-generative-ai-reporting
keywords:
  - Google Search Console
  - generative AI performance
  - web multimodal
  - branded classification
  - GEO reporting
---

The SEO admin page now accepts the Pages, Dates, Countries and Devices table exports from Search Console's Generative AI performance report for Search. Imports include clicks, impressions and CTR, retain date-range metadata, and are sealed in the existing ADMIN_GRANTS namespace. The date view combines imported periods within the same Web text-based or Web multimodal report filter to provide a longer historical trend. The importer does not retain the raw CSV. Each import records whether the Search Console report was filtered to Web text-based or Web multimodal; date history is kept separate across those filters.

Search Analytics API reporting separately includes the webMultimodal search type and the brandedClassification dimension where Google returns eligible data. The console labels these as API-derived organic Search metrics, not as the dedicated AI Overviews and AI Mode report. Google eligibility thresholds and the branded-data start date are documented.

Regression coverage includes CSV parsing, quoted fields, zero markers, property URL validation, encrypted storage, property scoping, API request shapes and the empty-response case for ineligible branded reporting. GitHub Actions validation is attached to the feature pull request; no production deployment or infrastructure change is part of this work.
