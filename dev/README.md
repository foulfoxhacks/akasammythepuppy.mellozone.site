# foulfoxhacks.dev

Where Sammy's software lives: a page for every tool with its install steps, known limits and
releases, plus case studies, a blog and a changelog. `akasammythepuppy.me` is who Sammy is; this site
is the developer work, sharing its identity, data and look with the creator site in `../astro`.

| | |
| --- | --- |
| Canonical origin | `https://foulfoxhacks.dev` |
| Alternate addresses | `https://dev.akasammythepuppy.me` and `https://www.foulfoxhacks.dev`, answered with a 301 to the same path on the canonical origin |
| Stack | Astro 7, Svelte 5 islands, Tailwind CSS v4, a Cloudflare Worker serving `dist/` |
| Worker | `foulfoxhacks-dev`, connected to this repository with Workers Builds (root directory `dev/`) |
| Routes | `/`, `/tools/` and one page per tool, `/case-studies/` and entries, `/about/`, `/blog/` and entries, `/changelog/` and entries, `/rss.xml`, `/sitemap.xml`, `/llms.txt`, `/robots.txt`, `/.well-known/security.txt` |

## Development

```powershell
cd dev
npm ci
npm run dev           # http://localhost:4321 — drafts show here, never in a build
npm run test:worker   # redirects, headers, caching, the Spotify endpoint
npm run build
npm run test:built    # every built page: one H1, canonical, robots, Open Graph, JSON-LD, links, sitemap
npm run preview       # the built site through the Worker, http://127.0.0.1:8788
```

The `Validate foulfoxhacks.dev` workflow runs the tests, the build and a Wrangler dry run on every
change to `dev/` and to the shared inputs in `astro/`.

## One source with the creator site

The dev site keeps no copy of anything the creator site owns. It reads it at build time:

| What | From |
| --- | --- |
| Reviewed tools | `astro/src/data/projects.json` via `astro/src/lib/projects.ts`; `src/lib/tools.ts` adds this site's routes |
| Profile links, name, logo, Discord invite | `astro/src/lib/social-links.ts`, `astro/src/lib/site-chrome.ts` |
| The Person in structured data | the same `@id`, `https://akasammythepuppy.me/#sammy` |
| Creator engineering notes | `astro/src/content/changelog/*.md`, linked to their canonical entries |
| Live Discord presence | `astro/src/lib/lanyard-presence.js` |
| Keep Android Open deadline | `astro/src/lib/display-preferences.ts` |
| Crawler policy | `astro/public/robots.txt`, rewritten only for host and sitemap by `src/pages/robots.txt.ts` |
| Logo, favicons, social card, project screenshots, Atkinson Hyperlegible | `astro/public/assets/`, copied into `public/assets/` by `npm run shared:assets` before every dev and build run; that folder is ignored by Git |

Text quoted from the creator site's Work & Skills and About pages lives in `src/lib/profile.ts` and
`src/lib/about.ts`, each passage marked with its source page. Change the creator page first.

## Content

- **Blog** posts are Markdown in `src/content/blog/`, **changelog** entries in
  `src/content/changelog/`, with the same frontmatter as the creator site plus an optional
  `description` (at most 160 characters) for the search snippet; the schema requires it when the
  summary is longer. `draft: true` keeps an entry out of every build. An empty blog index is
  `noindex` and out of the sitemap until its first post is published.
- **Every change to this site gets a changelog entry**, as on the creator site.
- **Public repositories** on `/about/` come from `src/data/github-repos.json`. `npm run sync:github`
  refreshes it; the `Update foulfoxhacks.dev repository list` workflow runs it weekly, records
  `polledAt`, and `npm run check:freshness` fails when the list is more than 10 days old.

## Recently played (Spotify)

The ticker under the navigation shows Sammy's recently played tracks and what is playing now, from
`/api/spotify/recent` on the Worker (`worker/src/spotify.js`), cached for two minutes. Until it is
connected the ticker links to the Spotify profile instead. To connect it once:

1. Create an app at https://developer.spotify.com/dashboard (Web API) with the redirect URI
   `http://127.0.0.1:8888/callback`.
2. Put `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in `dev/.dev.vars` (ignored by Git).
3. `npm run spotify:authorize`, open the link it prints, and approve with Sammy's account. It saves
   `SPOTIFY_REFRESH_TOKEN` to `.dev.vars` and prints the `wrangler secret put` commands for the
   deployed Worker.

The client secret and refresh token stay Worker secrets; no browser ever sees them.

## Design, themes and display settings

The site is Sammy's developer portfolio. The home page runs: hero, About me, Projects (with
category filters), Experience, Skills, Blog and changelog, and Contact. Every sentence on it comes
from `src/lib/about.ts`, `src/lib/profile.ts` or the project records; the filter script only hides
cards, so every project is in the HTML. Tool cards are `src/components/ProjectCard.astro`, shared
with the Projects page at `/tools/`. The header and footer links come from `src/lib/nav.ts`.

The site follows the device's light or dark setting until a visitor chooses. Display settings offer
the same choices as the creator site — theme (Light, Dark, High contrast, Match my device), text
size, spacing, readable font, underlined links, reduced motion — saved in the browser only and
applied before the first paint by the head script in `src/lib/display.ts`. A theme only changes the
custom properties at the top of `src/styles/global.css`.

## Search and performance

- One H1, a self-canonical, complete robots directives, Open Graph and Twitter metadata on every
  page; a JSON-LD graph with WebSite, the page, breadcrumbs, the shared Person, and per page an
  ItemList of SoftwareSourceCode (projects, repositories), a Blog, or a BlogPosting/TechArticle.
- `sitemap.xml` with a last-modified date per route, from the same route list as `llms.txt`.
- Each tool has a Markdown version at `/tools/<slug>.md` for language-model readers, marked `noindex`
  by the Worker. Old `/projects/` addresses 301 to `/tools/`.
- Project screenshots are AVIF and WebP at 480–1440 px (`src/components/ProjectImage.astro`);
  the hero image is preloaded; internal links prefetch on hover; `/_astro/` is cached for a year.

## Deployment

Every push to `main` deploys: the Worker is connected to this repository in the Cloudflare
dashboard (Workers Builds, root directory `/dev`, build `npm run build`, deploy
`npx wrangler deploy`), and Wrangler attaches the three custom domains in `wrangler.jsonc`. The
`name` there must stay the dashboard Worker's name. `npm run deploy` from `dev/` still works for a
manual deploy.

A custom domain cannot attach over an existing A, AAAA or CNAME record at the same hostname. The
registrar's parking records on `foulfoxhacks.dev` and `www` were removed for that; the
verification TXT records stay.

Worker secrets: the three `SPOTIFY_*` values above. Without them the ticker links to the Spotify
profile instead. They persist across deploys.

If Wrangler reports "fetch failed" on this machine, prefix the command with
`NODE_OPTIONS=--dns-result-order=ipv4first`; its IPv6 route to Cloudflare is unreliable.

`.dev` is on the HSTS preload list, so the site only ever loads over HTTPS.

## Security and privacy

Astro emits a hashed Content-Security-Policy per page (`astro.config.mjs`); the Worker adds HSTS,
`nosniff`, a referrer policy, a permissions policy and frame denial. The only third-party origins
are Lanyard (`api.lanyard.rest`) for the live Discord presence, Discord's avatar CDN and Spotify's
album-art CDN. The site sets no cookies and loads no analytics.

The type is Bricolage Grotesque, Inter and JetBrains Mono (SIL Open Font License 1.1). Earlier releases adapted their layout from
techtim-astro-bento-portfolio (MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
