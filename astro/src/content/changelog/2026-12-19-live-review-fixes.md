---
title: "Fixes from a review of the live site"
summary: "Cloudflare's bot check no longer logs a console error on every page, and layout slips found on the live work, community, live and avatar pages are fixed."
date: 2026-12-19
slug: live-review-fixes
category: improvement
keywords:
  - content security policy
  - responsive layout
  - light theme
---

After the December 19 layout release went live, every page on the live site was opened at desktop width and every English page at phone width. All 300 visits answered 200 with one H1 and no broken first-party requests, but each logged the same console error, and a visual pass found layout slips.

## The console error on every page

Cloudflare's bot detection adds a small inline script to every page as it leaves the edge. The site's Content Security Policy allows only scripts it knows by hash, so browsers refused this one and logged an error on all 300 visits. Each page response now carries a one-time nonce in its policy; Cloudflare reads it and puts it on the script it adds. The site's own inline scripts still run only by their hashes.

The same edge step removes the ETag from every HTML page, so browsers cannot revalidate a page with a 304. That is a zone setting, not something the site can change; it is recorded for Sammy to decide.

## Layout fixes

- **Work, light theme:** the résumé band at the end of the page showed dark strips down both sides. Its full-width extension now takes the band's own light colour.
- **Work, phones:** the page kept 10px side margins where others keep 16px; it now matches.
- **Work, tablets:** the capability and skill cards stay two to a row at 768px instead of six stacked.
- **Work, desktop:** the avatar pictures in the portfolio cards had become too small; the gallery is taller again.
- **Community:** a 512px gap above the publishing buttons on phones is gone, the three posts sit side by side on tablets, and the four community moments share the width on desktop instead of running past the edge.
- **Live:** the load button inside the player no longer touches both edges on phones.
- **Home, phones:** the live scene's photo strip cut through the face; it now starts higher.
- **Avatars, tablets:** each card puts its picture beside the text, as on phones.
