---
title: "Building foulfoxhacks.dev"
summary: "Why the developer side of my work got its own address, and how the site is put together: Astro, Svelte islands, Tailwind CSS and a Cloudflare Worker, reading its projects straight from my creator site instead of copying them."
description: "Why my developer work got its own address, and how foulfoxhacks.dev is built with Astro, Svelte, Tailwind CSS and a Cloudflare Worker."
date: 2026-10-29
slug: building-foulfoxhacks-dev
# A draft until Sammy has read it and made the wording Sammy's own. Drafts appear in `npm run dev`
# only, never in a build. Delete these two lines and the next to publish.
draft: true
keywords:
  - foulfoxhacks.dev
  - Astro
  - Svelte
  - Tailwind CSS
  - Cloudflare Workers
---

My creator site, akasammythepuppy.me, already holds my development projects, but they sit beside
streams, avatars, music and community work. foulfoxhacks.dev is the same work seen from the
developer side, under the name my code already lives under on GitHub.

## One source, two sites

The projects on this site are not a second copy. The build imports the same reviewed project
records, profile links and changelog entries the creator site publishes, and copies the shared
images from it before every build. When I review a project or change a link there, this site
picks it up on its next build.

## The stack

- **Astro** renders every page to static HTML, so the content is in the page before any script
  runs.
- **Svelte islands** handle the parts that are live: my Discord presence, the clocks, the Keep
  Android Open countdown, recently played tracks and the display settings.
- **Tailwind CSS v4** carries the same three themes as the creator site: dark, light and high
  contrast.
- **A Cloudflare Worker** serves the build, redirects dev.akasammythepuppy.me to this address,
  and adds the security headers.

## What's next

More write-ups about the tools in the projects list, starting with the ones that took the most
trial and error.
