---
title: "TikTok joins the live badge"
summary: "The header badge now names TikTok as well as Twitch when Sammy is live, with a green and red ring around it."
description: "The live badge in the header now checks TikTok beside Twitch, says which platform is live, and carries a green and red alternating ring."
searchTitle: "TikTok live badge"
date: 2026-11-11
slug: tiktok-live-badge
keywords:
  - TikTok
  - Twitch
  - live status
  - Sammy The Femboy Puppy
---

The header's live badge used to appear only for a Twitch stream. Sammy asked for TikTok to count too,
on the same principle as the Twitch notifications.

## What it says

The badge names what it can see: **LIVE now on Twitch**, **LIVE now on TikTok**, or **LIVE now on
Twitch and TikTok**. The label is a client string, so every translated page says it in its own
language, and the [live page](/live/) repeats the same sentence in its status line. A green and red
ring alternates around the badge so it reads as a live signal at a glance, beside the red dot that
pulses inside it.

## Where the answer comes from

Twitch still comes from the social-poller Worker's viewer count. TikTok has no official live API, so
the Worker reads the public live-room endpoint TikTok's own web player uses: a room status of `2`
means live and `4` means offline. The request names this site rather than pretending to be a
browser; if TikTok turns it away, TikTok is simply left out. The two checks run together and are cached for a minute, so page
views do not become poller traffic.

## When a check fails

The platforms are kept apart. Each carries its own `polledAt`, and the browser ages them separately,
so a stale TikTok answer cannot keep the badge on and a stale Twitch answer cannot hide a fresh
TikTok one. If TikTok answers with a challenge or not at all, it is left out of the snapshot and the
Twitch answer still stands. If Twitch can't be checked, only a live TikTok room is shown: TikTok offline on its own would
say "offline" with a fresh date while knowing nothing about Twitch, so then, and when neither can be
checked, the packaged snapshot answers as before.

## Verification

- `tools/test-live-status.mjs` covers Twitch only, TikTok only, both, an unavailable TikTok, an
  unknown room status, both sources failing, and the per-platform freshness of a combined snapshot.
- `tools/test-live-badge.mjs` checks the three labels in English, Spanish and Japanese, a stale
  TikTok beside a fresh Twitch, the ring's animation and colour, and the live page agreeing with the
  badge.
- The Worker tests keep the feed's fallback to the packaged snapshot intact, including when Twitch
  can't be checked and TikTok is offline, and check the TikTok request's user agent.
- `tools/test-live-badge.mjs` also checks the Twitch-only label in Spanish and Russian and the
  TikTok label in Portuguese.
