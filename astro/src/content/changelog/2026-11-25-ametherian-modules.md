---
title: "The site's tools move onto Ametherian"
summary: "The tools that build and maintain this site start using Ametherian, Sammy's own Node.js modules, in place of third-party packages. Nothing on the pages changes."
description: "The sitemap's frontmatter reader moves from gray-matter to Ametherian, Sammy's own Node.js modules, with byte-identical output."
searchTitle: "The site's tools move onto Ametherian"
date: 2026-11-25
slug: ametherian-modules
keywords:
  - website
  - Ametherian
  - Sammy The Femboy Puppy
---

[Ametherian](https://github.com/foulfoxhacks/Ametherian-NodeJS) is Sammy's own set of Node.js modules with
no third-party code inside. This release starts moving the tools behind this site onto it, one
verified step at a time. Visitors won't see a difference; the point is fewer outside dependencies in
the code that builds the site.

## What changed

- **Reading frontmatter.** The sitemap generator now reads blog and changelog frontmatter with
  `ametherian-frontmatter` instead of gray-matter. That removes gray-matter and the nine packages it
  brought with it. The new reader refuses YAML features this site never uses (anchors, aliases, tags,
  merge keys, duplicate keys), so a malformed post fails the build instead of being read in a
  surprising way.
- **Installed from a verified release.** Ametherian isn't on the npm registry yet. Its packages are
  pinned to one GitHub release, each file checked against the release's checksums, and npm is set to
  accept download links only when they're written in this site's own package list.

## Verification

The sitemap is byte-identical before and after, and all 79 posts and changelog entries read exactly
the same through both parsers. The full release sequence ran before deployment.
