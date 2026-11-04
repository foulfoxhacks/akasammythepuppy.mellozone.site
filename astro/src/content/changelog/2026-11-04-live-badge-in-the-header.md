---
title: "A live badge in the header, and a live check that runs on time"
summary: "Every page's header can now show when Sammy is live on Twitch. The check moved to the site's own server, because the old schedule could miss a whole stream."
description: "Every page's header can now show when Sammy is live on Twitch, from a check on the site's own server that runs every two minutes."
searchTitle: "A live badge in the header"
date: 2026-11-04
updated: "2026-11-04"
slug: live-badge-in-the-header
keywords:
  - live status
  - Twitch
  - Cloudflare Workers
  - cron trigger
  - Sammy The Femboy Puppy
---

Every page's header can now show when Sammy is live on Twitch. On wider screens it's a small
pill beside the name, and on phones it's a status dot on the logo, because a phone header has no
room for the pill. It links to the [live page](/live/).

## Why the check moved

Live status came from a GitHub schedule set to run every ten minutes. In practice it ran every five
to seven hours, so a stream could start and end between two runs. The site's Worker now has its own
cron trigger, which asks Twitch every two minutes and publishes the answer without a rebuild.

## What it won't do

A badge that stays on after a stream has ended is worse than no badge. Each snapshot records when
it was polled, and the Worker rewrites it on every poll while Sammy is live. If the check stops, the
snapshot goes stale, and the badge and the home page's live link both go away after ten minutes.

The badge also stays hidden if the check fails, so a page that can't find out says nothing.

## Not switched on yet

The Worker doesn't have its Twitch credentials yet, so the check does nothing for now and the badge
stays hidden. The site keeps using the status packaged in each release until they're in place.

## Verification

- `tools/test-live-poller.mjs` runs twelve checks against stand-ins for Twitch and storage, including
  failed requests, a rejected token and the writes allowed each day.
- `tools/test-live-badge.mjs` turns the badge on through its real data path on five pages at seven
  widths. It compares each with the same page without the badge, and checks contrast in all three
  themes and the cases where the badge must stay hidden.
- The Validate sequence passed before release, including the browser and accessibility suites.
