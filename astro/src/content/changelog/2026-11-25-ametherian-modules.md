---
title: "The site's tools move onto Ametherian"
summary: "The tools that build and maintain this site move onto Ametherian, Sammy's own Node.js modules, for reading frontmatter and for every request they make to an outside service. Nothing on the pages changes."
description: "The site's tools move from gray-matter and Node's built-in fetch to Ametherian, Sammy's own Node.js modules, with identical output."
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
- **Outside requests.** Every tool that calls an outside service (IndexNow, Google, the social
  platforms, the Mello Zone feed, Twitch, schema.org) now goes through one shared client built on
  `ametherian-http`. It refuses to connect to private, loopback or cloud-metadata addresses, drops
  sign-in headers when a redirect leaves the original site, caps the size of every response and gives
  every request a deadline. The checks that test this site itself, or the local preview, keep Node's
  own fetch, since they have to reach the local machine.
- **Two requests the site's Worker makes.** Importing a blog from a feed address in the admin
  console, and committing a post to GitHub from its editor, now go through the same client's Workers
  build. A feed address can no longer point the Worker at a private or internal address, even through
  a redirect, and an oversized feed is cut off at 2 MB instead of being read whole first. The GitHub
  sign-in token is dropped if GitHub ever redirects elsewhere. Calls between the site and the admin
  console, and to the site's own files, stay exactly as they were.
- **Installed from a verified release.** Ametherian isn't on the npm registry yet. Its packages are
  pinned to one GitHub release, each file checked against the release's checksums, and npm is set to
  accept download links only when they're written in this site's own package list.

## Verification

The sitemap is byte-identical before and after, and all 79 posts and changelog entries read exactly
the same through both parsers. The community and social feed pollers and the media kit sync were run
against the live services through the new client and wrote the same kind of data with that day's
`polledAt`. A test checks that every outside-calling tool uses the shared client and that it refuses
local and private addresses; new Worker tests check that feed import refuses private addresses and
redirects to them and stops reading an endless body at its limit. The Worker grows by 14.5 KB
compressed (179 to 194 KB). The full release sequence ran before deployment.
