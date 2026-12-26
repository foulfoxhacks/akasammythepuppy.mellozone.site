# Stratus Social / Social Poller modules

> **Stratus Social is not deployed from here since 2026-12-26.** The creator Worker answers `stratussocial.mellozone.site` with `src/stratus.ts` (`astro/worker/src/stratus-host.js`). `wrangler.stratus.jsonc` is kept for `npm run build:stratus` only; deploying it would fight the creator Worker for the custom domain.

Stratus Social remains its own public-facing Worker. The Social Poller collector is now
a module imported by the creator site's `akasammythepuppy-creator-astro` Worker at
`/api/social-poller/collector/`. Stratus reaches it through a service binding to
the creator Worker. The old Worker is retained temporarily as a rollback target;
its Cron Triggers have been removed. Existing
`SNAPSHOTS` KV and `HISTORY` D1 data are retained during the runtime cutover.
The creator Worker's SiteClock owns the five-minute/hourly profile refreshes and
the fifteen-minute TikTok handoff cleanup.


[Stratus Social](https://stratussocial.mellozone.site/) is the separately
deployed branded explorer. See its [developer guide](https://stratussocial.mellozone.site/docs/)
and [release notes](STRATUS-RELEASE.md). The collector module remains in this folder for shared runtime imports and backwards-compatible API behavior.

Creator-authorized connections are a [staged OAuth foundation](OAUTH-CONNECTIONS.md),
not an enabled public login. A separate owner-assisted TikTok consent handoff
uses `https://stratus-social.kc3wca.workers.dev/auth/tiktok/callback`; it temporarily
stores only encrypted authorization responses, not provider tokens. The creator
repository's `astro/tools/connect-tiktok.mjs --publish` operator command verifies
the grant and stores it in the existing Actions collector. Main site origin and
registered callback origin intentionally differ. Apply the dedicated migration
with `wrangler d1 migrations apply stratus-social-oauth-handoffs --remote -c
wrangler.stratus.jsonc` before deploying this handoff.

The [supplied X starter review](X-STARTER-REVIEW.md) records
the earlier integration review. A separate bounded public-profile adapter is now
deployed for the explicitly enrolled X identity only.

The [VPS operations container](operations/vps/README.md) maintains a private,
seven-day copy of selected already-public metrics on a fifteen-minute schedule.
It does not add platform access or move the working services off Cloudflare.

The creator Worker serves exact social-profile lookup, source-labeled statistics,
embeddable cards, and an authenticated creator-metrics relay.
**There is no unattended social-page scraper.** An offline parser can read an
explicitly supplied saved public profile page. No hidden endpoints, login
bypasses, CAPTCHA workarounds, cookie harvesting, or fabricated counters are used.

## What currently works

| Connection | Available data | Update path |
| --- | --- | --- |
| GitHub, any exact username | Followers, following, public repositories; owned-repository stars for accounts with at most 100 public repositories | Public REST API, ten-minute lookup cache |
| Bluesky, any exact handle | Followers, following, posts | Public AppView API, ten-minute lookup cache |
| Sammy's connected Instagram | Followers, following, posts, recent-post sample likes/averages, approved aggregate age/gender/country insights | Existing authenticated hourly collector publishes sanitized aggregates |
| Sammy's connected TikTok | Whatever the granted scopes return; currently recent-video sample averages | Existing authenticated hourly collector |
| Twitch, exact username | Followers and concurrent viewers through DecAPI; Sammy's resolved account ID is pinned | Keyless third-party API, five-minute cache; Sammy refreshed every five minutes |
| Sammy's enrolled public X identity | Followers, following and post totals | Bounded FxEmbed public API snapshot, five-minute schedule; no arbitrary-account collection |
| YouTube | Normalized fields ready; the creator site's collector needs a working API key | Existing collector when configured; Stratus public redistribution remains disabled |
| Facebook, Kick, Reddit | Registered owner metric imports; no automated general lookup yet | Authenticated aggregate export |
| VRChat, Steam, PlayStation, Spotify listener profile | Official profile links only; no configured audience counters | Profile directory |

Twitch counters come from [DecAPI's documented endpoints](https://docs.decapi.me/twitch),
not a Twitch-page scraper. DecAPI uses its own upstream access: no platform key
is required from this Worker, but this is still an external data dependency.
Its [upstream cache](https://docs.decapi.me/cached-endpoints) is two minutes for
followers and five minutes for viewers. Our retrieval timestamp is not proof of
the upstream measurement time. The media kit additionally checks its relay every
five minutes while visible; this is near-live polling, not second-by-second data.
Public counters expire after ten minutes without a successful retrieval. A
provider error is unknown, never zero; only its exact offline reply becomes zero.

The second TikTok profile is listed but not connected. A shared username is not
proof that two accounts belong to the same person. This service does not search
private analytics for arbitrary people. CSV/JSON exports use explicit column
mapping; they do not provide automatic access to every platform or vendor format.

## Saved public pages: no paid provider

For platforms without a working automated connection, save a public profile page
you can ordinarily view as `.html` or `.htm` into the Git-ignored `imports/`
directory. Supply its actual capture time, including the timezone. Do not supply
private account archives, browser profiles, cookies, session exports or messages.
Use the public profile itself, not analytics or settings pages.

```sh
# Preview only: no network request, no upload, no execution of saved scripts.
npm run parse:page -- imports/profile.html tiktok akasammythepuppy ACTUAL_ISO_CAPTURE_TIME
# After checking identity, counter meanings, values and the capture time:
npm run parse:page -- imports/profile.html tiktok akasammythepuppy ACTUAL_ISO_CAPTURE_TIME --publish
```

Replace `ACTUAL_ISO_CAPTURE_TIME` with the time you saved the page, for example an
ISO value shaped like `YYYY-MM-DDTHH:mm:ss-04:00`. Never use today's time for an old
saved file. Publishing uses the existing environment-only
`SOCIAL_POLLER_IMPORT_TOKEN`; do not put it in chat or command arguments.

Recognized, bounded formats (English labels where applicable):

| Platform | Recognized saved content | Aggregate fields |
| --- | --- | --- |
| TikTok | Profile `__UNIVERSAL_DATA_FOR_REHYDRATION__` or `SIGI_STATE` JSON | Followers, following, public videos, received account likes |
| YouTube | Identified channel `ytInitialData`, classic or modern header | Public subscribers (rounded), public videos |
| Instagram | Exact profile canonical/OG URL and labeled description metadata | Followers, following, posts |
| X | Exact profile canonical/OG URL and same-profile labeled links | Followers, following |
| Facebook | **Only if present:** profile-entity JSON-LD with explicit interaction statistics | Followers and Page likes |

These are parser contracts, not guarantees about every current platform layout.
Tests use clearly synthetic fixtures; no real saved page has yet been supplied
for validation. Translated pages, missing embedded data, login/challenge pages,
changed layouts and unsupported formats fail explicitly. Facebook's normal page
may not include the required JSON-LD. Use the CSV/JSON export importer below when
a page lacks recognized counters. Do not repeatedly retry blocked remote pages.

Preview can parse other exact public identities locally; publishing to this
deployment remains restricted to registered owner accounts. Only recognized
counters, identity, precision and the stated date reach the protected API. Raw
HTML and unselected fields stay local. Maximum input: 8 MiB; scripts are parsed
as data, never evaluated. Conflicting identities or counter sources are rejected.

Published results flow through the existing creator relay, cards, tickers and D1
history. They remain **owner-supplied snapshots**, not independently verified or
live measurements. `5.5K` stays rounded, missing values stay unknown, and repeated
imports do not invent growth or reset the capture date. Private impressions,
reach, demographics and historical trends cannot be recovered from a public
profile counter. Use explicit, dated analytics exports for those report fields.

No Apify or SociaVault call, subscription or credit is needed. Our GitHub/Bluesky
public adapters and documented DecAPI Twitch connection continue independently;
the latter is still a third-party dependency. Hosting quotas and operational costs
still exist: no-paid-provider does not mean unlimited free live data.

## API-free export imports

Creator-site widgets can append `&theme=creator` to `/widget` URLs, or use
`data-theme="creator"` with the script embed, for Sammy's copper/gold styling.
This changes presentation only, never which data is collected or returned.

Download your own aggregate analytics report and keep it in the Git-ignored
`imports/` directory. Private account archives, follower lists and messages are
not suitable inputs. Map the report's exact column headings in a local file:

```json
{
  "platform": "youtube",
  "username": "akasammythepuppy",
  "observedAtColumn": "Date",
  "metrics": {"followers": "Subscribers"}
}
```

Use this only if Subscribers is the account total, not subscribers gained in a
period. Dates must be ISO timestamps with a timezone, or YYYY-MM-DD (midnight
UTC). Missing values remain unknown; abbreviated 5.5K-style counts are rounded.

```sh
npm run import:export -- imports/report.csv imports/mapping.json
# Review the sanitized preview before publishing publicly:
npm run import:export -- imports/report.csv imports/mapping.json --publish
```

No platform API key is needed. Publishing requires SOCIAL_POLLER_IMPORT_TOKEN
supplied securely in the environment, never a command argument or public browser.
The CLI accepts the verified service origin only and sends at most ten sanitized
observations per request. Only selected counts and dates are uploaded; raw files
and unselected columns stay local. Serialize imports for the same profile.

JSON input is a flat array of rows with the same mapping. Limits: 256 KiB, 366
rows, 100 CSV columns. Only registered owner accounts can publish. No formulas
are evaluated. No export has yet supplied the missing platform counts.

Reporting fields: periodViews, reach, impressions, engagements, watchSeconds,
linkClicks, shares, saves. They require a period object containing ISO start/end
or startColumn/endColumn. End must precede the observation date. A fixed observedAt
can replace observedAtColumn. multipliers: {"watchSeconds": 3600} converts hours;
60 converts minutes. Never map period views into lifetime views. Report periods
remain separate measurement scopes and do not contribute to follower totals.

YouTube documents [analytics exports](https://support.google.com/youtube/answer/9717005).
TikTok documents [Business Suite analytics exports](https://ads.tiktok.com/help/article/navigate-web-business-suite?lang=en).
Availability depends on the account and platform. An export parser still needs
owner-provided downloads; it cannot continuously fetch inaccessible private data.

## Graphs, rotating cards and tickers

Add view=cards, graph, carousel or ticker to a profile URL or /widget. Graphs accept
metric=followers (or another supported field) and days=7, 30, 90 or 365. Script
embeds accept data-view and data-metric. The history JSON route is
/v1/history/{platform}/{username}?metric=followers&days=30.

D1 records registered owners' actual observations, deduplicated by identity,
metric, date, scope and source; the first value at an identical key is retained.
History queries return the last daily point per scope/source/precision. Missing
days are not interpolated, unlike scopes never share a series, and gaps over two
days break lines. Accessible tables contain the recorded values. One point is not
a growth trend. Retention is 400 days; earlier history is never manufactured.
Arbitrary user searches do not create permanent analytics tracking records.

Playback is opt-in with previous/next/pause controls. Reduced motion disables
autoplay and hidden tabs stop it. Without JS all cards remain readable. No chart
framework or platform script is loaded. The creator site loads displays on request.

## API and widgets

### Other creators can use this backend

The read-only lookup and widget routes are not limited to Sammy. Twitch, GitHub
and Bluesky accept any valid exact public username/handle. For example:

```text
GET SERVICE/v1/profiles/twitch/twitch
GET SERVICE/v1/search?platform=twitch&username=twitch
GET SERVICE/widget?platform=twitch&username=twitch&view=ticker
```

No visitor API key or platform login is required for these public reads. Results
are cached and rate-limited; this is not unlimited or instantaneous collection.
Twitch lookups refresh on demand after five minutes, and visible widgets check
again every five minutes. Only registered owner profiles receive background
collection and permanent history. Arbitrary searches do not enroll someone in
tracking. Other platforms' missing fields remain unavailable, not estimated.

The backend presents a common schema; it does not remove upstream dependencies.
Private insights and owner imports are not a public multi-tenant authorization
system. Adding creator enrollment, private analytics, or additional providers
requires explicit ownership/consent, credential isolation and quota controls.

Collector API: https://akasammythepuppy.me/api/social-poller/collector/ . Use this
creator-site origin for authenticated imports and read-only API calls.

```text
GET SERVICE/?platform=github&username=foulfoxhacks
GET SERVICE/v1/search?platform=bluesky&username=akasammythepuppy.me
GET SERVICE/v1/profiles/github/foulfoxhacks
GET SERVICE/v1/history/github/foulfoxhacks?metric=followers&days=30
GET SERVICE/v1/platforms
GET SERVICE/v1/creators/akasammythepuppy
GET SERVICE/v1/media-kit/akasammythepuppy
GET SERVICE/openapi.json
GET SERVICE/health
```

Search requires one platform and an exact username, not an arbitrary URL. API
reads support CORS. The UI renders its content on the server. Embed an isolated,
lazy-loaded iframe, or use the optional small iframe loader:

```html
<iframe src="SERVICE/widget?platform=github&username=foulfoxhacks"
  title="GitHub statistics for foulfoxhacks" loading="lazy"
  width="100%" height="560" style="border:0"></iframe>

<div data-social-poller data-platform="github" data-username="foulfoxhacks"></div>
<script src="SERVICE/embed.js" defer></script>
```

The iframe has its own scroll area when needed and reloads every five minutes
while visible. The creator media kit checks its same-origin relay on that same
cadence. This is scheduled/cached reporting, not a real-time event stream.

## Authorized publisher

`POST /v1/import/media-kit` accepts the creator site's version-1 aggregate
snapshot. It requires `Authorization: Bearer <IMPORT_TOKEN>` and JSON, capped at
64 KiB. Only approved fields are stored: no tokens, follower lists, email
addresses, city data, raw platform payloads, or free-text demographic labels.
The existing collector retains platform credentials; this Worker never receives
them. Configure a single serialized publisher (the site's existing Actions
concurrency group) for full snapshots.

`POST /v1/import/profile` accepts explicitly registered owner aggregates:

```json
{
  "platform": "facebook",
  "username": "akasammythepuppy",
  "observedAt": "<actual ISO observation date>",
  "metrics": {"followers": 123},
  "precision": {"followers": "exact"}
}
```

The value above is an example, **not Sammy's statistic**. Use `rounded` when the
platform only shows an abbreviated counter. Averages are always labeled as
samples. Unsupported keys, negative/nonfinite counts, future dates, and
unregistered identities are rejected. Manual exports remain owner-reported,
not independently API-verified. Never put the import token in a browser widget.

## Data semantics and failure handling

- Every metric retains `value`, `observedAt`, `current`, `precision`, `scope`,
  source kind/URL, and sample size when available.
- Unknown values are `null`, never zero. Followers, likes, views, stars and karma
  are not interchangeable. Follower sums do not represent unique people.
- A failed refresh preserves dated values and marks that source stale. A separate
  source can retain its own newer observation. Six-hour-old metrics are stale.
- Full published snapshots, owner exports, and public lookups use separate KV
  namespaces so public refreshes cannot overwrite richer imported analytics.
- KV is eventually consistent; allow at least a minute for propagation. This is
  not a multi-writer transaction system. Serialize exports for each profile too.
- An additional five-minute cron refreshes Sammy's Twitch and X counters, leaving
  headroom before their ten-minute freshness expiry. The hourly
  cron refreshes registered GitHub/Bluesky handles. The site's hourly
  collector independently publishes its other authorized data.
- Reads are limited to 60/minute per IP; provider refreshes share a 10/minute
  budget per Cloudflare location. These are approximate per-location controls,
  not global billing caps. Upstream quotas still apply. There is no paid proxy.
- APIs and utility search pages are intentionally noindex. This does not change
  the creator website's canonical index/follow pages.

## Develop and deploy

Node 24 is recommended. Work on the repository's single active branch and keep
secrets and runtime state out of Git.

```sh
npm ci
npm test
npm run check
npm run build
```

Stratus remains the public-facing Worker. The legacy `social-poller` Worker is
retained temporarily as a rollback target, but Stratus reads and owner imports now
use the creator Worker. Its old five-minute/hourly Cron Triggers have been removed;
SiteClock owns those refreshes. Do not add new functionality to the legacy Worker.
Its existing `SNAPSHOTS` KV namespace and `HISTORY` D1 database are bound to the
creator Worker. The existing `OAUTH_HANDOFFS` D1 database remains bound to Stratus
and the creator Worker for scheduled expiry cleanup. Do not recreate these
resources or apply duplicate migrations.

Before cutover, set the creator Worker's `IMPORT_TOKEN` secret to the same value
as the GitHub Actions `SOCIAL_POLLER_IMPORT_TOKEN` secret. Cloudflare secrets
cannot be read back; use the value already held in your secure secret store, or
rotate both values together. From `astro/`, run
`npx wrangler secret put IMPORT_TOKEN --config wrangler.jsonc` and enter the
value at the private prompt. The import API fails closed until this secret is configured.

Deployment order: deploy the creator Worker first, smoke-test
`/api/social-poller/collector/health` and the Stratus read APIs, then deploy
Stratus with its `COLLECTOR` binding pointing at
`akasammythepuppy-creator-astro`. The legacy Worker can be deployed once with its
Cron Triggers removed, then kept briefly as rollback until imports, profile
lookups, history, content samples and embeds have been verified. Only then delete
the old `social-poller` Worker and its Workers Builds project in Cloudflare.
No secrets or production Cloudflare resources are changed by repository tests.

CI validates tests, generated Stratus Worker types and the Stratus deployment dry
run. Deployment is operator-controlled; no Cloudflare credential is checked in.
See [CHANGELOG](CHANGELOG.md), [REGRESSION-LOG](REGRESSION-LOG.md), and
[SECURITY](SECURITY.md). No open-source license grant has been selected yet;
public repository visibility alone is not an open-source license.

## Primary references

- [Bluesky public profile API](https://docs.bsky.app/docs/api/app-bsky-actor-get-profile)
- [GitHub user API](https://docs.github.com/en/rest/users/users#get-a-user)
- [Cloudflare service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/)
- [Cloudflare KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
- [Native request limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
## Recent content API

`GET /v1/content/{platform}/{username}` returns a registered creator's current sample or an explicit `connection_required` state. It does not fetch upstream on demand. The creator site's scheduled collector publishes up to twenty allowlisted public records using the import secret; public consumers receive no provider credentials. `POST /v1/import/content` replaces a sample, or accepts `{platform, username, withdraw: true}` to delete it.

Responses include source, observed time, `coverage: recent_sample`, sample size, raw counters, `interactionFields` and nullable per-post `change`. Rank only within this sample. Interactions are a declared sum, not an official engagement rate. Interval changes require matching post ID/URL and source across two real readings. YouTube gets no derived interaction/change values and remains blocked on Stratus's public API. Kick is a current-broadcast sample, not an archive. Facebook is a personal profile with no Page connector. Reddit requires separately approved access; Devvit authentication cannot be reused as a general external Data API token.

KV stores at most two samples, with expiry at the older observation's 24-hour deadline. Missing records are removed from both samples at replacement. Current means observed within six hours, not real-time upstream measurement. The media kit's copper/gold charts use the same API fields without presenting missing values as zero. Developer output and public access do not grant unlimited retention or redistribution rights.
