---
title: "TikTok posting app: domain and autopost address verified"
summary: "Added TikTok's verification files for the domain and under /autopost/, so the new TikTok posting app can pull Autopost photo cards from the site."
date: 2026-12-25
slug: tiktok-posting-verification
keywords:
  - TikTok
  - autopost
  - site verification
---

Sammy created a second TikTok developer app for Autopost's photo posts. TikTok's Content Posting API pulls photos only from addresses the app has verified, and it checks the address `https://akasammythepuppy.me/autopost/` by fetching a text file there.

- Added that file, exactly as TikTok supplied it, at `/autopost/tiktokXFaEzADJwJ2MoAKPNB91qQ0lNkg71DuM.txt`, beside the photo cards Autopost already serves.
- TikTok also asked to verify the whole domain, `akasammythepuppy.me`, separately. Its file is at the site root, `/tiktokhGxsjirWQIu6Z54Qgo5rRlG9hLOvtMQL.txt`, also exactly as supplied.
- The sandbox version of the TikTok app checks the `/autopost/` address with its own file, at `/autopost/tiktokz2CKvwya04HcN9UqDbVBd5Cz1kZz97G4.txt`, also exactly as supplied.
- The sandbox also verifies the whole domain with a separate file at the root, `/tiktokFux5H998hkZIay0PvvBCyV3vD0vF9waZ.txt`, also exactly as supplied.
- Nothing else changed. The posting app still needs its keys saved on the Keys page and TikTok's audit before posts can be public.
