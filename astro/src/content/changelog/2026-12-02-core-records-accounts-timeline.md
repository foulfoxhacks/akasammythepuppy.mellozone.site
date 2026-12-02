---
title: "Official accounts, a timeline, and records the admin console edits"
summary: "Sammy's names, accounts, milestones and project releases are now records the admin console edits, and two new pages are built from them: Accounts and Timeline."
description: "New Accounts and Timeline pages, built from identity, account, milestone and release records that the admin console edits and commits like posts."
searchTitle: "Official accounts, a timeline and core records"
date: 2026-12-02
slug: core-records-accounts-timeline
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

The first part of the Control Center blueprint is in. Before building anything, every section of the
blueprint was checked against what the site already does, and each part marked keep, improve, build
or defer; the map is in the repository at `astro/docs/control-center-blueprint.md`. The site keeps its
current stack.

## Records

Four kinds of record are now files the site is built from, and the admin console edits them under
**Records**, committing each change through GitHub exactly as it publishes a post:

- **Identity:** the published name, handle, other names and the bios.
- **Accounts:** every account, with its platform, handle, address, purpose, status (official,
  community, secondary, archived or unverified) and the day it was last verified and how.
- **Milestones:** a date at the precision it's known (a day, a month or a year), a category, a source
  for it, and whether it shows on the site.
- **Releases:** each project's releases, kept with the project records. A release has to link to its
  page on the project's own repository.

The first records were copied from what the site already said: the accounts and their descriptions
from Connect, the names and bios from Press, three milestones from About under its own headings, and
each project's reviewed release. No account is marked verified until Sammy records it.

## Two new pages

- [Accounts](/accounts/) lists every account with its status and when it was last checked.
- [Timeline](/timeline/) lists milestones and project releases, newest first, each with its source.

About now points on to the timeline, and Connect to the account list.

## Verification

New tests hold the committed records to the same checks the console applies, check that a release
change rewrites only that project's releases in `projects.json`, and run opening and saving through
the site Worker against a stand-in GitHub, including a stale version and a refused field. The full
release sequences for the site and the console ran before deployment.
