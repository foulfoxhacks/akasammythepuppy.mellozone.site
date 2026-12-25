# Control Center blueprint: Phase 0 audit

Sammy's "Unified Creator & Developer Website Feature Blueprint" (expanded feature pass, 2 December
2026) describes a creator site, a developer site and a private Control Center over shared records.
Its own rule comes first: *"This is a target architecture, not a mandate to rewrite a working
stack. Audit the current codebase first and retain proven components."* This file is that audit.
It maps every section to what this repository already has, and marks each one:

- **keep**: exists and meets the blueprint; leave it alone.
- **improve**: exists; a named change closes the gap.
- **build**: missing; worth building now.
- **defer**: missing, and the blueprint's own "Defer until justified" list (section 13) or an
  explicit non-goal says not to build it yet.

## The stack stays

The blueprint suggests Next.js, PostgreSQL/Prisma, Auth.js, S3 and a job queue as a *greenfield*
baseline. None of that is adopted. What runs today does the same jobs and is proven in production:

| Blueprint layer | What this repository runs | Mark |
| --- | --- | --- |
| Front end | Static Astro build (`astro/`), shared chrome in `astro/src/lib/site-chrome.ts`, shared layout in `astro/src/styles/site-flow.css` ([page-flow.md](page-flow.md)) | keep |
| Developer site | Separate Astro project and Worker (`dev/`, foulfoxhacks.dev), reading projects and identity from `astro/` (`dev/src/lib/shared.ts`) | keep |
| Admin back end | Astro SSR console in its own Worker (`admin/`, reached only through the `ADMIN` binding), backed by the site Worker at `admin-backend.internal` (`astro/worker/src/admin-connections.js`, `backendRequest`) | keep |
| Data | Git-backed JSON and Markdown for public content (rendered at build time, AGENTS.md rule 8); D1 `creator-site` for operational state (`astro/migrations/`, `astro/tools/site-db.sql`) | keep |
| Auth | GitHub, Discord or Google sign-in by the site Worker, D1-checked sessions (`astro/worker/src/admin-console.js`), console permissions (`admin/src/lib/permissions.js`) | keep; MFA: improve |
| Media | `astro/public/assets/`, build-time responsive images (`astro/tools/responsive-media.mjs`) | keep |
| Rich content | Markdown with frontmatter (`astro/src/content/`, `astro/worker/src/entries.js`) | keep |
| Jobs | One cron, the site clock (`astro/worker/src/site-clock.js`) running `astro/worker/src/site-jobs.js` (`publish-scheduled`, `indexnow`, `social-feed`, `security-watch`) plus the console's own tick; Workers Free has no spare cron triggers | keep |
| Observability | Sentry (`astro/worker/src/sentry.js`), Deploys page, security watch, freshness checks (`astro/tools/check-feed-freshness.mjs`) | keep |

Source of truth for each kind of record, as of this audit:

| Record (blueprint §8) | Source of truth | Mark |
| --- | --- | --- |
| Identity | `astro/src/data/identity.json` (new), edited at `/admin/records/identity`. Press keeps its own approved copy of the bios until it reads them from here. | build (done) |
| SocialAccount | `astro/src/data/accounts.json` (new), edited at `/admin/records/accounts`; rendered at `/accounts/` | build (done) |
| Project | `astro/src/data/projects.json` (AGENTS.md rule 19), rendered by `/projects/` here and `/tools/<slug>/` on `dev/`. Existing summaries, status and owner lifecycle decisions are editable at `/admin/records/projects`. | improve (part done) |
| Repository | Pinned review fields on each project (`repository`, `commit`, `reviewed`); the developer site also consumes a separately timestamped GitHub snapshot. | keep |
| Release | `releases` on each project in `projects.json` (new), edited at `/admin/records/releases`; rendered on `/timeline/` | build (done) |
| Content | `astro/src/content/{blog,changelog}/*.md`, edited in the console's Content editor | keep |
| MediaAsset | Files in `astro/public/assets/`; no metadata records | defer (see 6.4) |
| Milestone | `astro/src/data/milestones.json` (new), edited at `/admin/records/milestones`; rendered at `/timeline/` | build (done) |
| Integration | KV `ADMIN_GRANTS` (sealed), Connections and Keys pages, `astro/worker/src/integration-registry.js` | keep |
| MetricSnapshot | The creator Worker collects the media kit snapshot, with `polledAt`/`sampledAt` for coverage. The build includes the fallback at `astro/public/assets/data/media-kit.json`. | keep |
| AuditEvent | D1 `audit_log`, written by the console middleware (`admin/src/middleware.js`) and the site Worker | keep |
| Extension | None | defer (6.9) |

Why the core records are git-backed rather than D1: they are public facts rendered into HTML, so
they have to exist at build time; a commit gives each change an author, a date and a diff (the
blueprint's "corrections and edits retained in an internal audit history", 4.5); and the console
already commits posts this way with Sammy's own GitHub sign-in (`astro/worker/src/github-content.js`).
D1 would need a build-time export step and its own history. No migration was needed.

## 4. Creator website

| Section | What exists | Mark | Next step |
| --- | --- | --- | --- |
| 4.1 Identity homepage | `/` (`astro/src/page-source/home.html`): introduction, artwork, live status island, latest posts and social feed, Where to next | keep | Featured slots controlled from the console: improve later, after Page Studio decisions |
| 4.2 Identity and account directory | `/connect/` routes visitors (Sammy's copy, unchanged); Press lists official names and bios; Person JSON-LD with `alternateName` and `sameAs` on every page (page sources, `astro/src/components/ProjectDocument.astro`); footer profile icons (`astro/src/lib/social-links.ts`) | improve (done) | `/accounts/` now lists every account with platform, handle, purpose, status (official, community, secondary, archived, unverified) and last-verified date, from the records. Next: drive Person `sameAs`, the footer icons and Press bios from the same records, so there is one list; an impersonation-report queue (the `/report/` form already takes "impersonation" reports). |
| 4.3 Content and media hub | Blog, changelog, RSS (`astro/src/pages/rss.xml.ts`), `/work/`, `/avatars/`, social feed, media kit | keep | Video archive and music works: build when Sammy supplies the records |
| 4.4 Community and contact | `/connect/#contact`, `/report/` (Turnstile, sealed reports), `/guestbook/` with moderation, `/community/` handing community matters to mellozone.site (rule 5) | keep | |
| 4.5 Creator timeline | None before this pass | build (done) | `/timeline/`: public milestones plus every project release, newest first, with date precision, category, project and source link; hidden milestones stay out. Next: filters by project and platform once there are enough entries to need them. |

## 5. Developer website

`dev/` (foulfoxhacks.dev) builds from the same project records and keeps its own GitHub snapshots.

| Section | What exists | Mark |
| --- | --- | --- |
| 5.1 Landing page | `dev/src/pages/index.astro` | keep |
| 5.2 Project directory | `/projects/` here (the bridge); `/tools/` on `dev/` has search, filters and sorting. Both use `projects.json`. The developer site uses lifecycle decisions set in the console or infers states from GitHub activity. | keep |
| 5.3 Project detail pages | `dev/src/pages/tools/` renders the reviewed guides and GitHub release history. | keep |
| 5.4 Releases and changelogs | Two sources since 2 December 2026: `dev/` syncs GitHub releases weekly into `dev/src/data/github-projects.json` (assets, SHA-256, Atom feeds), and the console's hand-edited `releases` in `projects.json` feed the creator timeline, each required to link to the project's own GitHub release page | improve: make one authoritative. Suggested: the timeline reads the synced releases, and the console's release record keeps only human notes and visibility keyed by project and version |
| 5.5 Developer portal and API | Public read-only feeds and `/api/social-poller/*` | defer: "API keys or OAuth clients only if a real external integration use case exists" |

## 6. Control Center (the admin console)

| Section | What exists | Mark | Next step |
| --- | --- | --- | --- |
| 6.1 Dashboard | `admin/src/pages/admin/index.astro`: greeting, what is waiting, connections, live, version; Notifications page (`admin-notifications.js`) | keep | Quick actions for milestone and release are in the command palette (`admin/src/lib/navigation.js`) |
| 6.2 Page Studio | None. Pages are authored HTML in `astro/src/page-source/` and their copy is Sammy's (rule 3) | defer | A block editor would rewrite working pages; revisit when Sammy wants to edit page copy himself |
| 6.3 Content Manager | Content library with filters, editor, scheduling (`publishAt`), drafts, history and compare (`admin/src/pages/admin/content*`), feed import | keep | Timeline entries now have their own manager (Records) |
| 6.4 Media Library | `/admin/media` (upload, SHA-256 keys, WebP variants, alt text, usage, orphans, settings) on the `creator-media` R2 bucket, migration 0012 applied | keep | Built 2026-12-24; production bucket and tables confirmed 2026-12-25. No upload has been made in production yet |
| 6.5 Social Manager | Social feed page (`admin/src/pages/admin/social.astro`), Connections (scopes, grant state, forget), Keys | keep | Canonical account records now exist (Records → Accounts). Multi-platform publishing: defer (section 13) |
| 6.6 Project Manager | Records → Projects edits summaries, status and owner lifecycle decisions through the same GitHub commit workflow as Records → Releases. | improve (part done) | Adding or retiring a project still needs a reviewed guide, image and route changes. Repository and source evidence remain curated in Git. |
| 6.7 Timeline Manager | Records → Milestones | build (done) | |
| 6.8 Theme Studio | Dark, light and high-contrast themes derived at build time (`astro/tools/derive-theme-css.mjs`) | defer | Blueprint section 13 and Phase 5 |
| 6.9 Extension Manager | None | defer | "Arbitrary third-party code extensions" is on the defer list |
| 6.10 SEO and Discovery | SEO page with per-page SEO/GEO/AEO scores and IndexNow (`admin/src/pages/admin/seo.astro`), sitemap generation (`astro/tools/generate-sitemap.mjs`), robots.txt authority (rule 6), llms.txt, Redirects, indexing-surface snapshot test | keep | |
| 6.11 Analytics | Cloudflare Web Analytics (retro only), media kit snapshots with source and timestamp | keep | First-party events: build later, with consent (`astro/worker/src/consent.js`) |
| 6.12 Security and Operations | Sessions (list, revoke), Activity (audit log), Security watch, Deploys (builds, rollback, purge), Maintenance mode, Feature flags, Backup and export, Keys with step-up | keep | MFA: improve (sign-in is delegated to GitHub/Discord/Google, whose own MFA applies; a second factor in the console is not built). Roles beyond Owner: defer while there is one user (`admin/README.md`) |
| 6.13 Command palette | `admin/src/components/Palette.svelte`, entries in `navigation.js` | keep | Search across records: the admin-search session's FTS5 work |

## 7. Cross-site features

| Section | What exists | Mark |
| --- | --- | --- |
| 7.1 Relationship explorer | Milestones can name a project; nothing more | defer (blueprint Phase 5; "large-scale graph analytics" is on the defer list) |
| 7.2 Unified search | Console search is in progress in another session | improve (other session) |
| 7.3 Shared notifications | Live push alerts (`astro/worker/src/live-alerts.js`), RSS, console notifications | keep |
| 7.4 Public status and trust pages | `/trust/`, `/privacy/`, `/report/`, `/changelog/`, responsible-AI page | keep; account verification method now shown per account on `/accounts/` |

## 8. Data model

See the source-of-truth table above. Stable ids: accounts and milestones carry a slug id made when
they are added and kept on every edit; a release is identified by project and version. Dates are
stored as written (a day, month or year for milestones) and rendered in words; timestamps in D1
are UTC. "Owner" is Sammy for every record (one user).

## 13. Build first / defer until justified

Built in this pass: the identity and account directory, release records, and the timeline.
Deferred, as the blueprint itself asks: full social publishing across platforms, public user
accounts and forums, third-party code extensions (Extension Manager), real-time follower analytics
where APIs don't give it, AI auto-publishing without review, API keys and webhooks for outside
integrators, the relationship explorer beyond what milestones link, and Theme Studio. None of the
explicit non-goals (scraping, claiming unconfirmed accounts, inventing history, replacing working
infrastructure, one giant portal) is touched: no account is marked verified until Sammy records it.

## 14. Acceptance criteria

| # | Criterion | State |
| --- | --- | --- |
| 1 | Both sites maintained through the Control Center | Creator site: posts, changelog, records, redirects, settings. Project summaries and status on both sites come from records the console edits. Other guide fields and page copy are still edited in the repository. |
| 2 | Records have clear ownership and visibility | Identity, accounts, milestones (public or hidden) and releases: yes. Media: not yet. |
| 3 | Social links canonical, reviewed, labelled | `/accounts/` labels every account; review dates are recorded per account as Sammy verifies them. |
| 4 | Project pages show status and link to repositories | Yes (`dev/` tool pages, `/projects/`). |
| 5 | Draft, preview, approval, schedule, publish, rollback | Posts: draft, schedule, publish, history and compare; rollback is a deploy rollback. Records: every save is a commit. |
| 6 | Every metric has source, timestamp, unit, method | Media kit: yes. |
| 7 | Integrations expose scopes, sync state, errors, disconnect | Connections and Social feed pages: yes. |
| 8 | MFA, RBAC, audit, secret handling | RBAC, audit and sealed secrets: yes. MFA: delegated to the sign-in provider. |
| 9 | Sitemap, robots, canonical, structured data, feeds validate | Yes, by `test:built`, `tools/audit.py` and the indexing-surface snapshot. |
| 10 | Responsive, keyboard, screen-reader, reduced-motion | `test:a11y`, `test:browser`. |
| 11 | Backups restorable, rollback documented | Backup and export page; Deploys rollback. A local D1 export and restore preserved a synthetic setting, audit event and schema index. On 2026-12-25 production was rehearsed read-only: Time Travel restore points exist, `astro/tools/d1-backup.mjs` exports every table but the rebuildable FTS index (a plain export refuses virtual tables), and the copy restored with matching row counts (DEPLOY.md, "Recovering the database"). A full Time Travel restore of production has not been run. KV logins are recovered by signing in again. |
| 12 | Content and media exportable | Content is Markdown and JSON in git; settings and form data export from Backup. |

## Remaining release decisions

| Risk | Next check or decision |
| --- | --- |
| A project edit changes a shared file outside the developer site's build root. | Verify the Cloudflare Workers Builds watch paths include `astro/src/data/projects.json` for both public sites. Check both builds at the same revision before declaring an edit published. |
| An editor could need to review or roll back a project change independently from a site deployment. | Decide how draft and approval state should work for shared records. Keep reviewed slugs and source evidence stable. Use Git history for the current editor. |
| Provider sign-in, backup export and a deployment rollback cover different parts of recovery. | Decide whether to require a separate console factor. The production database rehearsal is done (2026-12-25); KV is recovered by signing in again, and the repository is its own history. |
| Release notes and availability are currently published from different sources. | Use GitHub for artifact availability and integrity metadata before combining the creator timeline and developer feeds. Give editorial notes an explicit approval state. |

## What Sammy needs to look at

- The words on `/accounts/` and `/timeline/` that are not from a record: the headings ("Official
  accounts", "Timeline", "Status"), the five status lines in `astro/worker/src/records.js`, the two
  "where next" lines in `astro/src/lib/page-flow.ts`, and their translations. Everything else on
  both pages is a record.
- The seed records: accounts and their groups and purposes are copied from `/connect/`; the bios
  and names from `/press/`; the three milestones from `/about/` under its own headings (one
  description drops "It is also" from the start of Sammy's sentence); the four releases from each
  project's reviewed release. No account is marked verified.
- Where-next changes: `/about/` now leads to Timeline instead of Community, and `/connect/` to
  Accounts instead of Guestbook.
