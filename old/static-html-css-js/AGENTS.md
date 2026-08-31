# Creator property change discipline

For every repository change, including follow-up work:

1. Work directly on `main`. Do not create feature, repair, generated, staging, or automation branches for this repository unless the user explicitly changes this rule.
2. Keep `https://akasammythepuppy.mellozone.site` focused on Sammy / AKASammyThePuppy as a creator, developer, streamer, VRChat participant, and portfolio entity. Mello Zone community membership, joining, standards, safety, events, and editorial authority belong on `https://mellozone.site`.
3. Preserve the seven canonical public routes: `/`, `/about/`, `/work/`, `/community/`, `/schedule/`, `/live/`, and `/connect/`. Do not add an indexable route merely to increase indexed-page count.
4. Cloudflare Managed Robots is the delivered crawler-policy authority. Repository checks must validate the live edge response instead of requiring byte equality with a local fallback `robots.txt`.
5. Googlebot and Bingbot must remain root-crawlable. Every canonical route must return one H1, an index/follow contract, a self-canonical, and remain in the canonical sitemap unless the user deliberately changes its search state.
6. IndexNow submission is a discovery signal, not proof of Bing indexing. Preserve ownership-file validation and the full seven-URL baseline recovery path.
7. Search-engine submission, crawling, or successful CI does not prove indexing, rankings, canonical selection, separate site clustering, or citation.
8. Before completing a search/deployment change, run `python tools/audit.py`, `python tools/audit-search-discovery.py`, `node tools/test-worker.mjs`, and the live `Search discovery watch` where the deployed surface is affected.
9. Keep temporary migration or transformation helpers out of the final repository state unless they have ongoing operational value.
