---
title: "The site runs on a Worker named for it"
summary: "The Cloudflare Worker that serves foulfoxhacks.dev is now called foulfoxhacks-dev instead of akasammythepuppy-mellozone-site, the name the dashboard took from the repository."
description: "The Cloudflare Worker serving foulfoxhacks.dev is now named foulfoxhacks-dev, renamed in place with its domains, secrets and builds."
date: 2026-11-11
slug: foulfoxhacks-dev-worker
keywords:
  - foulfoxhacks.dev
  - Cloudflare Workers
  - Workers Builds
  - deployment
---

The Worker behind this site was created by connecting the repository in the Cloudflare dashboard,
so it took the repository's name, `akasammythepuppy-mellozone-site`, which reads like the creator
site's. It is now `foulfoxhacks-dev`, and `wrangler.jsonc` carries the same name, as Workers
Builds requires.

It was renamed in place rather than replaced. The Worker kept its ID, so the three custom domains,
the Spotify secrets, its logs and its Workers Builds connection stayed with it, and no request went
to a different Worker. A second Worker beside the first would have fought it for the domains:
Workers Builds deploys under the connected Worker's name whatever the configuration says, and
during a build Wrangler moves a custom domain from another Worker without asking, so every push to
`main` would have handed the domains back and forth.

Checked after the rename: the Cloudflare API lists `foulfoxhacks.dev`, `www.foulfoxhacks.dev` and
`dev.akasammythepuppy.me` on `foulfoxhacks-dev`, its workers.dev address is still off, and the three
Spotify secrets are still set. The home page and `/tools/` answer 200, the two alternate hosts
answer 301 to the same path here, and `/api/spotify/recent` returns recent plays with the
`Access-Control-Allow-Origin` header for the retro site. Workers Builds is still connected to the
Worker, building `/dev` from `main`.
