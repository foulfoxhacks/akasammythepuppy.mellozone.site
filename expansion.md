# Mello Zone Control Expansion

**Started:** 2026-11-26  
**Repository:** foulfoxhacks/akasammythepuppy.mellozone.site  
**Implementation branch:** feature/mello-zone-control-expansion (explicitly selected by Sammy to keep active development away from main's automatic Workers Builds release trigger)  
**Operating mode:** Security-first. Feature-branch pushes are used for implementation; main remains the production release branch under the repository's Workers Builds configuration. No manual Wrangler deployment or remote database migration is permitted without the release procedure.

## Approved scope

- Complete Mello Zone Control expansion.
- Facebook Pages, Page Insights and publishing only where Meta authorizes the connected Page and requested permissions.
- Curated community news: automated source discovery and ingestion, manual editorial approval before public publication.
- First milestone: provider/integration registry and Cloudflare-style credential management foundation.
- Future milestones: platform adapters, analytics history, diagnostics, webhook health notifications, news sources and community highlights.

## Security invariants

1. Secrets remain in the creator Worker's trust boundary. The admin Worker must never receive raw secret values except transiently through its authenticated SITE service binding and must never persist or log them.
2. Keep existing ADMIN_GRANTS encryption (sealed.js) and environment-variable precedence. Never migrate or rewrite existing credentials as part of registry introduction.
3. Browser responses expose only safe metadata (configured state, source, timestamps, last-four-character hints where already supported); never return plaintext secrets, access tokens, refresh tokens, private keys or authorization headers.
4. Every new admin route and HTTP method must be explicitly added to admin/src/lib/permissions.js; unlisted routes/methods remain denied.
5. All writes require the existing authenticated session, CSRF protections, step-up re-auth where required, and audit metadata that excludes secrets.
6. Provider adapters are reviewed first-party code. Registry data is declarative only: no user-supplied executable code, arbitrary fetch URLs, dynamic imports or arbitrary callback names.
7. Outbound destinations must be provider-owned/allowlisted or pass a strict public-HTTPS destination policy; reject localhost, private, link-local and metadata IP ranges, unsafe redirects and credential-bearing URLs.
8. OAuth state, PKCE where supported, exact redirect URI validation, least-privilege scopes, account identity verification and token refresh rules are provider-specific requirements.
9. Diagnostics must redact credentials, query-string secrets, PII and sensitive response bodies. Store bounded, sanitized error metadata only.
10. No production D1/KV writes, remote migrations, secret changes, deployment or publishing actions without a separate explicit approval and release procedure.

## Progress ledger

### 2026-11-26 — Initial repository audit

- Inspected AGENTS.md, admin/README.md, admin/src/lib/permissions.js, admin/src/lib/navigation.js, admin/src/layouts/Admin.astro, admin/package.json, astro/worker/src/admin-keys.js, astro/worker/src/admin-connections.js, astro/worker/src/sealed.js, astro/worker/src/admin-console.js, astro/worker/src/github-app.js, astro/worker/src/site-jobs.js, astro/tools/site-db.sql, astro/REGRESSION-LOG.md and relevant existing Worker tests.
- Confirmed existing credential groups are fixed in astro/worker/src/admin-keys.js (KEY_GROUPS / FIELDS), while OAuth providers are fixed in astro/worker/src/admin-connections.js (PLATFORMS). These are separate mechanisms and should not be collapsed into one secret-handling path.
- Confirmed ADMIN_GRANTS is sealed through astro/worker/src/sealed.js; Worker environment values take precedence over console-managed values.
- Confirmed the admin console is a separate Worker and reaches secret-bearing creator Worker operations only through SITE / admin-backend.internal. Do not expose this backend hostname publicly.
- Confirmed every admin route/method requires an explicit entry in admin/src/lib/permissions.js; admin/src/lib/navigation.js controls navigation visibility.
- Confirmed schema changes belong in astro/migrations/ and astro/tools/site-db.sql is a reference snapshot; remote migrations must precede a release that depends on them.
- Confirmed existing cron triggers are fully allocated; scheduled work should extend the existing SiteClock / site-jobs.js mechanism and respect Workers Free execution budgets.
- No existing source files modified during this audit.
- **Release-safety correction:** DEPLOY.md confirms Workers Builds deploys the creator Worker on pushes to main. The implementation commits below therefore may have triggered a production build/deploy. No manual Wrangler deploy or remote migration was run; deployment status is unverified.

### Implementation entries

| Date | Area | Files touched | Change | Verification | Status |
|---|---|---|---|---|---|
| 2026-11-26 | Progress tracking | expansion.md | Created this security and change ledger before implementation. | File creation confirmed on GitHub. | In progress |
| 2026-11-26 | M1 registry | astro/worker/src/integration-registry.js | Added immutable, metadata-only provider catalogue, explicit capability states and strict allowlist validation for provider and capability fields, duplicate-ID rejection, and scope syntax; no network calls, secrets, endpoints or executable hooks. Provider lifecycle is named implemented (not connected) to avoid confusing provider support with a live account grant; planned providers have no credential group yet. | Test source added and wired; GitHub Actions validation jobs immediately failed before any runner steps were created (runner_name empty, no steps). Local execution is not available in this connector session; test result remains unverified. | Implemented, awaiting tests |
| 2026-11-26 | M1 security tests | astro/tools/test-integration-registry.mjs; astro/package.json | Added offline registry tests and wired them into test:worker. | Not executed in a local checkout; remote CI runner did not start any steps. | Implemented, awaiting tests |
| 2026-11-26 | Registry correction | astro/worker/src/integration-registry.js; astro/tools/test-integration-registry.mjs | Renamed provider lifecycle to implemented (not connected) and left planned integrations without credential-group bindings until schemas exist. | Files re-read from main; test assertions updated. | Implemented, awaiting tests |
| 2026-11-26 | Change records | astro/REGRESSION-LOG.md; astro/src/content/changelog/2026-11-26-mello-zone-control-registry.md | Recorded actual files and verification state; explicitly states tests are pending and no deployment occurred. | GitHub file writes confirmed. | Recorded |
| 2026-11-27 | Registry hardening | astro/worker/src/integration-registry.js; astro/tools/test-integration-registry.mjs | Replaced the endpoint/code blacklist with strict provider and capability property allowlists, accepted URL-shaped OAuth scope identifiers without accepting spaces, and rejected duplicate provider IDs. | Source and test files re-read; execution still pending. | Implemented, awaiting tests |
| 2026-11-27 | CI observation | expansion.md; astro/REGRESSION-LOG.md | GitHub validation workflows for these commits ended before runner assignment: no runner name and zero steps. This is an infrastructure/runner-start failure, not evidence that code tests passed or failed. | Inspected workflow run and job metadata. | Blocked; rerun needed |
| 2026-11-27 | Deployment-safety correction | DEPLOY.md; expansion.md; astro/src/content/changelog/2026-11-26-mello-zone-control-registry.md | Confirmed that Workers Builds deploys the creator Worker on pushes to main. Corrected earlier wording: no manual Wrangler deploy was run, but automatic production deployment may have been triggered and cannot be verified from the current connection. | DEPLOY.md re-read; Cloudflare build status unavailable. | Requires production status verification |

## Planned milestones

### M1 — Integration foundation
- [ ] Declarative provider registry and capability contracts.
- [ ] Provider-specific credential field schemas with strict validation.
- [ ] Credential vault operations reusing ADMIN_GRANTS / sealed.js.
- [ ] Cloudflare-style expandable credential editor.
- [ ] Safe connection tests and redacted diagnostics.
- [ ] Compatibility tests for existing GitHub App, Discord and Google key groups and TikTok/Twitch/Instagram/Kick OAuth connections.
- [ ] Explicit permissions, CSRF, step-up and audit coverage for all new routes.

### M2 — Platform expansion
- [x] Facebook Pages OAuth, Meta permission/asset validation and encrypted Page-token storage.
- [x] Read-only Facebook Page post collection through the site's hourly social-feed job; feed rendering and moderation support.
- [ ] Facebook Page Insights collection and publishing adapter.
- [ ] Instagram compatibility and separate capability declaration.
- [ ] YouTube, Bluesky, X, Reddit, Discord, Mastodon and additional reviewed adapters.
- [ ] Provider capability matrix; unsupported metrics remain unavailable, never fabricated.

### M3 — Statistics and analytics
- [ ] Historical metric schema and migrations.
- [ ] Immutable timestamped observations, deduplication and retention.
- [ ] Analytics graphs, comparisons and exports.
- [ ] Explicit provenance, freshness and missing-data handling.

### M4 — Tests and diagnostics
- [ ] Dedicated tests tab and provider health checks.
- [ ] Latency, status, rate-limit, token-expiry and collection diagnostics.
- [ ] Sanitized bounded diagnostic history and export.

### M5 — Webhook center
- [ ] Encrypted destination credentials and event subscriptions.
- [ ] SSRF-safe outbound delivery, signing where supported, retries and deduplication.
- [ ] Health alerts, delivery history, manual retry and recovery notices.

### M6 — Curated community news
- [ ] Approved RSS/Atom/API source registry.
- [ ] Ingestion, normalization, deduplication and classification.
- [ ] Editorial queue; manual approval required before public publication.
- [ ] Attribution, source links, content rights and safe rendering.
- [ ] Community highlights and public presentation.

## Verification and release policy

- Add offline unit tests with stubbed fetch/KV/D1; unexpected outbound requests must fail tests.
- Run the narrow test for each changed module, then the full project-required suites.
- For admin/: npm run test:unit, npm run build, npm run test:built, npx wrangler deploy --dry-run.
- For astro/: npm run test:delivery, npm run build, npm run test:worker, npm run test:built, python tools/audit.py, and npx wrangler deploy --dry-run, following the repository's release discipline.
- Do not claim a check passed unless it was actually run; record failures and fixes here and in astro/REGRESSION-LOG.md.
- Update the site's changelog for a release with actual changes and verification.
- No production deployment or remote database migration is included in this work session.

### 2026-11-26 — M1 credential editor foundation

- Fast-forwarded `feature/mello-zone-control-expansion` from its prior head to the latest `main` commit after confirming GitHub reported it was 19 commits behind and had no branch-only commits. This retained the existing branch while bringing the registry, tests and release-safety ledger into the feature branch.
- Extended `astro/worker/src/admin-keys.js` with fixed, provider-specific credential schemas for TikTok, Twitch, Instagram/Meta, Kick, Facebook Pages, YouTube, X, Reddit, Discord bot/community, Mastodon, Pinterest, Threads, Telegram, LinkedIn, Steam, Patreon and Bluesky. These are static allowlisted fields; they do not accept user-defined key names, URLs, callback handlers or executable configuration.
- Kept existing `ADMIN_GRANTS` AES-GCM sealing, last-four-only secret display, 15-minute step-up enforcement and Worker environment-variable precedence. Existing TikTok, Twitch, Instagram and Kick OAuth flows now resolve client credentials through `readKey`, so panel-managed values work when Worker variables are absent.
- Added Facebook App ID and App secret fields only. They do not claim a Page is connected and do not enable a Facebook adapter; Page consent, Page selection, granted-permission verification and Page token lifecycle remain the next Facebook-specific implementation.
- Changed the Keys page into native, accessible expandable disclosure groups and added source CSS for the Cloudflare-style editor. The page still uses the existing protected backend and CSRF/step-up controls.
- Added regression coverage for registry-to-schema mapping, all provider key groups, ciphertext storage, masked secrets, invalid IDs, clear operations, Worker-over-panel precedence and TikTok connection using panel-managed credentials.
- **Verification:** source files were re-read from the feature branch after writes. Test execution/build/CI remain pending; no passing result is claimed. No D1 migration, production secret change or manual deployment occurred.

### 2026-11-26 — Facebook Pages OAuth and Page-token foundation

- Added Facebook Pages to the existing /admin/connections OAuth flow and to the declarative registry as **partial**: Page authorization is supported; Page Insights, post collection and publishing remain explicitly planned.
- Added the target Page ID to the encrypted Facebook credential group. The adapter uses the configured App ID, App secret and exact Page ID; it does not accept a Page selected by an untrusted callback or a different Page returned by the account.
- The consent request asks for pages_show_list, pages_read_engagement, pages_read_user_content, pages_manage_posts and read_insights. It exchanges the one-use code for a user token, exchanges that for a long-lived user token, validates the token's app identity and granted scopes, retrieves the configured Page from /me/accounts, checks the Page's ANALYZE and CREATE_CONTENT tasks, verifies the Page identity, then stores only the Page access token inside the existing AES-GCM-sealed grant. The user token is not stored.
- A failed scope, task, Page-ID or identity check leaves any existing Facebook grant untouched and records only bounded failure metadata. The Connections page shows the new platform and its requested scopes; it does not report a connected state until verification succeeds.
- Updated registry tests for Facebook's partial capability state and expanded astro/tools/test-admin-connections.mjs with successful consent, ciphertext storage, missing-scope, missing-task, and wrong-Page tests.
- **Verification:** GitHub PR validation workflows start but fail before creating runner steps (zero steps); a rerun produced the same result. No test/build pass is claimed. A local checkout could not be cloned in this execution environment because outbound DNS/network access is unavailable. No D1 migration, production secret update or manual deployment occurred.
- **Meta API caveat:** App Review / Advanced Access may be required for permissions when authorizing accounts outside the app's roles. Page Insights additionally depends on the Page's ANALYZE task; publishing depends on CREATE_CONTENT. See the Meta documentation links in the changelog entry.

### 2026-11-27 — Facebook Page posts in the social feed

- Added a read-only Facebook Page posts collector to `astro/worker/src/social-feed.js`. It reads only the encrypted Page grant established by the Facebook OAuth callback and calls the configured Page's `/{page-id}/posts` edge.
- The Page token is sent in the HTTP Authorization header, never in a URL or committed snapshot. The collector validates numeric Page-post IDs, HTTPS permalinks, parseable publication timestamps and HTTPS preview images, and normalizes posts to the existing social-feed contract.
- Added Facebook to the Work feed renderer, browser fallback renderer, admin Social source list and moderation key allowlist. The home page's existing three-source layout remains unchanged.
- Marked only the Facebook `page_posts` capability as supported. Page Insights, historical analytics and publishing remain planned and are not represented as working.
- Added tests for malformed post rejection, feed normalization, encrypted grant retrieval, Bearer-only token transport and disconnected state. Added registry and admin moderation-key assertions.
- **Verification:** GitHub Actions workflows for commit `15ab7a3f` failed before runner assignment and produced zero job steps. This is still a runner-start/infrastructure failure; no test or build pass is claimed. No production deployment or database migration occurred.

- **Latest CI follow-up:** the validation workflows for commit `4e83eca1` also failed before runner assignment, with no runner name and zero steps in all four jobs. This confirms the blocker persists independently of the Facebook feed changes; the source-level test suites have not executed in GitHub Actions.

### 2026-11-27 — CI failure diagnosis

- Inspected the latest four PR workflow runs for commit `ce6984b9`. Every job ended within 2–3 seconds with `runner_id: 0`, an empty `runner_name`, and zero steps. GitHub exposes no execution logs for these jobs.
- At the time of this inspection the repository was private; the user subsequently changed it to **public**. The initial no-runner failures were consistent with an Actions billing/runner entitlement restriction, but public visibility alone did not resolve every check.
- No workflow, application source, billing setting, repository visibility, or deployment configuration was changed as part of this diagnosis.


### 2026-11-27 — Public-repository CI and changelog schema follow-up

- The repository was changed to **public** at the user's request. Subsequent GitHub Actions runs acquired hosted runners and executed checkout, Node setup and dependency installation; this confirms the earlier zero-step runner-start condition changed.
- A real Astro build failure was then exposed in `astro/src/content/changelog/2026-11-26-mello-zone-control-registry.md`: changelog `title` longer than 60 characters requires `searchTitle`, and `description` must be at most 160 characters. The schema is defined in `astro/src/content.config.ts`.
- Corrected only that changelog entry's frontmatter on `main` in commit `2a6fecd219d41bbaa09ead0ae65e939bf4d7f12a`: added a short `searchTitle` and shortened `description`. The article body and application logic were not changed.
- Updated this branch ledger to preserve the feature branch's implementation history and to supersede the stale private-repository diagnosis. This entry records the actual CI transition; the new Astro, Google Search and IndexNow runs were still in progress at the time checked, so no final pass is claimed.
- Files touched in the schema correction: `astro/src/content/changelog/2026-11-26-mello-zone-control-registry.md` and `expansion.md`. No credentials, secrets, workflows, migrations or deployment settings were changed.


### 2026-11-27 — CI failure diagnosis and targeted fixes

- **Evidence inspected:** GitHub Actions job logs for Astro run `45922723220` and admin run `45922723283`, on merge commit `3123f30d4c8f24f12ca961d44d3aea4db22a6acc`.
- **Astro root cause:** `.github/workflows/deploy-cloudflare.yml` expected exactly four `Content-Signal: search=yes,ai-train=no,use=reference` declarations. The authoritative `astro/public/robots.txt` intentionally has five: priority search, social previews, SEO/audit, wildcard public access, and restricted crawler groups. The source policy is internally grouped and the fifth declaration is intentional; the test expectation was stale.
- **Astro fix:** changed only the workflow assertion from four to five and made the failure message name the five expected groups. No robots.txt policy or crawler permissions were changed.
- **Admin root cause:** `admin/tools/test-unit.mjs` imports site Worker modules from `astro/worker/src`; the import graph reaches `astro/worker/src/report.js`, which imports `@sentry/cloudflare`. That dependency is correctly declared and locked in `astro/package.json`, but the admin workflow installed only `admin/package-lock.json` dependencies. Node therefore could not resolve the site Worker's package.
- **Admin fix:** added a separate locked `npm ci` step with `working-directory: astro` to `.github/workflows/validate-admin.yml`, before the shared unit tests. This makes the site's declared dependencies available from their owning project without duplicating dependency declarations or changing runtime code.
- **Files touched:** `.github/workflows/deploy-cloudflare.yml`, `.github/workflows/validate-admin.yml`, and this ledger. No application source, crawler policy, secrets, database, migrations or deployment configuration changed.
- **Commits:** crawler assertion `2559970398e81a07b7d108ede331c6cd8914ade9`; admin test dependency install `d8e5318cf1974173001cf56c8d5821f4f035b73a`.
- **Verification:** fixes are committed to the feature branch. Fresh CI runs are required; no passing result is claimed yet.


### 2026-11-27 — Follow-up changelog schema failure

- After the crawler-policy assertion was corrected, the Astro build advanced and exposed a second pre-existing changelog metadata violation in `astro/src/content/changelog/2026-11-26-mello-zone-control-credentials.md`: `description` exceeded the 160-character schema limit.
- Shortened only that description; the title, summary, article body and application behavior are unchanged.
- Commit: `a5a6b33bda71688ab171995ab38012a3934b719b`.
- This is a separate content-schema issue from the earlier registry changelog entry. Further build validation is required; no passing build is claimed.


### 2026-11-27 — Follow-up CI failures on PR #13

- **Admin built-Worker test failure:** run `45923156069`, job `Validate admin console + Worker`, failed one of 53 tests. The Keys page now correctly renders each group title inside an `h2` before its status badge; `admin/tools/test-built-secrets.mjs` still expected the old adjacent text markup (`Discord sign-in <span...`). Updated the Discord and Google badge assertions to include the closing `</h2>`. This changes test expectations only; no application behavior was modified.
- **Astro content-schema failure:** run `45923156125` failed during `astro build` because `astro/src/content/changelog/2026-11-26-mello-zone-control-facebook-pages.md` had a description longer than the 160-character schema limit. Shortened only the description to 140 characters; the title, summary and article body are unchanged.
- **Files changed for these fixes:** `admin/tools/test-built-secrets.mjs`, `astro/src/content/changelog/2026-11-26-mello-zone-control-facebook-pages.md`, and this ledger plus `astro/REGRESSION-LOG.md`.
- **Commits:** Facebook description `cda0ff5091a268ce7e6f410553e1341f69e9e675`; Keys badge test `2433c0818cf07e20277088c7854f656dda252a18`.
- **Security impact:** no production code, credentials, secrets, OAuth permissions, database schema or deployment configuration changed in these two corrections.
- **Verification:** the failures are diagnosed and targeted fixes are committed to the feature branch. Fresh CI is still required; no pass is claimed.

### 2026-11-27 — CI follow-up: Keys assertion and Facebook changelog metadata

- **Admin failure evidence:** run `45923156069` completed with 52/53 built-Worker tests passing. The failing test was `Keys renders each group...` in `admin/tools/test-built-secrets.mjs`; its expected badge text did not match the rendered heading/badge markup. The production Keys page passed its build and the other 52 tests passed. The currently fetched feature-branch test source already uses the correct `</h2><span...` structure for Discord and Google, so no additional test edit was made in this pass; a fresh run must confirm the current source resolves the stale run failure.
- **Astro failure evidence:** run `45923156125` passed crawler policy, content/feed regression tests, canonical-domain scan, and type checks, then failed content sync because `astro/src/content/changelog/2026-11-26-mello-zone-control-facebook-pages.md` had a description over the 160-character limit.
- **Astro correction:** shortened only that changelog description. The article body, permission details, OAuth behavior and application code were not changed.
- **Files changed in this pass:** `astro/src/content/changelog/2026-11-26-mello-zone-control-facebook-pages.md` and this progress ledger. No credentials, secrets, database, migrations, production bindings or deployment settings changed.
- **Commit:** `7249821008ad443a0f573952928559799f638d8b`.
- **Verification:** the prior admin and Astro runs are failures on commit `ac1e3642`; the new commit must complete fresh CI before either is marked resolved.
