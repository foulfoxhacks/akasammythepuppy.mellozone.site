# AKASammyThePuppy creator site

Canonical production site: **https://akasammythepuppy.me/**

This repository contains the source for Sammy The Femboy Puppy's creator website. The active implementation is the Astro project in [`astro/`](astro/).

The repository's historical name may still contain the former `akasammythepuppy.mellozone.site` hostname. That repository name is not the site's canonical identity. Production metadata and deployment configuration must use `akasammythepuppy.me`.

## Active implementation

```text
astro/
```

Build output:

```text
astro/dist/
```

Production Worker:

```text
akasammythepuppy-creator-astro
```

## Developer site

[`dev/`](dev/) is foulfoxhacks.dev, Sammy's developer site: its own Astro project and Worker
(`akasammythepuppy-mellozone-site`, deployed by Workers Builds on every push to `main`), which reads its projects, profile links, shared images and crawler policy
from `astro/` at build time. See [`dev/README.md`](dev/README.md) and the developer-site rules in
[`AGENTS.md`](AGENTS.md).

## Retro site

[`retro-static/`](retro-static/) is The Foxxo Den at https://retro.akasammythepuppy.me/: plain HTML, CSS and
JavaScript with no build step, served by its own Worker (`akasammythepuppy-retro-static`), whose small script answers only `/api/*`.
Workers Builds deploys it on every push to `main` that changes `retro-static/`. See [`retro-static/README.md`](retro-static/README.md) and the retro-site rules in [`AGENTS.md`](AGENTS.md).

## Active development

```powershell
cd astro
npm ci
npm run test:delivery   # checks that do not read built output
npm run build
npm run test:worker
npm run test:built      # checks that inspect dist/
py -3 tools/audit.py
```

`test:delivery` runs before the build and `test:built` after it. A check that reads `dist/` has to
live in `test:built`, or CI runs it before anything has been built.

Dependency-free release audit:

```powershell
py -3 tools/audit.py
```

Local Worker preview:

```powershell
cd astro
npm run dev:worker
```

The preview passes local route overrides. Without them `wrangler dev` never invokes the
Worker at all, because the Worker is bound to `akasammythepuppy.me` as a custom domain and the
local router does not match it: every page answers `308` with a `Location` identical to the
request URL. Every browser-level check below runs against this preview, so the overrides are
what make them work. `tools/test-preview-config.mjs` keeps them in place.

Checks that need the preview running:

```powershell
cd astro
npm run test:browser        # axe, structured data, CSP and network, per route at 1440x900
npm run test:a11y           # 390x844 and 768x1024, open mobile navigation, print readability
npm run test:interactions   # click-to-load embeds; needs the public Google Calendar to load
npm run test:lighthouse -- http://127.0.0.1:8787 local
```

Reports, which are for reading rather than gating:

```powershell
cd astro
npm run report:seo          # per-route titles, descriptions, word counts, internal links
npm run report:dead-css     # stylesheet rules no built or authored document can match
npm run report:freshness    # content pipeline ages and per-platform coverage, always exits 0
```

## Content pipelines

Three scheduled workflows refresh the published data: the social feed and the aggregate media-kit
metrics hourly, the Mello Zone articles every six hours, the livestream state every ten minutes.
Each poller writes its file only when the content changed, and also records `polledAt` — the UTC
day of the run — so a pipeline that has stopped is visible in Git within a day rather than
indistinguishable from a quiet week.

```powershell
cd astro
npm run check:freshness     # fails when a pipeline is outside its declared budget
```

Budgets, exemptions and waivers live in `tools/feed-freshness.json`. A waiver is a breakage
waiting on a credential change rather than a code change: it names the date it started, what was
observed and what would clear it, prints on every run, and does not fail the job, so a red run
keeps meaning that something new broke. `check:freshness` runs in the two content workflows and in
the weekly health report, which is the only one of the three that can catch a workflow that is
disabled or not running at all — in September 2026 the hourly refresh stopped committing for
fourteen days and nothing said so.

## Admin control panel

`/admin/` is Sammy's control panel. After the Turnstile check and GitHub sign-in it opens on an
overview of guestbook messages waiting, stored reports, the boop total, live status, platform
connections and the deployed version, read from the `CF_VERSION_METADATA` binding. Its tabs are
Overview, Content, SEO, Settings, Guestbook, Reports and Connections, grouped in a sidebar. The pages
run no scripts; `worker/src/admin-ui.js` holds their shell and styles, and
`worker/src/admin-sections.js` the Content, SEO and Settings pages.

- **Settings** are site controls kept in the D1 `settings` table (`tools/site-db.sql`): an
  announcement bar, a guestbook switch, and search engine verification codes, which go on the
  home page only. `worker/src/site-settings.js` reads them, cached for
  15 seconds, and `feed-pages.js` renders them into pages with the settings' tag in the ETag.
  Apply the schema to the remote database before deploying code that needs a new table.
- **The post editor** (`worker/src/admin-editor.js`, `entries.js`, `github-content.js`) writes
  blog posts and changelog entries by committing them to `main` through the GitHub contents API,
  with the GitHub token from Sammy's sign-in. The token is sealed into the session cookie with
  `ADMIN_GRANT_KEY`. The repository is addressed by its numeric ID, 1269481614, and only dated
  files in `src/content/blog/` and `src/content/changelog/` can be read or written. Edits are
  checked against the content schema and `tools/audit.py`'s rules before anything is committed.
- **Blog import** (`worker/src/feed-import.js`, `admin-import.js`) reads RSS, Atom and JSON
  feeds over https and opens a post in the editor as Markdown, with its source. It publishes only
  after Sammy confirms permission to republish. Saved feeds are the `feeds` setting.
- **Live alerts** (`worker/src/live-alerts.js`, `twitch-eventsub.js`, `admin-alerts.js`,
  `public/alerts-sw.js`, `public/assets/js/live-alerts.js`): visitors opt in on `/live/`, and
  only their push address goes into the D1 `push_subscriptions` table. Twitch EventSub calls
  `/api/twitch/eventsub` when the stream starts, and the Worker sends empty pushes signed with
  VAPID keys it made itself and keeps sealed in `ADMIN_GRANTS`. Sends over 40 devices are split
  through the `SELF` service binding. Setup needs `TWITCH_CLIENT_ID` and the Twitch app's client
  secret, either as the `TWITCH_CLIENT_SECRET` Worker secret or saved in the panel.
- **Content and SEO** read `dist/admin/report.json`, which `tools/admin-report.mjs` writes at the
  end of every build. Every `/admin/` address runs the Worker first, so it is never served as a
  public file.
- **IndexNow** from the SEO section uses `worker/src/indexnow.js`, with the same key as
  `tools/submit-indexnow.mjs`: the one whose file is `public/2150d09272f847bba1debc471304f896.txt`.

## Platform connections

`/admin/connections` on the site Worker holds the OAuth grants the content pipeline uses, for the
four platforms whose credentials cannot be maintained by hand:

| Platform | Why it is here |
| --- | --- |
| Twitch | A user token lasts about four hours, and `helix/channels/followers` returns a total only for a user token carrying `moderator:read:followers`. An app token can read viewers but not followers, which is why follower totals went stale in September 2026. |
| TikTok | The live grant returns videos but no statistics, so it is missing `user.info.stats`. Re-consent is the only fix. |
| Instagram | A long-lived token expires sixty days after it is issued and can only be extended while still valid. |
| Kick | Viewers refresh on an app token; a follower total has never been returned. |

The refresh credential never leaves the Worker. The pollers ask `/admin/api/grant/<platform>` for
an access token, the Worker refreshes first if that token is close to expiry, and the reply carries
the access token, its expiry, the granted scopes and the verified account — never the refresh
token. The store is optional: with no endpoint configured, or with the Worker unreachable, each
poller falls back to the Actions secret it has always used.

### Setting it up

Until the binding and secrets exist, `/admin/` answers 503 and nothing about the pipeline changes.

```powershell
cd astro
wrangler kv namespace create ADMIN_GRANTS   # then uncomment kv_namespaces in wrangler.jsonc
wrangler secret put ADMIN_SESSION_KEY       # openssl rand -base64 36
wrangler secret put ADMIN_GRANT_KEY         # openssl rand -hex 32  (exactly 64 hex characters)
wrangler secret put ADMIN_POLLER_TOKEN      # openssl rand -base64 36
wrangler secret put ADMIN_GITHUB_CLIENT_ID
wrangler secret put ADMIN_GITHUB_CLIENT_SECRET
```

Sign-in is a GitHub OAuth app — homepage `https://akasammythepuppy.me`, callback
`https://akasammythepuppy.me/admin/callback` — and it requests **no scopes**, because the
unauthenticated user endpoint already returns the login the identity check needs. Only
`foulfoxhacks` is admitted; any other account is refused outright.

Each platform needs its client credentials on the Worker (`TIKTOK_CLIENT_KEY` and
`TIKTOK_CLIENT_SECRET`, `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, `INSTAGRAM_CLIENT_ID` and
`INSTAGRAM_CLIENT_SECRET`, `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET`) and this redirect URI
registered in its developer console:

For Instagram, `INSTAGRAM_CLIENT_ID` is the **Meta App ID** (not the legacy Instagram App ID),
and `INSTAGRAM_CLIENT_SECRET` is the Meta App Secret. Add `INSTAGRAM_LOGIN_CONFIG_ID` as a
regular, non-secret Worker variable with the Facebook Login for Business configuration ID.
The current configuration uses a system-user access token and `instagram_basic`; the Worker
exchanges the one-use code at Graph API, inspects the token, discovers the granted Instagram asset,
and verifies the account before sealing the grant. It does not run the old 60-day Instagram Login
token exchange. Optionally set `INSTAGRAM_USER_ID` on the Worker if Meta's token inspection does
not return the Instagram asset ID. `INSTAGRAM_API_VERSION` defaults to `v26.0`.

```text
https://akasammythepuppy.me/admin/oauth/<platform>/callback
```

Finally, so the workflows can read grants: repository variable `ADMIN_GRANT_ENDPOINT` set to
`https://akasammythepuppy.me`, and repository secret `ADMIN_POLLER_TOKEN` set to the same value as
the Worker secret.

`worker/src/admin-connections.js` keeps every platform's endpoints and scopes in one table.
TikTok, Twitch and the new Instagram Unified Login path are configured; Kick still carries its
confirmation note. Instagram permissions are defined by the Facebook Login for Business
configuration, not by a `scope` query parameter. The current connection verifies
`instagram_basic`; optional insights/demographic collection still requires the corresponding
Meta permission to be added to the configuration and approved for the app.

A grant is written only after its granted scopes and its account identity have both been checked,
so a consent screen completed on the wrong account cannot replace a working grant, and grants are
sealed with AES-GCM before they reach KV.


Production deployment:

```powershell
cd astro
npm run deploy
```

## Styles and site chrome

Authored stylesheets live in two places:

```text
astro/src/styles/            # sources for the generated *.min.css bundles
astro/public/assets/css/     # stylesheets pages reference directly, plus generated bundles
```

`public/assets/css/*.min.css` is build output. Edit the matching file in `src/styles/` and let
`npm run minify:assets` regenerate it; `tools/test-generated-assets.mjs` fails if a bundle stops
matching its source. Before `src/styles/` existed, 162 KB of CSS had no source at all and could
only be changed by editing minified text.

The site header and footer are defined once, in `astro/src/lib/site-chrome.ts`. Page sources mark
where they go with `<!--site-header-->` and `<!--site-footer-->` comments; `ArticlePage.astro` and
`ProjectDocument.astro` call the same renderers. Add a navigation entry there, not per page.

## Publishing

Creator blog entries:

```text
astro/src/content/blog/
```

Changelog entries:

```text
astro/src/content/changelog/
```

Both use Markdown frontmatter validated by the Astro content schemas and release audit.

## Search / identity policy

The canonical creator origin is:

```text
https://akasammythepuppy.me
```

Active production surfaces should agree on that origin, including:

- Astro `site`
- canonical links
- `og:url`
- structured-data `url` / `@id`
- sitemap URLs
- CNAME / deployment host
- `Link` headers where used
- social-profile identity links
- IndexNow URL inventory
- Search Console URL checks
- Markdown/LLM-readable canonical references

The active Astro configuration and active CNAME use `akasammythepuppy.me`.

## Historical source

The preserved pre-Astro release is stored under:

```text
old/static-html-css-js/
```

That directory is historical source and is **not** part of the active deployment. It intentionally contains records of the former subdomain.

Do not use the archived files as current canonical/search configuration.

If this repository is ever made public, consider whether the archive should remain in Git history only rather than on the default branch, because code search can surface the former hostname even when production is correct.

## Creator identity

Canonical creator website:

https://akasammythepuppy.me/

Creator projects and skills:

https://akasammythepuppy.me/work/

Canonical Mello Zone community property:

https://mellozone.site/
