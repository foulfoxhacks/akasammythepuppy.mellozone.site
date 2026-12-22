---
title: "Privacy choices, policies and more sources"
summary: "A privacy banner that honours Global Privacy Control now asks before the Discord status and Spotify album covers connect to other companies, the site has its own privacy policy and terms, and the blog reads twenty-one sources across six topics."
description: "foulfoxhacks.dev adds a GPC-aware privacy banner, a privacy policy and terms of service, and more VRChat, VR, Discord and furry fandom sources on the blog."
date: 2026-12-22
slug: privacy-choices
keywords:
  - foulfoxhacks.dev
  - privacy
  - Global Privacy Control
  - VRChat
  - reading list
---

## Privacy choices

The site still sets no cookies and loads no analytics. Two live extras do connect to other
companies, and they now wait for an answer:

- the Discord status on the home page, from Lanyard (api.lanyard.rest);
- the album covers in the Spotify strip, from Spotify's image server (i.scdn.co).

A banner asks once, at the bottom left of the page, without covering it. "Allow live extras" turns
both on; "Keep them off" keeps them off, and the strip still lists the tracks without covers. A
browser that sends Global Privacy Control is never asked: the extras stay off, and Privacy choices
says why. The answer is kept in this browser's local storage under `foulfoxhacks:privacy`.
"Privacy choices" at the foot of every page reopens it.

The banner is in each page's HTML, hidden, and opened by script, so a visitor without JavaScript or
a crawler gets the whole page and no outside connection.

## Policy pages

- [Privacy policy](/privacy/): what Cloudflare processes, the one-in-ten request log, the two live
  extras, the two settings kept in the browser, Global Privacy Control, and the reading list.
- [Terms of service](/terms/): software licenses (each project's repository license governs it),
  content, acceptable use, the disclaimer and liability, law and contact. The passages it shares
  with the creator site's terms are quoted from them, in `src/lib/legal.ts`.

Both are linked from the foot of every page and are in the sitemap.

## Reading list

Five new sources, and two new topics:

- **VRChat and avatars:** VRChat Developer Updates, from the Official category of the VRChat Ask
  forum.
- **Virtual reality:** Road to VR and UploadVR.
- **Furry fandom:** Flayrah.
- **Platforms:** discord.js releases. The Discord blog is no longer narrowed to its engineering
  posts.

A release feed now gives one entry, its newest, so one tool cannot fill a row with builds from the
same day. On a phone each topic is a row of cards that swipes sideways, so the page stays short.

## Checks

`npm run test:built` checks that every page ships the banner hidden, links both policies and loads
nothing from Lanyard, Spotify or Discord in its HTML, and that the privacy policy names each outside
host and stored key. In the preview, the banner showed on a first visit with no connection to
Lanyard, "Allow live extras" started the Discord status, and a browser sending GPC got the
explanation instead of the buttons.
