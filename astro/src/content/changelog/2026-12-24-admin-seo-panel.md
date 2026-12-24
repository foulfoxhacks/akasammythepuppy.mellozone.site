---
title: "Admin console SEO: search and sharing panel, structured data, sitemap and link checks"
searchTitle: "Admin console SEO panel and link checker"
summary: "The post editor previews search results and share cards, and the console checks structured data, the sitemap, content quality and links."
date: 2026-12-24
slug: admin-seo-panel
category: new-feature
keywords:
  - admin console
  - SEO
  - structured data
  - sitemap
  - link checker
---

The admin console's post editor has a new Search and sharing panel. It counts the search title and description against their limits as they are typed, shows the page's canonical address and search-engine directives (fixed by the site's rules, so they can't be changed there), and draws a Google result, an Open Graph card and an X card from the fields without fetching anything. A post's share image can be chosen from the site's own images, with checks on its size, shape and weight; the chosen image's size comes from the build, not the browser. The panel also lists the post's quality signals and the structured-data checks of its published page.

Four console pages are new under SEO. Content quality lists every post and changelog entry's signals: a missing or overlong description, too few words, a title or description shared with another entry, images without alt text and skipped heading levels, sortable and filterable. Structured data checks each built page's JSON-LD type by type (WebSite, Person, the page itself, BlogPosting or Article, BreadcrumbList and ImageObject) and says why anything fails. Sitemap lists every address in the sitemap with its last-modified date, and flags one with no built page, one marked noindex, and indexable pages the sitemap leaves out. Link checker shows broken links and where they appear.

The link checker is a new job on the site's own clock. Every ten minutes it reads two built pages, records their links, and checks up to ten links to site files and two outside addresses, never two on one site in a run and each at most once a week. Sites that refuse automated checks are skipped, and a refusal is listed as blocked rather than broken. Each run records when it ran. Its results need migration 0013 on the site database; until then the job waits and the page says so. No public page, title or address changed.

Verification: console `test:unit` 50 of 50 (10 new), `build`, `test:built` 83 of 83 (6 new) and `wrangler deploy --dry-run` passed. Site `test:delivery` 269 of 269, `build`, `test:worker` 448 of 448 (4 new link-checker tests), `test:built` 2998 of 2998 (3 new structured-data tests: every built page passes) and the release audit (162 pages) passed. The crawler-signal snapshot changed only by this entry's own page. `test:browser` and `test:a11y` were not run locally.
