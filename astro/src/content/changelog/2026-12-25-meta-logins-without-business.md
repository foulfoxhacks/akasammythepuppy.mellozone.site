---
title: "Instagram and Facebook connect without a business portfolio"
summary: "Instagram now connects with its own login and the Facebook Page with classic Facebook Login, so neither needs a business portfolio."
date: 2026-12-25
slug: meta-logins-without-business
keywords:
  - Instagram
  - Facebook Page
  - Meta login
---

Connecting Instagram or the Facebook Page in the admin console always opened Meta's "Log into business tools" screen. Both connections used Facebook Login for Business, which needs a business portfolio, and Sammy's Instagram and Facebook can't use one.

- **Instagram** now uses Instagram's own login on instagram.com. It needs a Creator or Business account, but no Facebook Page and no business portfolio. The connection keeps Instagram's 60-day token and extends it automatically a week before it runs out. The feed and media-kit counts read Instagram's own API for it.
- **Facebook Page** now uses classic Facebook Login on its own Meta app. It asks for the two Page permissions directly, with no business login configuration. The site keeps only the Page's own token, which doesn't expire.
- Until the new app's ID and secret are saved, the existing Instagram grant keeps working as before.

Checked with the site Worker's tests (498), which now cover both new login flows and the Instagram token extension, plus the console's unit tests (62).
