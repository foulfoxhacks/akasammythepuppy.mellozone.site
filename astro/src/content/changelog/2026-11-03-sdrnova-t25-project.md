---
title: "SDRNova T25 joins the projects, and the hub evens out"
summary: "A sixth project guide covers SDRNova T25, Sammy's trunk-tracking radio scanner for Android, reviewed against its v0.4.2 source. The projects hub gains a Radio & SDR collection, and its buttons and cards line up evenly."
description: "A sixth project guide covers SDRNova T25, a trunk-tracking radio scanner for Android, and the projects hub gains a Radio & SDR collection and even rows."
date: 2026-11-03
updated: "2026-11-03"
slug: sdrnova-t25-project
keywords:
  - SDRNova T25
  - P25 trunk tracking
  - Android SDR scanner
  - projects hub
  - Sammy The Femboy Puppy
---

Sammy asked for SDRNova T25 to join the projects page with a detailed description, and for the
page itself to be refined.

## The new guide

- **`/projects/sdrnova-t25/`** has the same sections as every other guide: overview, features,
  requirements, install, documentation, license, releases and a pinned reference to the reviewed
  source, `44ad46d`, which is the v0.4.2 release.
- **It says what is not done.** Every release so far is a pre-release that its own notes describe as
  untested on real hardware, and the guide says so first. It also lists what is not supported yet,
  that the app is receive only with no decryption, and that monitoring law varies by place.
- **The license note is exact:** the README declares GPL-3.0, and the repository has no standalone
  LICENSE file at that revision.
- **The image is a diagram made from the source, and its caption says so.** It is not a screenshot
  of the app, and no radio system was received for it.
- **It has no project website link.** The address intended for one does not resolve yet.

The first draft of this guide was written against v0.3.0 on 29 October. Three releases shipped
before it was published, so it was reviewed again: DMR Tier III trunking moved from not supported to
supported, the Setup tab is gone from the interface, and the release history is current.

## The projects hub

- **A fourth collection, Radio & SDR,** joins the category buttons, which now share one even grid.
- **Cards line up.** Each card keeps its tags and link along the bottom, so neighbours match, and a
  last card alone on its row spans the row with its image beside the text.
- **The repository count and review date are worked out from the project records,** so that line
  cannot go out of date.
- The Work page has a card for the project, and `llms.txt` lists it.

## Verification

- Every claim was read against the repository at `44ad46d`: the README, the build guide and the
  v0.4.0 to v0.4.2 release notes.
- The hub, guide and Work page were checked at desktop, tablet and phone widths: nothing overflows,
  the four category buttons match, and all six project images load.
- `test-projects` holds the guide to the same sections as the others, and the Worker serves it as
  indexable. All seven translations of the hub are complete.
- The app itself was not run; its own notes say it is untested on real hardware.
