---
title: "The site's own checks move onto Ametherian"
summary: "The checks that test this site, live and on the local preview, now make their requests through Ametherian too, so no tool here calls Node's built-in fetch any more. Nothing on the pages changes."
description: "The delivery, revalidation, feed, translation and Lighthouse checks move from Node's built-in fetch to ametherian-http, with identical results."
searchTitle: "The site's own checks move onto Ametherian"
date: 2026-11-26
slug: site-checks-on-ametherian
keywords:
  - website
  - Ametherian
  - Sammy The Femboy Puppy
---

Yesterday's move onto [Ametherian](https://github.com/foulfoxhacks/Ametherian-NodeJS) left the
checks that test this site itself on Node's built-in fetch, because some of them have to reach the
local preview. This finishes that step. Visitors won't see a difference.

## What changed

- **The live and preview checks use the shared client.** The canonical delivery check, the cache
  revalidation check, the published-feed check, the Lighthouse run's start-up checks and the lookup of
  translated pages for the accessibility checks now make their requests through `ametherian-http`.
  That includes the feed check that runs after the live-status refresh, which still used Node's fetch.
- **Local access only for the local preview.** When a check is pointed at the local preview
  (`localhost` or `127.0.0.1`), it gets a client that may also reach this machine. Private networks and
  cloud-metadata addresses stay blocked even then. The client every other tool uses is unchanged and
  still refuses all local addresses.
- **Same requests.** Node's fetch quietly turned "don't use a cache" into a `cache-control: max-age=0`
  header; the feed check now sends that header itself, so its requests to the site are unchanged.

## Verification

Against the local preview, the revalidation check made the same 1,579 requests before and after with
identical status codes, robots headers, ETags and content types, and the translated-page lookup found
the same 77 pages. New tests check that every one of these tools uses the shared client, that the
preview client reaches the local machine but not private or metadata addresses, and that the feed
check still sends its no-cache header. The full release sequence ran before deployment. Node's fetch
is still what Astro and Wrangler use inside their own build tooling, which this site doesn't control.
