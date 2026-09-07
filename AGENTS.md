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
9. Before deployment, run `npm run build`, the Python release audit in `astro/tools/audit.py`, and `npm run test:worker` from `astro/`. Verify the production Cloudflare response, `robots.txt`, console, and Lighthouse categories after deployment.
10. Keep secrets, local environment files, generated dependencies, Worker state, browser traces, and recovery caches out of Git.
11. Every site edit or release must update `/changelog` with the actual changes and verification. Keep the regression log current, including failed checks and their fixes; do not claim success before testing. Test fresh GET/HEAD and conditional 304 responses so HTTP robots policy cannot conflict with cached HTML metadata.
