---
title: "One place to change every platform link"
summary: "A renamed account or a new Discord invite is now changed once in the console, and the next build updates it on every page, in every language."
date: 2026-12-26
slug: platform-links
keywords:
  - platform links
  - admin console
  - Discord invite
  - social profiles
---

Each profile and invite address was written by hand wherever the site used it: about sixty files, including the pages, seven translation catalogs, the structured data and the Markdown copies. Changing one meant finding every copy, and a missed copy left a dead link.

**Platform links** is a new console page under Site, next to Settings. It lists every profile, channel and invite address the site links to: the Mello Zone Discord invite, TikTok, YouTube, Twitch, Kick, Instagram, Facebook, Bluesky, X, Ko-fi, Reddit, VRChat, Steam, PlayStation, LinkedIn, Spotify and Telegram. Change an address there and it's committed like any other record. The next build, about two minutes later, rewrites it in every built page, language, structured-data block, Markdown copy and script.

The sources keep each address as it was written, and the registry (`src/data/links.json`) pairs it with the current one. Setting an address back to its original undoes the change. A longer address under a profile moves with it, such as a TikTok video's link after a rename. An address that only begins the same way is left alone: changing `x.com/akasammythepup` doesn't touch `x.com/akasammythepuppy`. A test fails if an original address disappears from the sources, so the registry can't quietly stop reaching a link.

It covers the creator site. The developer site, the retro site and the Worker's own messages still write their links themselves.

Checked with the delivery tests (288), the site Worker's tests (499), the console's unit (68) and built (108) tests, and a rewrite test over a sample build.
