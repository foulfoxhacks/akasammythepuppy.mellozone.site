---
title: "Project directory, GitHub releases and feeds"
summary: "Projects is now a directory with search, filters and sorting. Each project page lists its GitHub releases with attached files and checksums, links to source, docs, issues and license, and says how to report a security problem and where to start contributing."
description: "Projects is now a searchable directory, with GitHub releases, checksums, Atom release feeds and contribution starting points for every project."
date: 2026-12-02
slug: project-directory-and-releases
keywords:
  - foulfoxhacks.dev
  - project directory
  - GitHub releases
  - Atom feed
  - checksums
  - good first issue
---

This revision builds the developer-site part of the 2 December blueprint: a project directory,
release history from GitHub, release feeds and contribution entry points. Every project description
is still the creator site's reviewed record; everything new comes from GitHub's published data.

## What changed

- **[Projects](/tools/) is a directory.** Search by name, summary or keyword, filter by category,
  platform, language and lifecycle stage, and sort by last update, latest release, name or category.
  Every card is in the HTML; the controls only hide and reorder them, and the choices stay in the
  address so a filtered view can be shared.
- **Lifecycle stages are defined on the page.** Active, maintenance and archived are worked out from
  GitHub's data at the last poll (a change in the last 90 days, none, or an archived repository).
  Idea, planning, paused and discontinued appear only when Sammy's project record states them.
- **Each project page** now has its lifecycle, platforms and latest release in the facts card, a
  "What does it run on?" section, links to the source, documentation, issue tracker and license,
  the latest stable release and latest pre-release, the earlier releases, a security contact and a
  "How can I contribute?" section.
- **Releases are GitHub's, as published.** Stable and pre-release are marked apart. A file is listed
  only when the release data has its download address, with the SHA-256 GitHub records for it.
- **[All releases](/releases/)** lists every project's releases newest first.
- **Atom feeds:** one per project at `/tools/<slug>/releases.xml` and one for every project at
  [/releases.xml](/releases.xml).
- **[Contribute](/contribute/)** lists open issues labelled good first issue or help wanted, each
  project's issue tracker, contributing guide and code of conduct where GitHub reports one, and the
  security contact from the creator site's `security.txt`.

## How it works

`npm run sync:github` now runs a second poller, `tools/sync-github-projects.mjs`, which reads the
project records from `astro/src/data/projects.json` and writes `src/data/github-projects.json`:
each repository's facts, up to 30 non-draft releases with their uploaded assets, and labelled
issues. Both pollers call GitHub through `tools/lib/http.mjs`, the Ametherian HTTP client the
creator site's tools use, pinned to the v0.1.0-build.5 release tarballs. The file records
`polledAt`, the weekly workflow commits it with the repository list, and `npm run check:freshness`
holds both files to their 10-day budget.

The weekly refresh runs on schedule again, Mondays at 06:17 UTC. Its schedule had been switched off
since November 26 while GitHub Actions billing blocked runs; with billing fixed it was turned back
on the same day as this release, and one run was started by hand to record a fresh `polledAt`.

Release notes are rendered by a small Markdown renderer that escapes everything first, so raw HTML
in a release body stays text, and images become links because the CSP serves no images from GitHub.

The creator site's project records gained one additive field, `platforms`, taken from each record's
own requirements text.

## Found while building it

The PearConnect repository answered 404 to GitHub's public API on December 2. Its page now says
GitHub did not answer publicly for the repository, shows no release data or feed, and its lifecycle
is "Not determined".

## How it was checked

- `npm run test:tools`: 4 new tests of release, asset, checksum and issue handling.
- `npm run test:worker`: 17 passed.
- `npm run build`, then `npm run test:built`: 129 passed, including new checks that every download
  link is an asset in the release data, every release is marked stable or pre-release, the feeds are
  Atom with resolving links and anchors, and the new pages are in the sitemap.
- `npx wrangler deploy --dry-run`.
- axe-core 4.13.0 (WCAG 2.2 AA and best practice) on the directory, three project pages, releases and
  contribute: no new findings; the existing Spotify ticker outside a landmark shows on every page.
- Screenshots at desktop, tablet and phone widths. They caught two layout faults that were fixed
  before release: the sort control widened the phone layout to two columns, and the table's rounded
  corner clipped the first letter of the file list's caption.
