---
title: "A now page, an avatar gallery, and communities on the move"
summary: "New pages for what Sammy is doing now, VRChat avatars and 88×31 buttons, a scrolling communities section, and a build number in every footer."
description: "New pages for what Sammy is doing now, VRChat avatars and 88×31 buttons, plus a scrolling communities section and a build number in every footer."
searchTitle: "A now page and an avatar gallery"
date: 2026-11-04
updated: "2026-11-04"
slug: now-avatars-and-communities
keywords:
  - now page
  - VRChat avatars
  - 88x31 buttons
  - Anthroverse
  - Sammy The Femboy Puppy
---

Sammy is [back to streaming](/blog/back-to-streaming/), and the site has some new corners to go with
it.

## New pages

- **[Now](/now/)** says what Sammy is doing at the moment.
- **[Avatars](/avatars/)** gathers ten VRChat avatars in one gallery, with notes on the character,
  reference and base behind each.
- **[Buttons](/buttons/)** has an 88×31 button for linking to this site, with code to copy, and the
  [furry webring](https://furryring.neocities.org/)'s widget. Only this page's security policy allows
  that script, and the [Privacy Policy](/privacy/) and [GDPR page](/trust/gdpr/) now name it.

All three are linked from the footer.

## On the community page

Halfway down the [community page](/community/), logos for Anthroverse, Black Hills Anthropomorphic
Arts, Furry Con Archives and Furry Refuge now scroll past. They stop when you hover over them or
tab into them. If your device or the Display settings ask for less motion, they don't move at all
and you can scroll them yourself.

Below them are two new lists: where to find Sammy at cons, and Sammy's contributions to the fandom.

## In every footer

The footer now shows a build number, made of the build date and commit. The credit that used to sit
there moved to [Site credits](/trust/#credits) on the Trust page, because the template's license still
asks for it.

## Verification

- `tools/test-build-number.mjs` checks that every built page shows a real build number, never the
  placeholder.
- `tools/test-webring.mjs` runs the widget in a real browser against the page's real security
  policy, before and after the ring lists this site, and with the ring unreachable.
- The Validate sequence passed before release, including the browser and accessibility suites.
