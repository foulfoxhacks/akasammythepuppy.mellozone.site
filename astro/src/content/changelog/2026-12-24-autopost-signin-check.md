---
title: "Autopost checks its Bluesky sign-in before the first post"
summary: "Until the first queued post (Monday, December 28, 9:30 AM New York time), the autopost clock signs in to Bluesky once a day without posting, and the admin System page shows whether it worked and when the next post goes out."
description: "Autopost signs in to Bluesky once a day while nothing is due, so a bad app password shows before Monday's first post."
date: 2026-12-24
slug: autopost-signin-check
category: improvement
keywords:
  - autopost
  - Bluesky
  - automation
---

The autopost clock runs every 5 minutes. Its first week holds 33 posts, starting Monday, December 28 at 9:30 AM New York time. Until then it could only report "Nothing due," so a wrong or revoked Bluesky app password would have shown up only as failed posts on Monday.

While nothing is due, the clock now signs in to Bluesky once a day and posts nothing. The System page then reads, for example, "Nothing due. Bluesky sign-in ok (2026-12-24). Next post 2026-12-28 09:30 New York time." If the sign-in fails, it says so and points to the Keys page. Only the result and its date are kept, never the password.

What each platform needs, as of today:

- **Bluesky:** ready. The handle and app password are saved on the Worker.
- **X:** waiting for the four API keys on the Keys page, and an X developer account with posting credit. Until then the clock skips X.
- **TikTok:** waiting for the separate TikTok posting app and its connection on the Connections page. Until TikTok audits that app, every post it sends is private.
- **Facebook and Instagram, personal accounts:** Meta offers no way to post automatically to a personal Facebook profile. Instagram can be posted to without a Facebook Page or a Business account, but only from a free Creator account. That is Sammy's call, so neither is built.

## Checks

- `tools/test-autopost.mjs` gained a test: the check signs in at most once a day, never posts, reports a failed sign-in, and never stores the password. 14 autopost tests and 445 worker tests passed.
