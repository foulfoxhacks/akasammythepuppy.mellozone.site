---
title: "A new admin console: scheduled posts, history and filters"
summary: "Posts can be scheduled to go live at a set time, every post's history and changes can be read in the admin console, and the content library can be filtered and searched."
description: "Scheduled posts, post history with side-by-side changes, and filters and search for the content library arrive in the admin console."
searchTitle: "Admin console: scheduled posts and history"
date: 2026-11-18
slug: admin-console-scheduling-and-history
keywords:
  - admin console
  - blog
  - scheduled posts
  - Sammy The Femboy Puppy
---

This part of the admin console is about writing: finding a post, seeing how it changed, and choosing
when it goes live. The public site is unchanged.

## Scheduled posts

- The editor has an optional **Publish at** time, in New York time. A scheduled post stays a draft,
  off the site, until then, and is dated the day it goes live.
- A scheduled job on GitHub checks every 15 minutes. When a post's time has passed it publishes it in
  one commit, after the same build and release audit every change gets, and the site rebuilds as
  usual. It records when it last ran, and the site's freshness check reports it if it ever stops.
- The library shows scheduled posts with their time.

## History and changes

- Every post and changelog entry has a **History** page listing each change made to it on GitHub,
  with its date, message and author.
- Any earlier version can be compared with the current one, line by line, with what was added and
  removed marked. Only post and changelog files can be read this way.

## Finding posts

The content library can be filtered by kind, by status (published, draft, scheduled or not built),
by posts that need a look, and searched by title and address. The filters stay in the address, so a
view can be bookmarked, and a search that matches nothing says so.

## Verification

- `admin/tools/test-built.mjs` runs the built console with a stand-in for the site's Worker: the
  filters and their empty state, a search shown back without breaking out of its field, scheduling
  in New York time with a refusal keeping what was typed, history, diffs, and the activity entries.
- `tools/test-scheduled-publishing.mjs` checks the publisher: only drafts whose time has passed go
  live, the build and audit run first, and the run is recorded. `tools/test-admin-connections.mjs`
  checks the history and version operations reach only post and changelog files, by full commit id.
- The release audit accepts a publish time only on a draft.
