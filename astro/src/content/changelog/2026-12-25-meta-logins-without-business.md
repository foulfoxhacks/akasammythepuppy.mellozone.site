---
title: "Instagram and Facebook connect without a business portfolio"
summary: "Instagram and Facebook now connect through two Meta apps that need no business portfolio, and the Facebook Page's posts come through the Instagram connection."
date: 2026-12-25
slug: meta-logins-without-business
keywords:
  - Instagram
  - Facebook Page
  - Meta login
---

Connecting Instagram or the Facebook Page in the admin console kept failing. Both used a Meta app tied to a business portfolio, which Sammy's accounts can't use. Meta's newer Instagram login turned out to need a business portfolio too, so Sammy set up two new Meta apps without one, and the connections now use them.

- **Instagram** signs in through Facebook on the "Sammy Site Social" app, with a login configuration that grants Instagram and Page access. The site finds the Facebook Page linked to @akasammythepuppy and keeps that Page's own token, which doesn't expire. That one token reads the Instagram posts and counts and the Facebook Page's posts. The Instagram account must be a Creator or Business account linked to that Page.
- **Facebook** signs in with the standard Facebook login on the "Sammy Site Login" app, asking only for the public profile. A Consumer-type app can't ask for Page access, so this connection only records which Facebook account signed in. The Page's posts come through the Instagram connection.
- The old Meta app's keys were removed from the site's Worker, and the new apps' IDs, secrets and login configuration were saved there.

Checked with the site Worker's tests (497), which cover both sign-ins, refusing Pages linked to another Instagram account or to none, and the console's connection checks. Not yet tried against Meta itself.
