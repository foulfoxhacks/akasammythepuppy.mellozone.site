# AKASammyThePuppy sites

Canonical production site: **https://akasammythepuppy.me/**

This repository holds four Cloudflare Workers deployments. [`AGENTS.md`](AGENTS.md) is the
authoritative rule set for all of them; [`DEPLOY.md`](DEPLOY.md) explains how each one reaches
production.

| Folder | What it is | Worker | Address |
| --- | --- | --- | --- |
| [`astro/`](astro/) | Creator site: static Astro build plus a Worker for feeds, forms, APIs and admin sign-in | `akasammythepuppy-creator-astro` | https://akasammythepuppy.me/ |
| [`admin/`](admin/) | Admin console: Astro rendered on request, reached only through the creator Worker's `ADMIN` service binding | `akasammythepuppy-admin` | `/admin/` on the creator site; no route of its own |
| [`dev/`](dev/) | Developer site, reading shared data from `astro/` at build time | `foulfoxhacks-dev` | https://foulfoxhacks.dev/ |
| [`retro-static/`](retro-static/) | The Foxxo Den: plain HTML, CSS and JavaScript, with a small `/api/*` script on D1 | `akasammythepuppy-retro-static` | https://retro.akasammythepuppy.me/ |

Each project has its own README: [`admin/README.md`](admin/README.md),
[`dev/README.md`](dev/README.md), [`retro-static/README.md`](retro-static/README.md). The rest of
this file is about the creator site in `astro/`.

The repository's historical name may still contain the former `akasammythepuppy.mellozone.site`
hostname. That name is not the site's canonical identity: production metadata and deployment
configuration use `akasammythepuppy.me`.

## Working on the creator site

```powershell
cd astro
npm ci
npm run test:delivery   # checks that do not read built output
npm run build
npm run test:worker
npm run test:built      # checks that inspect dist/
py -3 tools/audit.py    # dependency-free release audit
```

The full required sequence, including the browser checks below, is rule 9 of
[`AGENTS.md`](AGENTS.md). A check that reads `dist/` has to live in `test:built`, or CI runs it
before anything has been built.

Local Worker preview:

```powershell
cd astro
npm run preview         # applies migrations/ to the local D1, then serves http://127.0.0.1:8787
```

The preview passes local route overrides. Without them `wrangler dev` never invokes the Worker,
because the Worker is bound to `akasammythepuppy.me` as a custom domain and the local router does
not match it: every page answers `308` with a `Location` identical to the request URL.
`tools/test-preview-config.mjs` keeps the overrides in place.

Checks that need the preview running:

```powershell
cd astro
npm run test:browser        # axe, structured data, CSP and network, per route
npm run test:a11y           # phone and tablet widths, mobile navigation, print, text fit, themes
npm run test:interactions   # click-to-load embeds; needs the public Google Calendar to load
npm run test:lighthouse -- http://127.0.0.1:8787 local
```

After a deployment, `npm run check:live` checks the production pages, redirects and discovery
endpoints, and `npm run test:revalidation -- <origin> <label>` checks fresh and conditional
(304) responses keep the same robots policy.

Reports, for reading rather than gating:

```powershell
cd astro
npm run report:seo          # per-route titles, descriptions, word counts, internal links
npm run report:dead-css     # stylesheet rules no built or authored document can match
npm run report:freshness    # content pipeline ages and per-platform coverage, always exits 0
```

## GitHub Actions

Actions validates, refreshes content and reports; it does not deploy. Deployment is Workers
Builds (see [`DEPLOY.md`](DEPLOY.md)), so a bot commit to `main` goes live like any other.

| Kind | Workflows |
| --- | --- |
| Validation on push and pull request | `deploy-cloudflare.yml` (creator site, despite its name: validation and `wrangler deploy --dry-run` only), `validate-admin.yml`, `validate-dev-site.yml`, `validate-retro-static.yml`, `code-provenance-audit.yml` |
| Content pollers and schedules | `update-social-feed.yml` (hourly: social feed, media-kit metrics, platform content), `update-community-feed.yml` (every six hours: Mello Zone articles), `update-live-status.yml` (every ten minutes), `publish-scheduled-posts.yml` (hourly fallback for posts scheduled in the console; the site publishes them itself, see below), `update-dev-repositories.yml` (weekly: foulfoxhacks.dev repository list) |
| Health and search | `site-health-report.yml` (weekly Lighthouse and freshness report), `search-console-watch.yml` (daily), `google-discovery.yml` and `indexnow.yml` (on push to `main`) |

## Scheduled work without GitHub Actions

GitHub Actions stops whenever the account's billing does, and every Cloudflare cron trigger on the
account is in use. So the creator Worker keeps its own clock: `SiteClock`, a Durable Object
(`astro/worker/src/site-clock.js`) whose alarm fires every minute. Each turn runs the Worker's own
jobs (`site-jobs.js`), then the admin console's tick, and the System page in the console shows every
job's last run and result.

- **Scheduled posts**, every five minutes, committed through the `mello-zone-cms` GitHub App with a
  token limited to this repository's contents that expires within an hour. Its App ID and private
  key go on the console's Keys page.
- **IndexNow**, hourly: pages whose sitemap `lastmod` changed in the last two days, each sent once.
- **Retention** of audit and session records, daily, in the console.

## Content pipelines

Each poller writes its file only when the content changed, and also records `polledAt`, the UTC
day of the run, so a pipeline that has stopped is visible in Git within a day rather than
indistinguishable from a quiet week (`AGENTS.md` rule 13).

```powershell
cd astro
npm run check:freshness     # fails when a pipeline is outside its declared budget
```

Budgets, exemptions and waivers live in `tools/feed-freshness.json`. A waiver is a breakage
waiting on a credential change rather than a code change: it names the date it started, what was
observed and what would clear it, prints on every run, and does not fail the job, so a red run
keeps meaning that something new broke. `check:freshness` runs in the social, community and
scheduled-publishing workflows and in the weekly health report, which is the only one that can
catch a workflow that is disabled or not running at all. In September 2026 the hourly refresh
stopped committing for fourteen days and nothing said so.

## Admin console

`/admin/` is Sammy's admin console. The creator Worker handles the security check, sign-in and the
session check, then forwards console paths to the `akasammythepuppy-admin` Worker. Sign-in is
GitHub (only the `foulfoxhacks` account is admitted), or Discord or Google once their keys are
saved on the console's Keys page, each limited to the one account named there; only a GitHub
session can open or publish posts. Data behind the creator Worker's secrets (sealed grants,
reports, the post editor's GitHub commits, IndexNow, live alerts) is served to the console by the
creator Worker's internal backend. [`admin/README.md`](admin/README.md) has the architecture,
phases and deploy order; `AGENTS.md` rules 25 to 32 are its rules.

Database changes for the console and the creator Worker go in `astro/migrations/` (the
`creator-site` D1 database) and are applied by hand before the push that needs them; see
[`DEPLOY.md`](DEPLOY.md).

## Platform connections

The admin console's Connections page holds the OAuth grants the content pipeline uses, for the
four platforms whose credentials cannot be maintained by hand:

| Platform | Why it is here |
| --- | --- |
| Twitch | A user token lasts about four hours, and `helix/channels/followers` returns a total only for a user token carrying `moderator:read:followers`. An app token can read viewers but not followers, which is why follower totals went stale in September 2026. |
| TikTok | The live grant returns videos but no statistics, so it is missing `user.info.stats`. Re-consent is the only fix. |
| Instagram | Connected through Facebook Login for Business (Meta Unified Login); see below. |
| Kick | Viewers refresh on an app token; a follower total has never been returned. |

The refresh credential never leaves the creator Worker. The pollers ask
`/admin/api/grant/<platform>` for an access token (`tools/platform-grants.mjs`), the Worker
refreshes first if that token is close to expiry, and the reply carries the access token, its
expiry, the granted scopes and the verified account, never the refresh token. With no endpoint
configured, or with the Worker unreachable, each poller falls back to its Actions secret.

`worker/src/admin-connections.js` keeps every platform's endpoints and scopes in one table, with a
`proven` flag. TikTok, Twitch and Instagram are marked proven; Kick still carries a confirmation
note. A grant is written only after its granted scopes and its account identity have both been
checked, so a consent screen completed on the wrong account cannot replace a working grant, and
grants are sealed with AES-GCM before they reach the `ADMIN_GRANTS` KV namespace.

Configuration, by name only (values live in Cloudflare and GitHub, never in Git):

- Creator Worker secrets: `ADMIN_SESSION_KEY`, `ADMIN_GRANT_KEY`, `ADMIN_POLLER_TOKEN`,
  `ADMIN_GITHUB_CLIENT_ID`, `ADMIN_GITHUB_CLIENT_SECRET`, and each platform's client credentials
  (`TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET`, `TWITCH_CLIENT_ID`/`TWITCH_CLIENT_SECRET`,
  `INSTAGRAM_LOGIN_CLIENT_ID`/`INSTAGRAM_LOGIN_CLIENT_SECRET`/`INSTAGRAM_CONFIG_ID`, `FACEBOOK_CLIENT_ID`/`FACEBOOK_CLIENT_SECRET`,
  `KICK_CLIENT_ID`/`KICK_CLIENT_SECRET`).
- Sign-in is a GitHub OAuth app with callback `https://akasammythepuppy.me/admin/callback`. It
  requests no scopes.
- Each platform's developer console registers
  `https://akasammythepuppy.me/admin/oauth/<platform>/callback`.
- Instagram connects through Facebook Login for Business on its own Meta app ("Sammy Site Social",
  Business type, no business portfolio): `INSTAGRAM_LOGIN_CLIENT_ID` and `INSTAGRAM_LOGIN_CLIENT_SECRET`
  are that app's ID and secret, and `INSTAGRAM_CONFIG_ID` its login configuration (a user access
  token with `instagram_basic`, `pages_show_list` and `pages_read_engagement`; no `scope` is sent).
  The user token is made long-lived, the Page linked to @akasammythepuppy is found with
  `/me/accounts?fields=instagram_business_account{id,username}`, and only that Page's token, which
  does not expire, is kept, with the Instagram account ID and the Page ID. It reads the Instagram
  media and counts and the Page's posts on `graph.facebook.com`. The Instagram account must be a
  Creator or Business account linked to a Page Sammy manages. `INSTAGRAM_API_VERSION` defaults to `v26.0`.
- Facebook is classic Facebook Login on its own Consumer-type app ("Sammy Site Login",
  `FACEBOOK_CLIENT_ID`/`FACEBOOK_CLIENT_SECRET`) with `public_profile` only, because a Consumer app
  cannot ask for Page permissions. It records which Facebook account signed in; the feed does not use it.
- GitHub: repository variable `ADMIN_GRANT_ENDPOINT` (`https://akasammythepuppy.me`) and
  repository secret `ADMIN_POLLER_TOKEN`, equal to the Worker secret of that name.

## Styles and site chrome

Authored stylesheets live in two places:

```text
astro/src/styles/            # sources for the generated *.min.css bundles
astro/public/assets/css/     # stylesheets pages reference directly, plus generated bundles
```

`public/assets/css/*.min.css` is build output. Edit the matching file in `src/styles/` and let
`npm run minify:assets` regenerate it; `tools/test-generated-assets.mjs` fails if a bundle stops
matching its source.

The site header and footer are defined once, in `astro/src/lib/site-chrome.ts`. Page sources mark
where they go with `<!--site-header-->` and `<!--site-footer-->` comments; `ArticlePage.astro` and
`ProjectDocument.astro` call the same renderers. Add a navigation entry there, not per page.

## Publishing

Blog posts live in `astro/src/content/blog/` and changelog entries in
`astro/src/content/changelog/`. Both use Markdown frontmatter validated by the Astro content
schemas and the release audit. They can be written by hand or from the console's editor, which
commits them to `main`; a post with `publishAt` is published by the site's own clock (below), with `publish-scheduled-posts.yml` as an hourly fallback.

## Search and identity policy

The canonical creator origin is `https://akasammythepuppy.me`. Every production surface agrees on
it: Astro `site`, canonical links, `og:url`, structured-data `url` and `@id`, sitemap URLs, `Link`
headers, social-profile identity links, the IndexNow URL inventory, Search Console checks and the
Markdown and LLM-readable references. `astro/public/robots.txt` is the crawler-policy authority
(`AGENTS.md` rule 6).

## Creator identity

- Creator website: https://akasammythepuppy.me/
- Creator projects and skills: https://akasammythepuppy.me/work/
- Developer site: https://foulfoxhacks.dev/
- Mello Zone community: https://mellozone.site/
