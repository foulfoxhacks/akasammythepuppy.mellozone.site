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
  which matters because Cloudflare secrets can't be read back. When a later phase needs a sealed
  value, the public Worker will answer for it over the same binding rather than share the key.
  (RPC through a `WorkerEntrypoint` was the first idea; the public Worker's tests load it in plain
  Node, where `cloudflare:workers` can't be imported.)
- **Strangler migration.** The public Worker forwards a path to this Worker once its page is ported
  (`CONSOLE_PATHS`), and keeps answering the rest from `worker/src/admin-*.js` until then. Sessions
  are checked by the same code either way, so signing in once works on both.
- **Deploy order.** The two Workers bind to each other, so this one is deployed first, then the
  public one that forwards to it.
- **Proven 2026-11-12:** a spike page here, rendered on request and reading D1 through
  `cloudflare:workers`, was served at `/admin/next` through the public Worker's service binding, with
  the public pages unchanged. Local runs of both Workers need `--local-protocol https`, because
  Wrangler ignores `--route` overrides when given two configs.

## Scheduled work without new cron triggers

One endpoint, `POST /api/admin/cron/tick`, runs whatever is due from a `jobs` table in D1: scheduled
publishing, link checks, nightly rebuild requests, retention purges. It needs a bearer token
(`CRON_TOKEN`), records each run (`polledAt`, per AGENTS.md rule 13), and is safe to call twice. An
external free scheduler (cron-job.org or similar, every minute) calls it. If a Cloudflare trigger is
ever freed, one `* * * * *` trigger can call the same code instead.

## Working on it

```bash
npm ci
npm run test:unit      # libraries against node:sqlite with the site's real schema
npm run build
npm run test:built     # the built Worker in Miniflare, requested as the site Worker forwards
npx wrangler deploy --dry-run
```

Run both Workers together locally from `../astro`, over https because Wrangler ignores `--route`
with two configs: `npx wrangler dev -c wrangler.jsonc -c ../admin/dist/server/wrangler.json --local --local-protocol https`.

## Phases

| # | Phase | Delivers |
|---|---|---|
| 1 | Foundation | This Worker live behind `/admin/*`; middleware chain (request id, nonce CSP, session, CSRF, rate limit, route permission map, audit hook); D1 `audit_log`, `admin_sessions`, `user_preferences`, `jobs`; shell with the spec's sidebar groups, top bar, ⌘K palette, themes and every empty/error/denied state; sign-in (GitHub, Discord, Google) ported; session list with remote sign-out; step-up re-auth for secrets; cron tick |
| 2 | Port the current panel | Dashboard widgets from Overview; Content, SEO, Settings, Backup, Guestbook, Reports, Alerts, Connections and Keys moved here; the old `admin-*.js` retired |
| 3 | Content | Draft / review / scheduled / published states, scheduled publish through the tick, version history and diffs, list filters, saved views and bulk actions, signed draft previews, database-backed collections in D1 for things edited often |
| 4 | Media | R2 bucket, direct uploads, type sniffing, metadata stripping, variants made in the browser (no Queues), required alt text, usage tracking, orphan report, quota |
| 5 | Site structure | Taxonomy, menu builder, redirect manager served by the Worker from D1, maintenance mode, feature flags, environment inspection |
| 6 | Forms and moderation | Form builder, one inbox for forms, guestbook and reports, spam scoring and blocklists, retention and purge |
| 7 | SEO | Per-entry SEO panel with previews, social images, JSON-LD checks, sitemap inspection, link checker on the tick, quality signals |
| 8 | Build, deploy, cache | Workers Builds trigger with a reason, history and logs, rollback through Workers versions, cache purge |
| 9 | Search, analytics, notifications | D1 FTS5 admin search, Cloudflare Web Analytics reports, notification centre, audit log view |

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

- An account on an external scheduler, calling the tick with the token the console shows.
- A Cloudflare API token, pasted on the Keys page, for builds, deploy history, cache purge and
  analytics (Phase 8 and 9).
