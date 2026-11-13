---
title: "Ko-fi and Discord buttons on every page"
summary: "Every page now has a Ko-fi button in the bottom-left corner that opens Sammy's Ko-fi panel, and a Discord button in the bottom-right that goes to the Mello Zone server. Ko-fi is also listed on the connect page."
description: "A Ko-fi button bottom-left opens Sammy's Ko-fi panel, a Discord button bottom-right goes to Mello Zone, and Ko-fi joins the connect page."
searchTitle: "Ko-fi and Discord buttons"
date: 2026-11-11
slug: kofi-and-discord-buttons
keywords:
  - Ko-fi
  - Discord
  - Mello Zone
  - Sammy The Femboy Puppy
---

Two round buttons now sit in the bottom corners of every page.

## Ko-fi, bottom-left

The coffee cup opens a panel with Sammy's [Ko-fi](https://ko-fi.com/akasammythepuppy) widget, the
embed Sammy supplied. The panel closes with its × button, the Escape key or a click outside it, and
it has a link to open Ko-fi in its own page instead. ko-fi.com isn't contacted until the panel is
opened for the first time, and the privacy policy and the GDPR page now say so.

## Discord, bottom-right

The Discord button is a link to the [Mello Zone Discord](https://discord.com/invite/BUvasrwDWP), the same
invite as the Join Discord button in the header.

## When they appear

Both wait until the cookie banner has been answered, so they never cover it. If your browser sends
Global Privacy Control or Do Not Track there is no banner, and they show at once. Without JavaScript
they're ordinary links. On the home page, the back-to-top button moved up so it sits above the
Discord button instead of on it.

## Ko-fi on the connect page

Ko-fi is listed under Elsewhere on the [connect page](/connect/), with Sammy's other profiles.

## Verification

- New browser checks in `tools/test-site-floaters.mjs`, part of `npm run test:browser`: the buttons
  stay hidden while the cookie banner is up and appear once it's answered, on a later page and with
  Global Privacy Control; they sit in their corners at desktop and phone widths; ko-fi.com is asked
  for nothing until the panel opens, and only once after that; the panel fits a tablet and a 320
  pixel phone, closes three ways and hands focus back; back-to-top clears the Discord button; the
  links work without JavaScript; and no page logs an error, so the site's security policy lets the
  Ko-fi frame load.
- The security policy allows frames from ko-fi.com, which `tools/test-worker.mjs` checks.
- The new wording is translated into all seven languages.
- The Validate sequence passed before release, including the browser and accessibility suites.
