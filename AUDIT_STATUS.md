# Audit status

The working record of the site and console audit that began on 2026-12-25 from an outside review.
Each line says what was checked and how; nothing here is marked done because a page or button
exists. Update it as work lands, so the next session starts from evidence rather than memory.

Last updated: 2026-12-26 (Feeder, posts page, birthday wall, restricted section).

## Production

- Every route checked (`/`, `/about/`, `/work/`, `/changelog/`, `/de/`) served the latest build.
  The outside review's "stale build" came from a deploy in progress.
- Each push to `main` is checked after deploy: Workers Builds for both Workers, Validate admin console,
  and a fresh request for the new page.

## Layout

- Public site: 10 main routes at 11 sizes (320–2560 px), measured in Chromium against
  `npm run preview`. No page is wider than its window.
- Admin console: 54 pages at the same 11 sizes. About 40 overflowed before the 2026-12-25 fix
  (changelog "admin-console-layout"); none do now. `npm run test:layout` in `admin/` repeats the
  check against `npm run preview`. The Integrations and Menu tables scroll inside their own box at
  1024–1280 px, by design.
- Not yet done: a look in Sammy's real signed-in session, and browser zoom levels.

## Connectors

The live evidence is the site clock's `jobs` table and the stored logins. No provider test had
ever been run from the console (`integration_checks` was empty): the Test buttons need Sammy's session.

| Provider | Configured | Live evidence | State |
|---|---|---|---|
| TikTok | keys, login | content and counts collected hourly | working; the login lacks `user.info.stats` counts |
| TikTok posting | keys, login (grant stored) | a sandbox send answered HTTP 401; the code was dropped | code fixed 2026-12-26: the log now names TikTok's error code and next step. Needs Sammy: run Autopost or the Test button, then act on the code |
| Twitch | keys (client ID as a dashboard var), login | followers collected; content 0 because there are no archived videos (2026-12-26 08:00 run) | working |
| Instagram | Sammy Site Social app (…78, Live); redirect URI checked in the Meta dashboard 2026-12-26 | Connect stopped 2026-12-26 09:50 UTC: Meta granted no Pages, because Facebook was still acting as the new Page | needs Sammy: Page "Sammy The Femboy Puppy" created and linked to @akasammythepuppy 2026-12-26; Facebook is back on the personal profile and the console now names this case. Connect again and tick that Page on Meta's Pages step |
| Facebook | Sammy Site Login app (…00, development mode); redirect URI checked 2026-12-26 | grant stored | working (sign-in identity only) |
| Kick | `KICK_CLIENT_ID` (dashboard var) and `KICK_CLIENT_SECRET` both set; grant stored | 2026-12-26 08:00 run still `credential_rejected` (`invalid_client`) | needs Sammy: the saved secret doesn't match client ID `01M2…`; regenerate it in Kick, save, reconnect |
| YouTube | API key | 20 items collected hourly | working; statistics now show Supported once the key is saved |
| Bluesky | app password | 8 feed items; autopost sign-in ok | working |
| GitHub | app keys | 20 items; webhook deliveries recorded | working |
| X | source picker in console Settings (own FxEmbed at embed-api.foulfoxhacks.dev, fxtwitter, vxtwitter, custom) | fxtwitter 404/500 for every account on 2026-12-26; own FxEmbed returns the profile (82 followers, 438 posts) but no post list without an X login | counts: choose embed.foulfoxhacks.dev in Settings; post samples blocked (X gives logged-out readers no timeline) |
| Reddit | Devvit app `sammy-autopost` (outside this repo) pushes to `/api/reddit/push`; social feed and content samples read it | playtest v0.0.1.1 installed on r/sammy_autopost_dev 2026-12-26; no push yet | needs Sammy: set `REDDIT_PUSH_SECRET` on the creator Worker and the same value as the app's `pushSecret`; Reddit may need to approve the akasammythepuppy.me fetch domain |
| Google reporting | service account keys | sign-in failing; the reason was hidden by a code bug | code fixed 2026-12-25; the next run names the reason |
| GitHub sign-in | keys | the console session is signed in through GitHub | working |
| Discord, Google sign-in | keys saved on the Keys page (KV) | no sign-in yet | needs Sammy to try each from the sign-in page |
| Cloudflare Web Analytics | site tag set; `CF_ANALYTICS_TOKEN` absent (checked 2026-12-26) | none | needs a token from Sammy |
| Discord, Telegram autopost | senders and Test adapters built | no `DISCORD_AUTOPOST_WEBHOOK`, `TELEGRAM_BOT_TOKEN` or `TELEGRAM_CHANNEL` saved (2026-12-26) | needs keys from Sammy |
| Draft previews | signing key (2026-12-25) | none yet | ready |
| Feeder (all destinations) | `feeder.js`, console Autopost → Feeder; KV `feeder:*` | tests only: `test-feeder.mjs` 10/10; no destinations saved yet | needs Sammy: add destinations, sources and routes in the console |
| Restricted section (Discord) | client ID, server and two roles in config; `RESTRICTED_DISCORD_CLIENT_SECRET` and `RESTRICTED_LOG_WEBHOOK` set by Sammy 2026-12-26; pass key derived from `ADMIN_SESSION_KEY` | tests only: `test-restricted.mjs` 5/5 | needs Sammy: add `https://akasammythepuppy.me/restricted/callback` as a redirect on the Discord app, then sign in once |
| `/social/posts/` | Feeder posts marked "Show on my site" | live 2026-12-26: 200, empty list | working |
| Birthday wall | `site-v18.js`, flag `age-gate-off` | live 2026-12-26: in the served script | working |

## Console actions

- Every form that posts reaches a route listed for POST in `admin/src/lib/permissions.js`, and
  every literal intent it sends is handled by the page it posts to. `admin/tools/test-actions.mjs`
  (in `test:unit`) holds this.

## Console feature map (2026-12-26 sweep)

How it was checked: every page loaded and every safe post form submitted with Playwright against
`wrangler dev` and a local `creator-site` database (migrations 0001–0014, then populated by the
forms themselves: 53 registry monitors, an incident, a maintenance window, tags, settings); the built
Worker in Miniflare with a stand-in site Worker (`test:built`, 108 tests). Locally the `SITE`
binding answers nothing useful, so pages that need the creator Worker were seen only in their error
states there; their working states are covered by the stand-in, not by production. Nothing here was
checked in Sammy's signed-in production session.

States: COMPLETE (works end to end with empty, error and success states, permission, audit and
tests), PARTIAL, BROKEN, CONFIG_REQUIRED (code complete, waits on a key or account), DEFERRED.

| Route | Backend | Before | After |
|---|---|---|---|
| `/admin/` Dashboard | backend `/overview`, `/report`; D1 audit, jobs, status | PARTIAL: "All clear" and "Not set up" shown when reads failed | COMPLETE |
| `/admin/notifications` | backend `/notifications` | COMPLETE | COMPLETE |
| `/admin/search` | D1 FTS5 `admin_search` | COMPLETE | COMPLETE |
| `/admin/events` | D1 `automation_event_outbox` | COMPLETE | COMPLETE |
| `/admin/activity` | D1 `audit_log` | COMPLETE | COMPLETE |
| `/admin/content` and `new`, `edit`, `save`, `history`, `diff`, `review`, `views`, `bulk`, `preview`, `import` | backend `/content/*`, `/import/*`; D1 workflow tables | COMPLETE | COMPLETE (previews need `DRAFT_PREVIEW_KEY`, saved 2026-12-25) |
| `/admin/records`, `/admin/records/<kind>` | backend `/records/open`, `/records/save` (GitHub commit) | PARTIAL: a 401 read as "couldn't be reached" | COMPLETE (needs a GitHub sign-in to open) |
| `/admin/records/links` Platform links (Site menu, linked from Settings) | backend `/records/open`, `/records/save`; build step `astro/tools/apply-links.mjs` | — (new 2026-12-26) | COMPLETE (needs a GitHub sign-in to open; not yet used in production) |
| `/admin/content/taxonomy`, `/admin/content/tags` | backend `/taxonomy/merge`; D1 tags | COMPLETE | COMPLETE |
| `/admin/media`, `/<hash>`, `orphans`, `settings`, `api/media/*` | R2 `MEDIA`, D1 media tables | COMPLETE | COMPLETE (no production upload yet) |
| `/admin/inbox`, `/admin/inbox/settings` | D1 forms tables; backend guestbook, reports, retention | COMPLETE | COMPLETE |
| `/admin/forms`, `/admin/forms/<slug>`, `/admin/forms/blocklists` | D1 | COMPLETE | COMPLETE |
| `/admin/guestbook` | backend `/guestbook*` | PARTIAL: unreachable reported as "already dealt with" | COMPLETE |
| `/admin/reports` | backend `/reports*` | PARTIAL: failures returned 200; unreachable delete not told apart | COMPLETE |
| `/admin/alerts` | backend `/alerts*` | COMPLETE | COMPLETE |
| `/admin/social` | backend `/social*` | PARTIAL: raw codes such as `signed_out` shown | COMPLETE |
| `/admin/audience` | D1 readings | COMPLETE | COMPLETE |
| `/admin/status`, `monitors/<id>`, `incidents`, `incidents/<id>`, `maintenance` | D1 status tables; backend `/notify/flush` | PARTIAL: deletes landed with no confirmation | COMPLETE |
| `/admin/webhooks`, `channels/<id>`, `schedules`, `rules`, `github` | D1 notify tables; backend `/notify/*`, `/github-hook*` (sealed in KV) | PARTIAL: "send what is due" 500 when unreachable; a channel deleted while its sealed address stayed | COMPLETE |
| `/admin/settings`, `redirects`, `menu`, `maintenance`, `flags` | D1 settings, redirects, menu drafts; backend `/structure/probe`, `/menu/publish` | COMPLETE | COMPLETE |
| `/admin/seo` | backend `/report`, `/indexnow`, `/google-reporting/*`; D1 `seo_snapshots` | BROKEN: any unknown action sent IndexNow; Google failures returned 200 | COMPLETE (Google reporting: see Connectors) |
| `/admin/seo/quality`, `structured-data`, `sitemap`, `links` | backend `/report`; D1 link tables | COMPLETE | COMPLETE |
| `/admin/analytics` | backend `/analytics` | CONFIG_REQUIRED | CONFIG_REQUIRED: `CF_ANALYTICS_TOKEN` |
| `/admin/backup` and downloads | backend `/backup/*` | COMPLETE | COMPLETE |
| `/admin/sessions` | D1 `admin_sessions` | COMPLETE | COMPLETE |
| `/admin/system` | D1 jobs, KV scheduler token | PARTIAL: unknown action accepted silently | COMPLETE |
| `/admin/security` | backend `/security*` | COMPLETE, untested | COMPLETE, tested |
| `/admin/deploys` | backend `/deploys*` (Cloudflare API token) | PARTIAL: codes below 500 shown as the reason | COMPLETE (the Deploys token's presence in production not verified here) |
| `/admin/integrations` and export | backend `/connections`, `/keys`, `/social`, `/integrations/*` | PARTIAL: raw codes shown | COMPLETE (provider tests need Sammy's session) |
| `/admin/connections` | backend `/connections*`; connect flow on the creator Worker | PARTIAL: unreachable reported as "not recognised" | COMPLETE |
| `/admin/connections/instances`, `/<id>` | D1 `connection_instances` | PARTIAL: no confirmation; labels could not be renamed or deleted | COMPLETE |
| `/admin/keys` | backend `/keys*` (step-up) | COMPLETE | COMPLETE |
| Page Studio, Theme Studio, roles beyond Owner, console MFA, multi-platform publishing | — | DEFERRED | DEFERRED |

Also fixed: the middleware's refusal page used inline styles (rule 28); the dashboard was wider than
a phone screen once monitors and a day of checks existed (chart hover columns, monitor state pill).

## Data and recovery

- D1 `creator-site`: migrations 0001–0014 applied. Rehearsal on 2026-12-25: Time Travel restore
  points exist (now, one day, six and a half days back); `astro/tools/d1-backup.mjs` exports the
  47 data tables (a plain export refuses the FTS index); the copy restored into an empty database
  with matching row counts. Procedure in DEPLOY.md, "Recovering the database".
- R2 `creator-media`: exists and is bound to both Workers. No upload yet.
- KV: logins and saved keys are sealed with `ADMIN_GRANT_KEY`; recovery is signing in again.

## Deferred features: assessment

These stay deferred under the blueprint (astro/docs/control-center-blueprint.md, section 13) until
Sammy decides otherwise. What each would need:

- **Page Studio** (block editor for pages): built 2026-12-26 (Sammy chose the full block editor).
  Console Content, Pages: sections of 20 page sources moved, added, removed, duplicated and edited
  in a draft, checked by `astro/worker/src/page-blocks.js` in the console and again before commit.
  Translations stay keyed by sentence; new text shows in English until translated.
- **Theme Studio**: built 2026-12-26. Console Settings, Theme: colour tokens per theme (and inner
  pages), WCAG-checked in the console, the backend and the build; saved to
  `astro/src/data/theme-tokens.json` and applied to `dist` by `astro/tools/theme-tokens.mjs`.
- **Roles beyond Owner**: the permission grammar and route map already exist, so adding a role is
  data, not rework. Needs a second person to exist, then invitations and a sign-in allow-list.
- **Console second factor**: built 2026-12-26 (Sammy chose "both, you choose each time"). After
  the provider sign-in, an authenticator code, a passkey or a backup code (worker/src/admin-mfa.js,
  `/admin/verify`); enrolment on the console's Security page. Off until Sammy enrols a factor;
  `ADMIN_MFA_OFF=true` on the Worker is the recovery switch.
- **Multi-platform publishing**: Bluesky autopost works; TikTok posting waits on TikTok's audit;
  Instagram and Facebook publishing need Meta app review and publishing permissions. Each platform
  is its own approval process outside the code.

## Next actions

1. Sammy: Connect Instagram again with Facebook on the personal profile, ticking "Sammy The Femboy Puppy" on Meta's Pages step.
2. Sammy: set `REDDIT_PUSH_SECRET` on the creator Worker and the same value as the Devvit app's `pushSecret` (`npx devvit settings set pushSecret` in `sammy-autopost`), then `npx devvit upload` there and install it.
3. Sammy: reset the Kick client secret, save it as `KICK_CLIENT_SECRET`, reconnect Kick.
4. Sammy: create a Cloudflare API token with Account Analytics: Read; save it as `CF_ANALYTICS_TOKEN`.
5. After the next Google reporting run, act on the reason it names.
6. Run each provider's Test button once from the Integrations page, so `integration_checks` has evidence.
7. Upload one image to the media library to prove the R2 path end to end.
8. Sammy: add the restricted callback redirect on the Discord app, sign in at /restricted/ once, and press "Send a test message to the log" on the console's Restricted section page.
9. Sammy: approve a privacy-page line about the restricted section's Discord check (drafted in chat), and decide whether the site links to /restricted/.
10. Sammy: `npx devvit upload` in `sammy-autopost`, so Feeder subreddit posts (link, NSFW, subreddit) are delivered.
