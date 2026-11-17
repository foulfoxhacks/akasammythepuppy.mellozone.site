---
title: "A new admin console: redirects, maintenance mode and feature flags"
summary: "The admin console can now send old addresses to new ones, take the public pages down for maintenance the way search engines expect, and switch features on and off, all without a rebuild."
description: "Redirects, maintenance mode and feature flags arrive in the admin console, applied by the site's Worker as pages are served, with no rebuild."
searchTitle: "Admin console: redirects and maintenance"
date: 2026-11-17
slug: admin-console-site-structure
keywords:
  - admin console
  - redirects
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The fifth part of the admin console covers the site's structure. Each change below is stored in the
site's database and applied by its Worker as pages are served, so it takes effect within about 15
seconds, with no rebuild. Public pages look and behave as before unless one of these is switched on.

## Redirects

- **Old addresses to new ones.** A redirect sends an address that no longer has a page to a page on
  this site or an https address elsewhere, as a permanent (301 or 308) or temporary (302 or 307)
  redirect. The visitor's query string comes along.
- **It can never hide a page.** The Worker looks for a redirect only when nothing is built at an
  address. The console also refuses one that starts at one of the site's own pages, `robots.txt`, a
  sitemap, the admin console, the site's forms and feeds, or a file such as an image.
- **One hop, never a loop.** A redirect that points at an address that redirects again, or at one
  that nothing answers, is refused, and so is one that would turn another redirect into a chain.
  Before saving, the console asks the site what it serves at both addresses.
- Each redirect can be edited, switched off and on, or deleted, and shows roughly how often it has
  been used.

## Maintenance mode

- **Down the way search engines expect.** While it's on, every public page answers "503 Service
  Unavailable" with a Retry-After time and a short page in the site's colours. That tells search
  engines to come back later and keep the pages they already have. The 503 carries no robots
  directive or canonical and is never cached, so when maintenance ends every page is served exactly
  as built, with its own.
- **Everything else keeps working:** `robots.txt`, the sitemaps, feeds, images and other files, the
  site's forms and the admin console.
- **An optional end time** is shown to visitors and to crawlers, and the site comes back on its own
  when it passes. It can be at most a week away.
- While signed in to the console, you still see the real site, with a strip at the top saying
  maintenance is on. Signing out ends that.

## Feature flags

Named on and off switches that the Worker, the console and page scripts can read. No feature uses
one yet; the console shows an example flag that changes nothing.

## Fixed

The Worker kept the site's settings for 15 seconds to save reading the database for every page, but
the error-reporting wrapper hands each request its own copy of the Worker's environment, so the
saved copy was never found and every page read the database. Settings are now kept by the database
connection, which stays the same, and four pages in a row read them once.

## Verification

- `tools/test-site-structure.mjs`, part of `npm run test:worker`, runs the site's Worker in Node
  against SQLite with the site's real database schema. It checks redirects and maintenance with a
  fresh GET, a HEAD and a conditional GET each: a redirect answers only where the site has nothing,
  a page with a redirect forced into the database still answers 200 with its index directive and its
  304, and during maintenance every page answers 503 with Retry-After and no robots header while
  `robots.txt` is served byte for byte. It also checks that the site comes back with its directives
  when maintenance ends, and that a forged, expired or revoked admin pass opens nothing.
- `admin/tools/test-built.mjs` runs the built console with a real database and checks each page:
  what is refused and why, that a refusal keeps what was typed and records nothing, and that each
  change is recorded in Activity without the maintenance message.
