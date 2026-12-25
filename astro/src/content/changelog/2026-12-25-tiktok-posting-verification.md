---
title: "TikTok posting app: autopost address verified"
summary: "Added TikTok's verification file under /autopost/, so the new TikTok posting app can pull Autopost photo cards from the site."
date: 2026-12-25
slug: tiktok-posting-verification
keywords:
  - TikTok
  - autopost
  - site verification
---

Sammy created a second TikTok developer app for Autopost's photo posts. TikTok's Content Posting API pulls photos only from addresses the app has verified, and it checks the address `https://akasammythepuppy.me/autopost/` by fetching a text file there.

- Added that file, exactly as TikTok supplied it, at `/autopost/tiktokXFaEzADJwJ2MoAKPNB91qQ0lNkg71DuM.txt`, beside the photo cards Autopost already serves.
- Nothing else changed. The posting app still needs its keys saved on the Keys page and TikTok's audit before posts can be public.
