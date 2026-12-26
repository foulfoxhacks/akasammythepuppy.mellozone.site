---
title: "Posts on the site, rich embeds and a birthday wall"
summary: "Sammy's posts have a page at /social/posts, the composer takes image uploads and hashtags, posts carry full embeds, and visitors confirm they are 18+."
date: 2026-12-26
slug: posts-embeds-birthday-wall
keywords:
  - posts
  - feeder
  - embeds
  - age gate
  - Discord
  - Telegram
---

- **Posts page:** posts Sammy writes in the console's Feeder with "Show on my site" ticked appear at [/social/posts](/social/posts/), newest first, with their image, link and hashtags. A post marked NSFW never appears there, or anywhere else on the public site.
- **Composer:** an image can be uploaded straight from the composer into the media library, with camera and location data removed in the browser first. An image needs alt text. Posts take hashtags, and each post goes to the site, to chosen destinations, or both.
- **Rich embeds:** Discord gets a full embed (title, link, text, image, source and credit). Telegram gets a photo with a caption, blurred as a spoiler when NSFW, or a message with a large link preview. Bluesky gets a link card, Reddit a link post, and webhooks get the embed in their JSON. Each destination can switch embeds off.
- **Birthday wall:** visitors enter their date of birth once per browser session, and anyone under 18 is turned away. The date never leaves their browser and is forgotten when it closes. Search engines and link previews read pages as before, the privacy, terms and trust pages stay readable, and the wall can be turned off under Feature flags in the console.
