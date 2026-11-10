---
title: "Write and publish posts from the admin panel"
summary: "Blog posts and changelog entries can now be written, edited and published from the admin panel. Each one is committed to GitHub as Sammy, and the site rebuilds in about two minutes."
description: "Blog posts and changelog entries can now be written, edited and published from the admin panel, committed to GitHub as Sammy."
date: 2026-11-10
slug: publish-from-the-admin-panel
keywords:
  - admin panel
  - content editor
  - publishing
  - GitHub
  - Sammy The Femboy Puppy
---

The admin panel's Content section now has an editor. **New blog post** and **New changelog entry**
start a fresh one, and **Edit** opens any existing post with every field filled in.

## How publishing works

The site is built from files in its GitHub repository, so publishing a post means committing its
file. The editor does that as Sammy, using the GitHub sign-in that opens the admin panel, through
the site's own GitHub app. Every change shows in the repository's history under Sammy's name, and
the site rebuilds in about two minutes. **Keep as a draft** saves the post without putting it on
the site.

## It won't publish something that breaks the site

Before anything is committed, the editor checks the post against the same rules the build and the
release audit use:

- 3 to 12 keywords
- a search title of 60 characters or less, and a description of 160 or less
- a real publish date, and an update date that isn't earlier
- no "# " heading in the post, because the title is already the page's main heading

If something needs fixing, nothing is published, and everything typed stays in the form. If the
file changed on GitHub after the editor opened it, the editor refuses to overwrite the newer
version. Fields the editor doesn't show, such as a post's image, are kept exactly as they were.

## Behind the scenes

The check that compares what search engines see against a saved snapshot used to fail every time
a post's title changed or a new post appeared. That made every edit look like a mistake, including
the blog post edits made on GitHub on November 7. It now leaves a post's words, and whether a post
exists, to the content rules and the release audit. It still compares the structure of every post,
and everything about every other page.

## Verification

- `tools/test-admin-connections.mjs` checks that the GitHub key is sealed into the sign-in and never
  readable, that a post opens with every field filled in, that publishing keeps frontmatter the
  editor doesn't show, that a new post gets a dated file and can't replace an existing one, that
  posts which would break the build are refused with what was typed kept, that a newer version on
  GitHub is never overwritten, and that the editor can't reach any file except posts.
- Every one of the 51 existing posts and entries was loaded into the editor and saved back without
  a single field changing.
- A trial edit (a retitled post and a brand-new one) was built and audited. It showed the snapshot
  check failing and the audit's 3-keyword minimum, which led to both changes above.
- The editor was checked in Chrome at 1280, 768, 375 and 320 pixels wide, with no sideways
  scrolling, every control labelled and at least 24 pixels.
- The Validate sequence passed before release, including the browser and accessibility suites.
