# Deploying this

This is the **complete source tree**, not a patch — the same shape as the
`akasammythepuppy.mellozone.site-main` zip you started from, with 93 files added or changed. There
is no `node_modules`, no `dist` and no `.astro`: those are generated, and `npm ci` plus `npm run
build` recreate them. `CHANGED-FILES.md` lists exactly what differs.

Nothing here needs new dependencies. `package.json` and `package-lock.json` are unchanged except
for added npm scripts.

## 1. Check it before you trust it

From `astro/`, in this order. This is the same sequence `.github/workflows/deploy-cloudflare.yml`
runs, and the order matters: three of these checks read `dist/`, so they have to run after the
build.

```powershell
cd astro
npm ci
npm run test:delivery      # 165 assertions, source only
npm run build
npm run test:worker        # 77 assertions, includes the new admin surface
npm run test:built         # 263 assertions, reads dist/
python tools/audit.py      # 35 canonical pages
npm run check:feeds
```

Then, against a running preview, in a second terminal:

```powershell
cd astro
npm run preview            # serves on http://localhost:8787
```

```powershell
cd astro
npm run test:browser -- http://127.0.0.1:8787
npm run test:a11y -- http://127.0.0.1:8787
npm run test:interactions -- http://127.0.0.1:8787
```

`test:interactions` is the one I could not run — it needs the public Google Calendar embed to
load, which the build environment could not reach. Everything else passed here with zero failures.

Two checks will tell you something is wrong, and they are right:

```powershell
npm run check:freshness
```

reports that the social and media-kit refresh last committed on 18 September and that TikTok,
Twitch and Kick follower counts are not being collected. That is the actual state of the
pipeline, not a problem with this build. It clears when the hourly workflow runs successfully
again.

## 2. Apply the D1 schema before deploying

The `creator-site` D1 database is versioned in `astro/migrations/`. The first migration is an idempotent baseline: it leaves existing tables and rows in place and creates any missing tables, including the Redirects table. Check what Cloudflare considers pending, then apply it explicitly to production before releasing code that uses the Redirects page:

```powershell
cd astro
npx wrangler d1 migrations list creator-site --remote
npx wrangler d1 migrations apply creator-site --remote
```

Wrangler asks for confirmation and Cloudflare captures a backup during migration. Do not run the remote command against a different database or from an unreviewed branch. Local preview now applies the same versioned migrations with `--local`.

## 3. Deploy it

Your Cloudflare Worker builds from the GitHub repository — the workflow in this tree only
validates and runs `wrangler deploy --dry-run`, it never deploys. So deployment is a push:

```powershell
git add -A
git commit -m "Engineering audit, social poller freshness, admin platform connections"
git push origin main
```

If you would rather deploy from your machine instead:

```powershell
cd astro
npm run deploy             # npm run build && wrangler deploy
```

`wrangler deploy --dry-run` was verified here: the Worker bundle is 53.26 KiB, bindings resolve to
`SOCIAL_POLLER`, `ASSETS`, `SITE_ORIGIN`, `META_PIXEL_ID` and `META_API_VERSION` — the same set as
before, with nothing new required.

After deploying, check the production response, `robots.txt`, the browser console and Lighthouse,
as `AGENTS.md` rule 9 asks.

## 3. What is inert until you set it up

**`/admin/`** answers `503` with a list of what is missing, and nothing about the content pipeline
changes, until you create the KV namespace and set five secrets. The README's "Platform
connections" section has the commands. Until then every poller uses the GitHub Actions secrets
exactly as it does today.

**The KV binding in `wrangler.jsonc` is commented out on purpose.** A placeholder namespace id
fails `wrangler deploy`, so uncomment it only once `wrangler kv namespace create ADMIN_GRANTS` has
printed a real one.

## 4. What still needs you, not the code

- **Why the hourly refresh stopped.** It last committed on 18 September, roughly 330 runs ago. I
  could not read the Actions log from here. The likeliest cause is the bot's `git push origin
  HEAD:main` being rejected — branch protection on `main` would produce exactly this signature —
  with the encrypted token state or the media-kit poll as the alternatives. The failing run names
  it in one line.
- **Three collectors that stopped.** TikTok needs re-consent with `user.info.stats`; Twitch needs
  `moderator:read:followers` on a user token; Kick may not expose a follower total at all. Each is
  recorded in `astro/tools/feed-freshness.json` with the date it started and what clears it.
- **Instagram and Kick OAuth endpoints** in `astro/worker/src/admin-connections.js` are marked
  `proven: false`. Meta's documentation needs a login and Kick's is behind a robots rule, so
  neither could be read from here. A wrong value fails on the consent screen with the platform's
  own error shown on the page, so confirming them is quick once those dashboards are open.
