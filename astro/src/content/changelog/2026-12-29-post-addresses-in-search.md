---
title: "Search engines get the right post addresses"
summary: "New and edited posts are announced to search engines at their real address, and old dated addresses now redirect to the page."
date: 2026-12-29
slug: post-addresses-in-search
keywords:
  - IndexNow
  - redirects
  - crawler errors
---

- When a blog post or changelog entry changed, the site told search engines about it through IndexNow using the name of its source file, which starts with a date. The page itself has no date in its address, so crawlers were sent to a page that wasn't there. Each entry is now announced at its real address, and drafts aren't announced.
- The old dated addresses redirect permanently to the page they were meant for. A dated address with no matching page is still "not found".
- The crawler report in the admin console is what showed the errors.

A new check runs the IndexNow script over every entry without sending anything, and compares each address with the site's pages and sitemap.
