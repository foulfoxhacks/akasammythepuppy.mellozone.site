# Astro creator property change discipline

For every repository change, including follow-up work:

1. Work directly on `main` unless the user explicitly requests another branch.
2. The active implementation is `astro/`. The preserved release under `old/static-html-css-js/` is historical source and must not be used as the deployment root.
3. Preserve Sammy's supplied language, page intent, creator identity, and first-party evidence. Do not invent or rewrite public copy, credentials, metrics, experience, testimonials, outcomes, or expertise unless the user supplies or explicitly approves it.
4. Preserve the canonical public routes `/`, `/about/`, `/work/`, `/community/`, `/schedule/`, `/live/`, `/connect/`, `/blog/`, and `/changelog/`. Blog and changelog entry routes must come from substantive authored content, not search-footprint inflation.
5. Keep the canonical origin `https://akasammythepuppy.me`. Mello Zone community membership, joining, standards, safety, events, and editorial authority belong on `https://mellozone.site`.
6. `astro/public/robots.txt` is the crawler-policy authority. It must be copied to `dist/robots.txt` and served unchanged by the live Cloudflare Worker.
7. Every canonical route must retain one H1, complete index/follow directives, a self-canonical, structured publisher/creator identity, valid internal links, and sitemap coverage.
8. Keep primary content in rendered HTML. Do not make project names, descriptions, technologies, evidence, statuses, article copy, or navigation depend on client-only rendering.
9. Before deployment, run `npm run test:delivery` (checks that do not read built output), then `npm run build`, then `npm run test:worker`, `npm run test:built`, the Python release audit in `astro/tools/audit.py`, and — against a running `npm run preview` — `npm run test:browser` and `npm run test:a11y`, from `astro/`. The Cloudflare validation workflow runs all of these in that order; a check that inspects `dist/` must be in `test:built`, not `test:delivery`, or it runs before anything has been built. Verify the production Cloudflare response, `robots.txt`, console, and Lighthouse categories after deployment.
10. Keep secrets, local environment files, generated dependencies, Worker state, browser traces, and recovery caches out of Git.
11. Edit stylesheets at their source. `astro/public/assets/css/*.min.css` is generated from `astro/src/styles/*.css` by `npm run minify:assets`; never edit a minified bundle by hand. Define the site header and footer once, in `astro/src/lib/site-chrome.ts`, not per page.
12. `npm run preview` must keep its local route overrides. Without them `wrangler dev` never invokes the Worker, and `test:browser`, `test:a11y`, `test:interactions`, `test:lighthouse` and `test:revalidation` all silently run against a self-redirect instead of the site.
13. A poller must leave evidence that it ran. Every scheduled content refresh records `polledAt` in the file it publishes, carries a budget or a written exemption in `astro/tools/feed-freshness.json`, and is checked by `npm run check:freshness` in its own workflow and in the weekly health report. A page may not describe cached data as refreshed unless the data says when it was refreshed.
14. Every site edit or release must update `/changelog` with the actual changes and verification. Keep the regression log current, including failed checks and their fixes; do not claim success before testing. Test fresh GET/HEAD and conditional 304 responses so HTTP robots policy cannot conflict with cached HTML metadata.

## Developer site: `dev/` (foulfoxhacks.dev)

`dev/` is Sammy's developer site, a separate Astro project and Worker (`foulfoxhacks-dev`, deployed by Workers Builds from `dev/` on every push to `main`). Rules 1, 3, 7, 8, 10 and 14 apply to it as written, with its own `dev/src/content/changelog/`. In addition:

15. Keep the canonical origin `https://foulfoxhacks.dev`. `dev.akasammythepuppy.me` and `www.foulfoxhacks.dev` only ever answer a 301 to it, from the Worker.
16. Copy nothing the creator site owns. Projects, profile links, the shared Person identity, changelog notes, shared images, fonts and the crawler policy are read from `astro/` at build time through `dev/src/lib/shared.ts`, `dev/tools/copy-shared-assets.mjs` and `dev/src/pages/robots.txt.ts`. Text quoted from creator pages lives in `dev/src/lib/profile.ts`, `dev/src/lib/about.ts` and `dev/src/lib/legal.ts` (the passages of the creator site's terms that `/terms/` shares), marked with its source; change the creator page first. `dev/src/pages/privacy/` describes how the site is built; when an outside connection, a stored setting or the logging changes, change the policy with it.
17. Before deployment, from `dev/`: `npm run test:worker`, `npm run build`, `npm run test:built`. The `Validate foulfoxhacks.dev` workflow runs these, and also runs when the shared inputs in `astro/` change.
18. `dev/src/data/github-repos.json`, `github-projects.json` and `feed-items.json` (the reading list on `/blog/`, from the public feeds in `feed-sources.json`) are refreshed weekly by their own workflow, record `polledAt`, and are held to a 10-day budget by `npm run check:freshness` in `dev/`. The build never fetches a feed. Keep only titles, addresses, dates and each entry's banner image from a feed, never article text. Banners (approved by Sammy on 2026-12-22) are copied into `dev/public/reading/` by the sync, never hotlinked, and each entry's page under `/blog/<slug>/` stays `noindex` and out of the sitemap.
19. `dev/` is the home of the developer tool pages (`/tools/<slug>/`) and web case studies (`/case-studies/`). Do not build keyword landing pages for the same software on `astro/`. Project records stay in `astro/src/data/projects.json` until `astro/` no longer needs them.

## Retro site: `retro-static/` (retro.akasammythepuppy.me)

`retro-static/` is The Foxxo Den, a separate static site served by its own Worker (`akasammythepuppy-retro-static`): static assets, plus a small script that answers only `/api/*`. Workers Builds deploys it on every push to `main` that changes `retro-static/`, so a commit there goes live. Rules 1, 3 and 10 apply to it as written. In addition:

20. Keep it plain HTML, CSS and JavaScript with no build step: `retro-static/site/` is served as it sits in the repository. Everything in `site/img` is generated by `retro-static/tools/`.
21. Keep it self-contained. No inline scripts and no third-party scripts or fonts; `site/_headers` blocks them. The only outside connections are the two live side boxes in `site/js/live.js` (Lanyard, the Spotify poller at `foulfoxhacks.dev`, and their image CDNs) and two exceptions Sammy approved on 2026-11-10, which `tools/check-site.mjs` holds to exactly this scope:
    - the Cloudflare Web Analytics beacon (`https://static.cloudflareinsights.com/beacon.min.js`, cookieless page counts) on every page;
    - one Google AdSense slot, with Google's consent message, on `/arcade` only, under its own policy block in `site/_headers` that adds only Google's ad, consent and ad-quality domains.

    No other outside script, and no ads on any other page or in the Y2K9 web beta, without Sammy's approval. Run `npm run check` from `retro-static/` before deploying. The `Validate The Foxxo Den` workflow runs it with `wrangler deploy --dry-run`.
22. Keep the origin `https://retro.akasammythepuppy.me` and `workers_dev` off, so the site has no second public copy.
23. Every page must work on its own URL with one H1, its own metadata and a self-canonical, and appear in `site/sitemap.xml`; `/home` canonicals to `/`, and `/secret` and the 404 stay `noindex`. Never send a page into the shell with a JavaScript redirect: search engines would drop it from their index.
24. The `/api/*` script backs the shared hit counter and the Foxxo Fetch boards with the D1 database `retro-den`. It stores no IP addresses and stays same-origin, with no CORS. Schema changes go in `retro-static/migrations/` and must be applied with `npx wrangler d1 migrations apply retro-den --remote` before the push that needs them, because Workers Builds does not run migrations. Run `npm run test:worker` from `retro-static/` before deploying.

## Admin console: `admin/` (akasammythepuppy.me/admin/)

`admin/` is the admin console, a separate Astro project rendered on request, in its own Worker (`akasammythepuppy-admin`). See `admin/README.md` for the architecture and phases. Rules 1, 3, 10 and 14 apply to it as written; its changes go in the creator site's `/changelog` and regression log, because the console is part of that site. In addition:

25. The console has no public address. Keep `workers_dev` and `preview_urls` off and never give it a route: it is reached only through the creator site's `ADMIN` service binding.
26. The creator site's Worker (`astro/worker/src/admin-console.js`) verifies the session and checks its row in D1 before forwarding a console path, and drops every `x-admin-*` header the browser sent. The console trusts `x-admin-identity` only because of that; never let anything else set it.
27. Every console route is listed in `admin/src/lib/permissions.js`, with the permission each method needs. An unlisted route or method is refused. Every successful write is audited by the middleware; a page that writes describes its change in `Astro.locals.audit`, never with a secret in it.
28. Console scripts and styles come only from Astro, so `security.csp` can hash them: no inline `style` or `script` attributes, no third-party scripts.
29. Database changes go in numbered files under `astro/migrations/`; update `astro/tools/site-db.sql` as the matching reference snapshot. Apply the numbered migrations to the remote `creator-site` database before the push that needs them, following DEPLOY.md. When the bindings between the two Workers or the forwarded paths (`CONSOLE_PATHS`) change, deploy the console by hand first, then push.
30. Before deployment, from `admin/`: `npm run test:unit`, `npm run build`, `npm run test:built`, `npx wrangler deploy --dry-run`. The `Validate admin console` workflow runs these.
31. Data behind the creator site's secrets reaches the console only through the creator Worker's backend at `admin-backend.internal` (`backendRequest`), over the console's `SITE` binding, with the browser's session cookie checked there like any admin page. Never copy a creator secret to the console, and never give that hostname a route.
32. Every signed-in admin page is the console's. The creator Worker draws only the security check, the sign-in pages and their errors (`admin-ui.js`); do not add signed-in pages there.

## Social poller and Stratus Social

`social-poller/src/index.ts` is imported into the creator Worker. The old Social Poller Worker is retained only as a temporary rollback target with Cron Triggers removed; delete it after production smoke tests. The Stratus Social Worker (`social-poller/wrangler.stratus.jsonc`, `stratussocial.mellozone.site`) calls the creator Worker through its `COLLECTOR` service binding. Existing Social Poller KV/D1 storage is retained during the runtime cutover. The creator Worker's SiteClock owns profile refresh and TikTok handoff cleanup. The source moved here from `foulfoxhacks/social-poller` on 2026-11-26 at commit `309a3bc`; that repository is the history before then. Rules 1, 3, 10 and 14 apply, and `social-poller/AGENTS.md` applies inside the folder. In addition:

33. Before deployment, from `social-poller/`: `npm test`, `npm run check`, `npm run build`, `npm run build:stratus`. The `Validate social-poller` workflow runs these.
34. D1 schema changes go in its `migrations/`, `oauth/migrations/` or `connections/migrations/` and are applied with `wrangler d1 migrations apply` before the push that needs them, because Workers Builds does not run migrations.
35. The creator site no longer reads it. Since 2026-12-02 the site Worker collects the media kit and content samples itself (`astro/worker/src/social-metrics.js`, the `social-metrics` job on the site clock) and reads the Twitch and X public counters when a page needs them (`public-counters.js`). Do not bring the binding back, and never give the poller a creator secret. Both Workers, their custom domain, KV and D1 stay until Sammy approves deleting each one.
