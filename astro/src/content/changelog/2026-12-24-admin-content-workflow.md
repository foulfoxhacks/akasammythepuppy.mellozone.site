---
title: "Admin console: review states, bulk actions, draft previews, tags and a menu builder"
searchTitle: "Admin content workflow and menu builder"
summary: "The admin console gains draft review states, saved views, bulk actions, signed draft previews, tags, category merges, a menu builder and an Analytics page."
date: 2026-12-24
slug: admin-content-workflow
category: "new-feature"
keywords:
  - admin console
  - content workflow
  - draft previews
  - menu builder
  - taxonomy
  - web analytics
---

The admin console's content library now tracks each draft's review state: draft, in review, or approved, with who changed it and when. Scheduled and published still come from the post file itself. The library can be filtered by state and by tag, and a set of filters can be saved by name. Ticked entries can take a bulk action: change review state, schedule, unschedule, add or remove a tag, or delete drafts. Each action shows what will change before anything happens, and only approved drafts can be scheduled. Scheduling, unscheduling and deleting are made as a single commit, which GitHub refuses if the site changed in the meantime, and each batch leaves one entry in the audit log.

A draft can now be shared before it is published. A signed preview link shows a snapshot of the draft to someone without a console sign-in, for one hour to seven days, and can be withdrawn. Preview pages are served `noindex` and never cached, and they run no scripts. They work only once a signing key is saved on the Keys page.

Tags (a slug, a label and a description) group posts inside the console and can be renamed, merged and deleted. Categories can now carry a description, and one category can be merged into another in a single commit. The new menu builder edits the header, footer and policy links. It keeps a working copy, then commits `src/data/site-menu.json`, which the shared header and footer read at build time. It refuses any menu that drops a canonical page, links to a page the site doesn't serve, or links outside the site without https. The header and footer markup is unchanged.

The new Analytics page reads Cloudflare Web Analytics for the last day, week or month. It needs a read-only analytics token and the site tag on the Keys page; until then it lists what is missing and shows no figures.

Verification: `test:delivery` 266 of 266, `build`, `test:worker` 461 of 461 (17 new tests: the migration, review transitions, saved views, tags, bulk plans, schedule rewrites, preview signatures and expiry, noindex and no-store on every preview answer, Markdown escaping, menu validation and Web Analytics), `test:built` 2995 of 2995 and the release audit (161 pages) passed. The console passed `test:unit` 42 of 42, `build`, `test:built` 85 of 85 (8 new page tests) and `wrangler deploy --dry-run`. `test:browser` and `test:a11y` were not run locally, and the GitHub commits and the Cloudflare analytics query were tested against stand-ins only. Migration 0014 must be applied to the remote `creator-site` database before this deploys.
