---
title: "A control panel for the admin area"
summary: "The admin area now opens on an overview of what needs Sammy: guestbook messages waiting, stored reports, boops, whether the stream is live, and which platform connections need a look."
description: "The admin area now opens on an overview: guestbook messages waiting, stored reports, boops, live status and platform connections."
searchTitle: "An admin control panel"
date: 2026-11-09
updated: "2026-11-11"
slug: admin-control-panel
keywords:
  - admin dashboard
  - control panel
  - guestbook moderation
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The admin area used to open straight onto platform connections, with plain links to the reports and
guestbook pages. It's now a control panel for running the site, and it starts with the things that
are waiting.

## The overview

After the security check and sign-in, the first page greets Sammy and says in one sentence what
needs attention. Below that:

- **At a glance** shows guestbook messages waiting for approval, stored reports, the boop total, and
  whether the Twitch stream is live, with the time it was last checked.
- **Platform connections** shows whether each one is connected, expiring or missing.
- **The site** shows when the current version was deployed and its version number.
- **Shortcuts** go to the public pages Sammy checks most, plus a button that sends a test report.

If one of those can't be read, its tile shows a dash and says so, and the rest of the page still
loads.

## Getting around

Every signed-in page shares one header and four tabs: Overview, Guestbook, Reports and Connections.
The Guestbook and Reports tabs show how many messages are waiting and how many reports are stored.
Platform connections moved to their own tab, and dates on the guestbook and reports pages now read
as dates instead of raw timestamps.

## Built to stay locked down

The admin pages still run no scripts at all. Everything is plain HTML and forms, and images can only
come from this site. Only Sammy's GitHub account can sign in, as before.

## Sign-in update, November 10

Sign-in stopped with "GitHub did not return a token (no_answer)", which didn't say what went wrong.
The request that trades GitHub's sign-in code for a token now names the site, as the rest of the
admin's GitHub requests already did. A failed sign-in now shows GitHub's own error code, or the
HTTP status of an answer that wasn't a token, or that GitHub couldn't be reached. New checks in
`tools/test-admin-connections.mjs` cover each of those answers and confirm the page never shows
the app's secret.

## Connections remember why they failed, November 11

When connecting a platform failed, the reason showed once at the top of the page and was then gone.
The site's logs only keep some requests, so it often couldn't be found again. Each platform's card
on the Connections page now keeps its last failure for two weeks: when it happened, at which step
(starting, consent, the return from the platform, or checking what came back) and the message. A
successful connection clears it. Anything long enough to be a code or a key is blanked before it's
kept, and new checks in `tools/test-admin-connections.mjs` cover all of this.

## Also fixed

The [back to streaming post](/blog/back-to-streaming/) gained a second main heading when it was
revised on November 7, which a page should never have. That line is now a section heading, with its
wording unchanged.

## Verification

- `tools/test-admin-connections.mjs` now checks the overview: it's the page you land on once signed
  in, each tab marks itself, what it counts matches the data, a missing database or a failed read
  shows a dash instead of an error, anything it prints from outside is escaped, and the greeting
  follows the time in Sammy's time zone.
- Every existing admin check still passes at the new addresses, including sign-in, the security
  check and the connection flows.
- The overview and guestbook pages were checked in Chrome at 1280, 768, 375 and 320 pixels wide,
  with no sideways scrolling and every link and button at least 24 pixels square.
- `tools/audit.py` caught the second heading. It had failed every Validate run on `main` since
  the November 7 revision.
- The committed snapshot of what search engines see, `tools/indexing-surface.json`, was refreshed
  on purpose. It changed for the revised back to streaming post, the new "A New Chapter" post and this
  entry.
- The Validate sequence passed before release, including the browser and accessibility suites.
