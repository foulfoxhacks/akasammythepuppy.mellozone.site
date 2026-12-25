# Deploying

All four Workers in this repository deploy through **Cloudflare Workers Builds**: each Worker is
connected to this repository in the Cloudflare dashboard and builds and deploys on pushes to
`main` (the retro site only when `retro-static/` changes; the other Workers' watch paths are set in
the dashboard and not recorded here). Treat a push to `main` as a release, including the commits
the content workflows make. GitHub Actions only validates (`wrangler deploy --dry-run`); it never deploys.

The required checks before a push are in [`AGENTS.md`](AGENTS.md): rule 9 for `astro/`, rule 17
for `dev/`, rules 21 and 24 for `retro-static/`, rule 30 for `admin/`. The matching validation
workflows run the same sequences on push and pull request. Every release also updates the creator
site's `/changelog` and, when something failed on the way, `astro/REGRESSION-LOG.md` (rule 14).

| Folder | Worker | Workers Builds | Validation workflow |
| --- | --- | --- | --- |
| `astro/` | `akasammythepuppy-creator-astro` | Connected; its dashboard build settings are not recorded in this repository | `deploy-cloudflare.yml` |
| `admin/` | `akasammythepuppy-admin` | Deploys from `admin/` on push (see [`admin/README.md`](admin/README.md)) | `validate-admin.yml` |
| `dev/` | `foulfoxhacks-dev` | Root directory `dev/` (see [`dev/README.md`](dev/README.md)) | `validate-dev-site.yml` |
| `retro-static/` | `akasammythepuppy-retro-static` | Root directory `/retro-static`, build `npm run check`, deploy `npx wrangler deploy` | `validate-retro-static.yml` |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:069b1907ac2eb18c4928c00db837797739269400ea72542d9bf188f1f4299510 -->

Each project can also be deployed from a machine with `npm run deploy` (creator site, dev site,
retro site) or `npx wrangler deploy` (admin console), from its folder.

The creator and console builds both bundle `astro/src/data/taxonomy.json`. Include that file in **both** Workers Builds watch lists. Include `astro/worker/src/entries.js`, `records.js` and `integration-registry.js` from the same directory in the admin watch list as well. An editor's category addition appears in the publishing form after the console rebuilds; the creator Worker must also rebuild before it can accept the new category.

Status monitoring and alerts (migrations `0005_status_monitoring.sql` and
`0006_status_monitor_ownership.sql`, both additive): apply both with the D1 procedure below, then deploy the admin console, then push the creator site
(it forwards the new `/admin/status` and `/admin/webhooks` routes, serves `/status/` and adds the
`status.akasammythepuppy.me` custom domain, which redirects to `/status/`). Add
`astro/worker/src/status-monitor.js`, `notify-events.js`, `notify-schedules.js` and
`github-webhook.js` to the admin Workers Builds watch list. Until the migration is applied the
clock reports "Waiting for migration" and the console pages say what to do. To roll back, restore
the previous Worker versions; the tables can stay (nothing else reads them). Their contents are
monitors, history, incidents, channels and the delivery log; dropping them discards that record.

Media library (migration `0012_media.sql`, additive, and the R2 binding `MEDIA` on both Workers):
first create the bucket with `npx wrangler r2 bucket create creator-media` (a deploy that binds a
bucket that doesn't exist fails), apply the migration with the D1 procedure below, then deploy the
admin console by hand, then push the creator site (it forwards `/admin/media` and
`/admin/api/media/`, and serves `/media/<hash>`). Add `astro/worker/src/media.js` to the admin
Workers Builds watch list. Until both exist the Media pages say "Media storage is not set up yet"
and `/media/` answers 404. To roll back, restore the previous Worker versions; the tables and the
bucket can stay. Their contents are the uploaded images; deleting them breaks any page using them.

Apply migration `0002_connection_instances.sql` using the D1 procedure below before enabling the catalogue. To roll back the UI, restore the previous Worker versions and retain the additive table. It contains owner-defined labels; dropping it would discard those labels.

<!-- /coderabbit-ai-generated:v1 -->

## What Workers Builds does not do

Workers Builds deploys code only. These steps are manual and come **before** the push that needs
them.

**Database changes.**

- Creator site and admin console: the `creator-site` D1 database, versioned in `astro/migrations/`
  (the first is an idempotent baseline that keeps existing tables and rows). Add a numbered file
  there, then from `astro/` check and apply it to production before the push that needs it:
  `npx wrangler d1 migrations list creator-site --remote`, then
  `npx wrangler d1 migrations apply creator-site --remote` (Wrangler asks for confirmation and
  Cloudflare takes a backup). `npm run preview` applies the same migrations to the local database.
  `astro/tools/site-db.sql` is a reference snapshot of the schema, not the thing to run.
- Retro site: the `retro-den` D1 database. Add a numbered file to `retro-static/migrations/`, then
  from `retro-static/` run `npx wrangler d1 migrations apply retro-den --remote` (`AGENTS.md`
  rule 24).

**Recovering the database.** Rehearsed on 2026-12-25 against production, read-only.

- Point-in-time restore is D1 Time Travel (30 days on Workers Paid, 7 on Free), which needs nothing set up. Find a
  bookmark with `npx wrangler d1 time-travel info creator-site --timestamp=<ISO time>` and restore
  with `npx wrangler d1 time-travel restore creator-site --bookmark=<bookmark>`. A restore replaces
  the whole live database, so take a copy first (below). Restore points from the time of the
  rehearsal, a day earlier and six and a half days earlier were all available.
- A copy to keep: from `astro/`, `node tools/d1-backup.mjs`. Plain `wrangler d1 export` refuses this
  database ("cannot export databases with virtual tables") because `admin_search` is an FTS5 index.
  The script exports every other table. The index and `admin_search_state` are rebuilt by the
  `admin-search` job within 30 minutes. The file holds sessions, the audit log and form
  submissions: `.gitignore` keeps `creator-site-*.sql` out of Git, and it should be deleted when
  done.
- In the rehearsal, the copy (47 tables, about 66,500 rows, 18.7 MB) restored into an empty SQLite
  database and passed `PRAGMA integrity_check`. 44 tables matched the live row counts exactly; the
  three logs that grow every minute (`status_checks`, `github_deliveries`,
  `automation_event_outbox`) differed only by the rows written after the copy was taken.
- To load a copy into a new D1 database: `npx wrangler d1 create <name>`, then
  `npx wrangler d1 execute <name> --remote --file=<copy.sql>`, then
  `npx wrangler d1 execute <name> --remote --file=migrations/0003_admin_search.sql` to recreate
  the search index.
- KV has no point-in-time restore. `ADMIN_GRANTS` holds the sealed platform logins and the Keys
  page's saved keys, encrypted with `ADMIN_GRANT_KEY`; a copy is useless without that key, so
  recovery is to sign in again on Connections and re-enter the Keys page. `FEEDS`, `SNAPSHOTS` and
  `REPORTS` are caches or short-lived and refill on the next clock run. R2 (`creator-media`) keeps
  each image under its SHA-256, and the media library's rows are in the database copy.

**Admin console first, when the two Workers' contract changes.** The creator Worker and the console
bind to each other (`ADMIN` one way, `SITE` the other), and Workers Builds deploys both in no fixed
order. When those bindings or the forwarded paths (`CONSOLE_PATHS` in
`astro/worker/src/admin-console.js`) change, deploy the console by hand first, from `admin/`:

```powershell
cd admin
npm ci
npm run build
npx wrangler deploy
```

then push. The creator Worker then forwards only to pages that already exist (`AGENTS.md` rule 29;
[`admin/README.md`](admin/README.md), "Deploy order").

**Secrets and dashboard settings.** Worker secrets are set with `wrangler secret put` (or the
Cloudflare dashboard) and are never committed. The names the creator Worker uses are listed in
[`README.md`](README.md), "Platform connections".

**Zone configuration outside the Workers.** `www.akasammythepuppy.me` and plain-HTTP requests to
`akasammythepuppy.me` (including static assets and `robots.txt`, which bypass the Worker) are sent to
`https://akasammythepuppy.me` with a 308, path and query kept, by a Cloudflare Single Redirect rule
(`ref` `sammy_www_to_canonical`, phase `http_request_dynamic_redirect`) and a proxied `www` CNAME,
both added on 2026-09-05. `wrangler deploy` neither provisions nor replaces them. When changing them,
edit that rule in the existing ruleset rather than replacing the ruleset, and do not add `www` as a
Worker custom domain. The rule's full definition is in the git history of the removed
`astro/SITELINER-REVIEW.md`.

## After a deployment

For the creator site, `AGENTS.md` rules 9 and 14 ask for checks against production: the Cloudflare
response, `robots.txt`, the browser console and the Lighthouse categories, plus fresh GET/HEAD and
conditional 304 responses. From `astro/`:

```powershell
npm run check:live                                          # pages, headers, redirects, discovery files
npm run test:revalidation -- https://akasammythepuppy.me production
npm run test:lighthouse -- https://akasammythepuppy.me production
```

The weekly `site-health-report.yml` workflow repeats the Lighthouse run and the content freshness
check.
