---
title: "Live alerts: a notification when Sammy goes live"
summary: "The live page can now send a browser notification the moment Sammy's Twitch stream starts. It's opt-in, stores only a push address, and Twitch tells the site directly, with no polling."
description: "Turn on live alerts on the live page to get a browser notification the moment Sammy's Twitch stream starts. Opt-in, and only a push address is stored."
searchTitle: "Live alerts when Sammy goes live"
date: 2026-11-10
slug: live-alerts
keywords:
  - live alerts
  - push notifications
  - Twitch
  - go live
  - Sammy The Femboy Puppy
---

The [live page](/live/#alerts) has a new **Turn on live alerts** button. Press it, allow
notifications, and that device gets a notification as soon as Sammy's Twitch stream starts. Press
it again to turn alerts off. It works in every language the live page is in.

## What's stored

Nothing until you press the button. Then your browser's push service (Google, Mozilla, Apple or
Microsoft, depending on your browser) gives the site an address for your browser. The site keeps
only that address and the date, with no IP address and nothing else about you, and uses it only for
these alerts. The [Privacy Policy](/privacy/#alerts) and [GDPR page](/trust/gdpr/) cover it, in
every language.

The alert itself carries no content through the push service. It's an empty signal, and your
browser then asks this site what to show: "Sammy is live!" and the stream's title. An address is
deleted when you turn alerts off, or as soon as the push service says it no longer works.

On an iPhone or iPad, add the site to your Home Screen first, because Apple only allows website
notifications there.

## How it knows

Twitch tells the site the moment a stream starts, so nothing polls. Every message from Twitch is
checked: it must carry Twitch's signature, be less than ten minutes old and not have been seen
before. If a stream drops and restarts within half an hour, nobody gets a second alert. The site
makes and keeps its own push keys, so no person ever handles them.

## In the admin panel

A new **Alerts** section shows how many devices have alerts on, whether Twitch's go-live events are
working, and when the last alert went out. It also has a button to send one by hand. The Twitch
app's secret can be saved there, sealed: it's never shown again.

## Verification

- `tools/test-live-alerts.mjs` checks that only real push services' addresses are accepted, that
  the push keys are sealed and their signatures verify, that an alert is an empty signed push,
  that addresses which are gone get removed, and that a large send is split into batches. It also
  checks that Twitch's messages are refused without the right signature, when stale or when
  repeated, and that a quick restart doesn't alert twice.
- `tools/test-live-alerts-page.mjs` runs the button on the real page in a browser, with the
  browser's push API stood in for. It checks every state, in English and Spanish, and without
  JavaScript, with no console errors, and that the service worker never handles page loads.
- `tools/test-admin-connections.mjs` checks the Alerts section, including that the Twitch secret is
  never shown again and that a manual alert needs its confirmation.
- The new screens were checked in Chrome at 1280, 768, 375 and 320 pixels wide.
- The Validate sequence passed before release, including the browser and accessibility suites.
