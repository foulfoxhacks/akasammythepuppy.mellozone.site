# Admin console

The admin console for akasammythepuppy.me, built from Sammy's "Astro Admin Console — Full Feature
& Specification Document" (2026-11-12), with the choices Sammy made that day:

- **One user.** Sammy is the only Owner. The permission model, audit log, session list and step-up
  checks are built as specified; roles, invitations and passwords wait until someone else needs in.
- **Astro server routes.** The console is an Astro project rendered on request, with Svelte islands
  where a page needs local state.
- **Workers Free.** No Queues and no new cron triggers (all five on the account are in use).
- **Everything, in order.** The phases below.

## Architecture

The public site (`../astro`) stays a static Astro build. Its Worker keeps serving every public page,
feed, form and API exactly as before. The console is a second Astro project here, built with
`@astrojs/cloudflare` into its own Worker, `akasammythepuppy-admin`:

```
browser ──https──▶ akasammythepuppy-creator-astro (public Worker, static site)
                      │  /admin/* ──service binding ADMIN──▶ akasammythepuppy-admin (this project)
                      │                                         Astro SSR, middleware, Svelte islands
                      │  admin-backend.internal ◀──service binding SITE── data behind the site's secrets
                      └─ everything else, unchanged             D1 SITE_DB · KV ADMIN_GRANTS · R2 (later)
```

- **Same origin, no public route.** The admin Worker has `workers_dev` and preview URLs off and no
  route of its own. It is only reachable through the public Worker, so it shares the site's origin,
  cookies and Cloudflare protection, and its code never ships to public pages (spec §1.5).
- **Why a separate project and not admin routes inside `../astro`:** the adapter splits output into
  `dist/client` and `dist/server`. In the public project that would move every built page and break
  the post-build pipeline (translations, per-page CSS, script fingerprints, the CSP, the audit) and
  its tests. Kept apart, the public build does not change at all.
- **Secrets stay in the public Worker.** It signs people in, verifies the `admin_session` cookie
  and checks the session's row in D1 (`worker/src/admin-console.js`), then forwards the request
  here with the verified identity in `x-admin-identity`, after dropping any `x-admin-*` header the
  browser sent. This Worker trusts that header only because nothing else can reach it. So
  `ADMIN_SESSION_KEY`, `ADMIN_GRANT_KEY` and the OAuth secrets never need copying to a second Worker,
  which matters because Cloudflare secrets can't be read back. (RPC through a `WorkerEntrypoint` was the first idea; the public Worker's tests load it in plain
  Node, where `cloudflare:workers` can't be imported.)
- **The backend, for data behind the public Worker's secrets.** Sealed reports and grants, the
  build's SEO report, guestbook moderation, IndexNow and the backup files stay with the public
  Worker. This Worker asks for them over its `SITE` service binding at
  `https://admin-backend.internal/<op>` (`src/lib/backend.js`), forwarding the browser's own
  `cookie` header. The public Worker answers that hostname before anything else
  (`backendRequest` in `astro/worker/src/admin-connections.js`) and checks the session exactly as it
  checks an admin page, so a signed-out or revoked session gets a 401. The hostname is not one of
  its routes, so the internet can't reach it. Answers are JSON, or the file for a backup download.
  The operations: `GET /overview`, `/counts`, `/report`, `/guestbook`, `/backup/counts`,
  `/backup/<file>`, `/reports`, `/connections`, `/keys`, `/alerts`; `POST /indexnow`,
  `/guestbook/approve`, `/guestbook/delete`, `/reports/delete`, `/reports/test`,
  `/connections/forget`, `/keys/save`, `/keys/clear`, `/alerts/secret`, `/alerts/setup`,
  `/alerts/stop`, `/alerts/send`; for the editor `GET /content/access`, `/content/entry?file=`,
  `/import/feeds` and `POST /content/save`, `/import/read`, `/import/item`, `/import/forget`; for the
  Records pages `GET /records/open?kind=` and `POST /records/save`, which read and commit the core
  record files (`astro/worker/src/records.js`) the same way; for the
  Redirects page `GET /structure/probe?path=`, which says what the built site answers at a path; for
  the inbox `GET /inbox/retention` and `POST /inbox/purge`, because reports are only the site Worker's to delete. The
  editor's reads and commits use the GitHub key sealed in the session, so they have to happen there.
  `backendAnswer` (`src/lib/backend.js`) returns the status with the answer, for pages that show the
  site Worker's own reason, such as the editor's checks. A grant, token or saved secret is never in an answer (a secret
  only by its last four characters), and `/keys/*` and `/alerts/secret` refuse a sign-in older than
  15 minutes even though the console checks that first. Settings need no backend: they live in D1,
  and the console reads and checks them with the public Worker's own `site-settings.js`, imported
  at build time.
- **Site structure lives in D1 and is applied as pages are served.** Redirects, maintenance mode and
  feature flags are checked by the site Worker's own modules (`redirects.js`, `maintenance.js`,
  `site-settings.js`, sharing `site-paths.js`), which this console imports at build time, so both
  sides check with the same code. The site Worker reads them with a 15-second cache keyed by the D1
  binding. The admin session cookie is scoped to `/admin`, so during maintenance the site Worker
  recognises a signed-in admin by a second cookie, `__Host-site-pass`, that it adds to each console
  page: HttpOnly, signed in its own context, tied to the session's D1 row and cleared on sign-out.
- **Connecting a platform stays a browser round trip.** The Connections page's buttons post to
  `/admin/connect/<platform>` on the public Worker, which redirects to the platform's consent screen;
  its callback (`/admin/oauth/<platform>/callback`) stores the grant and returns to the console with
  `?connected=` or `?error=`. Browsers apply `form-action` to that redirect, so that page sets
  `Astro.locals.formActions` to the platforms' origins and the middleware adds them to its policy.
- **Strangler migration.** The public Worker forwards a path to this Worker once its page is ported
  (`CONSOLE_PATHS`), and keeps answering the rest from `worker/src/admin-*.js` until then. Sessions
  are checked by the same code either way, so signing in once works on both.
- **Deploy order.** The two Workers bind to each other (`ADMIN` one way, `SITE` the other), and
  Workers Builds deploys both on a push in no fixed order. When the bindings or the set of forwarded
  paths change, deploy this one by hand first (`npx wrangler deploy` from `admin/`), then push: the
  public Worker then forwards only to pages that already exist. Until the public Worker answers a new
  backend operation, the page that needs it shows its error state, never a broken page.
- **Proven 2026-11-12:** a spike page here, rendered on request and reading D1 through
  `cloudflare:workers`, was served at `/admin/next` through the public Worker's service binding, with
  the public pages unchanged. Local runs of both Workers need `--local-protocol https`, because
  Wrangler ignores `--route` overrides when given two configs.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:82ec81eb921a3cd00792a71902aabd67a82f842533da5360826aa3dc649b5d2f -->

## Global search

Open **Global search** from the Overview navigation or the command palette. The site clock checks the
deployed build report and bundled records every 30 minutes. It rebuilds the D1 FTS5 snapshot only
when the documents change, and the System page shows the state of the `admin-search` job. Searches
are read only; the index contains metadata, including titles and summaries of drafts, and never
credential values, article bodies, report contents, or visitor details. The page labels results
with their type and shows the last time the indexed data changed. It is not a live GitHub search.

Apply migration `0003_admin_search.sql` before release. The creator Worker now forwards
`/admin/search`; follow the admin-first ordering in DEPLOY.md when publishing. The index can be
rebuilt from the deployed sources and contains no authoritative records.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c953eb656e3784c7e33ccc1b1315cd46301905ea095d2e3a2273e6da0ca6aa63 -->

## Internal job events

The creator Worker's site clock writes a minimal, private `system.job.failed` event and the job's
status in one D1 batch after a site job fails. The deterministic event ID uses the claimed run
time, while `occurred_at` is the time the failure was observed. The event contains only the job
name and claimed run time, not its error text. If the ledger cannot be written, the runner keeps
the job status and says the event was not recorded. The owner can inspect events at
`/admin/events`. Since migration 0005 these events are also sent to the webhook channels that
subscribe to `system.job.failed` (see Status and alerts, below).
Events are not automatically removed. The page warns when 1,000 internal events accumulate.

Apply migration `0004_automation_events.sql` before release. This also adds a newly forwarded
console route; follow the admin-first order in DEPLOY.md. The job's own status remains the existing
source of truth, and the ledger is separate from the audit log.

## Status and alerts

Pages under `/admin/status` and `/admin/webhooks` (sidebar group "Status and alerts"), with the
logic in shared modules in `astro/worker/src/` that the console imports at build time:

| Route | What it does |
|---|---|
| `/admin/status` | Monitors by group with state, uptime (24 h, 7 d, 30 d), 30-day bars, response time, last and next check; filters in the address (`?show=down`, `degraded`, `stale`, `overdue`, `paused`, `retired`); check one or all now; pause; the checking engine's health (last clock turn, overdue checks, confirmations waiting, unsent messages) and the day's workload against the Workers Free limits (probes, D1 writes and reads, messages). |
| `/admin/status/monitors/new`, `/<id>` | Add, edit, test without saving, duplicate, check now, pause, retire (keeps history) or delete; owner, environment and the monitor it depends on (no loops); heartbeat token (shown once, hash kept); recent checks, 90-day bars, latency chart and percentiles. |
| `/admin/status/incidents`, `/<id>` | Open an incident by hand; acknowledge, post updates, promise the next update, resolve, edit, mark a duplicate, write the post-incident note, delete. |
| `/admin/status/maintenance` | Plan, change, end or cancel windows (Eastern time). Checks keep running; no incidents or alerts. |
| `/admin/webhooks` | Channels, a message sent now (with a preview that sends nothing), the delivery log with filters and replay. |
| `/admin/webhooks/channels/new`, `/<id>` | A Discord, Slack or signed JSON channel: events, monitors, repositories, templates, mention, quiet hours; preview, send a test, rotate the signing secret, pause, delete. |
| `/admin/webhooks/schedules` | Timed messages and status digests: once, every N minutes, daily or on weekdays; run now; preview. |
| `/admin/webhooks/rules` | Alert rules: events, monitors and repositories matched to channels, on top of each channel's own filters. |
| `/admin/webhooks/github` | The GitHub webhook's secret (shown once), setup steps, receiving channels, and what GitHub sent. |

How it runs:

- **One clock.** The site Worker's `SiteClock` alarm runs the `status-monitors` site job every
  minute (`status-clock.js`): due checks (at most four per turn, two at a time), maintenance
  announcements, timed messages, job-failure events, then the delivery outbox. A visit to a status
  page never starts a check. The default interval is two hours.
- **Claims and confirmations.** A due check is claimed by moving `next_due_at` with a conditional
  update, and its slot is unique per monitor, so a repeated alarm records nothing twice. Missed
  slots are skipped, not replayed. A failure (or, while down, a success) that isn't confirmed yet
  is checked again a minute later and recorded as `confirmation`, so a two-check threshold confirms
  an outage in minutes and counts only that minute. Manual checks have their own slot and leave the
  schedule alone.
- **Figures.** Uptime is time-weighted: each scheduled check stands for its interval (a
  confirmation for the time since the failure), degraded counts as available, maintenance time is
  kept, and a window below 95% coverage is reported as insufficient. Percentiles use the last day's
  successful checks only. A monitor with no check within twice its interval is shown as unknown.
- **Secrets.** Webhook addresses and signing secrets are sealed in `ADMIN_GRANTS` by the site
  Worker (`notify:<id>`); D1 keeps a hint. Saving one, rotating a secret and the GitHub secret need
  a sign-in from the last 15 minutes. The console asks the site Worker to send (`/notify/flush`,
  `/notify/test`) and never sees an address after it is typed. Errors in the log are redacted.
- **Deliveries.** Every event is stored before it is sent, one row per event and channel (the key
  is `event id>channel`), with the template that applied. Retries back off from 30 s to 6 h and
  honour Retry-After, up to eight attempts; a 4xx other than 408, 425 or 429 is final. A timeout is marked *delivery
  uncertain* and retried under the same `x-status-delivery` id. Replaying one row sends to that
  channel only. Problems ignore quiet hours; other messages wait for them to end.
- **GitHub.** `POST /api/hooks/github` checks `X-Hub-Signature-256` over the raw body (at most
  2 MB), counts a redelivery instead of resending it, and sends events from a private repository
  only to channels that list it by name.
- **Probes.** Public `http(s)` hosts only: private, reserved and internal names and addresses are
  refused, redirects are followed by hand (at most three, each checked), bodies are read up to
  64 KB, and every check has a timeout of at most ten seconds.

Apply migrations `0005_status_monitoring.sql` and `0006_status_monitor_ownership.sql` before
release; they only add tables and columns. The console's
new routes are forwarded by the creator Worker (`CONSOLE_PATHS`), so deploy the console first.

Migration `0007_seo_history_and_alert_rules.sql` adds `seo_snapshots` (the SEO page's daily
history) and `notify_rules` (alert rules). Until it is applied, the SEO page shows no history and
channels work on their own filters alone.

### Demo

`node tools/demo-status-e2e.mjs`, from `astro/`, runs the status system end to end on this machine:
it creates a fresh local D1 in a temporary folder (`wrangler d1 migrations apply --local`), takes
its bindings from wrangler's local runtime, adds a monitor whose site answers 503 and a signed
webhook channel, and runs the status clock until the incident opens and its alert reaches a stub
webhook, then lets the site recover until the incident is resolved, printing each turn. Every
request goes to an in-process stub; any other address is refused, so it never reaches production
or sends a real notification. It deletes the temporary folder when it finishes.

## SEO

Phase 7. The checks live in one shared module, `astro/worker/src/seo-checks.js`, used by the build
report (`astro/tools/admin-report.mjs`), the link checker and the console (also in the editor's
browser script), so all three apply the same rules.

- **The editor's Search and sharing panel** (`src/components/SeoPanel.astro`): search title,
  description and keywords with counters against the content schema's limits; the canonical and
  robots directives shown read-only (every page is its own canonical and stays indexable, AGENTS.md
  rule 7, so there is no noindex switch: a draft stays off the site); a Google result and Open
  Graph and X card previews drawn locally; the share image chosen from the build's list of site
  images (`report.shareImages`), with size, shape and weight checks. The console sends the size
  from that list, never the browser's, and the site Worker writes `image`, `imageAlt`,
  `imageWidth` and `imageHeight` together (`entries.js`). A media library can add its images with
  `shareImageCandidates(report, media)` in `src/lib/seo-panel.js`. The panel also shows the
  entry's quality signals and the structured-data checks of its deployed page.
- **Content quality** (`/admin/seo/quality`): every entry's signals (missing or long
  descriptions, too few words, duplicate titles and descriptions, images without alt text, heading
  order), sorted and filtered in the address.
- **Structured data** (`/admin/seo/structured-data`): each built page's JSON-LD, type by type
  (WebSite, Person, the WebPage kinds, BlogPosting and Article, BreadcrumbList, ImageObject), with
  the reason for every failure. `astro/tools/test-structured-data.mjs` (in `test:built`) holds the
  site to no failures.
- **Sitemap** (`/admin/seo/sitemap`): each address in the root sitemap with its lastmod, flagged
  when it has no built page, says noindex or the link checker found it doesn't answer; and the
  indexable pages the sitemap leaves out.
- **Link checker** (`/admin/seo/links`): the `seo-links` site job (`astro/worker/src/seo-links.js`)
  runs every 10 minutes, reads two built pages, records their links and checks up to 10 links to
  site files and 2 outside addresses (one per host, a week between checks; hosts that refuse
  automated checks are skipped, and a 401, 403 or 429 is "blocked", not broken). Links to built
  pages are checked against the report for free. Each run records `polled_at` in
  `seo_link_state`. Writes are set-based, about fifteen D1 queries a run.

Apply migration `0013_seo_entries_links.sql` before release. Until then the job reports "Waiting
for migration" and the Link checker page says it isn't set up; the other pages need no migration.
The pages are under `/admin/seo/`, which the creator Worker already forwards.

## Scheduled work without new cron triggers

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

One endpoint, `POST /admin/api/cron/tick`, runs whatever is due from a `jobs` table in D1: scheduled
publishing, link checks, nightly rebuild requests, retention purges. It records each run (`polledAt`,
per AGENTS.md rule 13) and is safe to call twice.

The site calls it itself. `SiteClock`, a Durable Object in the creator Worker
(`astro/worker/src/site-clock.js`), keeps an alarm set a minute ahead and calls the tick over the
`ADMIN` binding, marked with `x-admin-scheduler: site-clock`. That needs no cron trigger (all five
are used) and no GitHub Actions. The console trusts the mark because the creator Worker is its only
caller and drops every `x-admin-*` header a browser sends. A bearer token created on the System page
(only its SHA-256 hash is kept, in KV) lets an outside scheduler call the tick too, as a backup.

## Working on it

Records → Projects updates summaries, status and owner lifecycle decisions for existing project
records. Both public sites use the same file at build time. Projects and Releases share its
version, so a stale project form cannot overwrite a release edit.

```bash
npm ci
npm run test:unit      # libraries against node:sqlite with the site's real schema
npm run build
npm run test:built     # the built Worker in Miniflare, requested as the site Worker forwards
npx wrangler deploy --dry-run
```

To check layout after a style change, run the console with `npm run preview` and, in a second
terminal, `npm run test:layout`. It opens every console page at eleven sizes, 320 to 2560 pixels
wide, signed in with a test identity, and fails when a page is wider than its window. A table may
scroll inside its own `.table-wrap`. Pages that need the creator Worker show their error state
locally, and that state is measured too.

Run both Workers together locally from `../astro`, over https because Wrangler ignores `--route`
with two configs: `npx wrangler dev -c wrangler.jsonc -c ../admin/dist/server/wrangler.json --local --local-protocol https`.

## Phases

| # | Phase | Delivers |
|---|---|---|
| 1 | Foundation | This Worker live behind `/admin/*`; middleware chain (request id, nonce CSP, session, CSRF, rate limit, route permission map, audit hook); D1 `audit_log`, `admin_sessions`, `user_preferences`, `jobs`; shell with the spec's sidebar groups, top bar, ⌘K palette, themes and every empty/error/denied state; sign-in (GitHub, Discord, Google) ported; session list with remote sign-out; step-up re-auth for secrets; cron tick |
| 2 | Port the current panel | **2a (done):** the backend; Dashboard, Guestbook, Settings, SEO and Backup moved here. **2b (done):** Reports, Keys, Connections, Alerts. **2c (done):** Content, the editor and import; the old pages and their layout retired. The site Worker now draws only the security check and sign-in pages |
| 3 | Content | **3a (done):** library filters and search, post history and diffs, scheduled publishing (`publishAt`, published by the Publish scheduled posts workflow every 15 minutes). **3b (done, 2026-12-24):** review states, saved views, bulk actions and signed draft previews (see Content workflow, below). Not built: database-backed collections, because every collection the public build renders must stay a file in git (AGENTS.md rule 8) and nothing needs one yet |
| 4 | Media | **Done (2026-12-24), waiting for the bucket and migration 0012:** `/admin/media` (grid or list, search, filters by type, use and alt text), each image's page, Unused media and Media storage. Uploads go from the browser to `POST /admin/api/media/upload`: types by their first bytes (SVG refused), metadata removed by redrawing through a canvas and checked again on the server (no EXIF, GPS or XMP), WebP copies 640, 1280 and 1920 wide made in the browser, every object keyed by its SHA-256 in R2 (`MEDIA`, bucket `creator-media`, on both Workers). No alt text, no public `/media/<hash>`. Usage from the build report's `media` list; a size limit in D1. Checks and storage in `astro/worker/src/media.js` |
| 5 | Site structure | **5a (done):** Redirects (D1 `redirects`, applied by the site Worker only where it would answer 404, with loops, chains and reserved paths refused on save), Maintenance mode (a 503 with Retry-After for every page, an optional end time, the real site for a signed-in admin through a pass cookie) and Feature flags (`FLAGS` in `site-settings.js`, read with `flagOn`). **5b (done, 2026-12-24):** categories (rename, describe, merge), tags, and the menu builder, which edits `astro/src/data/site-menu.json`, the data `astro/src/lib/site-chrome.ts` renders (see Content workflow, below). Environment inspection is on the System page |
| 6 | Forms and moderation | **Done (2026-12-24, migration 0011):** the form builder (`/admin/forms`; submissions at `POST /api/forms/<slug>` for an enabled form, same origin, 32 KB, honeypot, `FORMS_LIMIT` per visitor by hash and an hourly ceiling per form, no visitor details kept; no form is on a public page), one inbox for form submissions, guestbook messages waiting and reports (`/admin/inbox`: filters, states new/read/archived/spam, bulk marks, detail view), deterministic spam scoring with reasons and a threshold, blocklists (`/admin/forms/blocklists`), retention per source with the daily `inbox-retention` site job and a confirmed manual purge (`/admin/inbox/settings`). Shared code: `astro/worker/src/forms.js` |
| 7 | SEO | **Done (2026-12-24):** see SEO, below: the editor's search and sharing panel (counters, self-canonical, Google and card previews, share image), Content quality, Structured data, Sitemap and Link checker pages |
| 8 | Build, deploy, cache | **Done (2026-12-01):** the Deploys page (`/admin/deploys`, `astro/worker/src/admin-deploys.js`): each of the four Workers' live version, recent builds with their logs and versions; a build of main started with a reason; a rollback to a listed version (fresh sign-in); a cache purge of akasammythepuppy.me addresses or everything (fresh sign-in). Uses a user-owned Cloudflare API token from the Keys page's Deploys group |
| 9 | Search, analytics, notifications | **9a (done, 2026-12-01):** the notification centre (`/admin/notifications`, `astro/worker/src/admin-notifications.js`), worked out from what the site records: failed jobs, a stopped clock, a publisher waiting for keys, security advisories (known-exploited first), a stale security watch, failed Worker builds, guestbook messages and reports waiting; the sidebar badge counts what needs action from D1 and KV only. The audit log view is the Activity page. **9b (done):** D1 FTS5 admin search (Global search, above, migration 0003) and the Analytics page (`/admin/analytics`, `astro/worker/src/web-analytics.js`), which reads Cloudflare Web Analytics once its token and site tag are on the Keys page and otherwise says what is missing |

## Content workflow, taxonomy and the menu builder

Migration `0014_content_workflow_taxonomy.sql` adds the tables; apply it to the remote `creator-site`
database before the push (DEPLOY.md). Until then every page below says it is missing and the library
works as before. The new console paths (`/admin/menu`, `/admin/analytics`) are forwarded by
`CONSOLE_PATHS`, so deploy the console first.

| Route | What it does |
|---|---|
| `/admin/content` | Each draft's review state (draft, in review, approved) with who set it and when; scheduled and published come from the file. Filters by state and tag; saved views (named filter sets, each person's own, `content_views`); bulk actions on ticked entries. |
| `/admin/content/bulk` | Change review state, schedule, unschedule, add or remove a tag, delete drafts. The first post shows what will change and what is left alone; confirming applies it and writes one audit record for the batch. Only approved drafts can be scheduled. Schedule, unschedule and delete are one commit made by the site Worker (`POST /content/bulk`, GitHub's Git data API, refused if main moved). At most 25 entries. |
| `/admin/content/edit` | The Workflow panel: review state and history, tags, preview links. |
| `/admin/content/preview` | Signed draft previews: a snapshot of the draft in `draft_previews`, served by the site Worker at `/preview/draft/<id>.<expiry>.<signature>` (HMAC-SHA256 with `DRAFT_PREVIEW_KEY`, read with `readKey`; never stored). Every answer is `noindex`, `private, no-store` and allows no script; a missing key refuses both making and opening links. Links last 1 hour to 7 days and can be withdrawn. The link is shown once and never written to the audit log. |
| `/admin/content/tags` | Tags (slug, label, description) in D1: add, rename (a new slug carries its entries), merge, delete. Not shown on the site. |
| `/admin/content/taxonomy` | Category use, and merging one category into another: one commit that moves the last build's entries and removes the first from `taxonomy.json` (`POST /taxonomy/merge`). Records → Categories renames and describes them. |
| `/admin/menu` | The header, footer and policy links. Saving keeps a working copy (`site_menu_drafts`); publishing commits `astro/src/data/site-menu.json` (`POST /menu/publish`) and the site rebuilds. `checkMenu` (`astro/worker/src/site-menu.js`) refuses a menu that drops a canonical route of AGENTS.md rule 4, links to a page the site doesn't serve, uses a non-https outside link, or drops Privacy or Terms. |
| `/admin/analytics` | Cloudflare Web Analytics (page views, visits, top pages, referrers, countries) for 1, 7 or 30 days, through `GET /analytics`. Needs `CF_ACCOUNT_ID` (Deploys group), `CF_ANALYTICS_TOKEN` (Account Analytics: Read) and `CF_WEB_ANALYTICS_SITE_TAG` (Web Analytics reports group). Without them it lists what is missing and shows no figures. |

## Not built while there is one user

Roles beyond Owner, custom roles, invitations, email and password accounts, magic links, TOTP and
WebAuthn, impersonation, service accounts. The permission grammar (`resource:action:scope`) and the
route map exist from Phase 1, so adding people later is additive.

## Spec items that change because of the existing site

- `robots.txt` stays a file in git: AGENTS.md rule 6 makes `astro/public/robots.txt` the crawler
  authority. The console edits it by committing, like posts.
- Menus and settings baked into static pages take effect after a rebuild; the console triggers one.
- Image variants are made in the browser before upload, since Queues and paid image transforms are
  out.

## Needs Sammy

- A user-owned Cloudflare API token (Workers Scripts Edit, Workers Builds Configuration Edit, Cache
  Purge for akasammythepuppy.me), with the account and zone IDs, in the Keys page's Deploys group
  (Phase 8). Analytics uses the same account ID with its own read-only token.
- For the Analytics page: a token with Account Analytics: Read and the Web Analytics site tag, in the
  Keys page's Web Analytics reports group.
- For draft previews: a long random signing key in the Keys page's Draft previews group, or a Worker
  secret named `DRAFT_PREVIEW_KEY`.
