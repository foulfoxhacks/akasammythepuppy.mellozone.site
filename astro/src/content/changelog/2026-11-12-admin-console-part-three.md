---
title: "A new admin console, part three"
summary: "Reports, platform connections, keys and live alerts now run in the new admin console. Saving the Twitch app secret now needs a recent sign-in, like every other key."
description: "Reports, platform connections, keys and live alerts move into the new admin console, and saving the Twitch app secret now needs a recent sign-in."
searchTitle: "Admin console, part three"
date: 2026-11-12
slug: admin-console-part-three
keywords:
  - admin console
  - security
  - live alerts
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The third part of the admin console moves four more pages out of the site's Worker and into the
console. Only the content library, the post editor and feed import are still served the old way;
they move in the next part. The public site is unchanged.

## What moved

- **Reports.** Every report sent through the site's report form, newest first, with its topic,
  where it happened, when, any link, the details and the reply address, plus delete and a test
  report. A visitor's text is always shown as text.
- **Platform connections.** TikTok, Twitch, Instagram and Kick, each with its state, the account
  and scopes it was granted, and the last failed attempt if there was one. Connecting still goes
  through each platform's own consent screen and comes back here. Forgetting a grant works as before.
- **Keys.** The Discord and Google sign-in keys. A saved secret is never shown again, only its last
  four characters, and a value set on the Worker still takes priority.
- **Live alerts.** How many devices have alerts on, whether Twitch's go-live events are set up, the
  push keys and the last alert, with setup, turning events off, the Twitch app secret and sending
  an alert by hand.

Each change on these pages is recorded in Activity: which report was deleted (never its text), which
grant was forgotten, which keys were saved or cleared (never their values), and each alert sent.

## Safer

- Saving the Twitch app secret on the Live alerts page now needs a sign-in from the last 15
  minutes, the same as changing any key. Otherwise you're asked to sign in again first.
- The site's Worker checks the recent sign-in for keys and the Twitch secret itself as well, so the
  rule holds even if a request reached it some other way.
- The Connect buttons may lead only to the four platforms' own consent screens; every other console
  page may send a form only to the console itself.

## Verification

- `admin/tools/test-built.mjs` and `admin/tools/test-built-secrets.mjs` run the built console with a
  stand-in for the site's Worker and check each page: escaping of everything shown, what each button
  sends, the activity entries and what they leave out, the recent sign-in for keys and the Twitch
  secret, and the form targets the Connections page allows.
- `tools/test-admin-connections.mjs`, `tools/test-report.mjs` and `tools/test-live-alerts.mjs` check
  the site Worker's side: each answer the console asks for, that none is given without a session,
  that a saved secret or token is never sent back, that keys and the Twitch secret refuse a stale
  sign-in, and that the old addresses now go to the console.
