# Mello Zone Control Expansion

**Started:** 2026-11-26  
**Repository:** foulfoxhacks/akasammythepuppy.mellozone.site  
**Implementation branch:** main (repository AGENTS.md requires direct work on main unless the user explicitly requests another branch)  
**Operating mode:** Security-first. No manual Wrangler deployment or remote database migration was run. Important: DEPLOY.md states that pushes to main trigger Cloudflare Workers Builds, so production deployment may have been triggered by these commits; the Cloudflare build/deployment result is not visible through the connected GitHub tools.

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
| 2026-11-27 | First test run (local checkout) | astro/worker/src/integration-registry.js; astro/tools/test-integration-registry.mjs | Tests executed for the first time and failed: the module threw at import because capability ids with underscores (audience_metrics, page_insights, page_posts, page_publishing) were validated with the provider-id pattern. Added CAPABILITY_ID allowing underscores; provider ids unchanged. Added a regression test. Production unaffected: nothing imports the registry. | Registry tests 7/7; astro test:delivery, build, test:worker, test:built, audit.py, wrangler dry run; admin test:unit, build, test:built, dry run: all passed (Linux, 2026-11-27). | Registry verified |
| 2026-11-27 | Registry compatibility | astro/tools/test-integration-registry.mjs | Test that registry providers marked implemented are exactly the console's OAuth connections (PLATFORMS) with identical scopes, and that any credentialGroup names a real KEY_GROUPS entry. Matches today. | Registry tests 8/8. | Implemented |
| 2026-11-27 | Provider-management specification | provider-management.md | The blueprint's next deliverable: registry fields (connection, adapter), credential schema additions (expires, rotation), computed lifecycle states incl. degraded, capability permission rule, testProvider contract (≤5 requests, scrubbed details, integration_checks table), Integrations page behaviour, routes and permissions, order of work, open questions. | Document only; grounded in existing modules. | Proposed, awaiting Sammy |
| 2026-11-27 | Known issue | astro/tools/convert-feed-images.mjs | A local build converts the site clock's committed JPEG previews to WebP in public/, leaving working-tree changes. Harmless in Workers Builds; locally, discard them (git checkout -- astro/public/assets) rather than committing. | Observed while committing ab9fc43; reverted in 8b756f0. | Follow-up |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6631cb3bf1a49f664f07860a082c2bb812442709f6197c3a8000d8c020cfc9ba -->

### 2026-12-03 — Foundation reconciliation and Global search

Base: `ed955c0109931eb40baaa097a2a3d3681c8d964e` (merged PR #15). Editorial categories,
project editing, connection labels, and a private provider catalogue are already present.
GitHub reported the admin validation and the creator, admin and developer Workers Builds
successful on that base. The catalogue lists provider metadata; reserved labels do not represent
connected accounts. Production migration state and authenticated admin functionality remain
unverified by this audit.

| Audit area | Status after this patch |
| --- | --- |
| Ledger vs. current implementation | Reconciled for the foundation slice and related releases |
| Global D1 FTS5 search | Implemented for Blog, Changelog, taxonomy, identity, accounts, projects, releases, milestones and provider metadata; deeper audit/notification and operational search remains open |
| Editorial taxonomy and separate Blog/Changelog management | Existing category records, assignment, usage, and collection filters retained; distinct editorial workflows, archives, tags, series and review still open |
| Provider registry and credential integration | Existing registry, keys and OAuth grants retained; per-instance grants, capability controls and redacted diagnostics still open |
| Later phases | Webhooks, rules, retries, search intelligence, unified metric history, Community News, R2 media, and MFA/recovery expansion remain open |

Files touched by this slice:

- Search index and scheduler: `astro/worker/src/admin-search-index.js`, `admin-search-store.js`, `site-jobs.js` in the same directory; `astro/migrations/0003_admin_search.sql`, `astro/tools/site-db.sql`.
- Route, console and capability links: `astro/worker/src/admin-console.js`, `admin/src/pages/admin/search.astro`, `admin/src/lib/permissions.js`, `admin/src/lib/navigation.js`, `admin/src/pages/admin/connections/instances.astro`.
- Checks: `astro/tools/test-admin-search.mjs`, `astro/package.json`, `admin/tools/test-built.mjs`, `.github/workflows/validate-admin.yml`.
- Release notes and handoff: `admin/README.md`, `astro/REGRESSION-LOG.md`, `astro/src/content/changelog/2026-12-03-admin-global-search.md`, `astro/public/sitemap.xml`, `expansion.md`.

Local verification: admin production audit, 26 unit tests, build, 60 built tests and Wrangler dry run
passed. Creator delivery (263), build, Worker tests (361), built-site tests (2,611), release audit
(130 canonical pages) and dry run passed. Developer build and 129 built tests passed. Wrangler
applied local D1 migrations; a second run had nothing pending. The shared Chromium Preview used
local D1 and synthetic editorial metadata to check record-type filtering and layout at 390px.
Full public browser and accessibility sweeps were not repeated for the new changelog entry.

Next: complete the remaining editorial foundation and provider credential/capability integration
before beginning event delivery. Before any release, verify the previous D1 migration and apply
`0003_admin_search.sql` with the documented approval and deploy the console before the creator Worker
changes which path it forwards. No remote writes, production migrations or publishing were performed.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:74ccc9816bf7653bd26f90409d69a0f6016964885c078c63655a31909a3e6413 -->

### 2026-12-03 — Editorial collection views

Baseline: PR #16 merged Global Search at `c72c10c4f3c803595ead2a4094e1bcd5113a43eb`.
The Content Library keeps its combined view and adds distinct Blog and Changelog views on the
existing read route. Each view limits categories and review queues to that collection. The
taxonomy page now shows uncategorized counts from the build report, links to each review queue,
and links directly to category editing. The existing editor, permissions, and publishing path
remain the source of truth.

Touched: `admin/src/pages/admin/content.astro`, `admin/src/pages/admin/content/taxonomy.astro`,
`admin/tools/test-built.mjs`, `astro/src/content/changelog/2026-12-03-editorial-collection-views.md`,
`astro/public/sitemap.xml`, `astro/REGRESSION-LOG.md`, and this ledger.

Local validation: production dependency audit, admin unit tests (26), build, built tests (61) and
Wrangler dry run passed. Creator delivery (263), build, built tests (2,623), release audit (131
canonical pages), developer build and built tests (129) passed. Shared Chromium checked separate
collections and taxonomy links with synthetic data; axe found no WCAG A/AA issues on the Blog
and taxonomy views at 390px. Full public browser and accessibility sweeps were not rerun for the
added changelog note.

Tags, series, public archives, structured release metadata, editorial approval and the provider
credential/capability integration remain open. No new routes, production migrations or publishing
actions were used.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7c7b3117e95afd5a2e04fdb7f52a023a6d309474e23eecd9c7977ddc4a398047 -->

### 2026-12-03 — Provider catalogue grant status

The integration catalogue reads the existing private `/connections` backend and shows each
implemented provider's grant state, available account and scope detail, last failed attempt time
and step, and whether endpoints remain unverified. A missing backend or missing provider row is
shown as unknown. Reserved labels remain explicitly separate from platform grants. The catalogue
links back to the existing Connections screen for management. Planned providers remain planned.

Touched: `admin/src/pages/admin/connections/instances.astro`, `admin/tools/test-built.mjs`,
`astro/src/content/changelog/2026-12-03-provider-catalogue-status.md`, `astro/public/sitemap.xml`,
`astro/REGRESSION-LOG.md` and this ledger. No new routes, provider requests, credentials, or
database schema changes.

Verification: admin production dependency audit, 26 unit tests, build, 62 built tests, and Wrangler
dry run passed. The browser fixture used a synthetic Twitch grant state with a reserved label; it
showed grant missing, the label not connected, and planned providers unchanged. At 390px it had no
horizontal overflow or automated WCAG A/AA findings. Individual credentials, grant scope controls,
redacted test histories and per-instance account authorization remain open.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d33a94a56915ead19351429cfaa289b916e9061aad0bd970f42b0887f2aa6c44 -->

### 2026-12-03 — Integration inventory and readiness

The catalogue now has a capability matrix with filters by direction and state, provider search,
and a read-only inventory of existing key groups for users with settings management permission.
Existing OAuth provider rows show whether required application credentials are set on the site
Worker and the scopes recorded in the sealed grant. The response uses boolean readiness and
only requested scope names. It does not send credentials, extra provider-supplied scope strings,
raw tokens, or key fields to the browser. Providers may omit scope information, so recorded scope
names are identified as metadata and never treated as proof that a capability is currently usable.
The Connection detail text now omits non-requested scope names, avoiding untrusted extra strings.
OAuth request, grant storage, refresh and scheduled collection behavior remain unchanged.

Touched in this follow-up: `astro/worker/src/admin-connections.js`,
`astro/tools/test-admin-connections.mjs`, `admin/src/pages/admin/connections/instances.astro`,
`admin/tools/test-built.mjs`, `astro/src/content/changelog/2026-12-03-provider-catalogue-status.md`,
`astro/REGRESSION-LOG.md` and this ledger. The previous pending provider status patch remains
unpublished. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f6f71b0f529d0336516bce91cc4fabe8c3d18274ad18ee9981392c856686cf31 -->

Local verification: 26 admin unit tests and 62 built tests passed, including an isolated checkout
with only the admin dependencies installed. Admin build, dependency audit and Wrangler dry run
passed. Creator delivery (263), Worker (362) and built tests (2,635), creator build, release audit
(132 canonical pages), developer build and built tests (129) passed. Cloud Chromium at 390px
showed a synthetic connected provider, credentials readiness and the planned write capability
filter; automated axe returned no WCAG A/AA violations. Full public browser/accessibility
sweeps and hosted checks remain outstanding.

Capability toggles, provider-specific tests, individual account grants, and actual
integration workflows remain to be built.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:31f31911e617a77fc9eb5fa7409fff014c5d4801885ed750c16be8f9df278cb8 -->

### 2026-12-03 — Internal job failure outbox foundation

The existing SiteClock records `system.job.failed` after a site job fails. A D1 batch stores
the job status and a deterministic internal event together. The event contains only the job name
and claimed run time; its occurrence time is when failure was observed. If the ledger write
fails, the job status remains visible and says the event was missed. The private Internal events
page lists these records with keyset pagination. It does not process or transmit them.

Touched in this slice: `astro/migrations/0004_automation_events.sql`,
`astro/tools/site-db.sql`, `astro/worker/src/automation-events.js`,
`astro/worker/src/site-jobs.js`, `astro/worker/src/admin-console.js`,
`astro/tools/test-site-jobs.mjs`, `admin/src/pages/admin/events.astro`,
`admin/src/lib/navigation.js`, `admin/src/lib/permissions.js`, `admin/tools/test-built.mjs`,
`.github/workflows/validate-admin.yml`, `admin/README.md`,
`astro/src/content/changelog/2026-12-03-internal-job-events.md`, `astro/public/sitemap.xml`,
`astro/REGRESSION-LOG.md`, and this ledger. The previously pending provider inventory is also
included in the publisher patch.

Local SQLite and D1 tests cover additive migration, actual batch rollback, duplicate event IDs,
failure versus success boundaries, missing-ledger fallback, authorization and pagination.
Admin unit/build/built/dry-run, creator delivery/build/worker/built/audit/dry-run, developer
build/built, local migrations and synthetic cloud Chromium preview passed.

No destination, subscription, dispatch, retries or automatic event cleanup exists yet. The page
warns when the ledger grows; do not connect internal events to external destinations. Future
delivery must enforce payload minimization, safe destination checks, signing, limits and
idempotency. The production database migration has not been applied; the new forwarded route
requires the documented console-first release order.

### 2026-12-05 — Platform integrations page and linked-only social platforms

The new System > Platform integrations page (`/admin/integrations`) lists all 24 registry
providers. It shows each one's lifecycle state, masked credentials, callback URLs, site
visibility and recommendations. It supports search, filters, column choice, a details row and a
sanitized JSON export. The registry gained 15 planned providers and display metadata.

The social feed now shows only linked platforms on `/social`, the home page and the Work feed.
Each platform also has an audited switch (`POST /social/platform`) on the Social feed and
Integrations pages. Plan for the later phases: `provider-management.md` section 9.

## Planned milestones

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

### M1 — Integration foundation
- [x] Declarative provider registry and capability contracts (verified 2026-11-27, 7 tests).
- [ ] Provider-specific credential field schemas with strict validation. (Specified in provider-management.md.)
- [ ] Credential vault operations reusing ADMIN_GRANTS / sealed.js.
- [ ] Cloudflare-style expandable credential editor.
- [ ] Safe connection tests and redacted diagnostics.
- [ ] Compatibility tests for existing GitHub App, Discord and Google key groups and TikTok/Twitch/Instagram/Kick OAuth connections. (Registry ↔ OAuth connections and credential-group references done 2026-11-27; key-group behaviour tests remain.)
- [ ] Explicit permissions, CSRF, step-up and audit coverage for all new routes.

### M2 — Platform expansion
- [ ] Facebook Pages and Meta permission/asset validation.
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

### 2026-11-27 — Changelog schema correction

- **Root cause confirmed:** `astro/src/content.config.ts` requires changelog titles longer than 60 characters to provide `searchTitle`, and changelog descriptions must be no longer than 160 characters. The registry changelog entry violated both constraints.
- **Fix:** updated only the frontmatter in `astro/src/content/changelog/2026-11-26-mello-zone-control-registry.md`: added a concise `searchTitle` and shortened `description`. The full page title and article body remain unchanged.
- **Scope:** no application logic, credentials, workflows, secrets, database or deployment settings changed.
- **Verification:** GitHub accepted commit `2a6fecd219d41bbaa09ead0ae65e939bf4d7f12a`. A fresh Astro build and the dependent Google/IndexNow workflows still need to be rerun; no passing result is claimed yet.

## Next session: whole-site fix plan (written 2026-11-27)

State at hand-off: `main` at `914a6d1`, deployed by Workers Builds (creator site, admin console and
developer site all succeeded). GitHub Actions runs again since the repository went public, except when
GitHub refuses a job for account billing.

In order, each one through the full rule-9 sequence before it is pushed:

1. **GEO, code only (no wording):** generate a Markdown copy of every page from its built HTML and list
   them in `llms.txt` (184 pages lack one); one shared Person node with the full `sameAs` list,
   `affiliation` and `knowsAbout` from `astro/src/lib/`, used by every page (114 pages lack `sameAs`;
   SEO audit finding 3). Use the home page's description and job title unless Sammy picks others.
   Expected GEO about 61 to the high 70s.
2. **SEO audit findings that need no wording:** permanent redirects for `/projects`, `/es` and
   `index.html` (finding 5), RSS link in the shared head (6), `charset=utf-8` on HTML (11), the
   "Display settings" H2 before `<main>` (8), consistent English hreflang (9).
3. **Layout, page-flow batches 2 to 4** (`astro/docs/page-flow.md`): `/work/`, `/projects/`, `/avatars/`;
   then community, schedule, live, connect, press, media kit; then blog, changelog, now, guestbook,
   buttons, trust and policy pages. Batch 1 (`/about/`) is done. The earlier batch-2 attempt was lost.
   Commit each batch as soon as its checks pass.
4. **Performance:** `/work/` and `/` style and layout cost (SEO audit finding 2): `content-visibility`,
   fewer large `backdrop-filter`/`blur()` areas, deferred cookie-consent start. Re-run Lighthouse.
5. **Mello Zone Control M1:** registry fields `connection` and `adapter`, then the read-only
   Integrations page (`provider-management.md` sections 1, 6 and 8).
6. **Control Center look and login page** (Sammy's brief: AKASammy Control Center, orange, cream,
   chocolate and gold, fox-den and lighthouse details).

Needs Sammy's words or decisions (rule 3), not code:
- Opening summaries (128 pages), longer short pages (41 under 300 words), and question headings with
  15 to 60 word answers for AEO. Suggested start: a short FAQ on `/about/` and `/work/`.
- The three questions in `provider-management.md` (YouTube API key, Facebook read-only first,
  reconnect Instagram, which shows as not connected).
- Fix GitHub billing so Actions jobs are never refused.

Known issue: a local `npm run build` converts the site clock's JPEG previews to WebP in
`astro/public/`. Discard those changes (`git checkout -- astro/public/assets`) instead of committing them.
