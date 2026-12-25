# Audit status

The working record of the site and console audit that began on 2026-12-25 from an outside review.
Each line says what was checked and how; nothing here is marked done because a page or button
exists. Update it as work lands, so the next session starts from evidence rather than memory.

Last updated: 2026-12-25.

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
| TikTok posting | keys, login (2026-12-25) | none yet | connected; posts stay private until TikTok audits the app |
| Twitch | keys, login | followers collected (29); no archived videos | working |
| Instagram | Sammy Site Social app, config | last sign-in stopped: no professional account linked to the granted Page | needs Meta account setup (Creator account linked to the Page) |
| Facebook | Sammy Site Login app, login (2026-12-25) | none yet | connected; records who signed in only. Page posts come through Instagram |
| Kick | keys, login | `credential_rejected`: Kick answers `invalid_client` | needs the Kick client secret reset and saved again, then reconnect |
| YouTube | API key | 20 items collected hourly | working; statistics now show Supported once the key is saved |
| Bluesky | app password | 8 feed items; autopost sign-in ok | working |
| GitHub | app keys | 20 items; webhook deliveries recorded | working |
| X | public counters | `upstream_unavailable` | outside the site's control |
| Google reporting | service account keys | sign-in failing; the reason was hidden by a code bug | code fixed 2026-12-25; the next run names the reason |
| GitHub sign-in | keys | the console session is signed in through GitHub | working |
| Discord, Google sign-in | keys saved | no sign-in seen in this audit | untested |
| Cloudflare Web Analytics | site tag (2026-12-25) | needs `CF_ANALYTICS_TOKEN` (Account Analytics: Read) | needs a token from Sammy |
| Draft previews | signing key (2026-12-25) | none yet | ready |

## Console actions

- Every form that posts reaches a route listed for POST in `admin/src/lib/permissions.js`, and
  every literal intent it sends is handled by the page it posts to. `admin/tools/test-actions.mjs`
  (in `test:unit`) holds this.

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

- **Page Studio** (block editor for pages): page copy is Sammy's authored HTML (rule 3), in seven
  languages through a translation catalog. A block editor would need a content model for every page,
  the translation pipeline re-plumbed, and Sammy's approval of every rewritten page. Needs a
  decision: does Sammy want to edit page copy himself?
- **Theme Studio**: themes are derived at build time (`astro/tools/derive-theme-css.mjs`) and
  checked for contrast. A studio would need saved theme tokens in D1, a rebuild trigger, and the
  contrast checks run on save. Small to medium; no blocker beyond wanting it.
- **Roles beyond Owner**: the permission grammar and route map already exist, so adding a role is
  data, not rework. Needs a second person to exist, then invitations and a sign-in allow-list.
- **Console second factor**: sign-in is delegated to GitHub, Discord and Google, whose own MFA
  applies, and key changes need a fresh sign-in (step-up). A console factor would mean WebAuthn
  in the creator Worker's sign-in pages. Medium; needs a decision on whether the providers' MFA is enough.
- **Multi-platform publishing**: Bluesky autopost works; TikTok posting waits on TikTok's audit;
  Instagram and Facebook publishing need Meta app review and publishing permissions. Each platform
  is its own approval process outside the code.

## Next actions

1. Sammy: make Instagram a Creator account linked to the Facebook Page, then Connect Instagram.
2. Sammy: reset the Kick client secret, save it as `KICK_CLIENT_SECRET`, reconnect Kick.
3. Sammy: create a Cloudflare API token with Account Analytics: Read; save it as `CF_ANALYTICS_TOKEN`.
4. After the next Google reporting run, act on the reason it names.
5. Run each provider's Test button once from the Integrations page, so `integration_checks` has evidence.
6. Upload one image to the media library to prove the R2 path end to end.
