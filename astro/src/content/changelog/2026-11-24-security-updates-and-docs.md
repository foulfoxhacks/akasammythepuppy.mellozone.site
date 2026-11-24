---
title: "Security updates and refreshed docs"
summary: "Astro, its Svelte integration and Wrangler are updated to patched versions across all four sites, and the repository's README and deployment guide now describe how the sites actually work today."
description: "Patched Astro, Svelte integration and Wrangler versions on every site, plus an up-to-date README and deployment guide."
searchTitle: "Security updates and refreshed docs"
date: 2026-11-24
slug: security-updates-and-docs
keywords:
  - website
  - security
  - Sammy The Femboy Puppy
---

A maintenance release with no visible change to any page.

## What changed

- **Security updates.** Astro moves from 7.4.2 to 7.4.13 and its Svelte integration from 9.1.1 to
  9.1.6 on this site, the admin console and foulfoxhacks.dev, clearing the advisories `npm audit`
  reported against both. Wrangler moves to 4.167.0 on all four sites. Every version is now pinned
  exactly, so a build can't pick up a different one unannounced.
- **Docs that match the sites.** The repository README now opens with the four sites and links to
  each one's own guide, describes the current admin console instead of the panel it replaced, and
  lists every GitHub workflow. The deployment guide explains how each site reaches production and
  which steps are still done by hand. Three one-off review notes from September and October were
  removed; what still mattered in them is in the deployment guide, this changelog or the regression
  log.
- **Tidying.** A one-time workflow that copied platform credentials onto the site's Worker, and was
  meant to be deleted after its run, is gone. The console's guide now describes the scheduler token
  as it works: created on the System page, with only its hash stored.

## Verification

Before release, on every site: the creator site's delivery checks, build, Worker tests, built-output
checks, release audit, and browser and accessibility checks against a local preview; the admin
console's unit tests, build, built-output checks and a Wrangler dry run; foulfoxhacks.dev's Worker
tests, build and built-output checks; and The Foxxo Den's site check and Worker tests.
