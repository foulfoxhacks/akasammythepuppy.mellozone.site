---
title: "A live badge in the header, and a live check that runs on time"
summary: "Every page's header can now show when Sammy is live on Twitch. It reads a check that runs every five minutes, because the old schedule could miss a whole stream."
description: "Every page's header can now show when Sammy is live on Twitch, from a viewer count checked every five minutes."
searchTitle: "A live badge in the header"
date: 2026-11-04
updated: "2026-11-04"
slug: live-badge-in-the-header
keywords:
  - live status
  - Twitch
  - Cloudflare Workers
  - service bindings
  - Sammy The Femboy Puppy
---

Every page's header can now show when Sammy is live on Twitch. On wider screens it's a small
pill beside the name, and on phones it's a status dot on the logo, because a phone header has no
room for the pill. It links to the [live page](/live/).

## Why the check moved

Live status came from a GitHub schedule set to run every ten minutes. In practice it ran every five
to seven hours, so a stream could start and end between two runs. The site now reads the Twitch
viewer count that Sammy's social-poller service already collects every five minutes, and it needs
no rebuild to change.

The home page's "LIVE now on Twitch" link and the status line on the live page read the same
answer, so the badge and the page it links to can't disagree.

## What it won't do

A badge that stays on after a stream has ended is worse than no badge. If the count is more than ten
minutes old, or the last check failed, the site stops saying Sammy is live. The badge also stays
hidden if the site can't get an answer at all, so a page that can't find out says nothing.

The viewer count is the only signal, so a stream with nobody watching yet reads as offline, and the
count can trail the start of a stream by a few minutes.

## Verification

- `tools/test-live-status.mjs` runs the Worker's real feed route against a stand-in for the poller,
  including stale counts, failed checks, bad answers and an unreachable service.
- `tools/test-live-badge.mjs` turns the badge on through its real data path on five pages at seven
  widths. It compares each with the same page without the badge, and checks contrast in all three
  themes and the cases where the badge must stay hidden.
- The Validate sequence passed before release, including the browser and accessibility suites.
