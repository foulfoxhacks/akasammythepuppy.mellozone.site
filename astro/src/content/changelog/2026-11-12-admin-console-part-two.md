---
title: "A new admin console, part two"
summary: "The admin console's dashboard, guestbook, settings, SEO and backup pages now run in the new console, with the activity log recording each change made on them."
description: "The admin console's dashboard, guestbook moderation, settings, SEO report and backups move into the new console, and every change is logged."
searchTitle: "Admin console, part two"
date: 2026-11-12
slug: admin-console-part-two
keywords:
  - admin console
  - guestbook
  - SEO
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The second part of the admin console moves five of the admin pages out of the site's Worker and into
the console, which renders them as Astro pages. The public site is unchanged.

## What moved

- **Dashboard.** A greeting in Sammy's time zone and one sentence on what is waiting, then tiles for
  the guestbook, reports, boops and Twitch, the latest activity, the blog and changelog with their
  drafts, platform connections, and the deployed version and scheduler. Each part is read on its
  own, so one that can't be read shows a dash and the rest of the page still loads.
- **Guestbook.** Messages waiting for approval are listed first, then the public ones, each with
  approve and delete buttons. The sidebar counts what is waiting.
- **Settings.** The announcement bar, search engine verification codes, ads and opening or closing
  the guestbook. The console checks a setting with the same code the site uses to show it, and a
  mistake keeps what was typed.
- **SEO.** Every built page with its title, description and checks, filtered by what needs a look,
  and the button that sends recently changed pages to IndexNow.
- **Backup and export.** Settings, guestbook and reports as files, as before.

Each change made on these pages is recorded in Activity with what changed: which setting was saved,
which message was approved or deleted, which IndexNow span was sent, and which backup file was
downloaded. A form that was refused records nothing.

## How the console reaches the site's data

The console's Worker has none of the site's keys. For data behind them, such as the sealed reports,
it asks the site's Worker over a private connection between the two, at an address the internet
can't reach, and passes along the browser's own session. The site's Worker checks that session
exactly as it checks an admin page, so a signed-out or revoked session gets nothing.

Reports, keys, platform connections, alerts and the content editor stay where they are until the
next part.

## Verification

- `admin/tools/test-built.mjs` runs the built console with a stand-in for the site's Worker and
  checks each page: what it asked for and that the session went with it, a dashboard that still loads
  when the site's Worker can't answer, escaping of everything it shows, approving and deleting, saving
  each kind of setting and keeping a mistake, IndexNow, backup downloads, and the activity entries.
- `admin/tools/test-unit.mjs` checks that every console page is one the site's Worker forwards, and
  the greeting and the summary sentence.
- `tools/test-admin-connections.mjs` checks the site Worker's side: each answer the console asks
  for, that none is given without a session or after one is signed out, that downloads are only ever
  read, and that the old addresses now go to the console.
- The tests caught the Content page, which stays in the site's Worker for now, still using a helper
  that had been removed with the pages that moved. It was put back before release.
