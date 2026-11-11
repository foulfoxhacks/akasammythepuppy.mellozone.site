---
title: "Watch the stream and chat on the live page"
summary: "The live page now has a Watch here section: one button loads Sammy's Twitch player and chat on the page, side by side on wide screens and stacked on phones. Nothing loads from Twitch until it's pressed."
description: "The live page can now show Sammy's Twitch player and chat, loaded with one button, side by side on wide screens and stacked on phones."
searchTitle: "Watch on the live page"
date: 2026-11-11
slug: watch-on-live
keywords:
  - Twitch
  - livestream
  - live chat
  - Sammy The Femboy Puppy
---

The [live page](/live/) now has a **Watch here** section, under the live status.

## How it works

A button loads Sammy's Twitch player and chat into the page. On a wide screen the chat sits beside
the player at the same height; on tablets and phones it sits below it. The player can go full
screen, and the chat follows the site's light or dark theme. Chatting needs a Twitch sign-in, inside
the chat itself, as on Twitch.

Nothing is loaded from Twitch until the button is pressed. Twitch may then set its own cookies, so
the privacy policy and the GDPR page now list the Twitch player and chat with the site's other
embeds. Without JavaScript the button is a link to the Twitch channel.

## Security

Only the live page, in each language, may show frames from Twitch. Every other page's security
policy still refuses them, and no page runs a script from Twitch.

## Also: ads.txt

The site now publishes [ads.txt](/ads.txt) with Sammy's Google AdSense publisher line, so AdSense
can confirm the site belongs to Sammy's account. No ads are shown yet.

## Verification

- New browser checks in `tools/test-live-watch.mjs`, part of `npm run test:browser`: nothing is
  asked of Twitch before the button is pressed; the player and chat load for the right channel,
  with this site's address and the page's theme, and titles in the page's language; the chat sits
  beside the player at 1440 pixels and below it at 768, 375 and 320, with no sideways scrolling;
  the button is a link without JavaScript; and no page logs an error, so the security policy lets
  both frames load.
- `tools/test-worker.mjs` checks that the live page in English, Spanish and Chinese may frame
  Twitch, runs no extra scripts, and that other pages can't frame Twitch.
- The new wording is translated into all seven languages.
- `dist/ads.txt` is built from `public/ads.txt` and holds exactly the line from AdSense.
- The Validate sequence passed before release, including the browser and accessibility suites.
