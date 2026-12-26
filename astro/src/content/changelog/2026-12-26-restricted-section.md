---
title: "An 18+ restricted section for age-verified Discord members"
summary: "The restricted section lets in members of Sammy's Discord server who hold an age-verified role, checked on the site's own server, and logs each verification."
date: 2026-12-26
slug: restricted-section
keywords:
  - restricted section
  - age verification
  - Discord
  - 18+
---

The site now has a restricted section at `/restricted/` for adults in Sammy's community.

- **Who gets in:** visitors sign in with Discord. The site asks Discord only for their name and their roles in Sammy's server, and lets them in if they hold one of the age-verified roles Sammy chooses. The Discord sign-in is cancelled right after the check, and nothing about the member is kept.
- **How long:** the pass lasts until the browser closes, or 12 hours at most. Then the role is checked again, so someone who loses the role loses access.
- **What's inside:** posts the Feeder sends there, including NSFW posts, which never appear anywhere else on the site. Search engines and link previews only ever see the sign-in page, which is marked noindex and carries the RTA adult label.
- **Log:** each verification, and a summary each day, is posted to Sammy's private log channel without pinging anyone. The console shows two weeks of counts and is where the server, roles and pass length are changed.
