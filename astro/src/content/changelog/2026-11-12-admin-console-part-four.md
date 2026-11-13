---
title: "A new admin console, part four"
summary: "The content library, the post editor and feed import now run in the new admin console, so every signed-in admin page is the console's. The old admin pages are gone."
description: "The content library, post editor and feed import move into the new admin console, completing the move. The old admin pages are retired."
searchTitle: "Admin console, part four"
date: 2026-11-12
slug: admin-console-part-four
keywords:
  - admin console
  - blog
  - Cloudflare Workers
  - Sammy The Femboy Puppy
---

The fourth part finishes moving the admin area into the new console. Every page you see once
you're signed in now comes from the console. The site's Worker still runs the security check and
sign-in, connecting platforms, and the private connection the console reads through. The public
site is unchanged.

## What moved

- **Posts and changelog.** Every blog post and changelog entry in the last build, with whether it
  is published, a draft or not built yet, what search results show for it, and links to edit it
  here or on GitHub.
- **The editor.** Writing a new post or changelog entry, or editing one, works as before: the same
  checks the build and release audit apply, a commit to GitHub made as you, and the site rebuilding
  in about two minutes. A post that can't be published comes back with everything as typed and a
  list of what to fix. An edit made against an older version is still refused instead of
  overwriting.
- **Import from a feed.** Reading an RSS, Atom or JSON feed, keeping a list of saved feeds, and
  opening one of its posts in the editor with a line saying where it was first published. A post
  copied this way still needs you to confirm you wrote it or may republish it.

Publishing, saving a draft, and saving or forgetting a feed are recorded in Activity, with the
post's file and title but never its text.

## Retired

The old admin pages, their navigation and their styles are removed from the site's Worker. The
only pages it still draws itself are the security check, the sign-in pages and their error
messages.

## Verification

- `admin/tools/test-built.mjs` runs the built console with a stand-in for the site's Worker and
  checks the library, the editor and import: escaping of a post's text and a feed's titles, what
  each button sends (never the form's security token), a refusal keeping what was typed, the
  activity entries and what they leave out, and that only the editor's own messages can appear on
  the library page.
- `tools/test-admin-connections.mjs` and `tools/test-feed-import.mjs` check the site Worker's side:
  opening a post from GitHub, every publishing rule, the version check, that only post and
  changelog files can be reached, sessions without a GitHub key, feed import, and that every signed-
  in admin address now goes to the console.
