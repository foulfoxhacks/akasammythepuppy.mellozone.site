---
title: "A new admin console, part one"
summary: "The admin area is being rebuilt as a console of its own, following Sammy's specification. Part one adds its foundation: a new layout with a command palette, an activity log of every change, a list of signed-in devices with remote sign-out, and a system page with scheduled jobs."
description: "The admin console's foundation: a command palette, an activity log, signed-in devices with remote sign-out, and scheduled jobs."
searchTitle: "Admin console foundation"
date: 2026-11-12
slug: admin-console-foundation
keywords:
  - admin console
  - audit log
  - security
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

Sammy wrote a specification for a full admin console and chose how it should be built: as Astro
pages rendered on request, for one owner for now, on the free Cloudflare plan, with every part of
the specification done in order. This is the first part.

## A console of its own

The console is a separate project with its own Worker, which has no public address. The site's
Worker signs Sammy in as before, checks the session, and hands console pages to it. The public
pages, feeds and forms work exactly as they did, and none of the console's code is ever sent to a
public page. The existing admin pages move into the console one by one in the next part; until then
they keep working where they are.

## What's new

- **A new layout.** A sidebar grouped as Overview, Content, Engagement, Site, People and System, a
  top bar with the page's place in the console, and a command palette (Ctrl+K or ⌘K) to jump to any
  page or switch theme. Light, dark and system themes are saved per person and applied before the
  page is drawn.
- **Activity.** Every sign-in, sign-out and change made in the admin area is recorded: who, what,
  when, and roughly where from (the network, never the full address). Entries can be filtered and
  can't be edited, and are kept for 400 days.
- **Sessions.** Every device signed in to the admin area is listed with its browser, when it
  signed in and when it was last seen. Any of them can be signed out from here, or all but the
  current one at once. Signing out now ends the session for good, not just in the browser.
- **System.** Shows whether the console's database and storage are reachable and how fast, which
  settings it has (never their values), and its scheduled jobs.

## Scheduled jobs without another Cloudflare trigger

All five of the account's scheduled triggers are in use, so the console runs scheduled work when a
free outside scheduler calls it, once a minute, with a token from the System page. The token is
shown once and stored only as a fingerprint. The first jobs tidy the activity and session records.

## Safer sign-in

- Changing a key on the Keys page, or making a scheduler token, now needs a sign-in from the last
  15 minutes. Otherwise you're asked to sign in again and brought straight back.
- Sessions from before this release are signed out once, because they weren't recorded.

## Verification

- `admin/tools/test-unit.mjs` checks the console's libraries against a real SQLite database with
  the site's schema: identity checks, permissions, the activity log and its paging, sessions,
  scheduled jobs (including two ticks arriving at once), preferences and environment inspection.
- `admin/tools/test-built.mjs` runs the built console Worker and requests it the way the site's
  Worker does: refusals without an identity, unknown pages and methods, CSRF and cross-site
  protection, the security headers and script policy, and each page and endpoint.
- `tools/test-admin-connections.mjs` checks the site Worker's side: sessions recorded and revoked,
  sign-out, every write logged, console pages forwarded with the verified identity and a forged one
  dropped, the scheduler's tick, the console's files, and the fresh sign-in for keys with its return
  path, which ignores anything outside the admin area.
- The Validate sequence passed before release, including the browser and accessibility suites.
