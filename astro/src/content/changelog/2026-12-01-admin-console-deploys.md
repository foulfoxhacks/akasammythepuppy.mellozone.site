---
title: "The admin console's Deploys page"
summary: "The admin console can now show what each of the site's four Workers is running, follow its builds and their logs, start a build, roll back to an earlier version, and clear the cache."
description: "A Deploys page in the admin console: live versions, builds and logs, a build on demand, rollback and cache purge for the site's Workers."
searchTitle: "The admin console's Deploys page"
date: 2026-12-01
slug: admin-console-deploys
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

Every push to the site's repository builds and deploys through Cloudflare. Until now, seeing whether a
deploy went through, or undoing one, meant opening Cloudflare's dashboard. The admin console now has
a Deploys page for all four of the site's Workers: this site, the admin console, foulfoxhacks.dev and
The Foxxo Den.

## What changed

- **What's live.** Each Worker shows the version serving traffic and when it went live, its last few
  builds with their result, commit and log, and its recent versions.
- **Build now.** A build of the main branch can be started by hand, with a short reason that goes in
  the activity log.
- **Roll back.** Any recent version can be put back in front of all traffic, with a reason recorded on
  the deployment and in the activity log. It needs a sign-in from the last 15 minutes.
- **Clear the cache.** Up to 30 of this site's addresses at a time, or everything (which also needs a
  recent sign-in).

## How it's kept safe

The page uses a Cloudflare API token entered once on the console's Keys page. It is sealed in the
site's Worker and never shown again or sent to the console: the page only sees names, times and
results. The Worker acts only on the site's own four Workers and its own addresses, rolls back only to
a version it has just listed, and takes the token out of any error message before showing it.

## Verification

New tests cover the Cloudflare calls (only the four Workers, rollback only to a listed version, purge
only of this site's addresses, the token never in any answer or error) and the page itself (escaped
text, the build log, a fresh sign-in for rollback and clearing everything, and every change in the
activity log). The full release sequences for the site and the console ran before deployment.
