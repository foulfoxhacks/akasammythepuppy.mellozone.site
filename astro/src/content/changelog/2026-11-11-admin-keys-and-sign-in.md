---
title: "Keys, and signing in with Discord or Google"
summary: "The admin panel has a new Keys page for the IDs and secrets its features need, and Sammy can now sign in with Discord or Google as well as GitHub. Only Sammy's own accounts get in."
description: "The admin panel's new Keys page holds its IDs and secrets, and Sammy can sign in with Discord or Google as well as GitHub."
searchTitle: "Admin keys and sign-in"
date: 2026-11-11
slug: admin-keys-and-sign-in
keywords:
  - admin panel
  - Discord
  - Google
  - security
  - Sammy The Femboy Puppy
---

Sammy asked for keys and token settings in the control panel, and for Discord and Google as ways to
sign in.

## The Keys page

Under Platforms, next to Connections, **Keys** holds the IDs and secrets the panel's own features
need, so they can be entered in the panel instead of on the Worker. Each value is encrypted before
it's stored. A saved secret is never shown again: the page only says when it was saved and its last
four characters, and leaving the field empty keeps it. A value set on the Worker itself still takes
priority, and the page says so. Each group can be cleared in one go.

## Discord and Google sign-in

Both start **off**. Each is turned on by saving three things on the Keys page: the app's client ID
and secret, and Sammy's own Discord user ID or Google address. The page shows the redirect address to
register with Discord or Google and links to their consoles.

Once set up, the security check offers **Sign in with Discord** and **Sign in with Google** under
**Sign in with GitHub**. Only Sammy's account gets in: Discord is checked by user ID, and Google by
an address Google has verified. Any other account is turned away. A Discord or Google session can do
everything except publish posts, which goes through GitHub, and the editor says so.

## Verification

- `tools/test-admin-connections.mjs` checks that keys are stored encrypted, a saved secret never
  appears on the page, an empty secret keeps the saved one, a malformed value is refused, a group
  clears, and Keys needs a session. It runs both sign-ins against stand-ins for Discord and Google:
  the right authorization address and scope, Sammy's account let in, another account or an
  unverified Google address turned away, a used sign-in state refused, a cancelled sign-in
  explained, and the editor's message for a Discord session.
- The Keys page was checked at 1280, 768, 375 and 320 pixels with no sideways scrolling.
- The Validate sequence passed before release, including the browser and accessibility suites.
