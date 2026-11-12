---
title: "Backup and export in the admin panel"
summary: "A new Backup page downloads the site's settings, guestbook and reports as JSON and CSV files, so the data is portable without opening another service."
description: "The admin panel's new Backup and export page downloads settings, guestbook and reports as JSON and CSV files."
searchTitle: "Admin backup and export"
date: 2026-11-11
slug: admin-backup-and-export
keywords:
  - admin panel
  - backup
  - export
  - privacy
  - Sammy The Femboy Puppy
---

The admin panel could show the site's settings, guestbook and reports, but there was no way to take
a copy of them out. Sammy asked for the admin console to cover what was still missing, and data
portability was the most important gap.

## The Backup page

**Backup**, under Site in the admin navigation, offers four downloads:

- **settings.json** — the announcement bar, search verification, ads and guestbook moderation.
- **guestbook.csv** — every message, including the ones waiting for review.
- **reports.csv** — every report, with its topic, place, date, link, email and details.
- **backup.json** — all three in one file, with the export time and the site address.

Each file is produced from what the Worker already stores: settings and guestbook from D1, reports
from the sealed KV store. The page changes nothing; every route is a read-only download.

## Privacy

Reports can contain a visitor's email address and what happened to them, so the page says to keep
that file private. Every download is sent with `no-store`, `noindex` and an attachment filename, so
it is not cached, indexed or rendered as a page. A report that cannot be unsealed is still listed in
the CSV, marked unreadable, rather than being silently dropped.

Guestbook messages and reports are written by the public, and a spreadsheet runs a cell that starts
with `=`, `+`, `-` or `@` as a formula. In the CSV files such a cell starts with an apostrophe,
which spreadsheets read as "this is text" and don't show, so opening a backup can't run a visitor's
formula.

## Verification

- `tools/test-admin-connections.mjs` checks the page and all four downloads: the settings JSON, the
  CSV header and quoting for a name with a comma and a message with a line break, an unreadable
  report kept and marked, the combined file, the attachment headers, `no-store` and `noindex`, and
  that a POST is refused. It also checks that the exports are not capped at the admin page's
  limits: 201 messages and a report list split across two KV pages both come out whole.
- The admin pages keep their own policy: no scripts, no framing, no indexing.
