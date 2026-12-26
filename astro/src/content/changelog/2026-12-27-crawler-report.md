---
title: "A crawler report: who visits, and what they see"
summary: "The console now shows which crawlers visit, whether they're genuine, and what each one is served, page by page, so crawler problems show up early."
date: 2026-12-27
slug: crawler-report
keywords:
  - crawlers
  - SEO
  - Googlebot
  - AI search
---

The console has a new Crawlers page under SEO.

- **Who visits:** the site counts visits from search engines, AI services and link-preview bots, by name. Where a crawler's operator publishes the addresses it crawls from (Google, Bing, Apple, OpenAI, Perplexity and DuckDuckGo do), each visit is checked against that list, so anything pretending to be Googlebot shows up as an impostor. No visitor's address or browser details are kept, only each crawler's name and counts.
- **What they see:** every page in the sitemap is run through the site as each major crawler and as a normal browser, about once a day. The page records what each one is served: the status, robots rules, title, canonical, description, headings, amount of text, links, structured data and image alt text. It flags problems, including any crawler being served something different from a browser.
- **Intended blocks:** AI training crawlers are blocked by the site's robots.txt on purpose, and the report marks those blocks as intended rather than as problems.
