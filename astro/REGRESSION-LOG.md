# Screaming Frog follow-up regression log

## Identity, live wording, ws and home links — 2027-01-01

- **Identity:** two checks (`audit.py`, `test-site-chrome.mjs`) required personal details that should not be public. Both now expect the creator persona, and `test-public-identity.mjs` holds an allowlist of aliases, mailboxes and contact-page content. Its first run failed on `connect.html`: an icon outline read as a phone number. Path data is now skipped; planted made-up details still fail it.
- **Live wording:** TikTok returned no status, so the combined snapshot omitted it and `/live/` said nothing was live. The copy is now true whether or not TikTok answers; `update-live-status.mjs` writes the same text.
- **ws:** validation stopped at `npm audit` on six high advisories. Overrides raised to 8.23.4 and, under `lighthouse`, 7.5.16; `admin/` to 8.23.4. Both audits report 0.
- **Archive thumbnails:** `test-indexing-surface.mjs` ended an image tag at a ">" inside its alt text. It now reads quoted values whole.
- **Home button:** a later `.scene-button` rule removed the new button's fill on dark pages, and the derived light theme ran it from pale to dark. Fixed with a more specific selector and explicit light colours; seen in all three themes.
- **Local results:** test:delivery 358, test:worker 584, test:built 4,634, test:feeds 7, `audit.py`, every test:browser and test:a11y suite, dev 19 and 593, admin unit 69, built 116 and dry run: all passed. Not run: Lighthouse, Linux CI.
- **Known, not from this change:** `test:interactions` fails on gallery focus after ArrowRight and on expecting the Meta script before consent. Both also fail against the previous live version; its `/work/` checks pass.

## Agentic resource discovery — 2026-12-27

- Added a well-known ARD 1.0 catalog pointing to a genuine public, read-only creator-reference Agent Skill; domain identifier, four representative queries, one artifact URL and its matching local file, media-type/robots/cache header structure and Node test syntax checked locally. No MCP/A2A endpoint, private capability or permission to train is implied.
- Preserve robots.txt, canonical indexing surface and existing CSP. Built regression verifies the served artifact files, header declarations and sitemap exclusion. Full CI and public deployment verification are pending; no Lighthouse conformance score is claimed.

## Live-badge browser regression follow-up — 2026-12-27

- PR #51 creator run 52183062838 passed build, Worker and built-output regressions (4,465 built tests), 50 route browser checks and consent/Web Vitals checks, but stopped at `test-live-badge.mjs` because its old assertion required the removed `live-ring` outline animation. Later browser/a11y and Wrangler checks did not run.
- Keep the static green outline and composited red dot introduced for performance. Test the outline color/style/width and absence of its animation, ensure the dot uses only opacity and transform under normal motion, and ensure reduced motion cannot repeat. Existing layout, contrast, freshness, language and state tests remain. Local isolated Chrome with the generated stylesheet passed both motion modes; Node syntax check passed. Full CI rerun is required before deployment.

## Core Web Vitals, AVIF and layout work — 2026-12-27

- A fresh mobile cold trace on the deployed prior phase (390x844, DPR2, Slow 4G, 4x CPU) measured LCP 3,605 ms, TTFB 2,062 ms, CLS 0, estimated image waste 34.3 kB, and zero estimated render-blocking savings. These lab measurements vary with response time and are not field data. Preserve essential CSS and CSP.
- Compared local source images at AVIF quality 52 and WebP quality 78; for example 600px portrait 39,980 vs 57,062 bytes and 1800px landscape 63,488 vs 90,944, similar or better sample PSNR. Build generates local variants from tracked originals, retains WebP fallback, and uses a single AVIF preload per hero media range. Isolated Chrome chose the 450px/600px portrait and 1800px desktop AVIF at 320/DPR1, 390/DPR2 and 1440/DPR1 with exactly one hero request each.
- Pinned web-vitals 6.2.3 (7,974-byte generated ESM plus license). Analytics consent and browser privacy signals gate import and reporting; previously untracked public articles get GA performance measurement only, not other optional trackers. The shared 404/restricted shell is excluded. Synthetic Chrome tests passed denied, GPC, DNT, marketing-only, analytics-only, all-consent metrics-only and standard modes without external requests. An actual bundled-library fixture emitted LCP to an intercepted Google tag with query parameters excluded.
- Ticker layout uses ResizeObserver border-box dimensions, avoids synchronous geometry reads after DOM writes, and caches Intl formatters. Replaced repeated live indicator paint animations, removed skip-link top transition and homepage padding animation. Existing reduced-motion support and accessibility remain. Expanded browser regression widths to 1024px. Read-only production checks of six pages across 320/390/768/1024/1440px found no document horizontal overflow; /work/ off-screen content was inside the scrollable carousel.
- Local generated asset, dependency-inventory and syntax checks passed. Full validation, deployment and public post-deployment measurements remain pending; no field CWV improvement is claimed.

## Independent admin build — 2026-12-27

- Cloudflare admin build 59174511 failed at Astro/Vite compilation after dependency install: the crawler console imported `crawlers.js`, whose dynamic audit import of `worker.js` pulled in `content-security-policy.js` and the creator-only generated `.astro/csp-scripts.json`. The creator Worker and public WebP assets deployed successfully. The earlier tree-shaking assumption was not valid on a clean admin build.
- Moved the shared report D1 access and policy constants into an import-free `crawler-report.js` module; the admin imports only that module. Creator runtime re-exports the same symbols and retains its real handler for audits. No change to CSP, routes, bindings, D1 schema, crawler behavior, or authorization. Admin CI now asserts the creator-generated CSP manifest is absent before its build and runs for changes to either crawler module. Added a source-boundary unit regression alongside existing built report and CSRF/audit tests. The first isolated test fixture lacked the existing locales dependency; after copying that exact source, all 3 SEO/report unit checks and the creator compatibility-import/syntax check passed. Full clean CI/deployment verification pending.

## Mobile performance and cookie keyboard navigation — 2026-12-27

- Live Chrome cold-load mobile trace: 2.725 s LCP (hero image), CLS 0, 43 ms header forced reflow. Desktop trace: 0.965 s LCP; no forced reflow. Existing per-page stylesheet showed no estimated render-blocking savings in either trace, so it stays blocking to prevent unstyled content and preserve the display preferences.
- Local WebP quality-78 variants generated from the exact tracked originals, preserving image aspect ratios. Portrait hero 73,258 → 57,310 bytes; new 1800px landscape hero 89,096 bytes vs 127,296-byte 1920px source; About 420/600/756px variants 37,488/55,984/84,292 bytes vs prior 91,590. Kept original files and matching mobile/desktop preloads. Local processing only, no paid image transformations.
- Collapsed header skips desktop geometry reads and clears desktop state when resized. Cookie bar has non-modal semantics and its vendor Tab trap is bypassed only within the non-modal banner, leaving preferences modal behavior unchanged.
- Added built-output asset budgets and browser tests for both breakpoint transitions, both Tab directions and preferences semantics. An isolated Chromium fixture using the actual consent source and vendored library passed both Tab directions, modal preferences, and reject-all after an initial incomplete fixture timed out. Full CI and live post-deploy verification pending; no improvement to field Core Web Vitals claimed.

## Crawler freshness and video archive — 2026-12-27

- Public live samples returned 200 but lacked ETag and Last-Modified. Added content-derived ETag fallback and build-time static Last-Modified (dynamic feed/settings representations retain revision-specific ETags only). Revalidation checks cover fresh GET/HEAD, 304 and precedence.
- Consolidated two high-confidence expanded caption matches with permanent redirects, and preserve uncertainty rather than merging videos on topics alone. Thumbnail alt labels use the creator caption; curated video eligibility remains unchanged. Tests enforce all eligible watch pages in the video sitemap, and report the uncurated archive/missing thumbnails separately.
- IndexNow now persists a complete prior sitemap inventory, queues removal events, and retains them through rate limits or incomplete reads. Deployment script compares preceding sitemap when available, batches up to 100 and accepts removed URLs. Dry-run and queue regressions added. Existing robots training restriction and search allowance retained, nonstandard use token removed. /en/ redirects to root.
- First CI run correctly failed on the old exact Content-Signal assertion in the creator workflow and developer built-site tests. Updated both to require exactly the new policy rather than allowing the old token; full CI rerun required. No live deployment or search index claims made.

## Search inventory and selected video watch pages — 2026-12-27

- The read-only audit found the empty public posts archive indexable, and a disproportionate number of short maintenance and social-video URLs in the sitemap. Preserve every existing route, and curate standalone archive eligibility in `src/data/search-inventory.json`. The Worker, HTML templates and sitemap generator share the policy. Add regressions for GET, HEAD, conditional 304, sitemap exclusion and initial selected video player markup.
- Selected public watch pages use a lazy privacy-enhanced YouTube frame without autoplay and provide context grounded in the original creator captions. Other third-party video embeds remain click-to-load. The privacy notice explicitly discloses the exception.
- Validation pending CI. No search engine indexing outcome claimed.

## Birthday wall and restricted section layout — 2026-12-27

- Reported from a phone: the birthday wall on the home page showed as plain, cramped text and controls, and the restricted section had the same problem.
- Cause 1: the wall's styles (`.age-gate*`) live in `site-v18.css`, but the home page loads `site-home-v19.css` and the shared `site-chrome.min.css` instead, so its stylesheet bundle (all 8 languages) had none of them. Every other bundle had them; checked by grepping each built page's bundle for `.age-gate{`. Fixed at the source: `tools/derive-chrome-css.mjs` now carries the `.age-gate*` rules into `site-chrome.min.css` and pins the tokens they read (`--pink`, `--muted`, `--bg-deep`, `--line`, `--text`) on `.age-gate`, because the home page defines some of the same names differently. Test: `test-generated-assets.mjs` checks the wall's selectors and pinned tokens.
- Cause 2: the restricted pages were bare documents built in the Worker, with no site header, footer, page wrapper or `site-flow.min.css`, so `.flow-shell` and the page margins never applied. They are now drawn inside the built 404 page, read from ASSETS at `/404/` (`fillShell`). Its `<main>` is replaced, and its title, canonical, description, social cards, structured data and robots tags are swapped for the section's title, `noindex, nofollow`, the adult rating, `site-flow.min.css` and `flow-records.min.css`. Replacements use functions so `$` in feed text stays literal. If the shell can't be read, the bare page is used. The buttons now use the site's `button primary` and `button`. Test: `test-restricted.mjs` fills the real `dist/404.html` and checks the header, footer, title, a single robots tag, that the 404 metadata is gone and that `$&` is preserved, plus the ASSETS and no-ASSETS paths through `restrictedRequest`.
- Found live after the first push: the home page's wall was pink (the `:root` tokens) while every inner page's was orange (the `.inner-page` overrides in `site-v18.css`). The deriver now adds a `.age-gate` rule with the `.inner-page` values after the shared pins, and `test-generated-assets.mjs` checks for `--pink: #e75f12` there.
- Checked at 375×812 in the built site: the wall is styled on `/`, and both restricted views (sign-in page and feed, rendered locally from `dist/404.html`) have the header, margins, buttons and footer.

## Crawler report — 2026-12-27

- New `worker/src/crawlers.js` and migration `0015_crawler_report.sql` (applied to the remote `creator-site` before this push; it creates `crawler_visits`, `crawler_pages` and `crawler_state` and changes nothing existing). It is mirrored in `tools/site-db.sql`.
- Visits: `worker.js` now keeps its handler as `siteHandler`, and the default export calls it, then `observeCrawler`. That hands crawler visits to `ctx.waitUntil(recordVisit)`, so answers aren't delayed. The rollup is per day, crawler, path, status and verification, with no IP address or user agent stored. Verification uses the published lists (Google common, special and user-triggered; Bing; Apple; OpenAI GPTBot, search and ChatGPT-User; Perplexity; DuckDuckGo), all checked live. Google's lists moved to `/static/crawling/ipranges/` and Perplexity's to perplexity.ai, and the new addresses are used. The `crawler-ranges` job runs daily, and a failing list keeps its last copy.
- Audit: the `crawler-audit` job runs 2 sitemap pages (plus `/restricted/`) every 10 minutes through `siteHandler.fetch` as 11 crawlers and a browser, with `SITE_CLOCK` removed so the clock is never asked to start itself from inside its own alarm. It reads robots.txt per RFC 9309 and flags status, noindex on sitemap pages, canonical, title, description, h1, thin text, lang, image alt, previews for social bots, slow or heavy pages, and any crawler served differently from the browser. Blocks on training crawlers are recorded as intended. Visits older than 90 days are dropped after each pass.
- Console: `/admin/seo/crawlers` reads D1 directly through `openCrawlers`, like the link checker. It shows visits with impostors, errors crawlers hit, most-crawled pages, per-crawler audit results and issues grouped by type, and a CSRF-checked, audited "Check every page again" button. The console bundle tree-shakes the audit job, so the site Worker isn't pulled in.
- Live after deploy: `crawler-ranges` read every list (google 2189, bing 29, apple 24, openai 421, perplexity 31, duckduckgo 486 prefixes). `crawler-audit` checked `/` and `/about/` as 11 crawlers and a browser: all 200, the same title, canonical and words, and GPTBot and ClaudeBot marked as intended robots blocks. Yandex and Baidu visits were counted (unverifiable, so "unknown"). Found there: many timings were 0 ms, because a Worker's clock only advances on I/O, so the console labels the time column approximate.
- Found by the new tests: the word-count expectation in the test was wrong (the heading and link text count, so 202, not 201).
- Checks: `test-crawlers.mjs` 9/9 (ledger `crawler-report-private-and-faithful`). Site build ok, audit passed (279 pages), `test:built` 4406/4406, `test:worker` 573/574 and `test:delivery` 345/346, each with its Windows-only failure. Console: `test:unit` 68/68, build ok, `test:built` 116/116, `wrangler deploy --dry-run` ok.

## Restricted section: after-dark Bluesky feed and 18+ profile links — 2026-12-26

- New Feeder source type `bluesky` (`feeder.js` `blueskyItems`): `app.bsky.feed.getAuthorFeed` on public.api.bsky.app, with no login and `posts_no_replies`. Reposts are left out unless `reposts` is set. Any of the labels `porn`, `sexual`, `nudity` or `graphic-media` on the post, record or author makes the item NSFW whatever the source says, and `nsfw: always` marks every post NSFW. Preset "After dark Bluesky (@pupsammyafterdark)". The console source form gains Bluesky handle and reposts fields. Checked live: the account's posts come back logged out, each labelled `porn`.
- `restricted.js`: config `links` (up to 12, https only), shown on the section page only, never on the sign-in page. They default to the after-dark Bluesky, Pornhub and Murrtube profiles Sammy gave. The console page edits them and sends them back on every save. Found while writing it: the save didn't include links, so each save would have reset them to the defaults. The console test now holds it.
- Live setup (FEEDS `feeder:config`, checked with `checkFeederConfig` before writing): source `src-afterdark` (nsfw always), destination `dst-restricted` (every 5 minutes, 10 per run, 200 a day), route `rt-afterdark`, run resumed with `maxAgeHours` 720 and `dedupeDays` 60. The first run, at 21:56 UTC, posted 10 of 10. Found from it: `addToFeed` unshifted each item of a newest-first batch, so the oldest landed on top. It now sorts by `published`, newest first, and `test-restricted.mjs` 8/8 covers it.
- Twikit, twscrape and Scweet were declined: they sign in to X with account cookies through X's internal API.
- Checks: `test-restricted.mjs` 7/7, `test-feeder.mjs` 11/11. Site build ok, audit passed (278 pages), `test:built` 4394/4394, `test:worker` 563/564 and `test:delivery` 342/343, each with its Windows-only failure. Console: `test:unit` 68/68, build ok, `test:built` 115/115, `wrangler deploy --dry-run` ok.

## Autopost: Discord, Telegram and Reddit on every post — 2026-12-26

- Sammy reported that the 09:00 post reached Bluesky only. The cause: no post in `2026-12-21.json` or `2026-12-28.json` listed `discord`, `telegram` or `reddit`, though `DISCORD_AUTOPOST_WEBHOOK`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHANNEL` are saved (console keys) and `REDDIT_PUSH_SECRET` is set. Every post in those weeks and the draft `2027-01-04.json` now lists all three, with variants: Discord and Reddit no tags, Telegram up to two. The already-sent 09:00 post goes to the new platforms in the next run, within its 3-hour late limit.
- `autopost:options` (FEEDS): `maxPerRun` 2 → 6, because the limit counts post-and-platform pairs and a post now goes to up to 6 platforms. `defaultPlatforms` now holds all six. Read back after writing.
- Reddit: `reddit:outbox` still holds the console test post and `reddit:last-poll` is empty, so the Devvit app hasn't polled yet. Posts queue until `npx devvit upload` and an install.
- Then Sammy set the schedule to Bluesky, Telegram, Discord and Reddit only: `x` and `tiktok` (and their variants) are off every post in all three weeks, and `defaultPlatforms` holds the four (read back). TikTok cards drop to the test card. The cards drawn earlier today stay in `public/autopost/`, unused.
- Checks: `check:autopost` 3 weeks and 80 posts, `test-autopost.mjs` 18/18.

## Autopost: five times a day from 2026-12-26, per-platform versions — 2026-12-26

- Found: no week covered 2026-12-26 and 2026-12-27 (weeks start on Monday, and the first file was `2026-12-28.json`), and 2027-01-02 and 2027-01-03 had 4 posts each. Sammy set the times 09:00, 12:00, 15:00, 18:00 and 21:00.
- New `src/data/autopost/2026-12-21.json`: 10 posts for Saturday and Sunday. `2026-12-28.json`: every post moved onto the five times, plus one new post on each weekend day. Three texts that named the old times were reworded ("3 hours until", and the 23:59 New Year post now reads "3 hours left of 2026" at 21:00).
- New `variants` on a post (`autopost-rules.js` `forPlatform`): per platform, its own `text` and/or `tags`. `runAutopost` sends `forPlatform(post, platform)`, and `autopost-cards.mjs` draws TikTok cards from the TikTok version, so card names match what the sender asks for. `checkWeek` refuses a variant for a platform the post doesn't go to, hashtags inside text, bad tags, and a version over its platform's length limit. Bluesky tags carry #FurrySky, X keeps one or two tags, and TikTok gets #furrytiktok.
- Found by the checker: two Bluesky-only posts were first given X versions; they were removed.
- Checks: `test-autopost.mjs` 18/18 (new variants test), `check:autopost` 3 weeks and 80 posts, 2 new TikTok cards drawn. Build ok, audit passed (277 pages), `test:built` 4382/4382, `test:worker` 561/562 and `test:delivery` 342/343, each with its Windows-only failure.

## New Discord invite; X posts as a Feeder source — 2026-12-26

- The Mello Zone invite `discord.com/invite/BUvasrwDWP` had expired: Discord's public invite lookup answered "Invite is expired". The new invite `discord.gg/9F5WjyaArC` resolves to Mello Zone Furry Community (server 1483048984745345099), with no expiry. It replaces the old one in every source: `links.json` (original and current), `site-chrome.ts`, `social-links.ts`, `accounts.json`, page sources, all seven translations (the `source.en.json` key and each message file), the public Markdown and `llms.txt`, the draft week, `gumroad/` and `retro-static/`, and the tests that pin it. The old changelog entry keeps its historical link. The second invite (`discord.gg/WQCzdgDUhn`) is for another server and is unchanged.
- Feeder source type `x` (`feeder.js` `xItems`, preset "My X posts"): reads `/2/profile/akasammythepup/statuses` from the X source chosen in Settings (`x-source.js` `activeSource`, `statusesUrl`). It keeps only Sammy's own posts: reposts, other accounts and anything marked possibly sensitive are left out, and items are always SFW. A source without a post list (vxTwitter) or a non-200 answer gives a sentence in the run log. `destinationRefusal` refuses X items to X destinations ("already on X").
- Live state on 2026-12-26: the chosen source is `self` (embed-api.foulfoxhacks.dev). It answered 200 with an empty `results`, because X shows no post list logged out, so the source currently yields nothing. fxtwitter answered 404.
- Found by the checks: the crawler snapshot lacked the new changelog page (regenerated with `indexing-surface.mjs --write`, additions only).
- Checks: `test-feeder.mjs` 11/11. Build ok, audit passed (276 pages), `test:built` 4370/4370, `test:delivery` 342/343 and `test:worker` 560/561, each with its Windows-only failure.

## Privacy policy: restricted section — 2026-12-26

- `src/page-source/privacy.html` gains "Restricted section" (`#restricted`) under "Visiting the site", in the words Sammy approved. Last Updated and `dateModified` move to 2026-12-26. Changelog `privacy-restricted-section`.
- Checks: build ok, audit passed (275 pages), `test:built` 4358/4358, `test:delivery` 342/343 and `test:worker` 559/560, each with its Windows-only failure.

## Restricted section behind Discord roles; NSFW images kept out of the library — 2026-12-26

- New: `worker/src/restricted.js`, served by the Worker at `/restricted/` (never cached; noindex; RTA label on the sign-in page). Discord OAuth with `identify guilds.members.read`, a state cookie checked on the callback, the member's roles in the configured server read once, and the token revoked straight after. A pass (`__Host-r18`, HMAC-SHA256, session cookie) holds only the Discord ID and an expiry of at most `sessionHours`. Its key is `RESTRICTED_SESSION_KEY` if set, else HKDF from `ADMIN_SESSION_KEY` with its own label, so the failed key command isn't needed.
- Log: each verification goes to `RESTRICTED_LOG_WEBHOOK` with `allowed_mentions` empty and no IP, code or token. Day counts sit in FEEDS `restricted:stats:<day>`, members by hash. The job `restricted-summary` (hourly) posts yesterday's summary once.
- Feeder: destination type `restricted` (always adult) adds items to `restricted:feed`. Console: `/admin/restricted` (settings permissions; forwarded by `CONSOLE_PATHS`) edits the client ID, server, roles, pass length, open and log, names the secrets without values, shows 14 days of counts, and sends a test log message.
- Found in review before commit: library images (`/media/<hash>`) are public and ungated, so a composed NSFW post with a library image would publish it on the site. `changeFeeder` now refuses it and the composer won't upload for an NSFW post; `test-feeder.mjs` covers it.
- Found by the checks: the fake webhook in the new test answered 204 with a body, which `Response` refuses; the summary and test-log tests failed until it answered `null`. The audit refused the changelog's link to `/restricted/` (a Worker page, not a built one); it is plain text now.
- Checks: `test-restricted.mjs` 5/5 (ledger `restricted-only-verified-members`), `test-feeder.mjs` 10/10. `test:worker` 559/560 and `test:delivery` 342/343, each with its Windows-only failure. Build ok, `test:built` 4346/4346, audit passed (274 pages). Console: `test:unit` 68/68, build ok, `test:built` 115/115, `wrangler deploy --dry-run` ok.

## Posts page, composer uploads, rich embeds, birthday wall — 2026-12-26

- `/social/posts/` (`src/pages/social/posts.astro`) is built with an empty `[data-site-posts]` list. `worker/src/site-posts.js` renders the Feeder's composed posts marked `site` into it as the page is served, through the same `renderFeedPage` path as the feed pages. Shown: due (`at` passed, New York time), not NSFW, not deleted, newest first, at most 50, every value escaped, https links and images only. Registered in `site-paths.js`, `audit.py`, `page-flow.ts`, `submit-indexnow.mjs`, the sitemap and the crawler snapshot. The built page carries an inert `<template>` of the post markup, so the build keeps the post styles (`flow-records.css`).
- Composer (`feeder.js` `changeFeeder` post, console `/admin/autopost/feeder`): `site`, `hashtags` and `imageAlt`. An image needs alt text. NSFW can't be shown on the site. A site-only post needs no destination. At most 300 posts are kept. Image upload goes through the media library (`/admin/api/media/upload`) using the browser preparation now shared in `admin/src/scripts/media-prepare.js` (moved out of `media-upload.js`, unchanged), in `feeder-image.js`. The preview uses a `data:` address, because the console's `img-src` doesn't allow `blob:`.
- Rich embeds (`sendItem`, per destination `embeds`, on by default). Discord gets an embed: e621 images are linked from e621, never uploaded. Telegram gets `sendPhoto`, with `has_spoiler` when NSFW, or HTML `sendMessage` with a large link preview. Bluesky gets an `app.bsky.embed.external` card (`autopost.js` `sendBluesky` takes `post.external`). Reddit gets a link post to the item or image. Webhooks get the embed in their JSON. Composed posts send their own text and hashtags, not the destination template.
- Birthday wall (`site-v18.js`): a modal `<dialog>` asking for a date of birth once per session. Only `ok` or `no` is kept, in `sessionStorage`. It skips `navigator.webdriver` and the privacy, terms and trust pages. It is switched off with the exposed flag `age-gate-off`. Found by `test-feed-pages.mjs`: a first version used an `age-gate` flag on by default, which wrote `data-flags` into every page, so pages no longer matched their build byte for byte with nothing saved. The flag was inverted.
- Found by the build: the changelog summary was over 160 characters. Found by the audit: the sitemap lacked `/social/posts/`. Found by `test:built`: the console test expected the checkbox written as `checked />`, and Astro writes `checked>`.
- Checks: `test-feeder.mjs` 10/10, new `test-site-posts.mjs` 4/4 (ledger `site-posts-never-nsfw-and-escaped`). `test:delivery` 339/340 and `test:worker` 554/555, each with its Windows-only failure noted below. Build ok, `test:built` 4334/4334 and the release audit (273 pages) passed. Admin: `test:unit` 68/68, build, `test:built` 114/114 and `wrangler deploy --dry-run` passed.

## The Feeder — 2026-12-26

- New: `worker/src/feeder.js`. FEEDS keys `feeder:config` (sources, destinations, routes and run settings, checked by `checkFeederConfig`), `feeder:posts` (composed posts), `feeder:state` (per destination: today's count, used slots, what was posted, for dedupe) and `feeder:log` (last 150). It runs as site job `feeder` every 5 minutes. No D1 change: jobs create their own `jobs` row. A new config starts paused. Backend routes `GET /feeder` and `POST /feeder/change`. The console page is `/admin/autopost/feeder` (in `permissions.js` and in the navigation). Secret targets (Discord and generic webhooks) are masked to their last four characters in every answer, and a masked value sent back keeps the saved one.
- Rules no setting changes: `BLOCKED_TAGS` (minor tags) refuse an item from any source, even when a filter requires that tag. The e621 query also excludes `young` and `cub`. NSFW goes only to destinations marked adult, never to Bluesky or X. e621 items are a link to `e621.net/posts/<id>` with the artist credited (`conditional_dnp` and similar markers are left out). Sources accept only public https addresses: no IP literals, localhost, internal names, ports or credentials.
- Reddit destinations put `subreddit`, `url` and `nsfw` on the outbox entry (`queueRedditPost` takes them as options; autopost sends none). The Reddit app (`E:\Codebase\sammy-autopost`) accepts them only when they are well formed, posts a link post when `url` is set, sets Reddit's NSFW flag, and posts in the named subreddit before falling back to `postSubreddit` or the subreddit it is installed in. App checks: `tsc` clean, `vitest` 9/9, eslint clean.
- Found by the new tests: the own-content mix compared the share before adding the next post, so at 50% it took two community posts in a row. It now picks whichever choice keeps the share closest, and a tie goes to own at 50% or more. A miscount of expected config errors in the test itself (there are 8, not 9) was corrected.
- Found by the build: the changelog title was over 60 characters without a `searchTitle`, and the content schema refused it. The title was shortened.
- Checks: `tools/test-feeder.mjs` 8/8 (in `test:worker`, ledger entry `feeder-never-posts-minors-or-nsfw-to-sfw`). `test:worker` 548/549 and `test:delivery` 336/337: each has its Windows-only failure noted below. Build, `test:built` 4310/4310 and the release audit (271 pages) passed. Admin: `test:unit` 68/68, build, `test:built` 114/114 (new test for the Feeder page: masked webhook, item save, dry run, composed post, JSON editor keeps typed text, only real changes audited) and `wrangler deploy --dry-run` passed.

## Autopost to Reddit through the Devvit app — 2026-12-26

- Reddit gives new developers no keys to post from a website, so `reddit` joins autopost (`autopost-rules.js` `PLATFORMS`, console `LABELS`) with a sender that queues instead of posting: `queueRedditPost` puts `{id, title, text}` in FEEDS `reddit:outbox` (title = first line, at most 300 characters; at most 25 waiting) and returns no address. The app collects the queue (`POST /api/reddit/outbox`, which also stamps `reddit:last-poll`) and reports back (`POST /api/reddit/outbox/done`), which empties the queue and updates the existing `autopost_log` row to `sent` with the address (only a `reddit.com/r/<sub>/comments/` address is accepted) or to `failed` with the reason. No D1 change. Its Check passes only if the app collected in the last 15 minutes.
- All three endpoints now share `signedBody` (HMAC, five-minute window, a replay guard per path, username check). Found by the push tests: the shared version first stamped the timestamp before the payload checks, so a refused push burned its timestamp and the next valid one was called a replay (409). The timestamp is now stamped only when a request is accepted.
- App (`E:\Codebase\sammy-autopost`, outside this repo): cron `deliver-posts` every 5 minutes, `reddit.submitPost({runAs: 'USER'})` into the installed subreddit or the `postSubreddit` setting, posted ids remembered in redis so a retry reports the first address instead of posting again; `permissions.reddit.scope` `user`, `redis` on. Its checks: `tsc --build` clean, `vitest` 8/8, eslint clean, `vite build` ok.
- First runs: the sender list test in `test-autopost.mjs` listed five senders and now includes `reddit`. Then the autopost and Reddit suites 33/33, `test:delivery` 333/334 and `test:worker` 540/541 (the Windows-only failures noted below), build, `test:built` 4298/4298 and the audit (270 pages) passed. Admin: `test:unit` 68/68, build, `test:built` 113/113 and `wrangler deploy --dry-run` passed.

## Reddit missing from the console's Social page — 2026-12-26

- Sammy reported Reddit wasn't offered as an option. The site's feed listed Reddit (`social-feed.js` `PLATFORMS`), but the console's Social page keeps its own `LABELS` (`admin/src/pages/admin/social.astro`), which still had five platforms: no Reddit row and no switch, and a switch request for Reddit was refused as "isn't part of the social feed". Added `reddit`. The Social feed test in `admin/tools/test-built.mjs` now expects a Reddit row and switches it off and on; it fails on the previous page (0/1) and passes now. Admin `test:unit` 68/68, build, `test:built` 113/113 and `wrangler deploy --dry-run` passed. No other console or site platform list lacked Reddit (`video-pages.ts` lists video platforms only; `report.js` lists where something happened).

## Autopost connection tests, week JSON editor, five posts a day — 2026-12-26

- Before: the Autopost page showed whether each platform's keys were saved ("Ready"), not whether they worked, and a week's JSON was shown read-only. The saved rules (`autopost:options` in FEEDS) asked for 4 posts a day while the saved times listed five.
- `autopost.js`: a `check` for each sender that posts nothing (Bluesky `createSession`, X `GET /2/users/me`, TikTok `creator_info`, Discord `GET` on the webhook, Telegram `getMe` plus `getChatMember`, which must be administrator or creator), and `testPlatform(env, platform, 'check' | 'post')`. A post sends `TEST_POST` (`autopost-rules.js`), whose TikTok card `autopost-cards.mjs` now always draws. Backend `POST /autopost/test` (`testAutopostPlatform`); console section "Test the connections" on `/admin/autopost` (the page's own POST, so `permissions.js` is unchanged); only a real test post is audited (`autopost.test.post`). The week page's JSON is now an editor that sends a replacing import (`action: 'import', replace: true`), approved only when ticked, and keeps the typed text on a failed check.
- Data: `autopost:options` set to `postsPerDay: 5` with the other saved values unchanged (read back after writing). The draft `2027-01-04.json` gains seven 21:00 posts (35 in all), and every post adds `discord` and `telegram`. The approved week of 2026-12-28 was not changed.
- First runs: the new `test-autopost.mjs` case and the console case passed. Then `test:worker` failed "the committed draft week passes every check and is held back", which pinned 28 posts on the four default times. It now checks 35 posts, five a day, on the five saved times, each going to Discord and Telegram. The audit failed on the new changelog entry's two keywords (3 are required); it now has four. Then `test:delivery` 333/334 and `test:worker` with only the Windows-only failure noted below, the build, `test:built` 4286/4286 and the audit (269 pages) passed. Admin: `test:unit` 68/68, build, `test:built` 113/113 and `wrangler deploy --dry-run` passed.

## Reddit posts pushed by a Devvit app; Instagram "no Pages granted" — 2026-12-26

- Before: the `reddit` content collector needed `REDDIT_ACCESS_TOKEN`, which was never set: Reddit now steers new developers to Devvit rather than API keys. Reddit was not a social feed platform.
- `worker/src/reddit-push.js`: `POST /api/reddit/push` with an HMAC-SHA256 signature over `${timestamp}.${body}` (secret `REDDIT_PUSH_SECRET`, read with `readKey`), a five-minute time window, a replay guard (`reddit:last-push` in FEEDS must be older), a 64 KiB limit, username u/luvzfurrz01998 only, at most 25 posts, and `cleanPost`, which drops anything not explicitly `nsfw: false` or malformed. Kept posts go to FEEDS `reddit:posts`. `social-feed.js` gains `reddit` (not linked until the first push), and `feed-render.js` and `site-v18.js` get its label, link and icon (`public/assets/icons/reddit.svg`, Simple Icons, CC0). `content-collectors.mjs` falls back to pushed posts when there is no token. No D1 change, so no migration.
- The pushing side is a Devvit app outside this repository (`E:\Codebase\sammy-autopost`): cron `*/30 * * * *` reads `getPostsByUser({username: 'luvzfurrz01998', sort: 'new', limit: 20})`, keeps only the user's own posts that are not NSFW, removed or spam, and signs with the secret app setting `pushSecret`; `permissions.http.domains` is `akasammythepuppy.me`. Its checks: `tsc --build` clean, `vitest` 6/6 (3 new, one cross-checking the signature with Node's `createHmac`), eslint clean, `vite build` ok. `devvit playtest` installed v0.0.1.1 on r/sammy_autopost_dev.
- Instagram: Connect failed at 09:50 UTC with "No Instagram professional account is linked to the Pages you granted", although the new Page "Sammy The Femboy Puppy" was linked to @akasammythepuppy. The browser's Facebook session was still acting as that Page (switched for the link). A Page profile owns no Pages, so `/me/accounts` was empty, and the message pointed at relinking Instagram instead. Facebook is back on the personal profile, and `inspectInstagramPageGrant` now says "Meta granted no Facebook Pages…" when the list is empty. Its new case in `test-admin-connections.mjs` fails on the previous code (0/1) and passes with the change.
- First runs: `test-reddit-push.mjs` 4/4. `test-social-feed-job.mjs` 19/21: two tests listed the five platforms, so their fixture and expected lists now include `reddit`; then 21/21. `test-admin-connections.mjs` 92/92. `test:delivery` 333/334 and `test:worker` 538/539, the remaining failure in each being the Windows-only tests noted below. Build, `test:built` 4274/4274 and the audit (268 pages) passed.

## X source picker and Sammy's own FxEmbed — 2026-12-26

- Before: `public-counters.js` and the `x` collector in `tools/content-collectors.mjs` read only `api.fxtwitter.com`. On 2026-12-26 fxtwitter answered 404 for the profile and 500 for the post list for every account. `api.vxtwitter.com` answered other accounts (@jack, @dril, @NASA) but "Extract error" (HTTP 500) for @akasammythepup, whose profile is public on x.com. Single posts worked on both.
- `worker/src/x-source.js`: built-in sources (`self` = https://embed.foulfoxhacks.dev, `fxtwitter`, `vxtwitter`), up to five custom ones, `cleanBase` (https, hostname only: no IP literal, localhost, `.internal`/`.local`, port, path, query or credentials), `readProfile` for the fx and vx dialects with the handle and ID check, and `readXSourceForm` (select, add, edit, remove). Setting `xSource` in D1 `settings` (default fxtwitter); no migration. Console: "Where X is read from" on `/admin/settings` (radio buttons, add/edit/remove forms), audited as `settings.xsource.<intent>`; no new route, so `permissions.js` and `CONSOLE_PATHS` are unchanged and no hand deploy is needed.
- Found while testing: vxTwitter sends the account ID as a bare JSON number, past exact integers for this account, so a string comparison with `X_ID` always failed. It is compared as `Number(X_ID)`; the handle check is what pins the account.
- FxEmbed (MIT, commit `1c0678d`) deployed as its own Worker `fxembed-foulfoxhacks` on the custom domain `embed.foulfoxhacks.dev`, built with `API_HOST_LIST=embed.foulfoxhacks.dev`, `workers_dev` and `preview_urls` off, no `CREDENTIAL_KEY` and an empty credential bundle. The first deploy shipped without the API host: wrangler's `[build]` re-ran the build without the variables. Redeployed with them in the environment. Then Sammy's Discord link to `embed.foulfoxhacks.dev/<handle>/status/<id>` showed no preview: an API host answers JSON on every path (confirmed with a Discordbot user agent). FxEmbed picks the role by hostname, so `embed.foulfoxhacks.dev` is now the preview host (`STANDARD_DOMAIN_LIST`) and `embed-api.foulfoxhacks.dev` the API host; the Discordbot request then returned the preview page (`og:title` "Sammy The Femboy Puppy (@akasammythepup)", `twitter:card` summary_large_image), and the built-in `self` source reads the API host. First read: `/2/profile/akasammythepup` 200 with ID `1818144246383149056`, 82 followers, 438 posts; `/2/status/<id>` 200; `/2/profile/akasammythepup/statuses` 200 with an empty list (X gives logged-out readers no timeline).
- First runs: `test-x-source.mjs` 5 of 7 (the vx ID comparison above); then 7. `test:delivery` failed "REGRESSION-LEDGER.md matches the ledger data": the new ledger entry needed `node tools/regression-ledger.mjs --write`. Then `test:delivery` 330/331 and `test:worker` 534/535, the remaining failure in each being the Windows-only tests noted in the previous entry. Site build, `test:built` 4262/4262 and the audit (267 pages) passed. Admin: `test:unit` 68/68; the first `npm run build` failed because `admin/node_modules` had no Astro on this machine (`npm ci`), then build, `test:built` 112/112 and `wrangler deploy --dry-run` passed.

## Platform connections pass; TikTok posting error codes — 2026-12-26

- Production evidence (read only): secret names on `akasammythepuppy-creator-astro` (`wrangler secret list`) and its plain vars (Cloudflare API, values not recorded), `ADMIN_GRANTS` key names, `diag:*:last-failure`, and D1 `jobs` at 08:00 UTC. `integration_checks` was still empty: no Test button has run in production.
- Found: Kick has `KICK_CLIENT_ID` (dashboard var) and `KICK_CLIENT_SECRET` both set and a stored grant, yet `social-metrics` still reports `credential_rejected` (`invalid_client`): the secret doesn't belong to the client ID. X `invalid_response`: `api.fxtwitter.com` answered 404/500 for every account, `@jack` included (upstream). Twitch content 0: no archived videos. Instagram's last failure (2026-12-25): no professional account on the granted Page. The Meta dashboard showed the redirect URIs for both apps (…78 Instagram, …00 Facebook) match the code exactly; the Facebook account managed no active Page (two deactivated). Sammy approved creating the Page "Sammy The Femboy Puppy" and linking Instagram. The Page was created on 2026-12-26; the link waits on Instagram's sign-in popup, which only Sammy can open.
- Bug: `sendTikTok` (`worker/src/autopost.js`) threw `TikTok creator info answered HTTP 401` and dropped TikTok's `error.code`, so an expired token, a missing `video.publish` and a sandbox refusal looked the same. It now keeps the sanitized code and a next step (`TIKTOK_HINTS`), never the token or TikTok's message, and treats a 200 carrying an error code as a failure. New test in `tools/test-autopost.mjs` fails on the old code (verified by stashing only `autopost.js`) and passes with the fix.
- First `npm run build` failed: the changelog title was 66 characters (over 60 needs a `searchTitle`). Shortened.
- Checks on Windows (Git Bash): `test:delivery` 327/328, `test:worker` 527/528, build ok, `test:built` 4250/4250, `tools/audit.py` passed (266 pages). The two failures are Windows-only and unrelated to this change: `test-link-registry.mjs` passes a `file:` URL to `path.join` (`E:\E:\…`), and `test-media.mjs` calls `mkdtemp('/tmp/…')`, which does not exist on E:. `test:browser` and `test:a11y` were not run (no preview server in this session); this change does not touch any page.

## Page Studio: section editor for page sources — 2026-12-26

- `worker/src/page-blocks.js`: a block is an outermost `<section>` in `<main>` of `src/page-source/<page>.html` (20 pages; legal pages excluded). Move among siblings, remove, duplicate, insert from four flow-layout templates, edit text fields (inline tags only) or a block's HTML (tag and attribute allowlist, safe URL schemes, SVG drawing elements, no H1). `checkPage(main, edited, {anchors})` is run by the console and again by the backend's `/pages/save` against the current main (409 if the draft's sha is stale). `src/data/page-anchors.json` (from `tools/page-anchors.mjs`, scanning `src/`, `../dev/src` and public text files) keeps sections that other pages link into. Console: `/admin/content/pages` and `/admin/content/pages/<id>` under the existing `/admin/content(/.*)?` forward; drafts in `ADMIN_GRANTS` under `studio:page-draft:<id>` (30-day TTL).
- Found while building it: sections holding the H1 (home, blog, changelog), the live-status markers in `live.html` that `update-live-status.mjs` rewrites, script hooks (`data-*`), forms, buttons, and the press bio that `media-kit.astro` parses (`#quick-bio-copy`, the build throws without it). These lock a section to move-only; 27 of 120 sections. Any section the block checks would refuse is locked too, so an unlocked section always passes them.
- First runs: `test-page-studio.mjs` 5 of 7. A template's id was always suffixed even when free (`new-section-2` on the first insert); ids are now suffixed only when taken. One HTML-editor case hit the image-URL check before the event-handler check; the test image now has a valid path. Then 6 of 7: `<h1>` in a section reported the generic "isn't allowed" before the H1 message; the H1 message now comes first. Admin `test:unit` 67 of 68: `test-actions` wants every form intent handled in the receiving page, and the edits were handled in `lib/page-studio.js`; the page now lists them (`EDITS`) and refuses anything else. All pass.
- First `npm run build` failed: the changelog entry's summary was over 160 characters (the collection schema then wants a description). Shortened to 141; build, `test:built` 4238 and the audit pass.

## Theme Studio: colour tokens with contrast checks — 2026-12-26

- `worker/src/theme-studio.js` (shared by console, backend and build): colour parsing, WCAG ratio, 19 pairs (4.5:1 text, 3:1 accents and focus), `checkTheme`, `serializeTheme`. `tools/theme-tokens.mjs --manifest` writes `src/data/theme-manifest.json` from the shipped stylesheets; `--apply` runs in postbuild before `optimize-delivery.mjs` and rewrites single-selector `:root`, theme-root and `.inner-page` token declarations in `dist/assets/css` from `src/data/theme-tokens.json`, exiting 1 on a failing pair. Authored sheets and committed bundles untouched (rule 11).
- Found while building it: `.inner-page` redefines `--bg-deep`, `--text`, `--muted`, `--pink`, `--purple`, `--cyan` and `--sammy-gold` in every theme, so a root-only token change would have missed most pages. The studio treats inner pages as their own set, with pairs checked in that context.
- Console `/admin/settings/theme` (under the existing `/admin/settings(/.*)?` forward, so `CONSOLE_PATHS` is unchanged); route in `permissions.js`; nav entry. Backend `/theme`, `/theme/save` commit with the session's GitHub key; `THEME_FILE` added to the record paths GitHub writes may touch.
- First runs: admin `test:built` theme test failed on `<h1>` (Astro's scoped style adds `data-astro-cid-*` to it); matched `<h1[\s>]`. `test:delivery` 314/315: the new check wasn't in the regression ledger; then 317/318 because an invariant listed a `test:worker` file under `test:delivery`. Fixed both; 318.
- End to end on `dist`: two saved colours reached `site-v18.min.css` (`:root` and `.inner-page`); a saved `--text: #111111` stopped `--apply` with "Body text on the page would be 1.08:1".

## Console sign-in: second step (TOTP, passkeys, backup codes) — 2026-12-26

- `worker/src/admin-mfa.js`: RFC 6238 TOTP (SHA-1, 30 s, ±1 step, a used step never matches again), WebAuthn with attestation `none` (the browser's SPKI public key; only authenticator data's fixed layout is parsed; ES256 and RS256; DER→raw for ECDSA; counter must rise), ten SHA-256-hashed backup codes. All sealed with `ADMIN_GRANT_KEY` in `ADMIN_GRANTS` under `mfa:factors`. An unreadable value counts as enrolled, so it never skips the step; `ADMIN_MFA_OFF=true` (dashboard only) is the way back in.
- `admin-connections.js`: both provider callbacks go through `completeSignIn`. With a factor enrolled they set a signed 10-minute `admin_mfa` cookie instead of `admin_session` and send the browser to `/admin/verify` (drawn here, rule 32). Five failed tries per pending sign-in end it. `/mfa/*` backend routes for the console (rule 31), each change refused without a sign-in from the last 15 minutes.
- Console: the "Sign-in step" panel on `/admin/security` (`components/SignInSteps.astro`, `lib/mfa.js`); no new route, so `CONSOLE_PATHS` and `permissions.js` are unchanged and no hand deploy is needed.
- First admin `test:built`: 108 of 109. The panel's "On" tag carries Astro's scoping attribute, so `<span class="tag ok">On</span>` didn't match; the test now allows attributes. 109 pass. `test-admin-mfa.mjs` 5 of 5 first run; the flow test in `test-admin-connections.mjs` passed first run (90).

## Dashboard: failed jobs and the missing alert channel — 2026-12-26

- Production D1: `automation_event_outbox` held 3,221 processed events while `notify_channels` and `notify_rules` were empty, so job-failure and outage alerts reached no one; the dashboard's attention list read neither `jobs.last_status` nor the channel count.
- `admin/src/pages/admin/index.astro` reads both (settled, so a failed read never breaks the page) and lists each failed job with its `JOBS` label and reason, and "No alert channel is set up" when none is enabled.
- First admin `test:built`: 107 of 108. The "site Worker unreachable" test expected the empty-list sentence ("…so this list may be incomplete"), but the new channel warning means the list has an item, and the page names the unread sources in its "Also not read just now" line instead. Test accepts either; 108 pass.

## Autopost: Discord and Telegram senders — 2026-12-26

- `worker/src/autopost.js`: `discord` (webhook `DISCORD_AUTOPOST_WEBHOOK`, `?wait=true`, `allowed_mentions: {parse: []}`) and `telegram` (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL`, `sendMessage`). Keys in the Autopost group of `admin-keys.js`; `PLATFORMS` and `LIMITS` in `autopost-rules.js`; labels in `admin/src/lib/autopost.js`; Telegram moved from planned to implemented in `integration-registry.js`, and Discord gains `publishing`.
- First runs: `test-autopost.mjs` 25 of 26 (it pinned `Object.keys(SENDERS)` to the old three; updated). `test-integration-registry.mjs` threw "Invalid integration scopes" (the new Telegram record had no `scopes`; added `[]`). Both pass; `test:worker` 518.
- Full `test:worker` then failed 517 of 518 in `test-provider-tests.mjs`: every implemented provider must have a Test adapter, and Telegram had none. Added one that only reads (`getMe`, then `getChatMember` for the channel: administrator that can post), and a read-only `GET` of the Discord autopost webhook as a third Discord check; the stored-runs test now expects that check. New test: all requests are GET and no result holds the token. 519 pass; admin `test:built` 108.
- A refused Telegram send reports only the status and error code, so the token in the request URL never reaches the log.

## Stratus Social offline; moved into the creator Worker — 2026-12-26

- `stratus-social` monitor down since 2026-12-19 (HTTP 530, public incident 69). Cloudflare API: no `stratus-social` script and no custom domain for `stratussocial.mellozone.site` in the account. The media kit's history section (`src/pages/media-kit.astro`) embeds `/widget` from that host, so it was empty too.
- Fix: the creator Worker takes the custom domain (`wrangler.jsonc` routes) and answers that host first thing in `fetch` with `worker/src/stratus-host.js`, which runs `social-poller/src/stratus.ts` unchanged with `COLLECTOR` as an in-process call to `socialPollerFetch` (same `/health` and `/v1/*` allowlist as the public collector route), `BRAND_ASSETS` from `public/stratus-logo.png`, and `STRATUS_READ_LIMIT` (namespace 908003, 60/min) bound on the creator Worker. History stays in the `HISTORY` D1 already bound there. DNS for the host checked empty before the push.
- Known difference: `run_worker_first` excludes `*.txt`, `*.xml` and images on every host, so Stratus's host now serves the creator `robots.txt` and `sitemap.xml`, and its IndexNow key file is gone.
- New `tools/test-stratus-host.mjs` (3 pass), in `test:worker`. `social-poller/README.md` notes the Stratus config is not for deploy (a comment in the config broke `tests/stratus.test.ts`, which reads it with `JSON.parse`; moved, 81 pass); AGENTS.md updated.

## Google reporting refused by the Worker runtime — 2026-12-26

- Production `jobs`: `google-reporting` and `google-index-coverage` failed on every run with "Google could not be reached (Invalid redirect value. Use follow or manual…)". `requestJson` and the sitemap read in `worker/src/google-reporting.js` passed `redirect: 'error'` to the platform `fetch`, which workerd refuses without a compatibility flag; the TypeError fired before any request left. Tests passed because Node's fetch accepts `'error'`.
- Fix: `redirect: 'manual'`; a 3xx is not `ok`, so redirects are still refused. Other `redirect: 'error'` callers go through `createFetch` (ametherian-http), which applies the mode itself over a manual fetch, and were unaffected.
- New test in `tools/test-site-jobs.mjs`: Google token requests use `'manual'`, and any `redirect: 'error'` in `worker/src` must sit behind `createFetch`. It first failed on my own explanatory comment, which was reworded. `test:worker` 514 pass.

## Status monitor matched to current projects — 2026-12-26

- Compared `admin/src/lib/status-monitor-registry.json` and production `status_monitors` with `src/data/projects.json` and the account's Workers and custom domains (Cloudflare API). Found: `expandvrc.foulfoxhacks.dev` and `wc.mellogram.foulfoxhacks.dev` live but unmonitored; releases for SyncifyX, mellozone-android and betteryts-vrchat unmonitored; `ametherian` duplicating `ametherian-web` (same target); `pearconnect` checking a site that doesn't exist; heartbeat monitors paused since 2026-12-06 for lack of a sender; incidents 25, 26 and 58 open on paused release monitors; the `stratus-social` Worker and its custom domain absent from the account (HTTP 530, public incident 69).
- Fix: `recordJobHeartbeat` (no token; enabled heartbeat monitors only) called by `runSiteJobs` for jobs that name a `heartbeat`; `runDueMonitors` now checks a tokenless heartbeat once it has received one, so a stopped job goes down. Registry 2026-12-26.1: five instrumented heartbeats enabled (private), six monitors added, `ametherian` retired. `pearconnect` stays defined but paused and private: retiring a monitor the registry also defines would re-add it on the next import. Incidents 25, 26 and 58 resolved in D1 with an update saying why. Incident 69 left open: the outage is real.
- First run of `test-status-registry.mjs`: 7 of 10. Admin `test:built` first run 107 of 108: the registry walk-through used `creator-publishing`, `creator-social-sync` and `creator-seo-sync` as paused fixtures; moved to `status-notifications`, `betteryts-api` and `melloid-api`, counts updated (59 monitors, 33 enabled). 108 pass.
- The tests encoded "every heartbeat stays paused"; now "a heartbeat is on only when its sender is deployed, and stays private", with the deployed five named. 10 of 10 pass. New tests in `test-status-monitor.mjs` (37 pass) and `test-site-jobs.mjs` (24 pass).
- Needs a console step after deploy: Status → "Import from registry" (adds and retires), then "Sync registry" (enables the five heartbeats).

## Autopost import, copy and posting rules — 2026-12-26

- Reported by Sammy, with a screenshot: the five "Daily posting times" boxes on `/admin/autopost` were small empty circles. Cause: they sat in `label.check`, whose `.check input` rule (`admin.css`) sizes checkboxes to 1.15rem, hiding the time. Fix: `label.field.time-field`, 8.5rem wide.
- Added: actions `import` (JSON from a file or pasted; `checkWeek`, `checkDailyCount` against `postsPerDay`, every post ahead; draft unless approved; `replace` needs the week's sha and refuses an approved week that has started) and `copy` (an earlier week shifted to a new Monday, as a draft, with fresh ids). Posting rules in FEEDS `autopost:options` (`checkOptions`): posts a day, days off, late limit, sends per run, default platforms; `runAutopost` reads them.
- First run of the new tests: 10 of 11 passed. The existing settings test compared the whole settings object, which now carries `options`; updated to expect `DEFAULT_OPTIONS`. 11 of 11 pass; `test:worker` 511.
- Not checked in a browser: the console's local preview can't reach the site Worker, so `/admin/autopost` shows its error state there. `test:layout` passed (57 pages at 11 sizes), but the new forms only appear in production.

## Home title sizing and GitHub sign-in 429 — 2026-12-26

- Reported by Sammy, with a screenshot on Windows at 1913 px wide: the home title ran to four lines and the introduction was cut off at the bottom of the first screen. Cause: the title was sized by width only (`clamp(4rem, 8.9vw, 8.9rem)`) and limited to `9ch` (`src/lib/layout-safety.ts`, overriding `8.5ch` in `site-home-v19.css`). In Segoe UI heavy capitals are wider than a digit, so "Sammy The" broke. Fix: `font-size: clamp(3.2rem, min(8.9vw, 11.5svh), 8.9rem)` and `max-width: min(6.4em, 100%)` in both places. Measured on the preview: buttons below the first screen at 1440×760, 1366×650 and 1280×620 before; after, all fit except 1280×620, which is 14 px short. 2560 and 3440 px unchanged. Segoe UI isn't available on the build machine, so the Windows rendering is reasoned, not measured.
- Reported by Sammy: sign-in failed with "GitHub answered with HTTP 429 instead of a token." GitHub's token endpoint rate-limits by network, and the Worker shares Cloudflare's. Fix: `githubToken` tries once more after `Retry-After`, capped at 3 s, and a second 429 shows `rate_limited` with a plain explanation. Test added in `tools/test-admin-connections.mjs` (89 pass).

## Performance baseline and build cache — 2026-12-26

- Measured: 21 routes × mobile/desktop × cold/warm on the local preview (`tools/measure-routes.mjs`), and the build step by step (`tools/profile-build.mjs`). Data and reports in `docs/performance/`.
- Found: `tools/optimize-delivery.mjs` took 26.0 s of a 38.8 s cold build (24.6 s warm), pruning and minifying every stylesheet again for each of 330 pages. Fix: a cache keyed on which of a sheet's selectors can match the page, and on the merged sheets. 3.7 s; whole build 12.9 s warm. Output compared by SHA-256 over all 451 HTML and CSS files: identical.
- Added `tools/test-performance-budget.mjs` to `test:built`. First run: 3 of 4 passed; it found the furry webring's two outside scripts on `/buttons/`, disclosed in the privacy policy. Fixed in the test by allowing those two by name for that page; 4 of 4 pass. Ledger: `pages-stay-within-performance-budgets`.
- Not reproduced: `/es/` measured 1.05–1.5 s to first byte once; re-measured with curl, about 0.1 s, like `/`. Left open for a production check (`docs/performance/REMAINING_BLOCKERS.md`).

## Autopost control panel — 2026-12-26

- Added: `worker/src/admin-autopost.js` (backend `/autopost`, `/autopost/change`, `/autopost/settings`), console pages `/admin/autopost` and `/admin/autopost/<Monday>`, `CONSOLE_PATHS` forwarding for `autopost`, week `status` (draft/approved) and post `off` in `autopost-rules.js`, posting times and platform switches in FEEDS (`autopost:slots`, `autopost:platforms-off`).
- Risk found: a console commit of the week file alone would leave `worker/src/generated/autopost-queue.js` stale and fail `check:autopost`. Fix: the render moved into `autopost-rules.js` (`renderQueue`) and every console change commits the week and the bundle in one commit (`commitFiles`).
- Risk found: TikTok cards were named by post id and never redrawn, so an edited post would go out under the old card, and a card missing after a console edit failed `check:autopost` in CI. Fix: cards are named `<id>-<FNV-1a of the text>.jpg`, the 13 existing cards renamed, and `--check` reports a missing card (the build draws it in prebuild) instead of failing.
- First run of `tools/test-autopost-console.mjs`: 7 of 8 passed; the GitHub stand-in read `init.body` while the HTTP client passed a `Request`. Fixed in the test by reading through `new Request(input, init)`; 8 of 8 pass.
- Deploy order (rule 29): wrangler isn't signed in in this session, so the console pages are pushed first and the `CONSOLE_PATHS` change only after the console's Workers Build is live.

## Platform links registry — 2026-12-26

- Found: each platform address was written by hand in about 60 files (pages, 7 translation catalogs, JSON-LD, Markdown mirrors, scripts). Fix: `src/data/links.json` plus the record kind `links` (edit-only, current address only), the console page `/admin/records/links` (Site menu and Settings), and `tools/apply-links.mjs` in postbuild after `i18n apply` and before fingerprinting and CSP hashing. Test: `tools/test-link-registry.mjs`, ledger entry `platform-links-registry-reaches-every-reference`.
- Matching: the address with or without its scheme and `www.`, not preceded by a name character and not followed by one, so `x.com/akasammythepup` never matches inside `x.com/akasammythepuppy` or `max.com/akasammythepup`.
- Not covered: `dev/`, `retro-static/` and the Worker's own strings; recorded in the changelog.
- Test suites: the layout suites (responsive a11y, text fit, themes) now render a fixed sample of watch pages (`tools/lib/route-sample.mjs`). Rendering all 75 at every width and theme made `test:a11y` run past 30 minutes and grew it with every upload; `test:browser` still checks every page.

## Video archive and video sitemap — 2026-12-26

- Found: `public/video-sitemap.xml` was an empty urlset, and `/social` kept only the 16 newest posts, so no video had an indexable page on the site. Fix: `src/data/video-archive.json` (backfilled from 182 feed versions by `tools/backfill-video-archive.mjs`), watch pages at `/social/videos/<slug>/`, the video sitemap written by `tools/generate-sitemap.mjs` through `tools/video-sitemap.mjs`, and the site clock merging new videos (`archiveVideos` in `worker/src/social-feed.js`). Test: `tools/test-video-archive.mjs`, ledger entry `video-archive-keeps-every-video-with-a-sitemap-entry`.
- Failed backfill: a hashtag stuck to a word (`trend ✨#shorts`) left "shorts" in titles and slugs. Fix: strip every `#tag`, not just space-led ones.
- Failed build: `src/lib/page-flow.ts` had no "where next" links for the watch pages. Added `video-entry`.
- Failed build: `social.astro` already declared `listed`; the import is now `joinNames`.
- Failed `test:worker`: the Worker served the watch pages `noindex, follow`. `isIndexablePath` now accepts `/social/videos/<slug>/`.
- Failed `test:worker`: thumbnail fetches doubled a run's image downloads (6 against 3). The archive now reuses the bytes the feed just downloaded and shares the remaining budget.
- Failed audit: the inventory didn't know the watch pages; the page script was hoisted after `</html>` (moved to `/assets/js/video-player.js`); five pages had too few keywords; same-captioned videos had duplicate titles and descriptions (the date and platforms now tell them apart, and the long caption is shortened before them).
- Failed `test:delivery`: `site-display.min.css` was already stale against its source on main; regenerated.
- `indexing-surface`: the watch pages come and go like blog entries; `video-sitemap.xml` is compared for presence, and its entries by the new test.
- After: `test:delivery` 280, `test:worker` 499, `test:built` 4030, audit passed (248 canonical pages).
## Admin console page-by-page sweep — 2026-12-26

- Method: every console page loaded and every safe post form submitted with Playwright against `wrangler dev` and a local `creator-site` database (all 14 migrations), plus the built Worker in Miniflare with a stand-in site Worker (`test:built`).
- Failed: the dashboard showed "All clear. Nothing is waiting on you." while the site Worker, monitors or content report couldn't be read, and "Scheduler: Not set up" when the read failed. Fix: `admin/src/pages/admin/index.astro` lists what couldn't be read.
- Failed: Guestbook reported an unreachable site Worker as "That message had already been dealt with" (200); Connections as "That platform wasn't recognised" (200); Reports delete as "couldn't be deleted" (200); the test report's failure was 200; Webhooks "Send what is due" threw a generic 500. Fix: each tells unreachable (502) from already handled; `guestbook.astro`, `connections.astro`, `reports.astro`, `webhooks.astro`.
- Failed: Social feed and Platform integrations showed `failure.message` for any status: locally the raw code `signed_out`; a thrown fetch error's text would show the same way. Deploys showed any message below 500, including codes. Fix: `failureText` in `admin/src/lib/backend.js` shows only the site Worker's sentences on 400/404/409/410/413/422/429, never a bare code or a status line.
- Failed: `seo.astro` sent IndexNow for any unrecognised `do`. Fix: the form sends `do=indexnow`; missing `do` still means IndexNow (older pages), anything else is 400. Google failures now keep a 400/403/502 status instead of 200.
- Failed: deleting a monitor, an incident or a webhook channel redirected with no confirmation; a channel was deleted even when `/notify/clear` failed, leaving its sealed address in KV. Fix: `?deleted=` confirmations (ids validated before echoing); the channel is kept and the page says so when the address can't be cleared.
- Partial: connection instance labels could be added but not renamed or deleted, and adding showed nothing. Fix: rename and delete on `connections/instances/[id].astro`, its POST route in `permissions.js` (`connections.instance.update`), CSRF-checked and audited; `?added=` confirmation.
- Failed: System accepted an unknown action silently. Records pages said "couldn't be reached" on a 401. The middleware's refusal page used inline `style` attributes (rule 28). All fixed.
- Failed (`test:layout` once the local database had the 53 registry monitors and a day of checks): `/admin/` 336–395 px wide at 320–390 px. Causes: `TrendChart` hover columns reached past the plot with a single day of data; `.rows .state` shrank below its nowrap text. Fix: columns clamped to the plot; `.rows .state { flex: none }`. The earlier passing run had an empty database.
- First test run after the label work: the new instance test counted `connections.instance.create` rows written by an earlier test; it now filters by the instance's id. A file written to `connections/[id].astro` instead of `connections/instances/[id].astro` failed `test-actions.mjs` and the build; moved.
- After: admin `test:unit` 68, `test:built` 108, `npx wrangler deploy --dry-run` ok, `test:layout` 54 pages × 11 sizes pass; crawl of 280 console addresses: one H1 each, no script errors.

## Audit follow-up: connectors, recovery, console actions — 2026-12-25

- Failed live (`jobs` table): `google-index-coverage` "error is not defined": `inspectSitemapBatch` had `catch {` and then read `error`. `google-reporting` "Google authorization failed; check the service account key": a cause outside the two known messages, hidden. Fix: bind the error; `googleDiagnostic` names a missing token, a timeout and a network failure; `normaliseKey` accepts the whole service account JSON or escaped `\n`. Test added in `test-site-jobs.mjs`.
- Failed live: social-metrics `kick credential_rejected` (Kick token endpoint `invalid_client`). Configuration, not code: reset `KICK_CLIENT_SECRET`.
- Registry: YouTube statistics `requires_scope` with the key saved. New capability field `needsKey` (validated), resolved by `integrationRows`; test `admin/tools/test-integrations.mjs` (run with `tools/json-hook.mjs` so Node can import the accounts JSON). Instagram profile and posts set to `unverified` until the new login connects.
- Failed build: the changelog title was over 60 characters without a searchTitle; shortened.
- Failed: `wrangler d1 export` / API export of `creator-site`: "cannot export databases with virtual tables (like FTS5)". Fix: `astro/tools/d1-backup.mjs` exports the 47 data tables, leaving out the `admin_search` index, its shadow tables and `admin_search_state`. Rehearsal: 18.7 MB copy restored into SQLite, `integrity_check` ok, 44 of 47 tables equal to live counts, the other three append-only logs short only by rows written after the copy. Copy deleted. DEPLOY.md "Recovering the database".
- New `admin/tools/test-actions.mjs`: every post form reaches a POST route, and every literal intent is handled by the target page. First version wrongly matched `/admin/media/orphans` to `[hash].astro`; exact file names now win.
- After: `test:worker` 499, admin `test:unit` 67.

## Admin console layout sweep — 2026-12-25

- Failed (measured with Playwright against `wrangler dev`, every console page at 320–2560 px): the empty/error/setup block `.state` (components/State.astro) inherited the status pill's `.state { display: inline-flex; white-space: nowrap }`, so its heading, paragraphs and code sat in one unwrapped row: pages up to 2112 px wide at 1024, 1280 and 1920 px. Integrations and Menu tables: `.sr-only` labels (position absolute) escaped `.table-wrap`'s overflow, +120 px at 1024. At ≤390 px: `.rows li` items, `/admin/webhooks/channels/new` (fieldset min-content, grid track), `/admin/connections/instances` (select min-content in a grid track).
- Fix (admin/src/styles/admin.css): pill rule scoped to `.state:is(.up,.down,.degraded,.unknown,.paused)`; `.state` wraps (`overflow-wrap: anywhere`); `.table-wrap { position: relative }`; `.rows li > *` and `.check > *` may shrink; `fieldset { min-inline-size: 0 }`; `.stack` and `.field` use `minmax(0, 1fr)`; inputs `max-width: 100%`.
- New: `npm run test:layout` (admin/tools/check-layout.mjs), 54 pages × 11 sizes against `npm run preview`; passes. Public site measured on 10 routes × 11 sizes: no page wider than its window (the only hit was the closed language menu's hidden list, which fits when open).
- Configuration found missing and set on the creator Worker: `DRAFT_PREVIEW_KEY` (random, generated where it was saved) and `CF_WEB_ANALYTICS_SITE_TAG`. Still missing: `CF_ANALYTICS_TOKEN`.
- After: admin `test:unit` 62, `test:built` 102, dry run, `test:layout` pass.

## TikTok posting: identity check 401 — 2026-12-25

- Failed live: Connect TikTok posting ended "TikTok posting identity check: 401". The check asked `user/info` for `username`, which needs `user.info.profile`; the posting app has `user.info.basic` and `video.publish` only.
- Fix: `tiktokpost.identity` asks for `open_id,union_id,display_name` and is matched (`sameAs: 'tiktok'`) to the TikTok connection's `union_id` and username (`verifySameAccount` in admin-connections.js, and the console's provider check). No TikTok connection, or another account, stores nothing. New test covers all three; `test:worker` passes.
- Also seen live: Instagram's sign-in through "Sammy Site Social" now succeeds with all three permissions, then stops at "No Instagram professional account is linked to the Pages you granted". That is account setup in Meta (Creator account, linked to the Page, Page ticked at consent), not code.

## Meta logins reworked to Sammy's two new apps — 2026-12-25

- Replaces the same day's Instagram Login change: Meta's "API setup with Instagram login" also needs a business portfolio. Sammy made two apps without one: "Sammy Site Social" (Business type, Facebook Login for Business configuration with a user token) for Instagram, and "Sammy Site Login" (Consumer, classic Facebook Login) for Facebook.
- Worker secrets set through the Cloudflare API: `INSTAGRAM_LOGIN_CLIENT_ID`, `INSTAGRAM_LOGIN_CLIENT_SECRET`, `INSTAGRAM_CONFIG_ID` (named so, because the old plain variable `INSTAGRAM_LOGIN_CONFIG_ID` still holds the old app's value under `keep_vars`), `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`. Removed: `FACEBOOK_LOGIN_CONFIG_ID`, `INSTAGRAM_CLIENT_SECRET`. The plain variables `INSTAGRAM_CLIENT_ID` and `INSTAGRAM_LOGIN_CONFIG_ID` are left for Sammy to delete in the dashboard; nothing reads them.
- Code: Instagram sends `config_id` and no scope, makes the user token long-lived, finds the Page whose `instagram_business_account` is @akasammythepuppy, and keeps that Page's token (`tokenType` `PAGE`, `pageId`). Facebook asks for `public_profile` only, has no fixed account (`account: null`; the console's check passes with whoever signed in). The feed's Facebook posts read `/{pageId}/posts` with the Instagram grant. All graph.instagram.com and api.instagram.com calls were removed again.
- After: `test:worker` 497.

## Instagram and Facebook Page off Facebook Login for Business — 2026-12-25

- Problem: Connect for Instagram and Facebook Page always opened Meta's "Log into business tools" screen, even after `FACEBOOK_LOGIN_CONFIG_ID` was switched from the system-user configuration to the user-token one. Every Facebook Login for Business configuration goes through it, and Sammy's accounts cannot use a business portfolio.
- Change (`astro/worker/src/admin-connections.js`): Instagram uses Instagram Login (`instagram.com/oauth/authorize`, `api.instagram.com/oauth/access_token`, `ig_exchange_token`, `/me` checked against @akasammythepuppy), stored with `tokenType` `INSTAGRAM_LOGIN` and extended with `ig_refresh_token` a week before expiry (`refreshMarginSeconds`; refresh no longer needs a refresh token when the provider extends the access token itself). Facebook Page uses classic Facebook Login with `scope` and no `config_id`, its own app (`FACEBOOK_CLIENT_ID`/`SECRET`), the user token made long-lived before the Page token is taken, and the Page token's own expiry read with `debug_token`. `config_id` is now sent only when a platform declares `configIdVar`. The feed (`social-feed.js`) and counts (`social-metrics.js`, `tools/poll-social-feed.mjs`) read `graph.instagram.com` for `INSTAGRAM_LOGIN` grants; an old business grant still reads `graph.facebook.com`. Rejected Meta's JavaScript SDK as the route: the console allows no third-party scripts (AGENTS rule 28), and the redirect flow needs none.
- Failed first: `npm run build` refused the changelog entry (summary over 160 characters with no description); shortened.
- After: `test:worker` 498 (new: Instagram's own login, the token extension keeping its account, classic Facebook Login without `config_id`), admin `test:unit` 62, `test:delivery` 269, `build`, `test:built` 3106, audit 171 pages. Not yet tried against Meta: needs the new app's IDs and secrets on the Worker.

## TikTok posting app: URL-prefix verification file — 2026-12-25

- Then added TikTok's separate domain verification file at the root, `astro/public/tiktokhGxsjirWQIu6Z54Qgo5rRlG9hLOvtMQL.txt`.
- Then the sandbox app's domain file, `astro/public/tiktokz2CKvwya04HcN9UqDbVBd5Cz1kZz97G4.txt`.
- Failed: TikTok's sandbox reported "could not be verified" for `https://akasammythepuppy.me/autopost/`. It checks the URL prefix, so it looked under `/autopost/`, not the root. Fix: the same file copied to `astro/public/autopost/`.
- At Sammy's request, the root copy of the sandbox file was then removed; only the `/autopost/` copy stays.
- Then the sandbox's own domain file at the root, `astro/public/tiktokFux5H998hkZIay0PvvBCyV3vD0vF9waZ.txt`.

- Added `astro/public/autopost/tiktokXFaEzADJwJ2MoAKPNB91qQ0lNkg71DuM.txt`, TikTok's file as Sammy supplied it, so the Content Posting API can verify `https://akasammythepuppy.me/autopost/`. Built copy checked in `dist/autopost/`.
- Failed first: `tools/audit.py` refused the changelog entry with two keywords (needs 3–12); added a third. After: `test:delivery` 269, `build`, `test:worker` 497, `test:built` 3094, audit 170 pages.

## TikTok LIVE wording on Work, Live and Schedule — 2026-12-24

- Approved by Sammy from the design audit's copy list. Changed: Work's Streaming buttons (Watch on TikTok LIVE first, then Twitch, YouTube, schedule), Schedule's subscribe links (TikTok LIVE first), Live's "durable reference" sentence (names TikTok LIVE), the feed kickers on Home and Work and the home feed paragraph (TikTok, Bluesky, YouTube: what the feed shows while Instagram is unconnected), and Work's "refreshed by GitHub Actions" (the site's own scheduled job since 2026-12-02). Five new segments translated into seven locales; `source.en.json` edited by hand for only these segments.
- If Instagram is connected later, the home row puts it before YouTube (`SOCIAL_HOME_PLATFORMS`) and the kicker will need changing back.
- After: `test:delivery` 269, `build`, `test:worker` 497, `test:built` 3082, `tools/audit.py` 169 pages; checked `dist/de/work/`, `dist/ja/schedule/` and `dist/work/` for the new labels.

## Console build failed on deploy: a site-only package — 2026-12-24

- Failed on main (8715e02): Workers Builds for `akasammythepuppy-admin` and `Validate admin console + Worker`. The creator Worker deployed. Causes: `admin/src/pages/admin/analytics.astro` imported `RANGES` from `astro/worker/src/web-analytics.js`, which imports `@foulfoxhacks/ametherian-http` (installed only in `astro/`), so the console's bundle could not resolve it; and `admin/tools/test-forms-inbox.mjs` imported `site-jobs.js`, which loads every job's modules (`social-metrics.js` needs the same package). Locally both passed because `astro/node_modules` was installed beside `admin/`.
- Fix: `RANGES` moved to `astro/worker/src/web-analytics-ranges.js` (no imports), re-exported by `web-analytics.js`; the forms test reads the retention job's schedule from the source of `site-jobs.js`. Reproduced CI by moving `astro/node_modules` aside: before, `test:unit` 57/58 and the build failed; after, `test:unit` 62, `build`, `test:built` 102. Site `test:worker` passed after the change.
- Lesson: run the console's checks without `astro/node_modules` before pushing a change that imports site Worker modules into the console.

## Deploying the admin console phases and the design audit — 2026-12-24

- Created the R2 bucket `creator-media` (ENAM) with Sammy's approval. Applied migrations 0011–0014 to the remote `creator-site` database through the D1 query API (every statement `CREATE ... IF NOT EXISTS`) and recorded them in `d1_migrations` (ids 11–14); all 18 new tables were confirmed in `sqlite_master`.
- Wrangler is not signed in from this container, so the console was not deployed by hand first (rule 29). Both Workers deploy from the same push through Workers Builds; until the console's build finishes, the newly forwarded console paths can answer the console's 404. No public route is affected.
- Merged main (baf4b8a from another session fixed the same split-scene overlap). Failed check: `test:delivery` failed "no authored stylesheet carries a declaration that cannot apply": both fixes set `column-gap` on `.split-scene`. Fix: removed main's copy (line 1182), which the audit's rule overrode. Then "a rebuild that changes no content changes no date" failed until `npm run prebuild` regenerated `route-lastmod.json`.
- After: `test:delivery` 269, `build`, `test:worker` 497, `test:built` 3070, `tools/audit.py` 168 pages; console `test:unit` 62, `build`, `test:built` 102. `test:browser` and `test:a11y` were stopped before finishing locally on the merged tree; CI runs them.

## Merging the four admin console branches — 2026-12-24

- Merged forms and inbox (0011), media library (0012), SEO (0013) and content workflow (0014). Conflicts were list additions (`CONSOLE_PATHS`, `permissions.js`, `navigation.js`, `SITE_JOBS`, the `test:*` scripts, `site-db.sql`, the README phase table, `admin.css`, `admin-report.mjs`, the editor page); both sides were kept. Two joins lost a closing `});` in `admin/tools/test-built.mjs` and one a missing comma in `navigation.js`; fixed before the first run.
- Failed check: after merging SEO, `test:worker` failed 1 of 496: "scheduling rewrites only the schedule" — `rescheduleText` (content workflow) passed the entry's existing share image back through `readEntryForm`, whose new image check (SEO) needs a width and height the scheduler never sends: "The image’s size is unknown." Fix: the scheduler's form leaves `image`, `imageAlt`, `imageWidth` and `imageHeight` out, so `serializeEntry` keeps them as written. 17 of 17 and 496 of 496 after.
- After the merge: console `test:unit` 62, `build`, `test:built` 102, `wrangler deploy --dry-run`; site `test:delivery` 269, `build`, `test:worker` 496, `test:built` 3034, `tools/audit.py` 165 pages.

## Admin console forms, inbox, spam scoring and retention (phase 6) — 2026-12-24

- Added: `worker/src/forms.js` (form definitions, `POST /api/forms/<slug>`, spam scoring, blocklists, inbox list, retention), migration `0011_forms_inbox.sql` mirrored in `tools/site-db.sql`, the `FORMS_LIMIT` rate limit (namespace 4105), the daily `inbox-retention` site job, backend operations `GET /inbox/retention` and `POST /inbox/purge`, an `inbox` count in `/counts`, and console pages `/admin/inbox`, `/admin/inbox/settings`, `/admin/forms`, `/admin/forms/<slug>` and `/admin/forms/blocklists`, forwarded by a new `CONSOLE_PATHS` entry.
- Failed check: the first run of `tools/test-forms.mjs` stopped at import: `worker.js` reads `.astro/csp-scripts.json`, which only a build writes. Not a code fault; `test:worker` runs after `build` in the documented order, and it passed once built.
- Failed check: the retention test failed with `no such column: "$.message"`: the test's own SQL put the JSON path in double quotes, which SQLite reads as a column name. Fix: single quotes in the test; 18 of 18 passed.
- Failed check: the console's `test:built` failed 1 of 81. "a label is never markup" matched `<i>message</i>` inside an input's `value` attribute, where Astro leaves `<` as is and the browser reads it as text. Fix: the test now looks for the label outside an attribute; 81 of 81 passed.
- After: console `test:unit` 45, `build`, `test:built` 81 (`test-built.mjs` 64, `test-built-secrets.mjs` 17), `wrangler deploy --dry-run`; site `test:delivery` 266, `build`, `test:worker` 462 (18 new in `test-forms.mjs`), `test:built` 2995, `tools/audit.py` 162 pages. The indexing snapshot was rewritten for the new changelog entry. `test:browser` and `test:a11y` were not run locally.
- Needs the coordinator before deploy: apply migration 0011 to the remote `creator-site` database, and deploy the console by hand before pushing, because `CONSOLE_PATHS` changed. Until 0011 is applied the pages and the job say they are waiting for it and `/api/forms/*` answers 503. No form is on a public page; that is Sammy's call.
## Admin console media library (phase 4) — 2026-12-24

- Built: `/admin/media` (grid or list, search by name or alt text, filters by type, use and alt text), each image's page (alt text, addresses, where used), `/admin/media/orphans` (unused images, deleted behind a second click and only after the build report is read again), `/admin/media/settings` (set-up and the size limit as a meter), `POST /admin/api/media/upload` and `GET /admin/api/media/file/<hash>`. Checks and storage in `worker/src/media.js`, shared by both Workers; public `/media/<hash>` served by the site Worker; migration 0012 (`media_items`, `media_variants`, `media_settings`); R2 binding `MEDIA` (bucket `creator-media`) on both Workers.
- Found while designing: `run_worker_first` keeps `/*.png`, `/*.jpg` and `/*.webp` from the Worker at any depth (`WORKER_SKIPS`), so `/media/<hash>.png` would have gone to the asset layer and answered its 404 page. Public addresses carry no extension; the content type comes from D1, and `test-media.mjs` checks that `/media/<hash>.png` is not an address.
- Failed check: the first console `test:unit` failed 1 of 40: "the sidebar has the spec's groups" expects exactly seven groups, and the library had been added as an eighth, Media. Fix: the three Media pages sit under Content, and the test is unchanged.
- First run of `tools/test-media.mjs` before a build failed to load the Worker (`.astro/csp-scripts.json` missing). Not a fault: `test:worker` runs after `build`, as AGENTS.md rule 9 orders. After the build it passed.
- After: console `test:unit` 45, `build`, `test:built` 84, `wrangler deploy --dry-run`; site `test:delivery` 266, `build`, `test:worker` 457, `test:built` 2995, `tools/audit.py` 162 pages, `wrangler deploy --dry-run` (both list `env.MEDIA (creator-media)`). Not run: `test:browser`, `test:a11y`; nothing tried against a real bucket.
- Needs doing before deploy: create the R2 bucket `creator-media`, and apply migration 0012 to the remote `creator-site` database. A deploy with the `MEDIA` binding fails while the bucket doesn't exist. The bindings and `CONSOLE_PATHS` changed, so the console is deployed by hand first (DEPLOY.md). The crawler-signal snapshot and `public/sitemap.xml` were rewritten for the new changelog entry only.
## Admin content workflow, taxonomy, menu builder and analytics — 2026-12-24

- Built: review states, saved views, bulk actions and signed draft previews (phase 3b), tags, category descriptions and merges and the menu builder (phase 5b), and the Analytics page (phase 9b). Migration 0014 adds seven tables and is mirrored in `tools/site-db.sql`. The navigation moved into `src/data/site-menu.json`; `src/lib/site-chrome.ts` still renders it and now escapes labels and addresses, and `test-site-chrome`, `test-navigation` and `test:built` show the header and footer markup unchanged.
- Failed check: the first `test:worker` stopped on a missing `.astro/csp-scripts.json`. It was run before `build`, against the order in AGENTS.md rule 9; after the build it ran.
- Failed check: `test:delivery` failed 1 of 266, "a rebuild that changes no content changes no date" (23 routes), because `site-chrome.ts` changed and `site-menu.json` became a shared input in `tools/route-lastmod.mjs`. Fix: the build regenerated `tools/route-lastmod.json` (hashes only; every date was already 2026-12-24); committed.
- Failed check: the new `tools/test-content-workflow.mjs` failed 3 of 17 on its first run. `checkTag` named the slug, not the label, for a label that differs only by case (labels are now checked first). The committed `site-menu.json` was not byte-identical to what publishing writes (rewritten with `serializeMenu`, so a publish of the same menu commits nothing). The tampered-link case changed the signature's last base64url character, which carries two unused bits, so it sometimes still verified (it now changes the first). Then 17 of 17, three runs in a row.
- After: `test:delivery` 266, `build`, `test:worker` 461, `test:built` 2995, `tools/audit.py` 161 pages; console `test:unit` 42, `build`, `test:built` 85, `wrangler deploy --dry-run`. `test:browser` and `test:a11y` were not run locally.
- Not verified: the Git data API commit (bulk schedule, unschedule, delete; category merge) and the Web Analytics GraphQL query have only been run against stubs, not GitHub or Cloudflare. Needs, before deploy: migration 0014 applied to the remote `creator-site` database, the console deployed before the site Worker (new `CONSOLE_PATHS`), and for previews and analytics the keys named on the Keys page.

## Admin console SEO (Phase 7) — 2026-12-24

- Built: the editor's Search and sharing panel (`admin/src/components/SeoPanel.astro`), Content quality, Structured data, Sitemap and Link checker pages under `/admin/seo/`, the shared checks in `worker/src/seo-checks.js`, the `seo-links` site job (`worker/src/seo-links.js`) and migration `0013_seo_entries_links.sql` (not applied remotely). The build report (`tools/admin-report.mjs`) now adds structured-data checks, heading problems and missing alt text per page, `sitemapEntries` with lastmod, the share-image list with sizes, and per-entry heading and alt-text details. `report.json` grew to about 570 KB.
- Failed check: console `test:unit` failed 1 of 40, "system inventory includes all current creator jobs": it counted 16 registered jobs and the new `seo-links` made 17. Fix: the test counts `JOBS.length` and names `seo-links`, so a job added in parallel doesn't break it again.
- Failed check: site `test:delivery` failed 1 of 266, "the publisher needs nothing installed": `entries.js` now imports `./seo-checks.js` for the share-image path rule. That module imports nothing, so the test's list of local modules now includes it and checks it too.
- Failed checks in the new console tests, all mistakes in the tests: the fixture's search title is 18 characters, not 20 or 17; Astro keeps `<` unescaped inside a quoted attribute, so the alt-text assertion looks for `value="A <square>"` and the markup check ignores attribute values; the duplicate-title fixture first used a title no other entry had.
- Failed check: after the build, `test:delivery` failed 1 of 266, "every check wired into test:delivery and test:built appears in the ledger": the new `test-structured-data.mjs` had no row. Fix: a `built-structured-data-passes-the-console-rules` row in `tools/regression-ledger.json` and `REGRESSION-LEDGER.md` regenerated; 269 of 269 passed.
- Checked against the real build before adding the gate: every one of 238 built pages passes the structured-data rules (warnings only: 36 WebPage nodes without `isPartOf`, 8 ProfilePage nodes without a description), no heading-order or alt-text problems; across 131 entries, 38 use their summary as the description and 7 are under the word guide. `tools/test-structured-data.mjs` (in `test:built`) now holds every page to no failures.
- Link-checker budget: the first draft wrote one D1 statement per link; Workers Free allows 50 D1 queries per invocation and the clock runs every job in one. Rewritten with `json_each` set-based inserts and one upsert for results: the test counts at most 20 queries a run, and 2 pages, 10 asset checks and 2 outside requests at most.
- After: console `test:unit` 50, `build`, `test:built` 83, `wrangler deploy --dry-run`; site `test:delivery` 269, `build`, `test:worker` 448, `test:built` 2998, `tools/audit.py` 162 pages. `indexing-surface.mjs --write` added only `/changelog/admin-seo-panel/`. `test:browser` and `test:a11y` were not run locally.

## Device matrix and design audit — 2026-12-24

- Asked by Sammy: desktop, tablet and phone checks and a full design audit before fixing. 35 routes (the nine canonical ones, every other built page, one blog post, one changelog entry, `/de/`, `/ja/about/`, the 404) at 15 viewports from 320×568 to 2560×1440, dark and light, reduced motion, `content-visibility` forced visible, lazy images scrolled in: 1,050 loads. Cookie banner, phone menu, language menu and Display settings opened at every size; keyboard order walked on three pages; text-at-edge and cut-off-scroller passes; 307 internal links requested. Findings and recommendations: `astro/DESIGN-AUDIT.md`. None of these faults was sideways overflow, so `test:browser` and `test:a11y` passed through all of them.
- `/` 1024–2560px: the four split scenes' cards covered their photos (photo columns 1–7, card 6–12: 210px at 1366, 296px at 1920), the overlap Sammy reported at 1920px this morning; the restore to e627f89 brought it back. Fix (`site-home-v19.css`, ≥64.01rem): photo 5 columns, card 7, `column-gap: 1.5rem`. After: no overlap at 1194/1366/1920.
- `/` about 1194–1500px: "DEVELOPMENT" (7.02em) split as "DEVELOPMEN / T" at 1366px: the card's text column is narrower than 7.02 × 5.6rem. `test-text-fit` ran at 1024 and 1440 only, either side of the break. Fix: the card is an inline-size container and its H2 is `clamp(3.7rem, 13.8cqi, 5.6rem)` (84px at 1366, still 5.6rem at 1920). `test-text-fit` now also runs at 1366px.
- Every page, phone menu open (320–928px): page text showed through the menu's links in both themes. Cause: 98–99% opaque backgrounds (`#070512fa`, `#120c14fa`, `#070302fc`, `site-v18.css`). Fix: opaque.
- Display settings at 320 and 360px: "Default" ran out of its text-size box (about 25px of room at 320). Fix (`site-display.css`, under 25rem): radio above the word.
- `/accounts/`, `/social/`, `/timeline/`, every width: the breadcrumb sat at top 0, x 0, under the fixed header. Cause: `ProjectDocument.astro`'s `records-shell` had no header clearance or gutter (the project and media-kit shells get theirs from their own stylesheets). Fix (`flow-records.css`): header padding and the flow gutter on the breadcrumb.
- `/community/` 1024–1500px: the fourth "Sometimes…" line was cut off behind a scrollbar (1,494px in 1,312px at 1366). Fix (`flow-community.css`, ≥64rem): the four items share the row.
- `/schedule/` up to 640px: "Public agenda" at x 0 (the calendar shell bleeds .6rem past the gutter). Fix: .6rem label padding.
- Guard: `tools/test-layout-guards.mjs` (43 checks, in `test:a11y`) covers all of the above except the heading, which `test-text-fit` covers at 1366px. Not run against the old CSS; each check reads the value that was wrong (overlap, alpha, breadcrumb top, label box, scroll width, label left).
- Capture mistake, not a site fault: the first scan did not scroll, so lazy images and the home photos looked missing in full-page captures. Re-run with a scroll-through. Sticky photos and fixed corner buttons still draw at the first-screen position in full-page captures; checked in viewport captures.
- No suite failed in this change. After: `test:delivery` 266, `build`, `test:worker` 444, `test:built` 2995, `tools/audit.py` 162 pages, `test:a11y` (responsive 0 failures of 488, text fit 240 routes at six widths, themes 240 routes, header fit 136), `test-layout-guards` 43, `test:browser` (161 routes, 0 failures, and its eight page checks) on the build before this entry was added.
- Not changed, needs Sammy: `/work/` "Watch on Twitch" first and "refreshed by GitHub Actions"; `/live/` description and its "durable reference for the official Twitch and Kick destinations"; `/schedule/` offers Twitch and Kick links but no TikTok LIVE link; phone touch targets under 44px; corner buttons over content on phones.
## Autopost Bluesky sign-in check — 2026-12-24

- Live state, read from Cloudflare: migration `0010_autopost_log.sql` applied 2026-12-24 12:26 UTC; `jobs` row `autopost` every 5 minutes, last status ok, "Nothing due."; `autopost_log` empty. Worker secrets hold `BLUESKY_IDENTIFIER` and `BLUESKY_APP_PASSWORD` (names only read); no X keys, no `tiktokpost` grant; FEEDS has no `autopost:paused`. The week `2026-12-28.json` holds 33 posts (Bluesky 33, X 31, TikTok 7), first 2026-12-28 09:30 New York.
- Gap: nothing proves the app password works before Monday. Added `blueskySignInCheck` (`worker/src/autopost.js`): while nothing is due, `createSession` once per 24h, result `{at, ok, detail}` in FEEDS `autopost:bluesky-signin`, and the job line names the result and the next post. Without FEEDS (tests) the line stays "Nothing due.".
- Failed check and fix: the new test's third run (24h later) fell after its post's time, so the run tried to send and threw "1 failed". The test post moved to 2026-12-30.
- After: `test-autopost` 14, `test:worker` 445.

## Split-scene overlap on the restored December 18 layout — 2026-12-24

- After 8f78e56 restored `site-home-v19.css` to e627f89, the desktop split scenes overlapped again (visual `1 / 8`, card `6 / 13`; at 1920 × 873 visual 72–1108px, card 812–1848px). Fix, kept to the overlap: visual `1 / 6` (media-first) or `8 / 13` (copy-first), card unchanged at seven columns, `column-gap: clamp(1.25rem, 2vw, 2rem)`, and the heading's negative `margin-left` removed. Sticky photo, tilt and all December 18 sizes kept. After: visual 72–793px, card 825–1847px; home 8,789px at 1920 (unchanged).
- The restore also reverted two fixes that were not part of the reduction; they are re-applied: `.feed-heading` desktop rows (kicker above the H2, plus a spare `1fr` row so the H2's height does not pull the two paragraphs apart; the first try without it left a 60px gap between them) and `.schedule-subscribe` `gap: 0 …`.
- Failed check and fix: `tools/audit.py` refused the new changelog entry ("needs 3-12 specific keywords"; it had two). A third was added.
- After: `test:delivery` 266, `build`, `test:worker`, `test:built`, `tools/audit.py` 162 pages passed.

## Layout restored to December 18; home feed and live copy — 2026-12-24

- Reported by Sammy: "the page reduction broke the actual site", asking for the unbroken version back. The reduction was eight commits from 549b614 (2026-12-18 18:49 UTC) to 9e9b0ea (2026-12-24): smaller hero and headings, square phone photos, one-screen sections, copy folded behind Show more, one heading scale, and fixes for what those broke. `git log` showed no other commit touching the same stylesheets, `home.html`, `site-v18.js` or `layout-safety.ts` in that range, so all of those files went back to e627f89 (2026-12-18 07:18 UTC). Re-applied on top: the 320–390px header rules (549b614, `site-display.css`), the footer room for the corner buttons (549b614, `site-v18.css`), and the NOW label and phone language list (d95931b). Kept untouched: `page-topics.ts` primaryImageOfPage, the changelog month grouping (`content-v1.css`, `changelog/index.astro`).
- Found while auditing the home page: Watch me live still called Twitch the main live place and linked Go watch to Twitch, after the TikTok LIVE change. The home feed row showed one video twice (TikTok and YouTube cross-post with the same caption). Fix: copy and link to TikTok LIVE, translated into seven languages; `socialHomeItems` in `feed-render.js` skips a post whose caption matches a card already in the row, `check-feed-delivery.mjs` uses it, and `site-v18.js` picks the same way from `sources` instead of hard-coding Instagram. `llms.txt`, `live.md`, `schedule.md` and the `live.md` template in `update-live-status.mjs` named Twitch as primary; they now name TikTok LIVE.
- Failed check: `test:built` failed 1 of 2971: "no script writes 'Show more'" (CLIENT_STRINGS in `tools/i18n.mjs`). Fix: removed the two strings; passed.
- Failed check: `test-text-fit` found "PearConnect's" (entry added 2026-12-22) split at 320px in a changelog title at 41.6px, once the Dec 19 heading scale was gone. Fix: `.content-article header h1` 2.15rem under 24rem in `content-v1.css`. The first re-run still measured 41.6px because the stylesheet is bundled at build time; after a rebuild, 34.4px and text fits on 239 routes.
- Failed check: `test-header-fit` failed "/: a corner button covers the footer's last row": the footer padding from 549b614 lives in `site-v18.css` and had been reverted with it. Fix: re-added; 136 checks passed.
- After: `test:delivery` 266, `build`, `test:worker` 444, `test:built` 2983, `tools/audit.py` 161 pages; text fit 239 routes, themes 239 routes, header fit 136; `test-responsive-a11y` 0 of 486 on the final build; `test:browser` passed.
- Not changed, needs Sammy: the feed kicker and paragraph say "TikTok, Instagram, and Bluesky" while Instagram is not connected and YouTube fills the third card.

## Admin console domutils audit and TikTok search row — 2026-12-24

- Failed check: `Validate admin console + Worker` failed on main (11c110d) at "Audit production dependency graph": 6 high-severity advisories against domutils <=4.0.2. The 2026-12-22 fix added `overrides.domutils = 4.1.2` to `astro/` and `dev/` only. Fix: the same override in `admin/package.json`. Only domutils, dom-serializer, domhandler, domelementtype and entities changed in `admin/package-lock.json`; `astro/worker/src/generated/dependency-inventory.js` was regenerated. `npm audit --omit=dev --audit-level=high` in `admin/` reports 0.
- Failed check, found while checking that fix: the console's `test:built` failed 1 of 77. Searching the integrations page for "tik" now shows two rows (TikTok and the new TikTok posting) where the test expected one. This would have failed in CI once the audit passed; the audit step stopped the job before it ran. The test now expects two rows and names TikTok posting.
- After: console `test:unit` 40, `build`, `test:built` 77, `wrangler deploy --dry-run`; site `test:delivery` 266, `test:worker` 444.

## Autopost TikTok photo cards — 2026-12-24

- Failed check: the first `test:worker` failed 2 tests after the `tiktokpost` connection was added. "every platform declares what it needs" wanted a `confirm` note on an unproven connection, and the console overview test counted 5 unconnected platforms, not 6. Fix: the connection says what still needs confirming, and the count is 6. Then `test:worker` passed 444 of 444. One autopost rule test used `tiktok` as its example of an unknown platform; it now uses `instagram`.
- After: `test:delivery` 266, `build`, `test:built` 2959, `tools/audit.py` 159 pages and the console unit tests 40 passed. `test:browser` and `test:a11y` were not run locally. Not yet tried against TikTok.
## Home split sections overlapping on wide screens — 2026-12-24

- Reported by Sammy with screenshots of the live home page at 1920px (dark theme): the About card covered the photo, the photo ran below the card, and the heading stuck out past the card. Reproduced on production at 1920 × 873: visual 72–960px, card 664–1848px (296px overlap), photo 1277px against a card ending at 1368px, both rotated (±1deg), heading `margin-left` up to -2.5rem. Cause: the 2026-12-19 desktop grid (visual `1 / 7`, card `5 / 13`), designed as an overlap at laptop width.
- Fix (`site-home-v19.css`, ≥64.01rem): visual `1 / 6` and card `6 / 13` (mirrored for copy-first), `column-gap`, `align-items: stretch`, no rotation, no negative heading margin; padding-inline `max(gutter, (100% - var(--content)) / 2)` on split and links scenes so they line up with the feed.
- Failed attempt and fix: the first stretch let the portrait's natural height set the row (sections 1,282px tall at 1920; page 8,043px). The picture and image are now `position: absolute; inset: 0` in the visual, so the card's text sets the height. After: photo and card share top and bottom on all four sections at 1366, 1920 and 2560px; home 6,410px at 1920 (6,229px live before), 4,935px at 1366.
- Also fixed: `.feed-heading` put the kicker top-right and the H2 bottom-left (explicit rows on desktop; the injected Show more goes to column 2 row 4, checked at 1366 × 768). `.schedule-subscribe` used `gap: clamp(3rem, 8vw, 7rem)` for rows too, about 110px between the kicker and the H2; it is now `gap: 0 …`, with `margin-top: 1.5rem` on the links when stacked.
- Not bugs, found while rendering: blank bands and missing H2s in full-page captures are the reveal and `heading-wipe` animations and `content-visibility: auto`; renders used `reducedMotion: 'reduce'` and forced `content-visibility: visible`. The other main pages showed no layout faults at 1920 dark.
- After: `test:delivery` 266, `build`, `test:worker` 431, `test:built` 2947, `tools/audit.py` 158 pages, `test:a11y` (478 responsive, text fit 235, themes 235, header fit 136) and `test:browser` (157 routes, 0 failures) passed. After merging 7dd97ec (TikTok LIVE and autopost): `test:delivery` 266, `test:worker` 442, `test:built` 2959, `tools/audit.py` 159 pages passed.
- Live, deployed 2026-12-24 12:54 UTC (8d5e4f9): at 1920 × 873 dark, photo 224–818px and card 850–1696px, both 645–1392px; heading inside the card; no first-party console errors; `/`, `/schedule/` and the new entry 200; `robots.txt` byte-identical.

## TikTok LIVE copy and autopost — 2026-12-24

- Failed check: the first `test:built` failed 8 tests. Seven languages reported "published but 82 sentence(s) have no translation", and the crawler-signal snapshot showed 32 differences. Cause of the first: running `npm run i18n:extract` re-read every built page and added 82 project, privacy and terms sentences that were already untranslated before this change. Fix: restore the committed `source.en.json` and change only the sentences of the live, schedule and connect pages this change rewrote; the 82 sentences stay for a translation pass of their own. The snapshot differences were this change's new titles and descriptions, plus changelog entries added since 2026-12-22. It was rewritten with `node tools/indexing-surface.mjs --write`.
- A build re-ran the social-feed image conversion and rewrote `public/assets/data/social-feed.json` and the `social-cache` images. Those files were restored and are not part of this change.
- Autopost: `tools/test-autopost.mjs` (11 tests) is in `test:worker`. `node tools/autopost-queue.mjs --check` (`npm run check:autopost`) fails a week that breaks a rule or a bundle that no longer matches the files. Migration 0010 (`autopost_log`) needs `wrangler d1 migrations apply creator-site --remote` before the deploy; until then the job reports "Waiting for migration 0010" and sends nothing.
- Not run locally: `test:browser` and `test:a11y` (need `npm run preview`).

## NOW label clipped and language list off-screen — 2026-12-24

- Found by a layout scan outside the suites (every element against the viewport edges, clipped text, broken images, console errors; 36 routes at 320/390/768/1024/1440px, local preview). `test:browser` and `test:a11y` (476 responsive, text fit 234 routes, themes 234, header fit 136) passed before the change and caught neither.
- `/about/` at 1280px and wider: `.about-now-label` (`aria-hidden`, `overflow: clip`) measured 240–262px in its 224px rail, so the W was cut and it read "NOV". Cause: the shared watermark size `clamp(4rem, 8vw, 7rem)` suits the vertical MELLO word, not a horizontal word in a 14rem rail. Fix: `.about-now-label` alone caps at 5.75rem (`flow-story.css`). After: 224px in 224px at 930–1920px.
- Every page at 320px: the opened language list ran from -11px to 204px (anchored to the globe's right edge, mid-header). Fix, under 30rem: `.header-tools > .language-menu` is static, so the list anchors to the positioned `.header-inner`; `max-width: 100%` (`site-display.css`). After: 88–304px at 320, inside the viewport at 360/390/479/768px.
- Failed check and fix: the first build refused the changelog entry ("a title over 60 characters needs a searchTitle"); the title was shortened. The first `test:delivery` run, before `prebuild`, failed 4 (stale minified CSS and sitemap dates); after the build it passed 266.
- After: `test:delivery` 266, `build`, `test:worker` 431, `test:built` 2935, `tools/audit.py` 157 pages, `test:a11y` (478 responsive, text fit 235 routes, themes 235, header fit 136) passed; the layout scan reports only the /buttons/ webring image the sandbox cannot reach. Production, before deploy: both flaws reproduce (NOW 262px in 224px at 1440; list at -11px at 320), and the same scan of the 36 routes at 320/390/1024/1440px found nothing else. Deployed with 19ca717 at 11:50 UTC: NOW 224px in 224px at 1440, the list at 88–304px at 320; the scan of the 36 routes at 320/1440px found nothing else; the nine canonical routes and the new entry answer 200 with the full `X-Robots-Tag`; `robots.txt` is byte-identical. Conditional GET still answers 200, not 304: HTML carries no ETag, the known Bot Fight Mode stripping logged above, not caused by this change.

## Header-fit browser and stale display bundle — 2026-12-24

- Failed check: `Validate Astro Cloudflare Worker` failed on every run from 2026-12-23 at "Run responsive, keyboard and print accessibility checks". The responsive (0 of 474), text-fit and theme checks passed. Then `tools/test-header-fit.mjs` threw `browserType.launch: Executable doesn't exist at …/chromium_headless_shell-1243/…`. Earlier runs had stopped at text-fit ("Femboy" split, fixed 2026-12-23), so this check had never run in CI since it was added on 2026-12-18. Locally it passed, because Playwright's bundled browser was installed on the machine.
- Cause: it was the only browser check calling `chromium.launch()` without `channel: 'chrome'`, and the workflow installs no Playwright browsers. Fix: `chromium.launch({ channel: 'chrome', headless: true })`, as in the other checks. `grep "chromium.launch(" tools/*.mjs` now finds no launch without a channel.
- Failed check: on a fresh checkout `test:delivery` failed 1 of 266: "public/assets/css/site-display.min.css is stale". The committed bundle had two derived `.feed-card-no-image` theme rules in an older order. CI and Workers Builds run `prebuild` first, which regenerates the file, so production was unaffected: the served file is byte-identical to the regenerated one. The regenerated file is committed.
- After: `test:delivery` 266, `build`, `test:worker` 431, `test:built`, `tools/audit.py` passed. `test:browser` and `test:a11y` were not run locally. The next workflow run confirms the header-fit launch.
- Live, before this change: 155 sitemap routes 200, 457 internal addresses with no 4xx, no console errors on the nine canonical pages at desktop, and no sideways scroll on `/` at 375px.
- Not fixed here, needs Sammy: the community blog poller has been off since 2026-11-26 (Actions billing), so `mellozone-blog.json` dates from 2026-11-16 and misses the 2026-11-07 Mello Zone post. Instagram is not configured (0 items), and YouTube answers 403 (cached items kept). Kick follower totals have never been collected.

## Home title split mid-word — 2026-12-23

- Failed check: `test:a11y` (`test-text-fit.mjs`) in `Validate Astro Cloudflare Worker` reported "Femboy" split across lines in `h1#home-title` 12 times (1440px in eight languages; 768 and 1024px in /ja/ and /zh-cn/). It failed on every run since at least 2026-12-21; from a08c079 to a4b5562 the domutils audit stopped the workflow before it got there.
- Cause: two width caps in ch, sized for the old 7rem title: `max-width: 8.5ch` in `site-home-v19.css` and `.hero-content h1{max-width:min(9ch,100%)}` in `src/lib/layout-safety.ts`. Since the 2026-12-19 heading scale (64px desktop), 9ch less the second span's 6vw indent was narrower than "FEMBOY", and `overflow-wrap: break-word` broke it.
- First attempt and fix: removing only the 8.5ch rule left the split (11 problems), because the inlined layout-safety cap still applied; found by listing the matched rules in the browser. Both caps are removed. The title takes its column's width; each span is still its own line.
- After: text-fit reports no split title. Locally (Windows Chrome) it also reports nine 1px overflows on `/de/community/` at 320px with larger text, wide spacing and the readable font; that page has no `.hero-content`, and the CI run on the same community code reported none, so it is read as local font rendering, to confirm on the next CI run. `test:delivery` 266 (after prebuild moved the home lastmod), `build`, `test:worker` 431, `test:built` 2899, `tools/audit.py` 154 pages passed.

## domutils advisories — 2026-12-22

- Failed check: `Validate Astro Cloudflare Worker` (and `Validate foulfoxhacks.dev`) failed at "Audit production dependency graph" from a08c079 on: six high-severity advisories published 2026-12-22 against domutils <=4.0.2, reached only through astro → svgo 4.1.0 → css-select 6.0.0 → domutils 3.2.2. `npm audit fix --force` would have downgraded Astro to 5.15.9, so it was not used.
- Fix: `overrides.domutils = 4.1.2` in `astro/package.json` and `dev/package.json`. svgo's css-select selectors (`inlineStyles`, `removeAttributesBySelector`, `removeElementsByAttr`) still work with it; only the svgo branch of the lockfile changed (domutils, dom-serializer, domhandler, domelementtype, entities under it).
- After: `npm audit --omit=dev --audit-level=high` reports 0 vulnerabilities in both; `test:delivery` 266, `build`, `test:worker` 431, `test:built` 2887, `tools/audit.py` (153 pages) passed. Remove the override once svgo depends on a css-select that uses domutils >=4.1.

## Sixteen project records and PearConnect's move — 2026-12-22

- `src/data/projects.json` grew from six to sixteen records, each pinned to the commit it was reviewed at on 2026-12-21. Ten new 20261221 pictures were captured from each project's own site or store listing; SyncifyX has none, so its picture is its README flow drawn as a labelled diagram. Records can state `imageWidth`/`imageHeight`; `src/lib/projects.ts` reads them before its size rules.
- PearConnect's standalone repository and site are gone (404, no answer). Its record, `work.html`, `press.html`, `press.md` and the seven translations now link `foulfoxhacks/betteryts`, where it lives under `apps/pearconnect`.
- Failed check and fix: the first `test:delivery` run failed 8 tests, 6 of them on missing packages (`sharp`, `postcss`, `esbuild`, `css-tree`, the local `@foulfoxhacks/ametherian-http`) because `node_modules` was stale. `npm ci` fixed those. The other two failed because the route dates were stale (`/work/ lastmod is stale; run npm run prebuild`, and the committed manifest no longer matched the content). `npm run prebuild` regenerated `tools/route-lastmod.json` and `public/sitemap.xml`. After both fixes, `test:delivery` passed 266 of 266.
- `tools/test-projects.mjs` now expects the sixteen slugs.

## Blueprint step 1: heading scale, spacing tokens, gutters — 2026-12-19

- Baseline (production, 1536×702 / 390×844 heights; H1 desktop/phone): home 5,437/6,569 (84/55px), about 8,924/12,748 (96/55), work 13,157/17,104 (96/55), connect 5,276/8,426 (112/59), community 8,507/11,135 (92/55). Phone gutters 10px on /work/ and /community/.
- Change: spacing tokens `--space-4…8` and `--type-h1/h2` in `site-flow.css`; `#main-content h1/h2` use them (H1 32→64px, H2 26→36px, 390→1536px). Removed the hero's forced `min-height: 74svh`. Phone `.page-hero-inner/.page-content` and the community/schedule/connect containers use `100% - 2rem` (16px gutters, was 10px). Removed the per-page H1 sizes on /schedule/ and /connect/ (`flow-community.css`, `connect-v20.css`, whose `!important` phone rules had kept /connect/ at 59px after the first pass).
- Failed check and fix: `test-css-tokens.mjs` refused the unused scale steps `--space-1/2/3/9`; only the steps in use are defined.
- After (local preview): home 5,393/6,473, about 8,380/12,436, work 12,926/16,839, connect 5,028/8,145, community 7,873/10,752; every canonical page H1 64/32px and H2 36/26px; phone gutters 16–25px on the nine canonical routes.
- The home page is still about 2.1× the blueprint's 2,500px desktop target; reaching it needs the content restructure that waits for Sammy's approval.
- Checks: `test:delivery` 266, `build`, `test:worker` 431, `test:built` 2863, `tools/audit.py` (151 pages) passed; `test:browser` 0 failures.
- Failed check and fix: `test:a11y` responsive passed (0 of 468) but `test-text-fit.mjs` failed 3 times: the /media-kit/ title's "Media kit" line is `.3em` of the H1 and fell to 9.6px at 320px once the H1 shrank to 32px. Now `max(.3em, .875rem)`; the media kit's own H1 sizes were removed (`media-kit.css`). After the fix: text fit on 230 routes, themes on 230 routes, header fit 136, `test:delivery` 266, `test:built` 2875, audit 152 pages. `test:browser` and the responsive suite ran before this media-kit change and were not rerun.
- Production after deploy (7addad8): heights, H1/H2 sizes and gutters match the preview figures on the five measured pages and /media-kit/; 10 canonical pages at 1366px and 390px (20 visits) all 200 with one H1 and no console errors or failed first-party requests; robots.txt byte-identical; `X-Robots-Tag` index, follow. Lighthouse not run.

## Live review fixes — 2026-12-19

- Production crawl after the 2026-12-19 deploy: 150 sitemap routes at 1366px and the 79 English routes at 390px (300 visits including the language copies at desktop). All 200, one H1 each, no first-party 4xx or failed requests, none slower than 4s. Every visit logged one CSP error: Cloudflare's JavaScript Detections (Bot Fight Mode) injects an inline `/cdn-cgi/challenge-platform/` precursor script at the edge, which the hash-only `script-src` refused.
- Fix: `applyPageHeaders` adds a fresh 128-bit `'nonce-…'` to `script-src` on every HTML response (`scriptNonce()` in `content-security-policy.js`); Cloudflare copies a header nonce onto the scripts it injects. `test-worker.mjs` now asserts one nonce per page in `script-src`, a different one per response and none on non-page files; the live and community policy comparisons ignore the nonce. A `Cache-Control: no-transform` alternative was rejected because it also stops Cloudflare's compression.
- Found and not fixed in code: the same injection, plus Cloudflare AI Search's `agent:*` meta tags, strips the ETag from every HTML page, so conditional requests now answer 200, not the 304 seen on 2026-12-18. `X-Robots-Tag` and robots.txt are unchanged (robots.txt byte-identical). Turning Bot Fight Mode off is a zone decision for Sammy.
- `check:live` failed 8 checks on `www.akasammythepuppy.me` with ENOTFOUND; this environment's network does not allow that host, so the result says nothing about production DNS. Not verified.
- Visual review at 390, 768 and 1366px of the pages changed on 2026-12-19 found: light-theme résumé band strips on /work/ (derived theme maps the band's box-shadow as a shadow; fixed in `site-display.css`), 10px phone gutters on /work/, six stacked skill cards at exactly 48rem, VRChat gallery images too small after the stage was shortened (19rem → 24rem), community blog heading with a 32rem flex basis acting as a height in a column (512px gap), community moments overflowing on desktop, the live player button full-width on phones, the live scene's 2:1 band cutting the face (focus 0.38 → 0.18), and tall avatar cards on tablets. All fixed.
- Checks on this tree: `test:delivery`, `build`, `test:worker`, `test:built`, `tools/audit.py`, `test:browser` (0 failures) and `test:a11y` (responsive 0 of 464, text fit and themes on 228 routes, header fit 136) passed. Not yet checked on production after this change.

## One-screen home sections, folded copy and the monthly changelog — 2026-12-19

- Home sections were resized to fit about one screen below the header. Measured as section height ÷ (viewport − header) on the local build: 1366 × 900 at most 1.04 (feed), 1280 × 720 at most 1.19 (feed), 768 × 1024 at most 0.97, 390 × 844 at most 1.11 (community). The 1280 × 720 feed and the phone community scene still exceed one screen and are not claimed to fit.
- Below 64rem wide or 50rem tall, `site-v18.js` folds each scene's copy after its first paragraph behind a translated Show more / Show less button (`aria-expanded`, `aria-controls`). The folded text stays in the rendered HTML. The label was first "Read more", which sat next to the authored "Read more about me" link; it was renamed.
- The changelog index groups entries in `<details>` by month, newest open. Height 28,686 → 5,483px at 1366 × 900 and 40,273 → 7,989px at 390 × 844. The theme generator added light and contrast rules for the new elements to `site-display.min.css`.
- `tools/build-scene-bands.mjs` writes 2:1 crops of three scene portraits; `home.html` serves them below 64rem. Mobile home image bytes 438 → 263 KB; LCP image unchanged.
- The first band run named the live scene's 720px file `-band-900`; the script now names each file by its real width.
- Inner pages: section headings widened (shared `.section-heading h2` 12ch → 18ch, community headings to 18–20ch), card padding unified on /work/, gallery stage, live player, live hero and community mosaic capped to the screen, the avatar gallery laid out picture-beside-text on phones and press media in four columns. On phones the /work/ capability, project, skill and latest-post grids and the community posts became swipe rows; grids with no links (credentials, experience) stay stacked so no scrolling region lacks a focus target.
- Measurement error found and fixed: /work/ sets `content-visibility: auto` with a 1000px placeholder (`src/lib/layout-safety.ts`), so the first section measurements reported 1.41 screens for seven sections regardless of content. The measuring script now forces every section visible before reading heights. Measured page heights, desktop / phone: work 13,501 → 13,010 / 22,066 → 17,037; community 9,078 → 8,387 / 12,462 → 11,261; live 4,961 → 4,888 / 5,831 → 5,689; avatars 3,479 / 9,321 → 5,569; press 6,686 → 5,880 / 10,434 → 9,409. These were taken before the last change (the phone Mello Zone photo as a 2:1 band), which is not in them.
- `test:delivery` failed once on this round ("the committed manifest should already match the current content", 2 !== 0): the CSS was edited after the last build, so `route-lastmod.json` was stale until the next build. After the build it passed, 266 of 266.
- Checks on this round: `test:delivery` 266, `build`, `test:worker`, `test:built`, `tools/audit.py` and `test:browser` passed. `test:a11y` was first stopped by a container restart; rerun against a fresh preview, it passed: responsive 0 failures across 464 checks, text fit on 228 routes, themes on 228 routes, header fit 136 checks.
- Duplicate check by text shingles: largest overlap 38.5% (/avatars/ inside /work/); no merges or redirects made.
- Checks on this tree: `test:delivery`, `build`, `test:worker`, `test:built` and `tools/audit.py` (149 pages) passed. `test:browser` and `test:a11y` were first stopped by a container restart; rerun against a fresh preview, both passed: browser 0 failures across 150 routes, responsive 0 failures across 464 checks, text fit on 228 routes, themes on 228 routes, header fit 136 checks.

## Layout density, phone header and primary images — 2026-12-18

- At 320px the site name ran under the language button, and at 390px it took three lines. The narrow-screen rules in `site-display.css` still addressed `.header-inner > .language-menu` and `.header-inner > .display-toggle`; both moved into `.header-tools`, so the rules matched nothing. `test-responsive-a11y.mjs` passed throughout, because it starts at 390px and measures overflow, not overlap. The rules now address `.header-tools`, with a smaller step below 360px.
- The fixed Ko-fi and Discord buttons covered the copyright line and the build number at the end of every page. The footer now leaves room under its last row, safe area included.
- New guard `tools/test-header-fit.mjs` (in `test:a11y`, ledger row `phone-header-and-corner-buttons-fit`) checks 320, 360, 390 and 768px and the footer's last row at 375px. Run against a build of the previous commit, it failed on both: "/ at 320px: the name overlaps a header button" and "/: a corner button covers the footer's last row". With the fix it passes 136 checks.
- `/about/` and `/connect/`, in all eight languages, gave `primaryImageOfPage` the page's own 1920 × 1080 WebP as `url` and the 1200 × 630 share card as `contentUrl`. `src/lib/page-topics.ts` merged the page's partial image over the card's object. A page that names its own image now keeps it whole; no built page but the noindex 404 has a `url` and `contentUrl` that differ, and the 404's only lacks `contentUrl`.
- Section heights: the home hero, split scenes, feed and links sections, inner-page titles and heroes, and the shared `--flow-section` rhythm were reduced. Home measured 8,204 → 7,162px at 1366 × 900 and 11,852 → 10,869px at 390 × 844 on the local build. Inner pages changed by 3–250px, because their height is mostly authored text. The 3,500px and 5,000px home targets were not reached and are not claimed.
- Checks on this tree: `test:delivery` 263 passed, `build`, `test:worker`, `test:built` 2,827 passed, `tools/audit.py`, `test:browser`, `test:a11y` (responsive 0 failures across 460 checks; text fit; themes on 227 routes; header fit 136 checks), and `test:lighthouse` locally on 149 routes: performance 96–100, accessibility 100, best practices 96–100, SEO 100, CLS 0, largest LCP 2.7s on the home page. Best practices is 96 on `/buttons/` because the sandbox blocks the third-party button images, which logs console errors.
- `test:interactions` failed, and fails on a build of the previous commit as well, on a different assertion each run (`.photo-carousel-track` focus or scroll, `.community-photo-mosaic` focus). Its schedule step also needs `calendar.google.com`, which this environment blocks. Not changed here; it needs its own investigation.
- The first preview run was stopped by a 30-minute process limit during `test-text-fit.mjs` (connection refused); it was rerun in full against a restarted preview and passed.
- Production, before this change is deployed (nothing was deployed): `robots.txt` as served is byte-identical to `public/robots.txt`; `/` answers HEAD 200 and a conditional GET with its ETag 304, carrying the full `X-Robots-Tag`; `/video-sitemap.xml` is 200. Time to first byte was usually 0.12-0.33s, but 4 of 37 requests to `/` and `/work/` took 2.3-2.9s, with `cf-cache-status: HIT`. That intermittent delay is a lead for Bing's limited crawl capacity and is not yet explained. The asset domain named in the December 17 audit's certificate finding could not be identified from the repository, so it was not rechecked. Console, Lighthouse on production and Search Console were not checked.

<!-- coderabbit-ai-generated:v1 -->

## Social Poller runtime consolidation — 2026-12-07

- Stratus Social's `COLLECTOR` service binding now points to the creator Worker. Its read-only requests are forwarded through `/api/social-poller/collector/*`, which rewrites to the preserved collector handler.
- The existing Social Poller SNAPSHOTS KV and HISTORY D1 resources are bound to the creator Worker; the existing Stratus OAuth handoff D1 is also bound there for expiry cleanup. No storage copy or schema migration is part of this runtime move.
- The five-minute and hourly collector refreshes and fifteen-minute handoff cleanup now run through SiteClock. The old Social Poller and Stratus Cron Triggers are removed from their Wrangler configs.
- The import CLI and VPS snapshot reader now use the creator Worker endpoint. Before production cutover, the creator Worker's IMPORT_TOKEN must match the GitHub Actions SOCIAL_POLLER_IMPORT_TOKEN.
- Required validation: creator Worker route smoke test, Stratus service-binding tests, SiteClock schedule assertions, Social Poller tests/types, and both Worker dry-runs. The old Worker remains a temporary rollback target until live imports, profile lookups, history, content samples and embeds are verified.

## Public status visibility — 2026-12-07

- The public status page now uses an explicit allowlist of current, live production websites, active public release endpoints, and external provider dependencies.
- Verified live website monitors are public, including the Creator Website even while it is reporting an outage; an outage on a current service remains visible rather than being mistaken for a retired service.
- Ametherian, OpenRadio, BetterYTS, MelloGram, MelloID, Marshmellofoxy, Stratus Social, and the VRChat VPM listing were confirmed by live HTTP 200 results in the supplied status dashboard and promoted to verified public monitoring.
- PearConnect remains excluded and is paused/private after the dashboard reported HTTP 525 and no current production confirmation. Internal admin, robots, sitemap, status self-checks, unconfigured heartbeats, planned services, and projects without a current public release remain private.
- The registry includes 53 monitor definitions, with 22 public current/live services. Every registry definition explicitly syncs its public flag, so the next audited registry sync applies both the public allowlist and exclusions to existing D1 monitor records without changing check history.

<!-- coderabbit-ai-generated-section:v1:a4566925d12436b3cc020af6c5d805c71d6023ce206f68a9b3f32c7a6011730a -->

## Heartbeat registry sync and provider status — 2026-12-07

- The heartbeat regression tried to read a due time from the form settings, which do not contain that field. It now reads the stored due time. The feed image dimension check now selects a fixture that has an image. The Worker test step reports each result and has a 20-minute limit.
- A failed incident write could leave earlier registry changes in place without an audit entry. All settings, incident resolutions, and timeline entries in a sync now commit together. Incident cleanup is limited to an automatic incident that belongs to a monitor still configured as a heartbeat and with no recorded call-in.
- The creator Worker tests passed, including provider degradation, token rotation and a full pause and resume within the first call window. The built admin test passed with a forced incident write failure. It confirmed that the entire sync rolls back, a retry succeeds, and unrelated incidents stay open.


<!-- /coderabbit-ai-generated:v1 -->

## Localized project breadcrumbs and retro profile — 2026-12-05

- The localized project directory referenced the English breadcrumb ID while defining a localized list. The new check reproduced this for all seven languages.
- Retro About declared an empty microdata profile alongside JSON-LD without a main subject. The local profile check reproduced the missing Person.
- The translation renderer now updates the page's reference. Retro About declares one profile with a named Person shared by the subject and author.
- The i18n suite and the retro profile check passed together (14 tests). Search Console validation requires a subsequent deployment and recrawl.

## Main after #23 and #24: hostname scan and status clock — 2026-12-04

- **Failure:** at `d86a6b0`, both `Validate Astro Cloudflare Worker` and `Google Search Discovery`
  stopped at the stale-hostname scan: `Old production hostname remains in the Astro project`. The
  status-monitoring webhook test used this repository's full name (owner and the old hostname) as
  fixture data, and the scan exempts it only inside a `github.com/` link. The fixture now uses
  `foulfoxhacks/MelloGram`, which the same file already uses.
- **Failure behind it:** after 15:00 UTC, `test:worker` failed on `one turn of the status clock
  runs checks and delivers what they queued` (`deliveries: 1 sent` missing). It passed earlier in
  the day. `runDueMonitors` queues alerts at the real time a check finishes, but `runStatusClock`
  delivered only what was due by the tick's start, the test's fixed `NOW`. Once the real clock
  passed `NOW`, the alert was never due. In production, a fresh alert waited a tick for the same
  reason. `runStatusClock` now delivers as of the later of the two times.
- **Checks:** the hostname scan finds nothing. `test-status-monitor.mjs` passes 25 of 25.
  `npm run test:delivery`, `npm run build`, `npm run test:worker`, `npm run test:built` and
  `python tools/audit.py` all passed.

## Social preview over the 300 KB audit limit — 2026-12-04

- **Failure:** from `104a44f` ("Update latest social content") the `Validate Astro Cloudflare
  Worker` workflow failed on `main`, and every PR with it: `tools/audit.py` reported
  `social-feed.json item 2: cached preview exceeds 300 KB`. The site clock commits Bluesky's
  1000×1000 WebP as served (405,530 bytes). The prebuild step re-encoded it to 960px at
  quality 80, but nothing checked the size and the result was still 312,060 bytes. A sized WebP of
  960px or less, over 300 KB, would not have been re-encoded at all.
- **Fix:** `tools/image-cache.mjs` encodes to a byte budget (`MAX_PREVIEW_BYTES`, 300,000). It
  lowers quality in steps of 10 down to 50, then shrinks the image by 20% at a time down to a
  320px short edge, and throws if the image still does not fit. `tools/convert-feed-images.mjs`
  also re-encodes any cached file over the budget. It drops an image that cannot fit
  (`image: null`), so the deploy continues without that picture. The oversized file was replaced
  with `bluesky-ac0a2176574e839a10.webp` (250,144 bytes, 960×960).
- **Checks:** `tools/test-social-feed-job.mjs` covers re-encoding and dropping oversized sized
  WebPs, and checks that a noisy 1000px photo encodes under the budget. `npm run test:delivery`
  (263 passed), `npm run build`, `npm run test:worker`, `npm run test:built` and
  `python tools/audit.py` all passed.
## Status monitoring, incidents and alerts — 2026-12-04

- **Scope:** migration 0005 (additive), public `/status/` pages, feeds, JSON, badges and the
  `status.akasammythepuppy.me` redirect; checks run by the `status-monitors` site job on SiteClock;
  console pages under `/admin/status` and `/admin/webhooks`; Discord, Slack and signed webhook
  delivery with an outbox; timed messages; the GitHub webhook at `/api/hooks/github`. Failed site
  jobs (`system.job.failed`) now reach subscribed channels instead of only the Internal events page.
- **Checks:** `astro/tools/test-status-monitor.mjs` (25 tests, in `test:worker`) covers target
  rules, the state machine, one-minute confirmation and its time accounting, a repeated alarm
  recording nothing twice, maintenance suppression, heartbeats, stale data shown as unknown,
  retirement, channel filters and quiet hours, Discord/Slack/webhook formats, signing, backoff,
  replay, delivery uncertainty on timeout, address redaction, stored templates, GitHub signature,
  deduplication and private-repository scoping, timed messages, and every public route. Five new
  admin built tests drive the real console routes in Miniflare: CSRF refusal, seed, check now,
  pause and filters, add/preview/edit/duplicate/retire/delete, incidents with a promised update
  and resolution, maintenance in Eastern time, a stale sign-in refused for a webhook address, a
  preview that queues nothing, a manual send, replay, timed message run now, and the GitHub secret
  behind a recent sign-in.
- **Results:** creator delivery 263, Worker 388 and built 2,647 tests passed; release audit passed
  (133 pages); admin unit 26 and built 70 tests passed; both Wrangler dry runs passed.
- **Test fixes:** the admin unit and built tests listed the sidebar groups and now include
  "Status and alerts". The first built run failed in setup because `outboundService` was passed to
  Miniflare after option conversion; it now goes through `convertV4MiniflareOptions`.
- **Follow-up (same day):** monitors gained owner, environment and a dependency (checked for
  loops; a public service page names a public dependency and says when an outage most likely comes
  from it). The engine panel shows the day's workload against the Workers Free limits. The status
  footer links Bluesky, which is hosted independently of the site. The three columns are in a new
  migration, `0006_status_monitor_ownership.sql`, because 0005 was already merged to main. A new
  test builds a database from migrations 0001 to 0004 with rows in `guestbook`, `jobs` and
  `automation_event_outbox`, applies 0005 twice and then 0006, finds those rows unchanged and 11
  tables added, and checks the status tables' columns against `tools/site-db.sql`. Main (with PR #21) was
  merged into the branch; the only conflict was this log, where both entries were kept.
- **Release audit:** the audit checks each internal link against the build, and the changelog
  entry links `/status/` and `/status/methodology/`, which the Worker renders. `tools/audit.py` now
  allows exactly four Worker status paths (`WORKER_STATUS_LINKS`), and the status test requests each
  of them. After the merge, creator delivery 263, Worker 390 and built 2,671 tests passed; admin unit
  28 and built 70 passed; both dry runs passed. The audit's only remaining finding is the 405 KB
  Bluesky preview committed to main in 104a44f, fixed separately.
- **Not verified here:** a staging run against real destinations, the migration applied to a copy
  of the production database, and the end-to-end demonstration in the blueprint (Stage 2 onward).

## Admin SEO view filters — 2026-12-04

The translations filter inferred language from absence in the root sitemap. It now uses the shared locale route inventory. Unknown filter names fall back to all pages. Both regression cases passed locally with Node 24 (`admin/tools/test-seo-views.mjs`).

- **CI at fdfbf89:** two workflows failed. The Astro build rejected the changelog entry because its
  title is over 60 characters and had no `searchTitle`; it now has “Admin SEO filters and sitemap
  coverage”. The admin built test still expected the old “measured from build” wording; it now
  matches the rendered “Page checks from build <code>…</code> on” line and keeps its checks of the
  build id, the issue filter and the authenticated IndexNow call.
- **Rerun locally:** admin unit (28) and built (65) tests passed after `npm run build`.
- **Second CI run at 029d066:** the release audit found two keywords on the changelog entry (3 to
  12 are needed); it now has four. The same audit also flags a 405 KB Bluesky preview committed to
  main by the automated social update (104a44f). That file is not part of this change and fails
  main's own Astro check too. The local release audit passed (134 pages) after a rebuild.

## Shared Project Manager — 2026-12-02

- **Scope:** Records → Projects edits the summary, status and owner lifecycle for an existing
  project. The same Git file feeds the creator project directory and FoulFoxHacks guides. Saves
  preserve the project slug, source evidence and releases. The console keeps the submitted file
  version after an error so a retry cannot overwrite a more recent change.
- **Checks:** creator delivery, Worker and built tests, the project guide checks, feed delivery,
  and the release audit passed. Developer Worker, build, GitHub sync tests and built checks passed.
  All three Wrangler dry runs passed. Local creator revalidation ran 1,924 HTTP checks with zero
  failures. The browser sweep passed across 128 routes; mobile, tablet and print passed 420 checks.
- **Console test fix:** the first built suite failed when the Activity test found an audit row
  from the new fixture. The rerun passed all 57 tests after moving the project save test after
  the empty Activity check. Cloud Chromium also verified a save using in-memory sample records.
- **Publishing and recovery drills:** both sites rebuilt from an isolated sample project edit.
  The developer page displayed the selected lifecycle and kept its release history. A local D1
  export restored a synthetic setting, audit event and schema index to a separate instance.

## Core records, /accounts/ and /timeline/ — 2026-12-02

- **Scope:** identity, accounts and milestones as JSON in `src/data/`, releases as a `releases`
  array on each project in `projects.json`; the console's Records pages edit them by committing
  through the GitHub App (`/records/open`, `/records/save` on the site backend; `CONSOLE_PATHS`
  gains `/admin/records`). Public `/accounts/` and `/timeline/` render from the same files. Seeded
  only from facts already on `/connect/`, `/about/`, `press.html` and the project pages. Phase 0
  map in `docs/control-center-blueprint.md`.
- **Found on the way:** `projects.json` is hand-formatted, so a plain `JSON.stringify` rewrite
  changed every line; `serializeRecords` now rewrites only each project's `releases` array and
  falls back to full formatting only if the result would parse differently. `test-records.mjs`
  checks the round trip byte for byte.
- **Layout fixes from the screenshots (1440/768/375):** the three-item status key left one item
  stranded in a two-column grid (now three columns when the count divides by three), and the
  records sections used the larger default section padding (now the page-flow ceiling). Full-page
  Chrome captures draw `background-clip: text` headings blank on these pages and on `/connect/`;
  computed styles are correct and a viewport capture shows them, so it is a capture quirk.
- **Console deploy:** rule 29 asks for the console to be deployed by hand before this push. From
  the agent's shell, wrangler read an older sign-in (`AppData\Roaming\xdg.config\.wrangler`,
  expired 2026-10-24) and could not renew it, because the connection to `dash.cloudflare.com` was
  reset (ECONNRESET from curl and Node). The valid sign-in is in `~\.wrangler`. Sammy deployed the
  console by hand from his own terminal (`npm run build`, `npx wrangler deploy` in `admin/`) before
  the push.
- **Release sequence:** test:delivery 263 pass; build ok; test:worker 353 pass; test:built 2575
  pass; audit.py passed (127 canonical pages); test:browser 0 failures on every route
  including `/accounts/` and `/timeline/`; admin test:unit 26 pass, build ok, test:built 56 pass,
  `wrangler deploy --dry-run` ok; `dev/` test:worker 17, build ok, test:built 129.

## check:feeds expected the old /work/ feed layout — 2026-12-02

- **Failure:** with the dependency audit passing again (`c0aa8d5`), `Validate Astro Cloudflare
  Worker` got past it for the first time since 2026-12-01 and failed at `npm run check:feeds`:
  "social: missing initial-HTML article" for the second TikTok post. The page-flow work batch
  (`320c62e`, 2026-12-01) moved `/work/` to the shared social strip (`renderSocialHome`: the newest
  post of each platform in `SOCIAL_HOME_PLATFORMS`), but `visibleItems()` in
  `tools/check-feed-delivery.mjs` still expected four posts of each of four platforms. The audit
  failure had hidden it.
- **Fix:** `visibleItems('social')` now takes the newest post of each `SOCIAL_HOME_PLATFORMS`
  platform, imported from the renderer, so the check follows the page. `test-feed-delivery.mjs`
  asserts that selection.
- **Verification:** test-feed-delivery 7 pass; `npm run check:feeds` passes on a fresh build
  (social, community, live).
- **Also unmasked, not fixed here:** `Validate admin console` fails at its library tests because
  `admin/tools/test-unit.mjs` imports `astro/worker/src/report.js`, which needs
  `@sentry/cloudflare`, and that workflow does not install `astro/` dependencies. Failing since
  `870f32f` (2026-12-01); left to the admin console work.

## Social stats move into the site Worker — 2026-12-02

- **Scope:** every read the site made over the `SOCIAL_POLLER` binding now happens in the site
  Worker, and the binding is gone from `wrangler.jsonc`. `worker/src/social-metrics.js` adds the
  hourly `social-metrics` site-clock job (account totals on even UTC hours through
  `tools/media-kit-collectors.mjs`, content samples on odd hours through
  `tools/content-collectors.mjs`, both with ametherian-http's edge client as their fetch), stores
  them in FEEDS KV (`social:media-kit`, `social:content`), and commits `durableSnapshot()` to
  `public/assets/data/media-kit.json` with `polledAt` through the GitHub App when the committed copy
  is 20 hours old. `worker/src/public-counters.js` reads DecAPI (Twitch followers and viewers) and
  FxEmbed (X) on demand with a 60-second cache, gated by `PUBLIC_COUNTERS=on`. The merge functions
  moved from `tools/poll-media-kit.mjs` to `src/data/media-kit-collect.mjs` so the Worker can use
  them. The Keys page gained a Platform stats group (`YOUTUBE_API_KEY`). The workflow's poller
  publish steps and `poll-platform-content.mjs`, `publish-social-poller.mjs` and
  `sync-published-media-kit.mjs` were removed; its (still disabled) schedule is now daily.
- **Why the job alternates:** a Workers Free invocation may make 50 outbound requests, and the
  site-clock alarm can run this job in the same tick as the social feed and the console's jobs.
  Totals take about 22 requests and content about 13, so each half runs alone.
- **Found on the way:** `test-feed-freshness.mjs` read `durableSnapshot()` from
  `tools/poll-media-kit.mjs` by text; it failed once the function moved, and now reads
  `src/data/media-kit-collect.mjs`. `check-media-kit-coverage.mjs` expected
  `x-metrics-source: social-poller`; it now expects `site`.
- **Not done, waiting on Sammy:** the metric-history schema and the copy from the production
  `social-poller-history` database (the media kit's history charts still embed Stratus Social),
  and deleting the social-poller and Stratus Social Workers, their domain, KV and D1.
- **Release sequence:** test:delivery 262 pass; build; test:worker 342 pass; test:built 2,538 pass;
  `tools/audit.py` passed (124 pages); `wrangler deploy --dry-run` lists `PUBLIC_COUNTERS` and no
  `SOCIAL_POLLER`; against a local preview, test:browser 0 failures (live badge 58, site floaters 66, live watch 34 checks among them) and test:a11y 0 failures across 412 responsive checks, text fits on 202 routes, light and high contrast pass on 202 routes. On that preview `/api/social-poller/media-kit` answered 200 with `x-metrics-source: site` (the site clock had already collected into local KV), `/api/social-poller/content/bluesky` 200, and `/api/feeds/live` 200 with `x-feed-source: live-check`.

## ws advisory in the build tools — 2026-12-02

- **Failure:** `Validate Astro Cloudflare Worker` (and `Validate admin console`) failed on every push
  since 2026-12-01 at `npm audit --omit=dev --audit-level=high`: GHSA-37g9-w4hg-h9qr (memory
  exhaustion via unanswered pings) in `ws`. Copies: 8.21.0 at the top (Miniflare under Wrangler,
  counted as production because Wrangler is an optional peer of `@sentry/cloudflare`), 8.22.0 under
  `puppeteer-core`, 7.5.13 under `lighthouse`; in `admin/`, 8.21.0 and 8.22.0.
- **Fix:** npm `overrides` that keep each major: `ws` 8.23.1 at the top, and under `lighthouse`
  7.5.14, with `puppeteer-core` (a dependency of `lighthouse`) held back to 8.23.1. A first attempt
  with only `lighthouse: {ws: 7.5.14}` also pulled `puppeteer-core`'s copy down to 7.5.14, below its
  `^8.22.0` range; the nested override fixes that. `admin/` pins `ws` 8.23.1. Ametherian has no
  WebSocket package, so nothing of Sammy's own could replace `ws`, and the audit reports nothing
  else.
- **Release sequence:** `npm audit` 0 vulnerabilities (full and `--omit=dev`) in `astro/` and
  `admin/`; test:delivery 262 pass; build; test:worker 335 pass; test:built 2,514 pass;
  `tools/audit.py` passed (122 pages); test:browser and test:a11y (responsive, text fit, themes) 0
  failures against a local preview. test:lighthouse ran through the patched tools against the
  preview: 46 pages measured (performance 90–100, median 100; accessibility, best practices and SEO
  100) before the run was stopped to free the build.

## Page flow, the updates and trust batch — 2026-12-01

- **Scope:** the shared ending and `site-flow.min.css` on `/blog/`, `/changelog/`, `/now/`,
  `/guestbook/`, `/buttons/`, the trust and policy pages and the 404 page (page sources), and on every
  blog post and changelog entry (`ArticlePage.astro` renders it). No page text changed. No rules
  moved: the classifier found no `site-v18.css` rule used only by these pages (they already use
  `content-v1.css` and `press.css`), so `flow-updates.css` and `flow-trust.css` were not needed.
- **Found on the way:** the framed ending on press-style pages kept the full band padding, leaving
  empty space inside the frame; the framed panels on `press.css`, `media-kit.css` and
  `projects-v1.css` now pad `clamp(1.75rem, 3vw, 2.5rem)`.
- **Release sequence:** test:delivery 262 pass; build; test:worker 335 pass; test:built 2,514 pass;
  `tools/audit.py` passed (122 pages); test:browser 0 failures across 122 routes; test:a11y:
  responsive 0 failures across 408 checks, text fits on 200 routes, light and high contrast pass
  colour contrast on 200 routes. Production after the community batch deployed (`689ac59`): all six
  pages 200 with their ending, `robots.txt` byte-identical.

## Page flow, the community and live batch — 2026-12-01

- **Scope:** `/community/`, `/schedule/`, `/live/`, `/connect/`, `/press/` and `/media-kit/` on the
  page-flow system; 243 rules only Community, Schedule and Live use moved from `site-v18.css` to
  `src/styles/flow-community.css` (registered in `tools/stylesheets.mjs`). Section padding brought to
  `clamp(2.5rem, 4vw, 4rem)` (Schedule was up to 8.5rem, Live up to 8rem); the Community photo
  mosaic rows capped at `clamp(12rem, 22vw, 19rem)`; every page ends with Where to next?
  (`ProjectDocument.astro` now renders it for the media kit too; the column-held ending style moved
  from `flow-work.css` to `press.css` so every press-style page shares it).
- **Production after the work batch deployed (`1a2ac49`):** `/work/` HTML carries the theme-sheet
  link and the ending; `robots.txt` byte-identical to `public/robots.txt`; HEAD 200 with the full
  `x-robots-tag`; a conditional GET with the served ETag answers 304. Lighthouse against production
  from this machine (mobile, 2 runs): `/work/` 99, 96 (73–89 before this work), `/` 100, 99 (about
  80), `/about/` 99, 99 (81), `/live/` 98, 99 (83).
- **Release sequence:** test:delivery 262 pass; build; test:worker 335 pass; test:built 2,490 pass;
  `tools/audit.py` passed (120 pages, 121 with this entry); test:browser 0 failures across
  120 routes; test:a11y: responsive 0 failures, text fits on 198 routes, light and high contrast pass
  colour contrast on every route. The changelog page for this entry was built and checked by
  test:delivery, test:built and the audit after the browser suites ran.

## Page flow, the work batch, and theme rules out of the default stylesheet — 2026-12-01

- **Scope:** `/work/`, `/projects/` and `/avatars/` on the page-flow system (docs/page-flow.md); the
  per-page CSS bundler splits out the light and high-contrast theme rules.
- **Profiling (why the theme split):** the machine was busy (other worktrees' builds, a Rust compile),
  so wall-clock trace times swung 2x; measurements used thread CPU time of style recalc and layout at
  4x CPU throttling, 412px wide, median of 4–5 loads, toggling one suspect at a time by rewriting the
  served CSS or HTML. On `/work/` (style / layout CPU ms, base 85 / 241): theme overrides removed 51 /
  187, the only consistent win; `text-wrap: pretty` off, `:has()` rules removed, filters and
  backdrop filters off, web fonts blocked and animations off made no measurable difference. A short
  page (`/terms/`) costs as much layout as `/work/`, about half of it the footer, with no single part
  dominant.
- **Fix:** `tools/optimize-delivery.mjs` `splitThemes` moves each page's `:root[data-theme=light|contrast]`
  rules into one sheet per theme, named on the bundle `<link>` as `data-theme-light` /
  `data-theme-contrast`; the head display script adds the active one with `blocking="render"` right
  after the bundle, and again when the theme changes from the settings panel. `/work/` dark CSS:
  168 KB to 78 KB. Unit test in `test-delivery.mjs`; checked in a browser on first load in all three
  themes and on a runtime switch, and by the theme suite on every route.
- **Lighthouse, local preview, mobile, 3 runs each (performance; style & layout ms), before → after
  the theme split:** `/` 96, 96, 97 → 96, 96, 96 (about 1,200 → 880); `/about/` 99, 96, 94 → 97, 98, 98
  (about 790 → 530); `/live/` 97, 98, 77 → 99, 99, 99 (about 1,500 → 600); `/work/` 92, 90, 93 →
  90, 79, 87, unchanged within noise: its two long tasks (350–380 ms) were the document's own parse and
  layout of a 23,500px-tall phone page, which the layout rework addresses.
  After the layout rework `/work/` is 96, 95, 97 (style & layout about 1,050–1,250 ms; total blocking
  time 89–155 ms, was 280–750).
- **Layout:** `/work/` reordered (skills, method, streaming, VRChat, development, community, music,
  latest content, then the résumé on one tinted band), four full feed copies replaced by the home
  page's three one-per-source cards, even grids, the ending added; 16,589 → 13,932px at 1440 (target in
  the plan was 9,000; the page keeps all its copy, so it stays longer). `/avatars/` 10 cards in even
  rows of two (was 3+3+3+1); `/projects/` category buttons no longer split "03" on phones; both end with
  Where to next?. Rules moved: 94 `/work/`-only rules out of `site-v18.css`, `site-portfolio-v24.css`
  folded in and `site-feed-v23.css` retired (only the removed panels used it), avatar rules out of
  `press.css`, all into `src/styles/flow-work.css`.
- **Failures on the way and their fixes:** `test-dead-css` found 31 rules for the removed feed panels
  (deleted); `test-css-duplicates` found two declarations overridden by the new layout rules (removed
  with `css-duplicates --write`); `test-css-tokens` found `--feed-accent` unused (deleted);
  `test-route-lastmod` needed a rebuild after the CSS edit; `tools/audit.py` expected four feed
  containers on `/work/` (now one with three cards, checked like the home page); the build refused the
  changelog entry's 170-character description (shortened); `test-text-fit` found 286 problems on
  `/projects/` and `/avatars/`, where a full-width ending band was clipped by the page's `<main>`
  (the ending is now a framed panel within the column there). `test-feed-pages.mjs` and
  `test-interactions.mjs` updated for the new feed and section ids.
- **Release sequence:** test:delivery 261 pass; build; test:worker 322 pass; test:built 2,465 pass;
  `tools/audit.py` passed (118 pages); test:browser 0 failures across 118 routes;
  test:a11y: responsive 0 failures across 400 checks, text fits on 196 routes, light and high contrast
  pass colour contrast on 196 routes.

## Admin console phase 9a: notifications — 2026-12-01

- **New:** `astro/worker/src/admin-notifications.js` and `/admin/notifications`; `/counts` gains
  `notifications`, the sidebar badge. `CONSOLE_PATHS` gains `notifications`, so the console Worker is
  deployed by hand before the push (AGENTS.md rule 29).
- **Two backend tests expected `/counts` to be exactly `{guestbook, reports}`.** They now check those two
  and that the new count is a number.

## Admin console phase 8: Deploys — 2026-12-01

- **New:** `astro/worker/src/admin-deploys.js` and `/admin/deploys`, with the Keys page's Deploys group
  (`CF_ACCOUNT_ID`, `CF_ZONE_ID`, `CF_API_TOKEN`). `CONSOLE_PATHS` gains `deploys`, so the console
  Worker was deployed by hand before the push (AGENTS.md rule 29).
- **Caught while writing tests:** an error message from Cloudflare was passed to the console as
  received. It is now stripped of the token before it leaves the Worker, in case Cloudflare ever echoes
  it; `test-admin-deploys.mjs` checks it.
- **Test-writing slips, not code faults:** generated test text lost its backslashes and apostrophes
  twice (a regex read as a character class, a title ended early). Both were rewritten verbatim.

## CI: heading order on an imported post — 2026-11-30

- **Failure (Actions, `Validate Astro Cloudflare Worker`, run 46574104102 on `3315978`):** the browser
  suite reported 2 failures on `/blog/grand-theft-fursuit-design/`: axe `heading-order` at 1280 and 390
  wide. The post, imported from flayrah.com and published by the scheduler on 2026-11-28, went from the
  page H1 to `####`, because `htmlToMarkdown` added one level to the source's h3 headings.
- **Fix:** the three headings are `##` (wording unchanged), and `htmlToMarkdown` now maps the article's
  shallowest heading to `##` and keeps relative depth; `test-feed-import.mjs` covers it. This shipped
  with the WebP test fix below, which CI could only get past once the Worker tests passed.

## CI red on main: the oversized-WebP test had no file — 2026-11-30

- **`Validate Astro Cloudflare Worker` failed on every push since `d4a4842`** (2026-11-27), which taught
  `needsConversion` to resize WebP previews larger than 960px and added an oversized item to
  `test-social-feed-job.mjs` without writing its file, so `convertFeedImages` hit ENOENT reading it.
  The failures were hidden at first because GitHub Actions wasn't starting jobs (billing). The test now
  writes the file and expects both images converted and both originals removed; the converter itself
  was right. Worker suite: 321 pass.

## CI: audit read Applebot-Extended as Applebot — 2026-11-27

- **Failure (Actions, `Validate Astro Cloudflare Worker`, job 140406867266 on `9bd6f2b`):** "robots.txt lets
  training crawler Applebot-Extended fetch /". The runner's Python `urllib.robotparser` matches a group by
  substring, first group wins, so `Applebot` (allowed, AI-search group) answered for `Applebot-Extended`.
  Python 3.13 here gave the RFC answer, so the local audit passed; Python 3.11 here reproduces the CI
  result (`can_fetch` True).
- **Production:** unaffected. The deploy of `9bd6f2b` succeeded and the live file disallows
  `Applebot-Extended` in its own group, which is what RFC 9309 crawlers obey.
- **Fix:** `robots_rules_for()` in `tools/audit.py` reads groups as RFC 9309 does (exact product token,
  case-insensitive, consecutive User-agent lines share a group, else `*`); the training-crawler check uses
  it. Audit passes under Python 3.11 and 3.13.

## CI: crawler policy count after the training-crawler fix — 2026-11-27

- **Failure (Actions, `Validate Astro Cloudflare Worker`, job 140277598711 on `eeb36bc`):** "Expected 4
  finalized Content-Signal declarations; found 5." The workflow's inline crawler-policy step counted
  the signal lines; the 2026-11-26 robots.txt fix gave the training-crawler group the same signal,
  making five. The repository's own suites don't run inline workflow steps, so the local release runs
  passed.
- **Fix:** the step expects 5, and now also fails unless the `GPTBot` group's rule is `Disallow: /`.
- **Checked locally** by running every inline step of the workflow that needs no server or network:
  all pass except the canonical-domain scan, which matched only this checkout's untracked
  `.wrangler/tmp` files (their absolute path contains the repository's name); with `.wrangler`
  excluded it is clean, and in Actions it runs before Wrangler creates that folder.
- **Other Actions runs** on `91df0b0` and later were not started at all: "recent account payments
  have failed", although the repository is now public. That is account billing, not code.

## Page flow, batch one: the About page — 2026-11-26

- **The About page is one article now**, 8,984px at 1440 wide, down from 17,491 (12,742px at
  375, from 16,935). Its rules moved out of `site-v18.css` into `src/styles/flow-story.css`, the
  batch sheet `tools/stylesheets.mjs` already named, so the page's layout lives in one place.
- **The first rework was still 11,080px.** Every chapter had kept a 46rem column, 4rem of padding
  and an 18ch cap on headings that broke them onto three lines. A 52rem column, 2.5rem chapter
  padding, uncapped headings and running the four "ways I create" and three "community means"
  paragraphs across the full width at 64rem and up brought it under 9,000. "Curiosity became
  participation…" now closes the December 23 chapter inside its band instead of being a band of
  its own.
- **An absolutely positioned grid child is placed against its grid area.** The 12.23.2023
  watermark sat in the reading column, over the copy, because the rule that puts every child in
  column 2 also gave it a grid area. It now resets to `grid-area: auto`, so it is placed against
  the section's padding box again.
- **`hyphens: auto` failed text-fit 40 times.** Headings in Spanish, Portuguese, German, French and
  Russian broke at automatic hyphens ("constructor", "организатор", "Dezember") at 320 to 1024px;
  `tools/test-text-fit.mjs` counts only the soft hyphens the translations mark, so these counted as
  split words. With hyphenation off, the display size (2rem at 320px) fits every heading whole.
- `site-display.css` no longer corrects the About bands for zoomed text: they are full width
  without viewport units now, so the `calc(50% - 50vw / zoom)` pull-out would have pushed them off
  the page. The zoom-back list for display sizes gained the statement, the "manually" quote and the
  MELLO watermark.
- The old closing links (Projects & Content, Community, Connect) were the same three pages as the
  shared Where to next? ending, so they were removed rather than shown twice; their CSS went with
  them, or `tools/test-dead-css.mjs` would have failed.
- **Three text-fit failures that predate this batch** stopped `test:a11y` before the theme
  suite could run, so they were fixed here. The long link on
  /changelog/mellozone-child-safety-standards/ ran past a 320px screen: article links in
  `content-v1.css` now wrap anywhere, as its code already did. "Sammy" split in the /ja/ and /zh-cn/
  /live/ heading at 768px: the copy column beside the portrait is about 366px there, narrower than
  the name at 96px, so the heading is now held to 23% of its column's width (`cqi`), which leaves
  the size unchanged on wide screens. (This container has no Segoe UI or CJK fonts, so the widths
  differ from Windows; the fix holds for either.)
- **`test:delivery` failed twice when run after editing CSS but before building**: the committed
  `site-v18.min.css` and `tools/route-lastmod.json` are regenerated by prebuild, so they were stale
  until `npm run build`. Run in the release order (sources committed already built), it passes.
- The preview was stopped twice mid-run (once by the 30-minute background limit, once because
  another checkout's preview had taken port 8787); test:browser was re-run in full each time.
- **Brought onto the session branch on 2026-11-27** after the layout agent was stopped: source files
  applied as a patch onto `d5e3c3d`, generated files (`*.min.css`, `sitemap.xml`, `route-lastmod.json`)
  regenerated by `npm run build`. The first release run failed `test:delivery` on stale generated CSS
  (built after, not before); rebuilt, the release sequence was re-run. Committed while that run was
  in progress so the work couldn't be lost; its result is recorded in the next commit.
- **Release result (Linux, 2026-11-27):** `test:delivery`, `build`, `test:worker`, `test:built`, `audit.py`,
  `wrangler deploy --dry-run`, then against `npm run preview`: `test:browser` and `test:a11y` (responsive,
  text-fit, themes) all exited 0. The text-fit problems logged on 2026-11-26 no longer appear.

## Social feed: image sizes read in the Worker — 2026-11-27

- **Found by running `test:worker` on its own** after restoring `main`'s feed: 4 failures in
  `test-feeds-api.mjs` with `social: image requires dimensions`. The site clock committed JPEG previews
  with `imageWidth`/`imageHeight` null, so the committed feed met the feed contract only after the
  prebuild WebP conversion. In the rule-9 order (build first) all 319 pass, so nothing deployed was
  wrong, but a build without sharp would have refused the feed and failed the deploy.
- **Fix:** `imageSize()` in `social-feed.js` reads width and height from JPEG (SOFn), PNG (IHDR) and WebP
  (VP8, VP8L, VP8X) headers, refusing sizes over 20,000; new downloads record them. An image already
  committed without sizes is fetched again when the run has download budget (same bytes commit once
  under the same name); if that fetch fails the existing image is kept.
- **Process failure:** commit `c55e556` was made in the same command as a `test:worker` that exited 1;
  that commit only added a test and documents, and the failure above was not caused by it. Commands
  now stop before committing when a check fails.

## Mello Zone Control registry: first test run — 2026-11-27

- **Failed on first execution:** `tools/test-integration-registry.mjs` had never run (it was committed
  through the GitHub web tools, and Actions jobs don't start). `worker/src/integration-registry.js`
  threw `Invalid integration capability.` at import: its own `audience_metrics`, `page_insights`,
  `page_posts` and `page_publishing` capability ids failed `ID` (`/^[a-z][a-z0-9-]{0,31}$/`), the
  provider-id pattern. `test:worker` exited 1.
- **Production:** unaffected. No Worker module imports the registry, so it isn't in the bundle.
- **Fix:** `CAPABILITY_ID = /^[a-z][a-z0-9_-]{0,31}$/` for capabilities; provider ids keep `ID`. New test
  accepts `audience_metrics` and rejects uppercase, leading underscore, spaces, punctuation and
  over-length ids, and keeps underscores out of provider ids.
- **Compatibility guard:** a further test holds the registry's implemented providers and scopes equal
  to `PLATFORMS` in `admin-connections.js` and its credential groups to `KEY_GROUPS`; 8/8.
- **Checks (Linux):** registry tests 7/7; `astro/` test:delivery, build, test:worker, test:built,
  audit.py, dry run; `admin/` test:unit, build, test:built, dry run — all passed.

## SEO, GEO and AEO scores — 2026-11-26

- **New:** `tools/page-scores.mjs` (`pageFacts`, `CHECKS`, `scorePage`, `scoreSummary`), called by
  `admin-report.mjs` for every built page; `report.json` gains `pages[].scores` (failed check ids
  only) and `scores` (average, four buckets, top four fixes, tips and weights once). Report 216 KB;
  storing tips per page first made it 380 KB.
- **Regex, not a DOM:** no HTML parser is installed; facts are read from `<main>` only (headings,
  paragraphs, lists, links, images), plus the head and JSON-LD for the whole page.
- **First build:** SEO 97, GEO 61, AEO 43 over 189 pages. Top gaps: GEO `markdown` (181 pages),
  `summary` (127), `profiles` (111, the audit's Person `sameAs` finding 3), `substance` (89); AEO
  `short-answers` (179), `qa-markup` (178), `questions` (171). Fixing these is copy work for Sammy
  (rule 3), so nothing on the pages was changed.
- **Test fix during the work:** the full-score sample page had about 470 words, under GEO's 500-word
  `substance` check; the sample was lengthened.
- **Ledger:** the first `test:delivery` run failed in `test-regression-ledger.mjs` (new check with no ledger row); rows added for the scores, the social feed job and the security watch.
- **Console:** SEO page gains a Scores section (SVG bucket charts, classes only) and a Scores column
  with a `<details>` list of tips per page.

## Security watch: OSV, NVD and CISA KEV — 2026-11-26

- **Inventory:** `tools/dependency-inventory.mjs` (prebuild, and committed for tests) writes
  `worker/src/generated/dependency-inventory.js` from the lockfiles of `astro`, `admin`, `dev`,
  `social-poller`, `retro-static`: 682 name@version rows with a project bitmask, dev-only flag and
  whether it came from registry.npmjs.org. 26 KB in the bundle. Non-registry packages (Ametherian
  release downloads, 6) are reported as unchecked.
- **Job:** `security-watch` every 360 min in `site-jobs.js`. OSV `querybatch` (1 request for 676
  packages), at most 8 `/v1/vulns/{id}` and 3 NVD `cveId=` lookups per run (NVD without a key is
  5 requests per 30 s), the KEV JSON fetched only when a CVE isn't in the day's cache and searched
  as text, not parsed whole (CPU). Details cached in KV (7 d OSV, 3 d NVD, 1 d KEV); later runs finish
  what didn't fit. Report in KV `security:report`. Budget per run ≤ 13 requests so it can share an
  alarm with the other jobs under Workers Free's 50.
- **Test fixes during the work:** the first version of the ranking test expected the report to
  complete on the second run; with 3 NVD lookups a run it takes several runs, which is the intent,
  so the test now loops to completion and checks each advisory and CVE is fetched exactly once. Its
  stand-in gave two advisories the same CVE, so 7 lookups for 13 findings is correct.
- **Console:** `/admin/security` (System group; `CONSOLE_PATHS` gains `security`, rule 29), SVG bar
  chart with classes only (rule 28), backend `/security` and `/security/run` (5-minute gap).
- **Local:** `npm run audit:security` runs the same module from a machine and exits 1 on exploited,
  critical or high. Not runnable in the cloud container (no route to the databases); it reaches
  `fetch` and stops there.
- **Size:** Worker 864.9 KiB (209.6 KiB gzip), up from 825.7 KiB (200.0 KiB gzip).
- **Checks (Linux):** `astro/` test:delivery, build, test:worker (6 new), test:built, audit.py, dry run; `admin/` test:unit (26), build, test:built, dry run.
- **Not yet measured:** CPU time of a production run.

## Admin Keys: .pem file and App test — 2026-11-26

- **File:** `keys.astro` forms with a `file` field are `multipart/form-data` (the middleware's CSRF
  check already reads multipart). `<NAME>__file` fills `<NAME>` only when the box is empty; over
  16 KB is refused before reading. `FIELD_NAME` can't match `__file`, so the File itself is never
  sent as a value.
- **Test:** backend POST `/keys/test` (session required, `github-app` only) calls `testApp`
  (`github-app.js`), which clears the cached installation token first, so a key saved seconds ago is
  the one tried. 404/401 get a plain hint; the message is built from GitHub's status and message
  only.
- **Checks:** `test-site-jobs.mjs` (9), the new `test-admin-connections.mjs` case, `admin/` unit tests.

## Admin console: Social feed page — 2026-11-26

- **New:** `admin/src/pages/admin/social.astro` (route in `permissions.js`: GET `settings:read:all`,
  POST `settings:manage:all`, audited as `social.refresh` / `social.hide` / `social.show`), nav item
  under Engagement. Backend routes in `admin-connections.js`: GET `/social`, POST `/social/refresh`
  (409 inside a minute of the last run), POST `/social/hide`; helpers `socialStatus`, `refreshNow`,
  `setHidden` in `social-feed.js`. Post keys are checked by the same pattern on both sides
  (`admin/src/lib/social.js` = `ITEM_KEY`, asserted in `admin/tools/test-unit.mjs`).
- **`CONSOLE_PATHS` changed** (`social` added to the reports/keys group). Rule 29: deploy the console
  by hand before pushing. Either order only gives a temporary 404 on `/admin/social`.
- **Test fix during the work:** the first session test failed with 400 because `stubEnv()` has no
  `FEEDS`; `setHidden` correctly refuses without storage. The test now supplies a KV.
- **Checks (Linux):** `admin/`: `test:unit` (25), `build`, `test:built`, `wrangler deploy --dry-run`.
  `astro/`: see the commit's release run.

## Social feed: refreshed by the site clock — 2026-11-26

- **Stale since 2026-11-17:** `social-feed.json` was refreshed only by `update-social-feed.yml`; Actions
  stopped starting jobs (billing), and `d1443ce` then removed its schedule. 9 days against a 2-day budget.
- **Now:** `worker/src/social-feed.js`, job `social-feed` (60 min) in `site-jobs.js`. Reads the feed and
  `social-cache/` tree by GraphQL, fetches TikTok and Instagram with `usableGrant`, Bluesky AppView,
  YouTube channel RSS; mirrors `resolveSource`/`selectFeedItems` from `poll-social-feed.mjs`; commits
  with `createCommitOnBranch` (`expectedHeadOid`) only when items or source states change, or once per
  UTC day for `polledAt`. Unreferenced cache files are deleted in the same commit.
- **Workers Free limits:** at most `MAX_DOWNLOADS` (3) image downloads per run, each at most 600 KB,
  checked by magic bytes (JPEG/PNG/WebP). Images are committed unconverted; new prebuild step
  `tools/convert-feed-images.mjs` converts them to 960px WebP, writes nothing when nothing needs it,
  and keeps originals if sharp can't load. Not yet measured: CPU time of a run with three images
  in production; a failed run is recorded on the System page's jobs list.
- **Differences from the Node tool:** no YouTube Data API key (RSS only); Instagram through the console
  connection only (Graph API, numeric account ID); hide list in KV `social:hidden`. The tool and its
  workflow are unchanged and manual-only; the two must not both be run.
- **Errors published in the feed** pass through `scrub()`, which blanks `access_token=`, `key=`,
  `token=`, `client_secret=` values and Bearer tokens. A test proves a token in a thrown message is
  not published.
- **Checks (Linux):** `test:delivery`, `build`, `test:worker` (incl. 10 new tests in
  `tools/test-social-feed-job.mjs`), `test:built`, `audit.py`, `wrangler deploy --dry-run` passed.
  Worker 821.4 KiB (198.4 KiB gzip), up from 803.5 KiB (193.7 KiB gzip).

## Ametherian: the site's own checks — 2026-11-26

- **Five tools that check the site itself moved off Node's fetch (undici)**:
  `check-canonical-delivery.mjs` (onto `toolFetch`; production only), and `check-revalidation.mjs`,
  `check-feed-delivery.mjs` (`checkPublished`), `served-translations.mjs` and `test-lighthouse.mjs`
  (onto `siteFetch(base)`). `siteFetch` returns `toolFetch` for a public origin. Only when the base is
  `localhost`, `127.0.0.1` or `[::1]` does it return a second client whose policy adds the `loopback`
  category; private and metadata addresses stay blocked, and `toolFetch` is unchanged.
- **`notify-live-indexing.mjs` still reached undici** through `checkPublished`, even though step 2
  had moved the tool itself. Fixed by the same change.
- **`cache: 'no-cache'` would have been silently dropped.** ametherian-http has no cache and ignores
  that option. Node's fetch turned it into `cache-control: max-age=0` (confirmed against a local
  server), so `checkPublished` now sends that header explicitly. A test holds it.
- **Default headers differ.** Node sends `accept: */*`, `accept-language: *`, `sec-fetch-mode: cors`
  and `user-agent: node`; ametherian-http sends `user-agent: ametherian-http/0.1.0` and no `accept`.
  The Worker only logs the user agent and never varies on either header; the canonical check sets
  its own user agent on every request.
- **The production-only checks could not run from the cloud session**: its network policy refuses
  `akasammythepuppy.me`, so Node's fetch failed with ENOTFOUND (and with a proxy 403 once pointed at
  the proxy). Instead, against `npm run preview`, `check-revalidation.mjs` gave identical reports
  before and after (1,579 checks, 0 failures; same status, robots, ETag and type on every request),
  and `servedTranslations()` returned the same 77 pages. `npm run check:live` should be run once
  from a machine that can reach the site.
- **Remaining undici is build tooling**: `npm ls undici` lists it under `astro` (unifont → undici
  8.12.3) and `wrangler` (miniflare, @cloudflare/workers-utils → undici 7.30.2). axios is not
  installed. In-process Worker tests (`worker.fetch`, `env.X.fetch`) make no network requests and
  are unchanged.
- **Release sequence (cloud session, Linux, Node 22.23.5):** `test:delivery` 247/247, build,
  `test:worker` 287/287, `test:built` 2,321/2,321, `audit.py` (106 pages), `test:browser`,
  `test-responsive-a11y` (376 checks), `test-themes` (184 routes) and `check-revalidation` against the
  preview (1,594 checks) all passed.
- **`test-text-fit` first failed with 6 problems, the same 6 on the unchanged code**: "Sammy"
  breaking in the `/ja/live/` and `/zh-cn/live/` H1 at 768px, and "продуктом." in the `/ru/about/`
  H2 at 320px. The cloud container has Inter installed as a system font, so Chrome set the headings
  in Inter ExtraBold; `check-text-font.mjs` reported it ("expected Liberation Sans"). With the CI
  font setup (`tools/ci-fonts.conf`) and Inter hidden from fontconfig, as on the Ubuntu runner,
  `test-text-fit` passes on all 184 routes and `npm run test:a11y` passes. No site change was needed.
  This also explains the same 6 problems recorded below for the robots.txt release (including its
  long-link one on `/changelog/mellozone-child-safety-standards/`, which passes in the CI font too).
## Admin Keys: Scheduled publishing could never be saved — 2026-11-26

- **Symptom:** saving App ID and private key under Scheduled publishing on `/admin/keys` answered
  “That change wasn’t recognised.” (reported by Sammy, signed in with Google).
- **Cause:** `admin/src/pages/admin/keys.astro` accepted a group only if it matched `/^[a-z]{1,20}$/`;
  the group added for scheduled publishing is `github-app`, so every save and clear of it was refused
  in the console before reaching `/keys/save`. `discord` and `google` passed, which hid it.
- **Fix:** `admin/src/lib/keys.js` exports `KEY_GROUP_NAME` (`/^[a-z][a-z0-9-]{0,31}$/`), used by the
  page. `admin/tools/test-unit.mjs` imports the Worker's `KEY_GROUPS` and fails if any group id
  doesn't match it.
- **Checks:** from `admin/`, `test:unit`, `build`, `test:built` and `wrangler deploy --dry-run` passed.
- **Not a site bug:** the same report's GitHub sign-in 429 is GitHub refusing the OAuth token
  exchange (the callback shows “GitHub answered with HTTP 429 instead of a token”); the site has no
  sign-in rate limit.

## robots.txt: training crawlers disallowed — 2026-11-26

- **Policy mismatch since the Astro rewrite (`71b4d97`):** the header reserves the site from
  dedicated training and bulk-dataset crawlers, but their named group said `Allow: /` with no
  `Content-Signal`. A named group replaces `*`, so they got an unconditional allow. Found by the
  2026-11-25 SEO audit (finding 1) and its agent-readiness script.
- **Fix:** that group now says `Disallow: /` and repeats `Content-Signal: search=yes,ai-train=no,use=reference`.
  Search, AI-search, user-directed, link-preview and SEO groups are unchanged.
- **Guard:** `tools/audit.py` now fails if `GPTBot`, `ClaudeBot`, `CCBot`, `Google-Extended`,
  `Applebot-Extended`, `Bytespider` or `meta-externalagent` may fetch `/`, next to its check that
  search and AI-search crawlers can fetch every route and asset.
- **Checks (Linux cloud container):** `test:delivery`, `build`, `test:worker`, `test:built` (after
  `node tools/indexing-surface.mjs --write`; the first run failed on the intended `robots.txt` hash),
  `audit.py`, `test:browser` (0 failures, 106 routes) and `test-responsive-a11y` (0 failures, 376
  checks) passed. **`test:a11y` exited 1 in `test-text-fit`** with 6 problems on pages this release
  did not touch: a long link past the edge at 320px on `/changelog/mellozone-child-safety-standards/`,
  "продуктом." split in the `/ru/about/` H2 at 320px (twice, once with larger text), and "Sammy"
  split in the `/ja/live/` and `/zh-cn/live/` H1 at 768px. The same suite passed on Windows for
  `827590d`; the container has a different system font (the body stack is `system-ui`/Segoe UI) and
  no CJK fonts, so wrap points differ. Not fixed here; to re-check on Windows and, if any reproduce,
  fix in the page's stylesheet.

## Ametherian, step 3: the Worker's feed import and GitHub calls — 2026-11-25

- **`feed-import.js` and `github-content.js` now use `@foulfoxhacks/ametherian-http/edge`**, imported
  by that path so the Node-run Worker tests exercise the same edge build the Worker bundles (the bundle
  contains `fetch-transport` and no `node:https`). Service bindings, `ASSETS`, the console backend,
  `social-poller.js`, `feeds.js`, the site clock and the admin modules are unchanged.
- **Six editor tests failed (502 instead of 200)** after the switch: the edge transport passes request
  bodies to fetch as bytes, and the test's GitHub stub ran `JSON.parse(init.body)` on a `Uint8Array`.
  Real fetch accepts bytes; the stub now decodes the body like a server would.
- **Cost:** the Worker is 803.5 KiB (193.7 KiB gzip), up from 749.9 KiB (179.2 KiB gzip). A stubbed
  50 KB fetch costs about 0.27 ms of CPU through the client against 0.10 ms native, on admin-only paths.

## Ametherian, step 2: the tools' outbound requests — 2026-11-25

- **Eleven tools moved onto `tools/lib/http.mjs`** (`ametherian-http` `createFetch`, default public-only
  destination policy, 30 s deadline, 10 MiB per response; 40 MiB for project images and 64 MiB for the
  schema.org vocabulary). `tools/test-tool-http.mjs` checks each one imports it and no longer calls the
  global fetch, and that loopback, private and metadata addresses are refused before connecting.
- **Three workflows ran a migrated tool before installing anything** (`indexnow.yml`,
  `search-console-watch.yml`, and `update-live-status.yml`, which installed after the refresh). Each
  would have failed with a missing module once Actions runs again; each now runs `npm ci --prefix
  astro` first.
- **`test-social-poll-sources.mjs` stubbed `globalThis.fetch`**, which the YouTube collector no longer
  calls, so after the swap it would have reached the real YouTube API. It now uses the helper's
  `useFetchForTests` hook.
- **The first tool runs printed nothing** because they were started through `env` in Git Bash, which
  swallowed the run; started with node directly they work. The community poller (6 articles), social
  poller (Bluesky 12, YouTube 15; TikTok and Instagram not configured locally) and media kit sync all
  succeeded and wrote today's `polledAt`; their output was then restored so the commit holds code only.
- **`update-schema-vocabulary.mjs 30.0` produced one different term** (`hasRegistrationIdentifier`
  became a full FIBO IRI). The 30.0 file comes from schema.org's GitHub `main` branch, which changed
  upstream; curl returns the same IRI, so the client is faithful. The committed vocabulary is unchanged.

## Ametherian, step 1: frontmatter — 2026-11-25

- **gray-matter replaced by `@foulfoxhacks/ametherian-frontmatter`** in `tools/generate-sitemap.mjs`,
  called with `{ dates: 'date' }` so YAML dates stay `Date` objects. `public/sitemap.xml` is
  byte-identical before and after, and all 79 files in `src/content` parse to the same data and body
  through both parsers. A first whole-object comparison reported all 79 as different: Ametherian
  builds `data` with no prototype (it refuses `__proto__`-style keys), which `isDeepStrictEqual`
  counts as a difference. Compared field by field, every value matches.
- **npm 12 refused the release tarballs** ("Fetching packages of type remote have been disabled";
  `allow-remote` is `none`). `astro/.npmrc` sets `allow-remote=root`, which allows only URLs written in
  this `package.json`, not ones a dependency brings in. The lockfile integrity of each tarball matches
  the file verified against the release's `SHA256SUMS`.
- **`npm ci` failed with EPERM** because a preview server from an earlier test run was still running
  and holding `workerd.exe` and `esbuild.exe` open. Stopping it fixed the install; later preview runs
  stop the whole process tree.

## The site keeps its own schedule — 2026-11-24

- **Everything scheduled had stopped for a week, silently.** GitHub Actions refused every job from
  about 2026-11-17 ("recent account payments have failed"), so scheduled posts, IndexNow, the feed
  refreshes and CI stopped together, and the only sign was red checks on GitHub. Scheduled publishing,
  IndexNow and console retention now run on `SiteClock`, a Durable Object alarm in the creator Worker,
  and the System page shows each job's last run. The feeds follow in the poller migration
  (`docs/poller-migration.md`).
- **The console's tick needed a token from an outside scheduler that was never set up**, so its
  retention jobs had never run. The site's clock now calls it, marked with `x-admin-scheduler`, which
  the creator Worker strips from browser requests like every other `x-admin-*` header; a test holds
  that.
- **The first IndexNow job read only the English sitemap**, so the 77 translated pages (seven
  languages, each with its own sitemap listed in robots.txt) would never have been sent. Found by the
  post-release SEO crawl the same day; the job now reads every page sitemap robots.txt lists.
- **IndexNow answered 429 on the job’s first production run** (2026-11-25), so it would have failed
  every hour. A 429 now pauses the job for a day, with the pages kept waiting, and the System page
  says so.
- **Two first-draft test mistakes**, not code faults: verifying the JWT with `createPublicKey` on a key
  that was already public, and reading the third IndexNow call at index 2 when only two had been sent.

## Security updates and docs — 2026-11-24

- **New workerd install scripts were blocked.** Wrangler 4.167.0 brings workerd 1.20261123.1, whose
  postinstall npm's `allowScripts` list didn't cover, so its binary check never ran. The creator site
  and foulfoxhacks.dev now allow that exact version in place of the old one; the console and The
  Foxxo Den never listed it and still run.
- **A docs review flagged the console's scheduler token as unused.** It is used: the token is
  created on the System page and only its hash is kept in KV, which is why no `CRON_TOKEN` secret
  exists. The console's README now says so, and gives the tick's real path (`/admin/api/...`).
- All checks passed on the first run after the updates; nothing else needed fixing.

## Page flow, part one: the home page — 2026-11-18

- **The home page's empty bands were by design, three times over.** Every section had
  `min-height: 100svh`, the wide-screen split sections added `clamp(5rem, 8vw, 9rem)` of padding,
  and the sticky photo was `min(82svh, 58rem)` tall. Removing only the first left 230px between
  neighbouring cards; all three now follow one rhythm. The page is 8,207px at 1440 wide, down from
  8,516, with its new ending added.
- **Audit screenshots lied twice before they could be trusted.** The cookie banner covered every page
  top, and `content-visibility: auto` left whole sections of /work/ blank in a full-page capture (the
  page looked 9,000px empty). The screenshot script now declines the banner, scrolls to load images,
  and turns content-visibility off for the capture only.
- **The release audit rejected the home page** ("visible authored text changed during Astro build")
  because Where to next? is rendered from `src/lib/page-flow.ts`, not written in the page source. The
  audit now leaves it out like the shared header and footer, and `tools/test-page-flow.mjs` checks it
  against the table instead. Its first version expected translated pages to link only to translated
  pages; /now/ and /blog/ have no translations, so those links rightly stay English.
- **29 unused rules** in the new `site-flow.css` failed `test-dead-css.mjs`: the foundation had
  staged components no page uses yet. They were removed; each later batch adds back what it uses.
- Two recent sentences had never been translated (the Explore Mello Zone (18+ SFW) button and the
  Folf Aerie partnership note). They are now, in all seven languages, with the new ending.

## Admin console: scheduled posts, history and filters — 2026-11-18

- **Two console tests expected the wrong markup, not wrong behaviour.** One expected a search typed
  into the library's filter to come back as `&lt;script&gt;`; Astro escapes only `&` and `"` in an
  attribute, which is enough, because only the quote can end a quoted value. The test now types a
  real break-out attempt (`"><script>`) and checks the quote comes back as `&quot;`. The other
  expected `value=""` where Astro writes a bare `value`, which HTML reads the same.
- Rebasing onto phase 5 conflicted in the console's stylesheet and both test files, where each phase
  added at the same place; both sides were kept, with the closing line of a test the two shared.
- **Scheduled publishing runs on GitHub Actions**, which is blocked by a billing problem on the
  account as of 2026-11-17, so no scheduled post goes out until that is fixed. `check:freshness`
  reports the publisher as stale until it has run.

## Admin console, part five: redirects, maintenance mode, feature flags — 2026-11-17

- **The site settings cache had never been hit in production.** The hit-count test for redirects
  saw five database writes for five requests where the design allows one. The cause: the Worker's
  Sentry wrapper (`withSentry`) hands every request its own `Proxy` of `env`, and the settings cache
  in `site-settings.js` (like the new redirect cache) was a `WeakMap` keyed by `env`, so every page
  read D1. Checked in workerd that `env` and its bindings are the same objects for the life of an
  isolate, and in `@sentry/cloudflare` that the instrumented D1 binding is cached per binding. Both
  caches are now keyed by `env.SITE_DB` (`cacheKey`), and a test drives four pages through the real
  Worker and counts one settings read.
- Three assertions in the new tests were wrong, not the code: a regex expected "the site’s code" in
  lower case where the message starts a sentence; the console's two probes of the built site run in
  parallel, so the order they reach the stand-in varies (the test now compares them sorted); and a
  `javascript:` target gets "must start with https://", not the general message.
- Importing `worker/src/worker.js` in Node fails until `npm run build` has written
  `.astro/csp-scripts.json`. Expected, and why `test:worker` runs after the build (AGENTS.md rule 9).
- The schema gained a `redirects` table. **The production `creator-site` database must be migrated
  by hand before release** (AGENTS.md rule 29); until it is, the Worker finds no table and serves
  every page as before, and the console's Redirects page shows its error state.
## The weekly site health report never measured anything — 2026-11-17

- **Every weekly run since at least 12 October failed before Lighthouse started.** The workflow
  installs packages in `astro/` but ran `npx --no-install lighthouse` from the repository root,
  where there is no Lighthouse, so npx stopped with "npx canceled due to missing packages". The
  step now runs in `astro/` with its report path relative to it, using the pinned Lighthouse
  (13.4.1). Checked locally with the exact command: the home page measured 94/100/100/100.
- Also found while reviewing: the 16 November validation of 53a07ad failed because GitHub's hosted
  runner lost contact mid-run (an infrastructure fault, not a test), and the hourly live-status
  update fails because Twitch rejects the `TWITCH_CLIENT_SECRET` Actions secret ("invalid client
  secret"). That secret has to be updated by Sammy.

## Metricool website pixel respects Analytics consent — 2026-11-13
- The generated `public/assets/js/site-analytics.min.js` was rebuilt from its source, and `tools/route-lastmod.json` plus `public/sitemap.xml` were regenerated so the privacy-page last-modified date and generated-asset tests stay in sync.


- Added the exact Metricool pixel Sammy supplied to the creator site's existing Analytics loader. The image request sits behind the loader's Analytics-consent check, is suppressed by Global Privacy Control and Do Not Track, and does not run in local previews.
- Raised the consent revision from 3 to 4 so visitors who previously accepted Analytics are asked again before this additional provider loads.
- Updated the cookie banner's Analytics descriptions and the privacy page to describe Metricool's visit and geographic-data collection, its IP-based country/page detection, and the pixel's no-cookie behaviour. Updated the seven published translation catalogs.
- Added regression assertions for the exact tracker URL, consent revision, Analytics-loader placement and the existing HTTPS image policy. The request adds no third-party script.

## Google Search Discovery failed on a broken pipe — 2026-11-13

- **The workflow's sitemap listing could fail a good build.** "Require generated sitemap" printed
  the first URLs with `grep | sed | head -50` under `set -o pipefail`. With 96 URLs in the sitemap,
  `head` stopped reading after 50 and `sed` died writing to the closed pipe (`couldn't flush stdout:
  Broken pipe`, exit 4), which failed the step on 1855e79 although the sitemap was fine. It was a
  race, so it got likelier as the sitemap grew. `sed -n '1,50s#<loc>##p'` now reads the whole list
  and prints the first 50, so nothing is cut off mid-write; checked 30 times under `pipefail`.

## Admin console, part four: content, editor, import; old admin retired — 2026-11-12

- **A test fixture string broke the console's built tests before they ran.** A stand-in answer for an
  imported post was written into `admin/tools/test-built.mjs` with real line breaks inside a quoted
  string, so the whole file failed to parse (`SyntaxError: Invalid or unexpected token`) and the
  runner reported one failure instead of forty. The breaks are escaped now.
- **A page could have shown any words a link put in it.** The library shows the editor's result from
  `?message=`. It now shows only the editor's own two sentences (published, or saved as a draft), so
  a crafted link can't put other text on an admin page.
- **An unknown collection would have crashed the editor's refusal page** when the site Worker
  couldn't be reached, because the editor names the collection in its heading. The save page now
  sends an unknown collection straight back to the library, without asking the site Worker.
- Fifteen site Worker tests drove the old content pages. Each now checks the backend operation the
  console calls, and the library's rendering, escaping and links moved into the console's tests.
- The old admin stylesheet kept about 90 rules for pages that no longer exist. It now holds only
  what the security check and sign-in pages use.
- Screenshots caught two layout faults before release: the library's Edit column broke "on GitHub"
  over two lines, and the saved feeds' Check and Forget buttons stacked. Keeping the buttons on one
  line then made the phone layout 6px too wide, so a row with buttons now wraps them below its text.
  Every console page was re-shot afterwards at 1920, 1440, 1024, 768 and 375px with no overflow.

## Admin console, part three: reports, connections, keys, live alerts — 2026-11-12

- **A path a backup check relied on became a real operation.** The backup test asked the backend for
  `/backup/../keys` to prove backups can't reach other files. URLs are normalised before routing, so
  that is `/keys`, which now answers with the key list (to a signed-in session). The check now asks
  for `/backup/keys.json`, which is not one of the four files.
- **The Connect buttons needed the console's form-action widened.** The console allowed forms to post
  only to itself, but a Connect button posts to the site Worker, which redirects to the platform, and
  browsers apply form-action to that redirect. The Connections page names the four consent screens'
  origins (from the backend, https origins only); every other page keeps `form-action 'self'`.
- Nineteen site Worker tests covered the moved pages. Each was converted to the backend operation the
  console now calls, or moved into the console's tests (escaping, the empty inbox, the confirm tick
  for a manual alert, the last alert's date), so no check was dropped.

## Admin console, part two: dashboard, guestbook, settings, SEO, backup — 2026-11-12

- **The Content page broke when its neighbours moved.** Removing the Settings and SEO renderers from
  `worker/src/admin-sections.js` also removed the `flags` helper, which the Content page (still served
  by the site Worker) uses for its notes. `test-admin-connections.mjs` failed with
  `ReferenceError: flags is not defined`; the helper is back.
- **Astro frontmatter isn't JSX.** The sidebar badge was first written as a function returning markup
  in the layout's frontmatter, which the build refused (`Expected '>' but found 'class'`). The count
  is computed there and the markup is in the template.
- **Forwarding a form post failed in Node.** `consoleRequest` passed the browser's body stream on
  without `duplex: 'half'`, which Node's `Request` requires and workerd ignores. Production was
  unaffected, but the tests couldn't forward a POST until it was added.
- Seventeen site Worker tests exercised the pages that moved. Each was converted to the backend the
  console now calls, or moved to the console's own tests (greeting, verification codes, pasted ad
  codes, escaping), so no check was dropped.

## The admin console's foundation — 2026-11-12

- **Putting the console's server routes inside `astro/` would have broken the public build.** The
  Cloudflare adapter splits output into `dist/client` and `dist/server`, which every post-build step
  and test assumes is flat. The console became its own project, `admin/`, with its own Worker.
- **RPC between the two Workers wasn't possible as planned.** The public Worker's tests import
  `worker/src/worker.js` in plain Node, where `cloudflare:workers` (needed for a `WorkerEntrypoint`)
  can't load. The public Worker forwards a verified identity header instead, and strips any
  browser-sent `x-admin-*` header first.
- **The console's own scripts would have collided with the site's.** Both builds use `/_astro/`;
  the console's are built under `/_admin/` instead.
- **The session cookie never reaches `/api/...`.** It is scoped to `/admin`, so the console's
  endpoints live under `/admin/api/`.
- **The middleware replaced Astro's script policy with its own.** On rendered pages Astro sends the
  hashed `script-src` as a header, and `headers.set` overwrote it, leaving pages with no script
  restriction. `test-built.mjs` caught it; the middleware now appends its policy beside Astro's.
- **A tick could run a job twice on its very first run.** Two ticks arriving together would both
  insert the job; the claim now skips whenever it changed nothing. Found in review before any test.
- Miniflare needed every built module listed (it loaded `entry.mjs` alone and failed), and its asset
  router answered every request itself until the static files were served through a plain binding.
- The first full build failed: the changelog entry's description ran past the 160-character limit
  of the collection schema. The built-page checks still passed because they read the previous build,
  so a failed `npm run build` must stop the sequence; it did here only because the exit code was read.
- Wrangler ignores `--route` overrides when given two configs, so the main Worker redirected every
  local request to https; local runs of both Workers use `--local-protocol https`.

## Review of the backup, chat panel, TikTok badge and footer work — 2026-11-12

A review of that work, before release, found:

- **The live badge said "LIVE now on Twitch" in English on translated pages.** site-v18.js now sets
  the label with `say()`, but only the two new TikTok labels were added to `CLIENT_STRINGS`, so the
  Twitch label fell back to English and overwrote the translated one in the HTML.
  `test-live-badge.mjs` checked TikTok and both-platform labels in Spanish and Japanese, never Twitch
  alone. The Twitch label is now a client string with the existing translations, and the test checks
  it in Spanish and Russian. Portuguese said "na TikTok"; it is now "no TikTok".
- **The Discord panel's note was untranslated on all 77 translated pages.** The build printed
  "1 untranslated" for each, but `test-i18n.mjs` only counts sentences in `src/i18n/source.en.json`,
  which hadn't been regenerated. The note is translated and the source list is regenerated, so the
  test sees it.
- **The CSV exports could carry spreadsheet formulas.** A guestbook name of `=HYPERLINK(...)` was
  exported as a live formula. Cells starting with `=`, `+`, `-`, `@`, a tab or a carriage return now
  start with an apostrophe, and `test-admin-connections.mjs` checks it.
- **The privacy policy dropped the Community page's Discord member widget**, which is still there,
  and named Discord rather than WidgetBot for the chat panel. Both are listed again, WidgetBot by
  name, on the privacy policy and the GDPR page, whose page and structured-data copies of the
  recipients sentence had also drifted apart (one lacked Twitch and Ko-fi, the other Neocities and
  live alerts). The chat panel's changelog entry described an unshipped first draft as removed.
- **The TikTok check presented itself as Chrome.** It now names this site; if TikTok refuses that,
  TikTok is left out. And with Twitch unchecked, a TikTok "offline" became a fresh site-wide
  "offline". Now only a live TikTok room is served without a Twitch reading; otherwise the packaged
  snapshot answers as before.
- **The child safety page never named the app** or said how to report from inside it, which Google
  Play's child safety standards expect. It now names the Mello Zone app and gives the in-app route.
- **`test-site-floaters.mjs` failed at 320 pixels**: its new Discord-panel steps left the Discord
  button hovered and focused (lifted 2px), and it measured back-to-top while it was still sliding in.
  The test now compares resting positions, which are 12px apart.
- The footer's three groups held 5, 5 and 7 links; they now hold 6, 6 and 5.
- Fixing that test exposed an older bug, also on production: with reduced motion, back-to-top
  never appeared on a screen under 650 pixels tall. Its 1px scroll marker at 650px started below the
  fold, and an instant scroll jumped from below it to above it without it ever being in view, so the
  IntersectionObserver never fired. The marker now spans the first 650px. The old test passed only
  because Playwright counts an element at opacity 0 as visible; it now waits for opacity 1.
- On phones an older 40rem rule put the footer groups in two columns, stranding the third under the
  first. That rule no longer touches the page links.
- The `app-ads.txt` work had been made on an older copy of `main`, before `ads.txt` shipped. Its test
  and `_headers` now cover both files.

## The Discord chat moved into the corner, and a stale preview hid it — 2026-11-11

- The first version put WidgetBot in a consent-gated section on `/community/`, with a
  community-only frame policy. Sammy asked for it in the Discord button at the bottom right instead.
  The section, its CSS and its policy were removed; the button now opens a `<dialog>` on every page
  and creates the WidgetBot frame on first open, like the Ko-fi panel.
- The frame policy had to become site-wide, because the button is on every page. `frame-src` now
  names `https://e.widgetbot.io` everywhere, and the Worker test checks that no script source is
  added and that `/community/` gets the same policy as any other route.
- The preview then failed to start with `WIDGETBOT_FRAMES is not defined`: `wrangler dev` was still
  running the bundle built before the policy was renamed. The source was correct; restarting the
  preview after a build fixed it. A stale Worker bundle can fail on any renamed constant, so the
  preview is rebuilt, not reused, after a Worker change.
- `tools/test-site-floaters.mjs` now opens the Discord panel at tablet and phone widths, checks the
  channel address, the bottom-right position, the one-time frame load, Escape and the close button,
  and focus returning to the Discord button. Its first run found the dialog at `y=0`: the stylesheet
  set only `margin`, while the browser's own dialog rule keeps `inset: 0` and `margin: auto`. The
  panel now sets `position: fixed`, `inset: auto <right> <bottom> auto` and `margin: 0`.
- `tools/audit.py` then failed on all thirteen English pages with "visible authored text changed
  during Astro build": the new `<dialog class="site-panel discord-panel">` sits after the footer,
  and the audit only excluded the old `kofi-panel` class. Chrome rendered from
  `site-chrome.ts` is now excluded by `site-panel`, like the floaters it belongs to.
- The privacy policy still said the Discord widget was on the community page. It now names the
  Discord chat and Ko-fi panels in the corners of every page, and the sentence was retranslated in
  all seven locales rather than left in English.
- `tools/test-text-fit.mjs` then failed at 320 pixels on
  `/changelog/mellozone-child-safety-standards/`: the inline code
  `https://akasammythepuppy.me/mellozone/safety/` ran 46 pixels past the viewport and was cut off by
  the article. Inline code had no wrapping rule outside the enlarged-text modes. `content-v1.css`
  now sets `overflow-wrap: anywhere` on `.content-body code`, so a long URL breaks inside the column
  instead of running off a phone.

## TikTok joined the live badge without an official API — 2026-11-11

- TikTok publishes no live-status API. The Worker reads the public live-room endpoint TikTok's own
  web player uses (`/api-live/user/room/`, room status `2` live and `4` offline). The endpoint is
  undocumented and can answer a Worker with a challenge, so a failed or unreadable check returns
  `null` and leaves TikTok out of the snapshot rather than claiming Sammy is offline there.
- The first combined snapshot kept one `polledAt` at the top level, which would have let a fresh
  TikTok check keep a stale Twitch count alive. Each platform now carries its own `polledAt`, the
  browser ages them separately, and `isLiveOnTwitch` reads the Twitch entry rather than the top
  level. Older and packaged snapshots still work as they did.
- The badge's label had to become a client string, because a translated page must name the platform
  in its own language. `LIVE now on TikTok` and `LIVE now on Twitch and TikTok` were added to
  `tools/i18n.mjs` and all seven locales.
- `tools/test-live-status.mjs` covers Twitch only, TikTok only, both, an unavailable TikTok, an
  unknown room status, both sources failing, and the per-platform freshness. The room endpoint was
  also checked from the host: `@akasammythepuppy` returned status `4` (offline) with room
  `7703038058291055374`. Whether a deployed Worker gets the same answer is unverified; the fallback
  is Twitch-only, not a false claim.
- `tools/test-live-badge.mjs` then failed on "a snapshot with no polledAt": the legacy path returned
  a live platform without asking whether the snapshot was fresh. `fresh()` now requires a finite
  `polledAt`, and the legacy path uses `fresh(snapshot)`, so a snapshot with no timestamp cannot
  keep the badge on.
- `tools/test-browser.mjs` counted the live badge's ring and dot as entrance animations on the
  changelog routes once the feed was live. They are a status signal, not content arriving, and
  `tools/test-live-badge.mjs` checks them directly, so the startup check excludes
  `[data-live-badge]`.

## Footer links grouped without adding a string — 2026-11-11

- The footer was one long wrapping row. It is now three unlabelled groups, 5 + 5 + 7, built from the
  same ordered list so `tools/test-site-chrome.mjs` sees the same destinations in the same order.
  Group headings were rejected because each would be a new visible string on every page in every
  language.
- On phones each group is a wrapping row rather than a column, which keeps the footer short. The
  three-column layout and the mobile row are covered by the browser and text-fit suites.

## Admin backup exports the data that had no way out — 2026-11-11

- Settings and guestbook live in D1 and reports in sealed KV, and the panel could only show them one
  item at a time. The new Backup page adds read-only downloads: `settings.json`, `guestbook.csv`,
  `reports.csv` and a combined `backup.json`.
- CSV cells are quoted when they contain a comma, quote or line break, so a guestbook message cannot
  break the file. A report that cannot be unsealed is kept and marked `unreadable` instead of being
  dropped. Every download is an attachment with `no-store` and `noindex`, because reports can carry
  a visitor's email address and what happened to them.
- `tools/test-admin-connections.mjs` checks all four files, the quoting, the unreadable report, the
  headers and that a POST is refused. Its first report-row expectation had seven commas for nine
  columns; the export was right and the test was corrected to eight.
- The first version reused the admin pages' readers, so `guestbook.csv` stopped at 200 messages and
  `reports.csv` at 100 reports while the page promised every one. The backup now reads through
  `listAllEntries` (no `LIMIT`) and `listAllReports` (KV cursor, unsealed 25 at a time), and
  `countReports` follows the cursor too. The test now exports 201 messages and a report list split
  across two KV pages, and checks the guestbook query carries no `LIMIT`.
- The overview's Twitch tile was still reading the combined live snapshot, so a TikTok answer alone
  would have shown "Twitch Offline" when the Twitch poller had failed. The tile now reads the
  `twitch` entry and shows its dash when that check is missing. The admin tests also set
  `TIKTOK_LIVE=false`, so a unit test can no longer reach tiktok.com.

## The new navigation bar's first draft — 2026-11-11

- Moving the display button into a new `header-tools` wrapper put a second `header` variable in
  `site-v18.js`'s scope, and the build stopped with a syntax error. The fit check now runs in its
  own block.
- At 1024 pixels the eight pills were wider than the row and shrank into each other. Between 58rem
  and 72rem the pills now tighten and the name is hidden beside the avatar for sighted visitors.
- At 1152 pixels the fit check centred the avatar alone, because the hidden name took no room. It
  now centres only above 72rem, where the name shows.
- On phones the brand would not shrink, so the menu button was squeezed to 2 pixels and the menu
  could not be opened. The brand now gives way and the menu button and tools keep their size.
  All four were found in screenshots before any test ran.
- `tools/test-text-fit.mjs` then failed with 1,127 problems: the new "Creator Page" line was set at
  .68rem, 10.9px on most screens and 8.5px at 320 pixels, where the root text size is smaller. It is
  now never below 12px, the site's floor. The next run still found 324 problems at 320 pixels: a
  rule in `src/lib/layout-safety.ts` forced the line to `.53rem !important` below 24rem. It had never
  mattered because the line used to be hidden on phones. It is now 12px there too.

## Ko-fi and Discord buttons would never have appeared on blog and changelog pages — 2026-11-11

- The corner buttons wait for the cookie choice so they never cover the consent bar. The first
  version only looked for the `cc_cookie` cookie, Global Privacy Control or Do Not Track, but blog
  posts and changelog entries (65 of 158 pages) load no analytics and so never show the bar: there
  the buttons would have stayed hidden. `tools/test-site-floaters.mjs` caught it on `/blog/`.
  `site-v18.js` now shows them at once on any page without `site-analytics`, and the test checks
  `/blog/` and a changelog entry.
- `tools/audit.py` compares each page's authored text with its source and failed on twelve pages
  once the shared Ko-fi panel text was added after the footer. The buttons and the panel are now
  excluded there, like the header and footer they are rendered with, and checked by the new test.
- The browser suite's axe scan then failed `region` on every route at both widths (118 results):
  the buttons sat after the footer, outside any landmark. They are now a `<nav>` labelled
  "Support and community", translated, and the new test checks the landmark.
- In headless Chrome the real ko-fi.com embed answers with an error page, so the test answers
  ko-fi.com itself. The embed was checked in a real browser, where it loads with no console errors.

## Connection failures were shown once and lost — 2026-11-11

- Sammy's Instagram connection reached the callback at 00:17 UTC on 2026-11-11 and was turned
  down, but the reason was only in the redirect's `?error=` and on screen. The follow-up page view
  wasn't in the sampled logs, so the cause couldn't be found afterwards.
- `connectFailed()` now records `{at, step, message}` under `diag:<platform>:last-failure` in
  `ADMIN_GRANTS` for 14 days, logs it as `admin_connect_failed`, and the Connections card shows it.
  A success deletes it. The steps are `start` (Worker settings missing), `consent` (the platform
  returned an error), `state` and `verify` (anything thrown after the code came back).
- Messages pass through `blankSecrets()`, which hides any run of 40 or more token-like characters,
  in case a platform ever echoes one back.

## Two workflow failures from the admin panel's releases — 2026-11-11

- **Google Search Discovery had failed on every push since `f4788af`.** Its "Reject old production
  hostname" step is a second copy of the old-subdomain scan in Validate, and the admin panel's
  GitHub links name the repository, which shares that name. The Validate copy was fixed on
  2026-11-10 and this one wasn't. Both now ignore the repository's own GitHub address and still
  fail on the bare hostname. Any new copy of that scan needs the same exception.
- **Validate's 35-minute limit cancelled `d62abda`'s run mid-way through the accessibility
  suite.** Every earlier step had passed. Runs had grown to 27 to 36 minutes as the browser and
  accessibility suites took on the admin, webring, guestbook and live alert checks. The limit is
  50 minutes now.
- Found in a review of Sammy's Instagram Unified Login change (`f2fc74e`, pull request #2), which
  itself passed every step that ran.

## Live alerts — 2026-11-10

- **Why EventSub and not polling:** all five cron triggers on the account are in use, and GitHub's
  schedule fires hours late. Twitch calls `/api/twitch/eventsub` instead. The webhook secret is
  made by the Worker and sealed in `ADMIN_GRANTS`, and messages are checked for signature, age
  (ten minutes) and repeats.
- **Why empty pushes:** a push without a payload needs no RFC 8291 encryption, so only the
  endpoint is stored: no `p256dh` or `auth` keys. The service worker fetches
  `/api/alerts/latest` for the words. Endpoints must be at Google, Mozilla, Apple or Microsoft's
  push hosts, so the Worker can't be pointed at any other URL.
- **Subrequests:** Workers Free allows 50 per invocation, so a send handles 40 devices itself and
  passes later slices to fresh invocations through the `SELF` service binding, behind an HMAC token.
- The D1 `push_subscriptions` table was created on the remote database before the push.
- Settings now only look themselves up for page addresses (ending in `/` or `.html`). Before, an
  active announcement made every other Worker-served file, such as `/alerts-sw.js`, skip its
  conditional response.
- Failed on the way, then fixed:
  - **A script edit swapped two characters in `site-v18.css`** instead of adding the button styles,
    turning `.14` into `s14` and `/*` into `**`. The edit was passed as one pair rather than a
    list of pairs, so it destructured the first two characters of each string. The build's CSS
    parser caught it. The file was restored from Git and the styles added properly.
  - **Twitch's 204 replies were built with an empty-string body**, which a 204 can't carry. Node's
    Response refused it in the tests, and the Worker would have too.
  - **The Alerts admin page overflowed by 143 pixels.** The last-alert time was escaped twice,
    showing its `<time>` markup as one long word. A test pins it now.
  - **The Twitch secret field was unstyled,** because the admin styles didn't cover
    `type="password"`.

## Verification codes and blog import — 2026-11-10

- Verification codes are a setting rendered into the home page's `<head>` (`renderFeedPage`
  gained `append`), tagged in the ETag like the other settings. Codes are held to
  `[A-Za-z0-9_\-=.:+/]`, so a pasted value can't close the attribute, and `verificationHtml` checks
  again when it renders.
- Verification files can't be managed the same way: `run_worker_first` skips `*.txt` and `*.xml`, so
  a Worker route never sees a request for one. Naver's and Seznam's existing files stay in
  `public/`.
- Workers have no XML parser, so `feed-import.js` reads RSS, Atom and JSON Feed with patterns,
  handling CDATA and entities, and converts a post's HTML to Markdown the same way. Headings move
  down a level, so an imported post can't bring a second H1, which the audit refuses.
- Sammy chose full copies over excerpts on 2026-11-10. Copies stay self-canonical (rule 7), and
  the editor requires a confirmation of authorship or permission before an import can be committed.
- Failed on the way, then fixed:
  - **The import page scrolled sideways by 16 pixels at 320 wide**, from the saved feed's long
    address in a row that couldn't wrap. Rows wrap now.
  - **The permission checkbox shrank** when its long label wrapped, because it was a flex item that
    could shrink, and the imported post's source link was under 24 pixels tall.
  - **Two editor tests failed** when commit messages briefly said "via" for every save. Only imports
    say "via the admin panel" now, and edits keep "from the admin panel".
  - **The browser suite ran against a preview that reloaded mid-run**, because Worker files changed
    while it ran. The release was re-tested from start to finish afterwards.

## Post editor: publishing from the admin panel — 2026-11-10

- Before building the editor, a trial edit was built and audited: one post retitled and one new
  post added. Two checks failed:
  - **`tools/audit.py` needs 3 to 12 keywords** on a page, while the content schema accepts 1. The
    editor requires 3 to 12.
  - **`test-indexing-surface.mjs` failed on any change to a post's words or a new post.** That's
    also why Sammy's GitHub-web blog edits on 2026-11-07 would have failed Validate even after
    their stray H1 was fixed. The comparison now leaves out blog and changelog entries' title,
    description, og:title and og:image, entries present on only one side, and their sitemap
    entries. Their structure is still compared, and every page is still checked for index,
    self-canonical and one H1. A unit test pins all three behaviours.
- `route-lastmod` and `test:delivery` were already fine with content edits.
- **The first round trip of every existing post failed for three changelog entries.** They write
  `keywords: ["a", "b"]` inline, which the frontmatter reader didn't parse. `worker/src/entries.js`
  reads both forms now, and `tools/admin-report.mjs` uses the same reader, so its keyword counts
  for those entries were also wrong before. All 51 posts and entries now load and save back without
  a field changing.
- The repository is addressed by numeric ID in `github-content.js`, so the code never names the
  repository. Its name matches the old hostname that the release scan forbids.
- Sessions from before this release carry no GitHub token. The editor asks them to sign in again
  rather than failing on GitHub.

## Admin suite: Content, SEO and Settings — 2026-11-10

- **IndexNow had never used a verifiable key.** `tools/submit-indexnow.mjs` submitted with
  `94ef…`, whose key file answers 404. The site serves `2150d09272f847bba1debc471304f896.txt`.
  IndexNow takes the request first and checks the key later, so the workflow showed green every
  time. The script and `worker/src/indexnow.js` both use the served key now, and
  `tools/test-site-settings.mjs` fails if either drifts from the file.
- Site settings change pages at request time, so they follow the feed-snapshot pattern: rewrites
  through `renderFeedPage` (which gained `prepend` and `replace`), and the settings' tag in the
  ETag. Each page's stylesheet is trimmed to the classes in its built HTML, so the banner and the
  guestbook note carry inline styles. The CSP allows inline styles, not inline scripts.
- The D1 `settings` table was created on the remote database before the push. Saving a setting
  without it would have failed.
- The SEO audit first flagged 8 `.html` files: old moved-page stubs and search-engine verification
  files, which are meant to stay out of search. It now measures directory pages only, 153 of them.
- Failed on the way, then fixed:
  - **On a phone the page scrolled sideways by about 246 pixels.** The screen-reader text inside the
    tab badges is absolutely positioned, so it escaped the scrolling tab row. The tab links are
    positioned now, which keeps it inside.
  - **The tables were cut off on the right** at desktop (SEO) and tablet (Content), because titles
    were held to one line and the wrapper hid overflow. Titles wrap to two lines now, and the
    wrapper scrolls if a table is ever wider.
  - **The announcement checkbox and short page links like `/` were under 24 pixels.**

## Validate failed on the admin panel's GitHub link — 2026-11-10

- Validate failed on `f4788af` at "Validate canonical domain migration". That step greps `astro/`
  for the site's old Mello Zone subdomain, and the overview's "Builds on GitHub" link names the
  repository, which has the same name. The local sequence doesn't run that step, so it passed
  before the push.
- The scan in `.github/workflows/deploy-cloudflare.yml` now ignores matches that are the
  repository's own GitHub address, and still fails on the bare hostname anywhere else.
- **The first fix failed the same scan** (`44eed09`), because this note quoted the old hostname.
  Write about it without spelling it out: the scan reads this file too. Before pushing, run the
  same grep locally from `astro/`, filtering out the repository's GitHub address.

## Admin sign-in said only "no_answer" — 2026-11-10

- Sammy's sign-in stopped at "GitHub did not return a token (no_answer)". The code turned every
  token-endpoint answer that wasn't JSON, and every network failure, into that one word, so the
  page couldn't say which happened. GitHub's own errors, such as a wrong client secret, would have
  shown their real code instead.
- The attempt isn't in the Worker's logs, which keep about one request in ten.
- Reproducing it from outside didn't work either. The Cloudflare API connector's sandbox blocks
  github.com outright ("requests to github.com are not allowed"), which looks like GitHub refusing
  but isn't. Don't read that 403 as GitHub's answer.
- The token request was the one GitHub call without a `User-Agent`. It sends one now.
  `githubToken()` reports GitHub's error code, the HTTP status of a non-JSON answer, or
  `timed_out` / `unreachable`, and the page shows that with a plain-language hint. Not verified
  against a real sign-in yet: only Sammy can sign in.

## Admin control panel — 2026-11-09

- `/admin/` is now an overview, and platform connections moved to `/admin/connections`. The OAuth
  callback addresses didn't change, so no platform's app settings needed updating. Connect,
  Forget and error redirects now land on `/admin/connections`, and the tests follow them there.
- Each overview figure is read on its own and settles to `{ok, value}`, so a missing binding or a
  failed read is a dash on one tile. The test environment has no `SITE_DB`, `REPORTS` or poller,
  which is how that path is tested.
- `ADMIN_CSP` now allows `img-src 'self'` for the logo and Sammy's art. Scripts stay `'none'`.
- A `version_metadata` binding gives the overview the deployed version's id and time.
- **Validate had failed on `main` since 2026-11-07**: the revised back-to-streaming post had a
  `# ` line in its body, a second H1 next to the title, and `tools/audit.py` stopped there. Workers
  Builds deploys without waiting for Validate, so the page went live that way. The line is a `## `
  heading now, with its wording unchanged.
- Failed on the way, then fixed:
  - **The summary sentence listed all four platforms with commas and no "and"**, which read badly
    beside the rest of the sentence. Three or more now become a count.
  - **Sammy's art rendered as an oval**: the file isn't square. It's cropped to a circle now.
  - **"View the site" sat alone on a third row of tabs on a phone.** It moved under the panel's name,
    and the four tabs make an even two-by-two grid.
  - **Three panel links and the panel name were under 24 pixels tall.** They have padding now.
  - **The guestbook and reports pages showed raw ISO timestamps.** They now show a date and time in
    Sammy's time zone, with the exact value in a `<time>` element.

## The Fox Manual redesign of foulfoxhacks.dev — 2026-11-05

- `dev/` moved from the bento design to a printed field manual that Sammy chose. It ships on the
  existing Worker. The separate Worker Sammy also asked for hasn't been created.
- Failed on the way, then fixed:
  - **`dev/tools/test-built.mjs` wouldn't load**: an unescaped slash in a regular expression ended it
    early. The session that wrote it was interrupted before fixing it, which left the redesign
    uncommitted for a day.
  - **All 17 pages then failed the language check**, because the test still expected `lang="en"`
    after the layout moved to `en-US`.
  - **Lighthouse flagged About for a stretched image**: the 192-pixel logo shown at 356 pixels. The
    home and About images now choose from the 192 and 512 files.
- `4dce051`'s Validate run was cancelled, not failed: a newer push to `main` replaced it.

## Furry webring widget on /buttons/ — 2026-11-04

- `worker/src/content-security-policy.js` now builds the policy per page. Only `/buttons/` allows
  `https://furryring.neocities.org`, and every other page keeps the policy it had.
- The ring's widget marks its random link with an inline `onclick`, which the policy would block. A
  hash of that exact handler under `'unsafe-hashes'` allows it, on this page only. The link's
  `javascript:void(0)` href stays blocked, which is harmless because the handler has already sent the
  visitor on.
- The ring's own `onionring.css` can't load under `style-src`, so `press.css` styles `#furryring`.
  The box only appears once there's a table in it, so an unreachable ring leaves no empty frame.
- `tools/test-webring.mjs` stands in for the ring's two scripts, because the ring can't list this
  site until the widget is live and a real run only ever shows the waiting message.

## Favicon and social cards from Sammy's art — 2026-11-04

- `tools/build-brand-images.mjs` makes every icon and card from `src/assets/brand/sammy-art.webp`.
  Tab icons crop to the face in a circle; app icons use the head on a solid background. `/favicon.ico`
  holds PNG entries at 16, 32 and 48 pixels, and `sharp` cannot write .ico, so the tool writes the
  directory itself. The v8 icons stay because `dev/tools/copy-shared-assets.mjs` still copies them.
- `/favicon.ico` and `/apple-touch-icon.png` answered 404 before this.
- Failed on the way, then fixed:
  - **The first card ran diagonal bands through the text**, half hiding "Streamer". The art brings
    its own stripes, so the bands went.
  - **The title touched the snout and the art's paw print was clipped at the card's edge.** The art
    moved 46px right, which took the paw off the card cleanly.
  - **Privacy and Terms stayed on the old share image**, 16 pages across the languages, after this
    change was recorded as covering them. A check of every built page's share tags found it.
  - **Fixing those two then failed `tools/audit.py`**: `image_src must match og:image`, because the
    fix moved the meta tags and left the `image_src` link behind.

## Guestbook, boop counter and the admin security check — 2026-11-04

- A new D1 database, `creator-site`, holds the boop total and guestbook messages. Its schema is in
  `tools/site-db.sql`, applied by hand. D1 rather than KV because a read-then-write on KV can lose
  boops, and the free plan allows 1,000 KV writes a day against 100,000 D1 row writes.
- `passesTurnstile` moved to `worker/src/turnstile.js` and now takes the action, so each form's
  token only works for that form.
- The admin sign-in is the one admin page with a script, so it has its own policy, allowing only
  `challenges.cloudflare.com`. It is real Turnstile in the site's own look, and it says so. It is not
  a copy of Cloudflare's page. `/admin/login` only accepts a POST with a passing token, except when
  `TURNSTILE_SECRET_KEY` is missing, which is what keeps the older sign-in tests valid.
- The Privacy Policy, Terms, GDPR, COPPA and Responsible AI pages now mention the guestbook, as
  planned on the day it shipped.
- Failed on the way, then fixed:
  - **`/api/boop` and `/api/guestbook` answered 500 in the preview.** The local D1 had no tables, because
    the schema is applied by hand. `npm run preview` now applies `tools/site-db.sql` first, and both
    routes answer a 503 on any database failure rather than crashing.
  - **An install script stopped halfway** on a line ending with a comma, and its repair then hit the
    heredoc backslash problem again. Only re-run what did not apply.

## Now, avatars, buttons, communities and the build number — 2026-11-04

- The footer's template credit moved to `/trust/#credits`, not away: Big Picture by HTML5 UP is CC BY
  3.0, and `LICENSE.txt` and the comment in `home.html` still say so.
- `tools/stamp-build.mjs` runs after `i18n.mjs apply`, because a number that changes on every build
  cannot be a catalog key. Every deploy now changes every page's bytes, so ETags change per deploy.
- `/now/` came from the 24 October blog post, then the return to streaming. `/about/` says "still
  streaming", which read wrong during the break and is true again.
- The logo panels are baked onto a dark background, because three of the four logos are white and
  the themes would have put them on a light one.
- `/avatars/` credits only what the site already knows: Sammy's work, the base named in each entry,
  and the character or owner. No base model creators are named, because none are on record.
- "Caretaker Little Xavier (Daddy Xavier)" is listed as "Xavier Mini Canine" in the gallery, because
  the conduct and stream rules say age regression stays non-sexual. `/work/` keeps the original name.

## Trust pages, the report form, and a stale GitHub secret — 2026-11-04

- **Admin sign-in failed with "GitHub did not return a token".** GitHub redirected back with a code,
  so the client ID and redirect were fine, and the failure was the token exchange. The code hid
  GitHub's answer behind `.catch(() => ({}))`. A probe with the real client ID and a fake code answers
  `incorrect_client_credentials` for a wrong secret and `bad_verification_code` for a right one. The
  secret on record failed that, so it has been regenerated since. The page now shows GitHub's error
  code, which is not secret.
- The new pages are English only. Privacy and Terms are translated, so their 33 new segments went into
  all seven catalogs. If a page is added to `TRANSLATED_ROUTES`, its text must be translated first.
- Turnstile loads on first use of the form, not with the page, so readers never fetch it.
  `challenges.cloudflare.com` is in `script-src` and `frame-src`.
- The guestbook was in the approved wording, but it does not exist, so it is out of the published
  text. Add it back to Privacy, GDPR, COPPA and Terms on the day it ships.
- Failed on the way, then fixed:
  - **A heredoc lost backslashes** in a script, twice. JavaScript that holds regular expressions or
    escapes goes in a real file, not a `node - <<'EOF'` block.
  - **`indexOf` found the summary line instead of the body** in a changelog file, cutting off its
    frontmatter. Files with frontmatter get rewritten whole.
  - **The preview stopped mid-run twice**, which reports as `ECONNREFUSED` from the suite running at
    the time. Check `curl` before reading such a failure as a site problem.

## Report backend — 2026-11-04

- `/api/report` and `/admin/reports` are live, with no public form yet: the page's wording is not
  approved, and the Privacy Policy still says the site has no contact forms. Nothing renders the
  Turnstile widget, so no token can be obtained, and the endpoint refuses everything for now.
- Sender is `noreply-form@foulfoxhacks.dev`. Sammy's first choice was this domain, but Email Routing
  needs a domain's MX records to itself, and Zoho delivers `contact@akasammythepuppy.me`.
  Enabling it through `/email/routing/dns` with a `name` failed with code 2007: that field is for
  subdomains. The root domain uses `/email/routing/enable`.
- `TURNSTILE_SECRET_KEY` and `REPORT_TO` are Worker secrets, set by API, and the Turnstile secret was
  never printed. `seal` and `unseal` moved to `worker/src/sealed.js` so reports can use them without
  a circular import.
- Sending needs Sammy to verify the destination address first. Until then a report is still saved,
  and the email failure reaches Sentry.
- Retention is 12 months, which Sammy has not confirmed yet.

## Live badge, and a build that failed on a cron limit — 2026-11-04

- `update-live-status.yml` says `*/10`, but GitHub ran it every five to seven hours, so a stream
  could fall between runs.
- **`bcbb8c1` failed its Workers Build.** It added a cron trigger for a new poller, and the account
  is on Workers Free, at the limit of five cron triggers. `wrangler deploy` uploaded the code and
  then failed on the schedule, so the site updated while the build reported failure. Every later
  push would have failed the same way. Nothing tests this before release: `wrangler deploy --dry-run`
  sends no API requests, and the deploy was only caught by reading the schedule back afterwards.
- **The fix removed the need for a cron.** `social-poller` already polls the Twitch viewer count every
  five minutes through DecAPI, with no credentials, and the site was already bound to it.
  `worker/src/live-status.js` reads that, and the new poller and its Twitch credentials are gone.
- A count over ten minutes old, or marked not current after a failed poll, is rejected, and the feed
  falls back to KV and then the packaged snapshot. `isLiveOnTwitch` and the badge both give up once
  `polledAt` is ten minutes old. The packaged snapshot has no `polledAt`, so the home page treats it
  as before, and the badge stays hidden on it.
- **The badge linked to a page that disagreed with it.** `/live/` is built saying "Offline right
  now", and only the slow GitHub job rebuilds it, so during a stream the header said live and the
  page said offline. Found by reading the page after release. `site-v18.js` now updates that line
  from the same check, using the badge's already translated label.
- Known limits: viewers are the only signal, so a stream with nobody watching reads as offline. If
  the GitHub job built `/live/` as live, this does not correct it: it only moves an offline page to
  live and back.
- `FEEDS` KV has no keys. Nothing writes it, though the comment in `feeds.js` says the pollers do.
- Also failed on the way, then fixed:
  - **The numbers passed and the page looked wrong.** Measuring for overlap and overflow found
    nothing at 320px, but a screenshot showed the name on four lines and the menu button squeezed.
    Phones now get a status dot on the logo, and `test-live-badge.mjs` compares each page with and
    without the badge, so a wrapped name or narrowed button fails.
  - **The pill was 21.8px tall**, under the 24px minimum tap target. Found by the same test.

## Validate ran out of time — 2026-11-04

- The run for `ab7644b` ended `cancelled` at 20 minutes 25 seconds. Nothing cancelled it: the job's
  own `timeout-minutes: 20` did, partway through `test:a11y`. Text-fit had passed on 132 routes by
  then, so the font fix held, and only the theme checks never ran.
- It went unnoticed because earlier runs failed at text-fit and never reached the theme checks. With
  that fixed, the whole job needs more than 20 minutes. The limit is now 35.

## Text-fit in CI, and headings sized in ch — 2026-11-03

- `test-text-fit` had failed in the Validate workflow on every push since 847f5b9 (12 problems, then
  129) while passing locally on the same code. It was never reported as a site problem because the
  workflow's result was not watched; Workers Builds deploys regardless of it.
- Cause, measured rather than assumed: with no Linux here, a test injected a font under the name
  `ui-sans-serif`, which leads the stack and which Chrome treats as an ordinary family.
  `CSS.getPlatformFontsForNode` confirmed the swap. Verdana, a stand-in for DejaVu Sans, gave 116
  problems in nearly CI's language spread (de 18, fr 16, pt-br 14, ru 47). Arial, metric-identical to
  Liberation Sans, gave 43, in nine real cases.
- The real bug: `max-width` in `ch`. `ch` is the width of the font's zero, about .6em in Segoe UI
  Black but .556em in Arial Bold. "Development" measured 272px natively and 276px in Arial, while its box
  went from 278px to 258px. Display headings now use `em` at their native proportions. Paragraph
  measures keep `ch`, where a slightly different width harms nothing.
- Translated words too long for their heading joined `__hyphenation` in es, de, fr and ru.
- `tools/ci-fonts.conf` points `system-ui`, `sans` and `sans-serif` at Liberation Sans in CI, and
  `tools/check-text-font.mjs` fails the run if Chrome renders anything else.
- Failed on the way, then fixed:
  - **The first lead was wrong.** The word looked too wide for the font; it was the box that moved.
  - **`/ru/live/` still split "эфире?" at 768px** after the first pass, found by re-running only the
    failing pages. It joined the hyphenation list.

## YouTube moves to the Data API — 2026-11-03

- `check-feed-delivery health social` failed on `youtube: 404 Not Found; cached items preserved`. The
  feed history showed it flapping since at least 27 October: 12 of the last 21 recorded polls failed.
- Ruled out by measurement:
  - **The channel ID** is right: the channel page, its canonical address and its RSS link agree.
  - **The User-Agent.** One browser-UA request answered 200, which looked like the cause, but 32
    repeated requests from curl, a browser UA, a bot UA and Node's fetch all answered 404 or 500.
    YouTube's own channel answered 404 too. That 200 was chance.
  - **Lost items.** "15 fetched" against "4 cached" is not a loss: four are shown either way.
- Fix: `fetchYouTube` uses the Data API when `YOUTUBE_API_KEY` is set and falls back to RSS, both
  through `youtubeItem`. The poll step in `update-social-feed.yml` now receives the key.
- Failed on the way, then fixed:
  - **A build in the shared checkout would have carried another session's uncommitted `astro/`
    edits** into the sitemap and crawler snapshot, so this was built in a clean `git worktree`.
  - **A worktree under the scratch directory failed with "Filename too long"**: the repository's
    changelog paths pass Windows' limit there. A short path works.

## After the 3 November release — 2026-11-03

- Production passed: 58 sitemap routes on fresh GET and HEAD, a conditional 304 with the same robots
  policy, `robots.txt` byte for byte, a clean console, and all five consent states. Sentry received
  spans from version 82bf12e4 with no error issues. Lighthouse: home 94 mobile and 100 desktop,
  `/projects/` 89 and the SDRNova guide 93 on mobile, all 100 for accessibility, best practices and SEO.
- Failed, then fixed:
  - **`test-sentry` failed in Validate on 66d5238** with a `transaction` envelope where it expected a
    `span`, yet passed on the same commit in the social feed run minutes later, so it was flaky, not a
    block on the feeds. With several SDK clients in one process, which transport receives a report
    depends on timing. The file now shares one capture, waits briefly for a late flush, accepts
    either envelope, and runs the no-DSN check first. Stable in 12 of 12 runs and 6 of 6 under CPU
    load, and it still fails if query strings are collected.
- Open:
  - **IndexNow refused the release's 31 changed URLs** (the automatic limit is 10). That guard is
    working as written; the URLs need one deliberate run with `force_baseline`.
  - **The YouTube feed answers 404**, reported by `check-feed-delivery health social`. Cached items are
    preserved, so pages are fine but YouTube content is not refreshing.
- Do not run `cf workers check` here: it starts converting the project to the Astro Cloudflare
  adapter. In a checkout shared with another session, do not stash either; `git replay` rebases
  without touching working files.

## Search clean-up, SDRNova T25 and the ticker switch — 2026-11-03

- The pieces:
  - `tools/i18n.mjs` rewrites `<body itemid>` to the translated URL, matching the JSON-LD `@id`
    it already localized. Search Console's "Missing field mainEntity" on `/zh-cn/press/` was the
    English `itemid` on `itemtype=ProfilePage`: with no JSON-LD node to merge with, it read as a
    second ProfilePage. `test-i18n.mjs` now fails on any translated page whose `itemid` is not its
    own; it failed in all seven languages without the fix.
  - `/blog/` is `["CollectionPage","Blog"]`: `primaryImageOfPage` is a WebPage property, so the
    plain `Blog` node was the one schema.org validation error.
  - `ArticlePage`, `ProjectDocument`, `blog.html` and `changelog.html` declare `x-default`. The
    home page and the projects hub drop their own `en-US` alternate: both are translated routes
    that `i18n.mjs` already gives `en` and `x-default`.
  - The Mello Zone Organization on home and connect carries the `logo` and `sameAs` that
    mellozone.site publishes in its own record.
  - `content.config.ts` adds `searchTitle` (60) and `description` (160); for changelog entries
    the build fails if a long title or summary has neither. `ArticlePage` adds its ` | Sammy` suffix
    only while the title fits. Blog posts are exempt: their title and summary are Sammy's.
  - Changelog entries link their older and newer neighbours (`.entry-pager`), and the deploys entry
    links the blog post it already named.
  - Display settings has a ticker switch; `site-v18.js` moved the ticker into `startTicker()` so it
    can start after load, and `showTicker()` serves the close button, the switch and Reset.
  - SDRNova T25 is the sixth project, at `44ad46d` (v0.4.2). `INDEXABLE_PATHS` includes it, and
    `test-projects.mjs` reads each image's `imageDate`.
- Failed on the way, then fixed:
  - **The draft SDRNova record said v0.3.0 was the latest release.** It was reviewed on 29 October
    and sat unpublished while v0.4.0, v0.4.1 and v0.4.2 shipped. A check of the repository before
    release caught it. Re-reviewed: DMR Tier III trunking moved from unsupported to supported,
    control channel hunting replaced a listed gap, and the Setup tab is gone from the interface.
  - **The uncommitted SDRNova work was lost with its folder** when the repository moved to a fresh
    clone. It was rebuilt from the earlier session's transcript and scratch files.
  - **`test-projects.mjs` assumed every image was dated 20260907**, which a project with its own
    `imageDate` would have failed.
  - **`ProjectDocument`'s new `x-default` doubled the hub's**, because the hub is a translated
    route. Found by re-running the audit against the build, not by a test.
  - **A hub description of 159 characters implied the SEO tools were for Next.js**; only Rank Math
    is. Rewritten to keep each project accurate at 160.
  - **`test-press` failed "all five press project references"** because it looped over every
    project, and the press kit deliberately lists five. Adding SDRNova there would be press copy
    nobody wrote, so the test now names the five it covers.
  - **`test-indexing-surface` reported 196 differences**, as it should for this release: x-default
    alternates, titles, descriptions, the blog's schema type, four new routes, `llms.txt` and the
    sitemap, with no change to any robots or canonical signal. Reviewed, then written with
    `node tools/indexing-surface.mjs --write`.
- Found and left, for a separate decision:
  - **`test:a11y` has failed in the Validate workflow on every push since 847f5b9** (129 text-fit
    problems at c8a3a4e and 9d4ace2) while passing locally on the same code. The site uses system
    fonts, and the Ubuntu runner falls back to the much wider DejaVu Sans.
  - **`check:feeds` can time out at four minutes** while Cloudflare is still deploying: run
    41687911819 failed although the snapshot it waited for went live.

## Sentry release failure, recovery and redo — 2026-11-03

- What broke (4fe4cb4, 82d5f27, 56887cc, 6101c39, 8df5bb8, 31 October):
  - `worker.js` called `Sentry.init()`; `@sentry/cloudflare` 11.10.0 has no `init` export (it
    wraps the handler with `withSentry`). Every request threw `TypeError: Sentry.init is not a
    function`. Production was rolled back from the Cloudflare dashboard at 17:59 UTC and version
    `28b56780` (f456284) promoted at 18:02. `main` kept the commits, so `test:worker` failed in
    every scheduled workflow from 31 October 18:00 to the push of this release: no social,
    community or live-status refresh and no health report for three days.
  - `INDEXABLE_PATHS` lost the seven project guides, replaced by `'/projects//'`. The
    sitemap-driven loop in `test-worker.mjs` would have caught it, but the test crashed first.
  - `npm audit --omit=dev --audit-level=high` failed: `@sentry/cloudflare` declares `wrangler` as
    a peer, which put miniflare's `undici` 7.0.0–7.30.0 into the production graph.
  - `src/lib/sentry.ts` was never imported; the Vite plugin had no token in any build.
  - The clone that made 6101c39 had `core.autocrlf=true` (Git for Windows' system default).
    `route-lastmod.mjs` hashed CRLF sources, so all 40 routes' lastmod moved to 2026-10-31.
- Recovery: 69bbd14 reverts the five commits (astro/ identical to f456284); ce90b5c adds
  `.gitattributes` (`* text=auto eol=lf`) and normalizes line endings in the lastmod hash.
- Redo:
  - Worker: `export default withSentry(sentryOptions, {...})`, options in `worker/src/sentry.js`
    with `dataCollection` turning off user info, cookies, headers, bodies and query parameters.
    `wrangler.jsonc` adds `nodejs_compat` (AsyncLocalStorage), the version-metadata binding, the DSN
    and a 0.1 trace rate; `npm run preview` passes `--var SENTRY_DSN:`. wrangler 4.153.0 (the
    oldest with `undici` 7.30.1); `workerd@1.20261023.1` added to `allowScripts`.
  - Browser: `tools/build-sentry-browser.mjs` bundles `init` and `browserTracingIntegration`
    from the pinned `@sentry/browser` devDependency into
    `public/assets/vendor/sentry/11.10.0/sentry.min.js` (201 KB, 69 KB gzipped), because the
    npm package no longer ships CDN bundles. `site-analytics.js` loads it inside
    `loadAnalytics`, so after Analytics consent, never with GPC/DNT or on a local preview, with
    `allowUrls` limited to the site and the same `dataCollection`. CSP `connect-src` adds the
    ingest origin. `CONSENT_REVISION` is 2 in both `site-analytics.js` and `consent.js`.
  - Privacy policy and the cookie bar's Analytics text name Sentry, as Sammy approved; seven
    catalogs updated (1160/1160).
- Failed on the way, then fixed:
  - **`httpBodies: false` made the SDK's own wrapper throw** ("httpBodies.includes is not a
    function") on every request with a body, even with no DSN. It takes a list: `[]`.
    `httpHeaders` takes `{ request, response }`. Caught by the new `tools/test-sentry.mjs`, which
    sends real reports through a capturing transport and checks them against the policy.
  - **The timing-span test saw nothing** because the SDK keeps one client per isolate in
    `globalThis.__SENTRY_CLOUDFLARE_CLIENT__`; every test's reports went to the first test's
    transport, which also made "nothing without a DSN" pass for the wrong reason. Each run now
    starts with a fresh client.
  - **`test-feed-pages` could not bundle the Worker**: esbuild could not resolve `node:async_hooks`
    and other built-ins. Wrangler leaves `node:*` to workerd under `nodejs_compat`; the test now
    reads the date and flags from `wrangler.jsonc` and does the same.
  - **`cf workers check` tried to convert the project to the Astro Cloudflare adapter** (it ran
    `astro add cloudflare` and added a `cf` devDependency). The adapter install failed; the
    dependency was removed and `package.json` restored. Do not use it on this project.
  - **The npm advisory endpoint reset connections from this machine** (ECONNRESET) during local
    audits; a retry passed. CI runs the audit itself.
- The gzipped Worker grows from 21.5 KB to 137 KB with the SDK.

## Keep Android Open ticker — 2026-10-28

- The pieces:
  - `site-chrome.ts` renders `.android-ticker` as the fixed header's second row: one message
    with an empty `<time data-android-countdown datetime="2027-01-01T00:00:00">`, a pause button
    (`aria-pressed`) and a close button. The campaign's GPL-3.0 `banner.js`, which Sammy supplied,
    is not used or loaded; the ticker is original code linking to keepandroidopen.org.
  - `--header-height` is now `--header-row` + `--ticker-height` in `site-v18.css` and
    `site-home-v19.css`, so every rule that clears the header makes room for the ticker. The
    ticker height is `0px` without `.js` or with `data-ticker="hidden"`, which the head script in
    `display-preferences.ts` sets before the first paint when the ticker was closed in the last 30
    days (`sammy-ticker-hidden`) or the date has passed.
  - `site-v18.js` writes the countdown with `Intl.NumberFormat` units and `Intl.ListFormat` in the
    page's language, once a minute; clones the message (inert, `aria-hidden`) until half the track
    covers the strip and scrolls it by `translateX(-50%)` at 32 px/s; pauses on hover, focus or
    the button; shows one still copy for reduced motion; hides itself after the deadline.
  - `site-chrome.min.css` carries rules but not keyframes, so `android-ticker-scroll` is also
    declared in `site-home-v19.css`.
- Failed on the way, then fixed:
  - **The About hero's breadcrumb sat under the taller header at 768 px and below** (`/about/`,
    `/es/about/`): its `padding-top: 6rem` cleared the old 66 px header but not the new 103 px
    one. It is `calc(var(--header-height) + 2rem)`. A walk of every canonical page at five
    widths for text starting under the header found no other case.
  - **Still mode shifted the layout by up to 0.0016** as the countdown filled the centred line
    after the first paint. The track stays `visibility: hidden` until the countdown is written
    (`data-ready`).
  - **The separator dot followed the only copy in still mode**; it shows only while moving.
  - **`test-browser` failed "immediate primary content" on all 54 routes** (one animation in the
    header): the ticker's scroll. Sammy asked for a scrolling ticker; it pauses, holds still for
    reduced motion and delays nothing, so the check now skips `[data-android-ticker]` as it skips
    the decorative hero layers.
  - **`test-responsive-a11y` failed "content past the right edge" on 262 of 272 checks**: the moving
    ticker's message extends past a phone screen inside its clipped strip. It scrolls the whole
    message past the reader, so a moving ticker is excused; held still it scrolls sideways, which
    the check already accepts.
  - **`test-text-fit` found 1188 cases of 10.88 px text**: the ticker's "Keep Android Open" label at
    .68rem, under the 11 px floor. It is .7rem (11.2 px).

## Cookie choices and Google Analytics — 2026-10-27

- The pieces:
  - `public/assets/vendor/cookieconsent/3.1.0/` holds CookieConsent 3.1.0 (Orest Bida, MIT,
    `LICENSE` beside it), taken from the release archive Sammy supplied. The other archive Sammy
    supplied (Brainsum cookieconsent, ISC; its package says 1.5.2) was not used.
  - `public/assets/js/site-analytics.js` reads `cc_cookie` itself and loads the library only when
    there is something to ask (no valid consent and no GPC/DNT) or Cookie choices is clicked.
    Analytics consent loads Google Analytics (`G-MGJELF5Z4R`, Consent Mode v2 defaulting every
    storage type to denied) and Microsoft Clarity (`consentv2`); marketing consent loads Meta
    Pixel and sends the Conversions API events. Revoking a loaded category reloads the page after
    the library's `autoClear` removes its cookies. `CONSENT_REVISION` re-asks everyone when what
    the site loads changes.
  - The Tag Manager container Sammy also supplied (`GTM-W2KP8FQX`) is not loaded: a GA4 tag inside
    it would double-count visits, and its no-script iframe loads before consent.
  - `worker/src/consent.js`: `/api/meta/events` returns 204 `x-capi-status: no-consent` unless
    `cc_cookie` includes marketing at the current revision.
  - `worker/src/content-security-policy.js` allows `www.googletagmanager.com` (script and connect)
    and `*.google-analytics.com` and `*.analytics.google.com` (connect).
  - `site-chrome.ts` adds a Cookie choices button beside Privacy and Terms; `site-display.css`
    styles the bar and panel from the display tokens and orders the buttons Reject all, Choose,
    Accept all; `site-v18.js` holds the language offer until `cc:onConsent`.
  - The no-script Meta Pixel image was removed from eight page sources, and the 404 page's inline
    analytics (Clarity and Meta with no consent check) was replaced with the shared script.
  - The privacy policy (approved wording) and seventeen consent strings in `CLIENT_STRINGS` were
    translated into all seven languages (1155/1155 segments each).
- Failed on the way, then fixed:
  - **The local Worker would not start**: "Incorrect type for map entry 'CONSENT_REVISION'".
    A Worker's main module may export only handlers; the consent constant and check had been
    exported from `worker.js`. They live in `worker/src/consent.js` now. The Node-based
    `test:worker` had passed, because it imports the module without the Workers runtime; only the
    preview caught it.
  - **The phone layout kept the library's button order** (Reject, Accept, Choose). Its 640px
    rules set the button groups and margins with `!important`; the reorder matches them there.
  - **`test-browser` failed "unversioned script" on ten pages** for
    `/assets/vendor/cookieconsent/3.1.0/cookieconsent.umd.js`. It accepted only fingerprinted file
    names; a vendored library is versioned by its release folder, which is never reused, so the
    check now accepts `/assets/vendor/<name>/<x.y.z>/*.js`, and `_headers` caches `/assets/vendor/*`
    as immutable like the fingerprinted scripts.
  - **The per-page CSS would have dropped the bar's styles**: `#cc-main` and the library's class
    names appear in no built page. `site-analytics.js` names `#cc-main` (it marks the bar
    `data-nosnippet`), and the library classes are wrapped in `:is()`, which the purge keeps.
- Verified with a browser walk-through that served the build as `https://akasammythepuppy.test`
  and recorded and blocked every request to Google, Microsoft and Meta: nothing before a choice or
  after Reject all; all three after Accept all, with Meta server events; Google and Clarity only
  for analytics alone, with ad storage denied; no bar and nothing loaded under GPC; the bar in
  Spanish on `/es/`; the language offer only after the bar is answered; Cookie choices reopening
  the panel for a returning visitor.

## Polish, motion, section colours, live hero — 2026-10-27

- The pieces:
  - `site-home-v19.css`: desktop split sections align at the top (`align-items: start`, the
    photo `position: sticky`), the card's `margin-block: 12vh` and the section's `125svh`
    minimum are gone; `.creator-scene` is `overflow: clip` so the sticky photo sticks to the
    window; each section sets `--focus-y` for its photo's `object-position`; stacked photos are
    `min(72svh, 44rem)` tall on tablets; `.feed-shell` uses the split sections' side margins;
    section moods use the new `--violet`, `--pink` and `--cyan`; the portal rings turn
    (`portal-turn`), the core breathes, and the hero photo and portal move with the scroll
    (`hero-sink`, `portal-rise`, scroll-driven, inside `prefers-reduced-motion: no-preference`
    and `:root:not([data-motion=reduce])` because duration-based reduced-motion rules do not stop
    scroll-linked animation).
  - `site-portfolio-v24.css`: `.work-jump-nav` is a grid, `repeat(6, auto)` spread with
    `space-between` (four columns under 64rem, a swipeable flex row under 48rem).
  - `site-v18.css` and `site-home-v19.css`: `.back-to-top` in the bottom-right corner;
    `site-display.css` hides it while `.language-offer` is on the page.
  - `feed-render.js`: a post without an image renders the platform icon in
    `.feed-card-no-image[data-platform]` instead of a two-letter code; `liveHeroAttributes()` is the
    one definition of the live hero's attribute changes, applied by `src/lib/static-live-status.ts`
    at build time and by `worker/src/feed-pages.js` (new `live` rewrite on `/`, with `{ attrs }`
    support in `renderFeedPage`) at request time. Today nothing writes `feed:live` to KV: the
    ten-minute `update-live-status` workflow commits `live-status.json`, so the hero follows each
    deploy. The Worker path takes effect as soon as a live snapshot is stored.
  - `site-display.css`: cross-document view transitions (`@view-transition`, the header named
    `site-header`), turned off for reduced motion; inner-page `main h2` wipe in on a `view()`
    timeline.
- Failed on the way, then fixed:
  - **Cropping a portrait photo to a wide tablet frame cut the faces off.** Each section now
    names its focus point (About 22%, Live 38%, Community 45%).
  - **"Professional experience" wrapped in an equal-width six-column grid,** making the first row
    taller than the second. Columns now size to their longest label.
  - **The feed's side margin on tablets was 41px against the sections' 48px.** `.feed-shell` takes
    the tablet padding formula in the 64rem block.
  - **The new hero link was not translated** (1150/1151 segments in every language). The pulsing
    dot was an element inside the link, so the extracted sentence included its markup and matched
    no translation. The dot is now `.hero-live:before`, and the link text is exactly "LIVE now on
    Twitch", which every catalog already had from the Live page.
  - **The inner-page heading wipe never played.** `.inner-page main` had `overflow: hidden`,
    which makes `<main>` the scroll container a `view()` timeline follows, and `<main>` never
    scrolls. It is `overflow: clip` with `display: flow-root` to keep the formatting context.
  - **The live portal's glowing points stayed orange.** `:is(:before, :after)` is invalid,
    pseudo-elements cannot go inside `:is()`, so the rule was dropped; it is two selectors now.
  - **`audit.py` failed: "homepage CSS must not restore startup animation: portal-breathe".** The
    2026-09-07 release removed the first-visit intro and the continuous hero animations, and the
    audit blocked their names. Asked directly, Sammy chose to keep the slow turning rings and
    breathing core (they delay nothing, and reduced motion stops them). The guard now blocks only
    the startup intro's markers (`site-loader`, `title-in`, and the motion-script markers).
  - **`test-browser` failed "immediate primary content" on `/` (5 animations).** It counted every
    animation in the header and hero. It now counts those outside `[aria-hidden="true"]`, so the
    decorative portal and backdrop may move while anything a visitor reads still may not animate
    in; the loader and hidden-title checks are unchanged.

## profile.json in the For machines row — 2026-10-27

- Sammy's example For machines row included `profile.json`, which the site did not have, so the
  first release left it out. `src/pages/profile.json.ts` now builds it from the Person record
  (`/#sammy`) in `src/page-source/connect.html`, the page that is the directory of Sammy's official
  profiles; it adds only `@context`, so it cannot claim anything the Connect page does not. The
  build fails if that record goes missing.
- `MACHINE_LINKS` lists it between llms.txt and robots.txt; `public/_headers` serves it as
  `application/ld+json` with `noindex, follow`, like llms.txt.
- Checks: `test-site-chrome` expects the link on every page and compares the built file with the
  Person record on the built Connect page; `check-canonical-delivery` (`npm run check:live`) checks
  the live file and its type.
- After the deploy (4aa2b68), `check:live` failed twice with one ECONNRESET each, on a different
  http:// redirect each run (`http://akasammythepuppy.me/`, then a `www` Work URL with a query).
  Fetched on their own, both returned 308 to the canonical https URL three times out of three, and
  the next full run passed: connection resets from this machine during the burst of requests, not
  the site. Its summary also still said "5 discovery endpoints"; the count now comes from the list.

## Seven languages, language menu, footer icons — 2026-10-27

- The pieces:
  - `src/i18n/locales.mjs`: all seven languages are `indexed`; Russian, Japanese and Simplified
    Chinese were added with a `short` code for the header button;
  - `tools/i18n.mjs` adds the header language menu (`languageMenu`) to every built page, the footer
    language list at the start of the `.footer-meta` row, hreflang everywhere, each indexed language's
    `/<code>/sitemap.xml` (`languageSitemap`), and on translated pages the language's own sitemap in
    the footer's machine links. `withoutLanguageLinks` strips earlier decoration first, so a page is
    never decorated twice;
  - the language offer sentences are `__suggest`, `__suggest_site`, `__suggest_go` and
    `__suggest_dismiss` in each language file, carried as `data-offer*` on the menu links and shown
    by `site-v18.js`;
  - `src/lib/social-links.ts` holds the footer icons, extracted from `connect.html`; `MACHINE_LINKS`
    in `site-chrome.ts` lists the machine-readable files; `src/pages/rss.xml.ts` is the new feed;
  - `public/robots.txt` lists the seven language sitemaps; `public/_headers` types `/rss.xml` and
    `/*/sitemap.xml`.
- Order of work, to avoid translating twice: the footer and home page changes went in first, the
  English sentences were extracted once from that build (two new: "For machines", "Social
  profiles"; two gone with the button row), and only then were Russian, Japanese and Chinese
  written. The four existing languages took the two new sentences directly, because the sentence
  numbering had shifted and their numbered drafting batches no longer matched.
- Failed on the way, then fixed:
  - **The phone header overflowed.** A third button pushed the menu button off a 390 px screen.
    Under 480 px the header buttons are 2.5rem, the language button shows only the globe, and the
    name wraps onto two lines; an older rule that cut the name short with an ellipsis is overridden.
  - **Footer icons wrapped 8 + 2.** A five-column grid fixed the wrap, but Sammy found the footer
    uneven: the tall name-and-icons column beside a short block of right-aligned links left large,
    irregular empty areas. The footer is now full-width rows (`site-chrome.ts`): the name with the
    icons in one row (`.footer-top`), the page links between two rules, the languages with the
    machine links, the privacy signal, the legal line. Thirteen links only divide evenly as one
    row, seven columns or two, so those are the three layouts (one row from 80rem when the text
    size is normal, seven columns below, two from 40rem). Icons spread across their own line under
    48rem and take two rows of five under 32rem.
  - **On phones the language and machine lists wrapped raggedly,** leaving `security.txt` alone on
    a line. Under 40rem both use the page links' two columns. The first attempt did not line up:
    `.footer-meta` keeps `justify-content: space-between` from its flex layout, and on a grid that
    stops the auto column stretching, so the lists sat in a narrow column. An explicit
    `minmax(0, 1fr)` column fixed it.
  - **`layout-safety.ts` forced the footer links into one column under 24rem,** thirteen rows with an
    empty strip beside them. That guarded against the old `nowrap` links overflowing; the links now
    wrap inside their column, so the rule was removed and 320 px keeps two columns. Measured at
    320–1440 px in English, French, German, Russian and Japanese, and at 1280 and 1440 px with
    Larger text: no link wider than its column and no horizontal page scroll.
  - **105 text-fit problems in Russian and Japanese.** Russian long words in headings got break
    points, and the About statement line, large text that is not a heading, is marked
    `data-hyphenate` so the build adds break points there too. Japanese `word-break: auto-phrase`
    made phrases unbreakable and widened columns past phone screens on the home, About, Community
    and Schedule pages; `overflow-wrap: anywhere` lets a phrase too wide for its column break.
  - **axe failed `/ja/work/` and `/zh-cn/work/` on phones (`scrollable-region-focusable`).** The
    SEO-INDEX terminal art in `work.html` is the same English text in every language, but on a
    Japanese or Chinese page the browser's default monospace font is a CJK one that draws the box
    lines full width, so the block grew to 412 px in a 322 px box and became a scroll area no
    keyboard could reach. The `<pre>` is now `lang="en" translate="no"`, so it keeps the Latin
    monospace font, and its English label is read with an English voice.
  - **`test-themes` found 308 contrast failures, all on the language offer's accept link:**
    dark-on-amber 2.9:1 in the light theme and white-on-yellow 1.27:1 in high contrast, on every
    translated page (the test browser prefers English, so the offer shows there). The theme tokens
    were right; `derive-theme-css.mjs` copies the base `a { color: inherit }` as
    `:root[data-theme=…] a` at (0,2,1), which outranks `.language-offer a` at (0,1,1), so the link
    took the card's text colour. `site-display.css` now sets the link colour again under
    `:root[data-theme]`.
  - **Text-fit read Japanese and Chinese sentences as single words.** Its word pattern now excludes
    CJK characters, which break between any two characters by design.
  - **The python edits to `test-site-chrome.mjs` wrote backspace characters** where `\b` was meant.
    They were replaced, and files edited this way were scanned for control characters.
  - **`test-indexing-surface`** changed on purpose: English pages gained hreflang alternates, the 77
    translated pages became indexable routes, and robots.txt gained the language sitemaps. The
    snapshot was rewritten with `node tools/indexing-surface.mjs --write`.

## Translated pages — 2026-10-27

- The pieces:
  - `src/i18n/locales.mjs` lists the languages, their states (draft, review, indexed) and the
    eleven translated routes; the Worker uses it to send `noindex` for every language that is not
    indexed;
  - `tools/i18n.mjs` renders each language from the built English pages in `postbuild`, after
    `finalize-html` and before the CSS purge, script fingerprinting and CSP hashing. Drafts are
    built only with `I18N_PREVIEW=1`, so a normal build is unchanged;
  - `src/i18n/source.en.json` (`npm run i18n:extract`) is the English sentence list, and
    `src/i18n/messages/<code>.json` holds each language. `tools/i18n-merge.mjs` builds those files
    from numbered drafting batches and refuses a translation whose tags differ from the English;
  - script-written sentences are `CLIENT_STRINGS` in `tools/i18n.mjs`, shipped to a translated
    page as `<script type="application/json" id="client-strings">` and read by `say()` in
    `site-v18.js` and `src/lib/client-strings.js`. `generate-csp` no longer hashes JSON data
    blocks, so the media kit's `mk-snapshot` block also left the hash list (11 to 10 hashes);
  - `tools/served-translations.mjs` adds every translated page the preview serves to
    `test-responsive-a11y`, `test-text-fit` and `test-themes`, which otherwise walk only the
    sitemap.
- Failed on the way, then fixed:
  - **Wrappers inside segment keys.** A heading wrapping a link became the key
    `<a href="/about/">About</a>` instead of `About`. Runs with no direct text are walked into.
  - **`test-site-chrome` expected English links on translated pages.** It now expects links to a
    translated route in the page's own language.
  - **English in the browser.** The Discord presence card, the Mello Zone member count and the
    rotating feed headings were written in English by scripts after load, so a German page showed
    "No shared activity right now." They now go through `say()`. English pages keep their date
    formats.
  - **97 text-fit problems on translated pages**, none in English:
    - long words split inside display headings ("Datenschutzerklärung", "développement",
      "comunidades", "completamente"), because headings are measured in `em` for the English
      copy. Each language file now lists its long heading words with break points
      (`__hyphenation`), which the build turns into soft hyphens inside `h1` and `h2` only.
      `test-text-fit` accepts a break at a soft hyphen and still fails any other split;
    - the French decorative label MAINTENANT widened the About page's "now" column past a 320 px
      screen with the readable font. The label is clipped at its column edge now;
    - the German "Community-Veröffentlichungen" pushed the Community blog heading 5 px past a
      320 px screen, fixed by a break point;
    - the Links heading's French "PERSONNE." did not fit a 320 px screen. A break point made
      "UNE PER-SONNE." hyphenate even at tablet width, where the word fits; a smaller size for the
      readable font alone still failed in the default font. `connect-v20.css` now sets the
      heading smaller under 360 px in every language.
  - **Text-fit counted every hyphenated break as a split.** After a break at a soft hyphen, Chrome
    reports the drawn hyphen as part of the first character on the next line, so a word's range
    had boxes on two lines. The check now takes each character's line from its lowest box.
  - **The preview server died mid-check.** `wrangler dev` crashed (`ENOENT … dist\.prerender`) while
    a rebuild replaced `dist/`, and the browser checks then failed with `ECONNREFUSED`. Restart
    `npm run preview` after every build before running browser checks.
  - **Links route cards:** the ↗ arrow is absolutely placed, so the French "Découvrir des
    créateurs" ran into it at tablet width. The card titles keep room for the arrow now.
  - **`test-navigation` failed three times** with "Cannot read properties of undefined (reading
    'lang')": it runs `site-v18.js` against a minimal document with no `documentElement`. The page
    language and the `#client-strings` lookup are read with optional chaining now.
  - **`test-regression-ledger`** failed until `test-i18n.mjs` had a ledger row
    (`translated-pages-stay-complete-and-unindexed`).
  - **`test-indexing-surface`** failed on the new `/changelog/translated-pages/` route only, and
    `tools/indexing-surface.json` was rewritten for it. No existing route's crawler signals moved:
    a normal build contains no translated pages while every language is a draft.
- Verified on a normal build: `test:delivery` 205/205, `test:worker` 85/85, `test:built` 535/535,
  the release audit and `check:feeds`. With `I18N_PREVIEW=1`, text-fit, both themes and
  `test-responsive-a11y` pass on all 95 routes, the 44 translated pages included.

## Display settings and themes — 2026-10-27

- The pieces:
  - `src/lib/display-preferences.ts` renders the header button and the dialog, and `DISPLAY_HEAD`,
    the inline head script plus the display stylesheet link;
  - `PageDocument`, `ArticlePage` and `ProjectDocument` all include `DISPLAY_HEAD`;
  - choices live in `localStorage` (`sammy-display`) and are shown as `data-*` attributes on
    `<html>`;
  - `site-v18.js` runs the dialog; reduced motion now also reads `data-motion`, as does
    `site-motion.js`.
- Themes come from `tools/derive-theme-css.mjs`. `minify-assets.mjs` writes
  `public/assets/css/site-display.min.css`: the derived themes, then `src/styles/site-display.css`.
  `test-generated-assets` fails when it is stale. The per-page purge (`canMatch` in
  `optimize-delivery.mjs`) now judges `:root[data-…]`-scoped selectors by the selector they scope.
- Failed on the way, then fixed:
  - **Gradient headings as solid blocks.** The first theme pass copied the `background` shorthand,
    which resets `background-clip: text`. Only colour longhands are written now.
  - **Cascade inversions.** A more specific rule with a colourless value (`box-shadow: none`) lost
    to a theme copy of a less specific rule. Every colour-carrying declaration is copied now,
    changed or not.
  - **Light page still dark below the hero.** `html { background: var(--ink) }` was skipped
    because it uses `var()`, and `--ink` was guessed to be text from its name. `var()` references
    holding a colour are now resolved to that colour and mapped for their use.
  - **Opaque white surfaces** such as the skip link turned dark. Only translucent white washes
    invert now.
  - **High contrast** turned decorative glows into yellow blobs, and a gradient button got white
    text on yellow. Translucent accents are removed, and gradients turn black.
  - **The audit counted the dialog's labels as page copy**, on blog and changelog. The dialog is
    shared chrome and is excluded like the header and footer; `test-site-chrome` checks it instead.
  - **Larger text, wide spacing and the readable font** produced 82 text-fit problems:
    - full-bleed `calc(50% - 50vw)` sections shifted inside zoom, now corrected by
      `--display-zoom`;
    - the Live hero stacks earlier;
    - display headings and large decorative labels are zoomed back to their normal size;
    - "larger" acts as "large" under 360 px;
    - body text and code wrap long words;
    - the home section titles are about 8% smaller in Atkinson Hyperlegible;
    - one ordering slip let the general zoom variable override the small-screen one.
  - **The panel** wrapped its theme options 3 + 1, and its Done button alone on phones. Fixed
    column counts and a grouped action row fixed both.
- Existing browser tests are pinned to `colorScheme: 'dark'`, and Lighthouse runs with
  `--force-dark-mode`. Headless Chrome reports a light preference, which would otherwise have
  switched them to the light theme silently.
- `tools/test-text-fit.mjs` skips `aria-hidden` text: on this site that is decoration, such as the
  About date watermark meant to bleed to the section edge.
- Guards:
  - `tools/test-themes.mjs` (axe contrast in both themes, on every route, at two widths; theme in
    place before page scripts);
  - the text-fit preference pass;
  - the display-settings checks in `tools/test-site-chrome.mjs`;
  - the display bundle check in `tools/test-generated-assets.mjs`.

## Text that fits at every width — 2026-10-26

- An audit of every route plus the error page at 320, 390, 768, 1024 and 1440 px measured every
  text holder. It checked for clipping, truncation, words split across lines, text past either
  edge, text under the fixed header, text under 11 px, and overlapping text boxes.
- Root cause of the split headings: `src/lib/layout-safety.ts` sets `overflow-wrap: break-word` on
  display headings as an overflow safety net. The net worked, but the headings were sized so that
  it had to fire. `.community-hero-copy h1` (10.5ch) and the home `.scene-copy h2` (10ch) capped
  their width below their longest word: "COMMUNITIES" is about 11.1ch, "DEVELOPMENT" about 11.3ch.
  Because the cap is in `ch`, it scales with the font, so no font size could fit. Both are now
  `min(11.6ch, 100%)`.
- The home titles still split at 1440 px after that. The copy column stops widening at about
  621 px while `7.25vw` kept growing the type to 104 px, so the maximum is now 5.6rem. Phone
  floors were lowered for the home titles (12.5vw), `.about-philosophy h2` and
  `.content-article header h1` (2.6rem).
- Other fixes:
  - `.community-blog-heading` wraps;
  - article tables are styled with fixed layout and wrapping cells;
  - the featured blog headline is unclamped, and side summaries clamp at 4 lines;
  - `.about-now-label` is sized to its column;
  - Connect cards without an icon get a 5.75rem label column on phones;
  - the contact address carries a `<wbr>` after "@" and no longer uses `overflow-wrap: anywhere`;
  - twenty sub-11 px label sizes were raised to 0.72rem (header tagline 0.7rem).
- False positives in the first audit pass, then fixed in the audit:
  - wrapped inline links have a bounding box that spans both lines, so they appeared to overlap
    their neighbours; line boxes are compared now;
  - the Work page's `content-visibility: auto` sections had collapsed boxes while off-screen; the
    audit lays them out first.
- Deliberately left:
  - long code identifiers, repository URLs and hashtags wrapping on phones;
  - line-clamped social captions, each linked to the full post;
  - the ASCII-art terminal on /work/ at 10.6 px.
- Guard: `tools/test-text-fit.mjs`, run by `npm run test:a11y`. It passes locally and reported 208
  problems against the live site before this release.

## Footer privacy signal — 2026-10-26

- Every footer carries a `data-privacy-signal` badge. `site-v18.js` sets its state (`gpc`,
  `dnt` or `none`) and sentence from `navigator.globalPrivacyControl` and `navigator.doNotTrack`,
  the same values `site-analytics.js` checks before loading analytics. The sentences live once, in
  `PRIVACY_SIGNAL_TEXT` in `src/lib/site-chrome.ts`.
- `.footer-brand span` and `.footer-brand strong` became `.footer-brand > span` and
  `> strong`, because the badge's own text span would otherwise have taken the small uppercase
  tagline style. Specificity is unchanged.
- The first in-app browser measurement reported the badge at 76 px wide. That was the pane still
  opening; at 1280 px it measured 384 px, its maximum width. The screenshots were taken with
  Playwright instead.
- Guards: `tools/test-site-chrome.mjs` checks the markup on every built page, and
  `tools/test-privacy-signal.mjs`, run by `npm run test:browser`, checks each signal state across
  six kinds of page plus the no-JavaScript fallback.

## Search titles and descriptions — 2026-10-26

- Sixteen titles and eight descriptions changed, chosen from the Google Search Console and Bing
  Webmaster exports. Each `<title>` and meta description changed; social-preview and JSON-LD copies
  changed only where they had been identical to the old text. Visible copy is unchanged.
- Project guides take their title from a new `searchTitle` field in `src/data/projects.json`
  instead of the "Name — Setup & Source" template. `tools/test-projects.mjs` now requires the
  field, a length of 60 characters or fewer, and uniqueness. A project without it would otherwise
  have been titled "undefined".
- No check failed. `npm run prebuild` ran before `npm run test:delivery`, so the sitemap dates
  were current when they were checked. `tools/indexing-surface.json` was rewritten deliberately.
  Its diff was reviewed: changed titles and descriptions, plus the new changelog route.

## One header, footer and breadcrumb style — 2026-10-26

- A survey of every sitemap route plus a missing path at 1440, 1024, 768 and 390 px found five problems:
  1. The home page's header and footer were styled by a drifted copy in `site-home-v19.css`.
  2. The 404 page had no header and a reduced footer.
  3. The footer links left one or two links stranded on a line of their own.
  4. Breadcrumbs had four styles.
  5. Article breadcrumbs sat under the fixed phone header.
- Header and footer styles now have one source:
  - `tools/derive-chrome-css.mjs` derives `site-chrome.min.css` from the header and footer rules in `site-v18.css`, written by `npm run minify:assets`;
  - the copy was stripped from `site-home-v19.css` (42 rules removed, 2 mixed selector lists trimmed);
  - `site-v18.js` uses one 58rem menu breakpoint.
- Failed on the way, then fixed:
  - **Specificity flip.** Simply dropping the `.inner-page ` prefix lowered the derived rules' specificity, so earlier rules won and the home page's Discord button changed colour and padding. Fixed by rewriting the prefix to `:is(.inner-page,body) `, which keeps the specificity and matches on every page.
  - **Header height below 58rem.** The header was still shorter on home. The derivation pinned only the top-level `:root` tokens, not the `--header-height` overrides `site-v18.css` makes inside media queries; it now pins those too. Home vs /about/ computed styles on 17 header and footer elements went from 54 differences to 0 at all four widths.
  - **False match on a comment.** The new derivation test matched `.inner-page ` inside a comment copied with a rule ("where .inner-page overrides land"). The test now strips comments before asserting on selectors.
  - **Stale sitemap dates.** `test-route-lastmod` failed with 10 routes until `npm run build` regenerated `tools/route-lastmod.json`. That is the intended order: the prebuild step writes the manifest.
  - **Footer orphan.** The first visual pass found the footer navigation at 12+1 on desktop and tablet; greedy flex wrapping strands links at most widths (11+2, 10+3 and so on). The links are now inline blocks in a `text-wrap: balance` block: 7+6 at every width from 642 to 1440 px, with phones keeping the two-column grid. The first trial put each link's spacing on its trailing side and pulled the right-aligned edge 18 px in, so the spacing now sits on the side that faces the free space, and the bottom margin is taken back.
  - **Breadcrumb links.** After the class was unified, article breadcrumb links still took `.inner-page article a:not(.button)`'s colour, and press, privacy and terms kept `.press-sheet a`'s underline; both outrank `.inner-page .breadcrumbs a`. Fixed in the shared rule with `.inner-page .breadcrumbs a[href]`.
  - **Whitespace in the breadcrumb guard.** The new guard first failed on privacy and terms, whose markup has newlines between elements. It now allows whitespace before `</nav>`. It does fail when the built privacy page is given back its old `press-breadcrumb` class.
- The 404 page gained the skip link, `<!--site-header-->`, `site-v18.min.js` for the phone menu, and the full `<!--site-footer-->`. The compact footer variant and `COMPACT_FOOTER_NAV` were removed, and `tools/test-site-chrome.mjs` no longer exempts the error page.
- Privacy and Terms moved from the footer navigation to `LEGAL_NAV` on the copyright line, with `aria-current` on the page's own link. The copyright wording is unchanged and asserted.
- Article top padding is now `max(clamp(4rem,8vw,7rem), header height + 1.75rem)`. The breadcrumb sits 27 px below the 4.15rem phone header, where 4rem had put it underneath; desktop spacing is unchanged.
- The typo noted in the privacy entry below is fixed. `404.html`'s Person JSON-LD said `mailto:contact@akasammythepup.me` and now says `mailto:contact@akasammythepuppy.me`. `audit.py`'s Person identity check covers canonical pages only, so it never saw the error page. A new audit check requires every `mailto:` in every built HTML file to be on `@akasammythepuppy.me`; run against the old build, it failed on `404.html` and nothing else.
- Measured, not changed:
  - on phones `/live/` showed its portrait above the hero copy (`.live-status-visual{order:-1}` at ≤760px), so its breadcrumb sat 557 px below the header. Fixed afterwards on request:
    - the `order:-1` was dropped, so phones follow the markup order;
    - the phone top padding went from 8rem to `calc(var(--header-height) + 2rem)`;
    - at 360, 390 and 760 px the breadcrumb sits 31 px below the header, and the heading and live-status answer are on the first screen;
    - at 761, 768, 1024 and 1440 px the two-column layout and its measurements are unchanged;
    - there were no console errors and no overflow;
  - the only console messages on the 404 page are its intended 404 status and an intermittent `ERR_CONNECTION_RESET` from Microsoft Clarity's third-party `c.bing.com` sync pixel.

## Privacy policy and terms of service — 2026-10-26

- TikTok's app review requires a terms of service and privacy policy URL; `/terms` and `/privacy` answered 404. Added `src/page-source/privacy.html` and `terms.html`, generated from `press.html`'s audited head with a `WebPage` entity, registered in `site-chrome.ts` (footer), `page-topics.ts` (keywords and breadcrumb labels), `audit.py`, `route-lastmod.mjs`, `submit-indexnow.mjs`, the Worker's `INDEXABLE_PATHS` and the hand-written section of `public/sitemap.xml`; `tools/test-site-chrome.mjs`'s expected footer updated deliberately.
- First screenshot showed the press intro grid, built around a portrait, scattering the legal pages' eyebrow, title and note across two columns on desktop. Fixed with `.legal-page .press-intro{grid-template-columns:1fr}` in `press.css`; the press page is unaffected.
- Every privacy statement was checked against code: analytics gating and GPC/DNT handling in `site-analytics.js` and the Worker's 204 for `Sec-GPC`/`DNT`, the CAPI fields sent, no visitor cookies outside `/admin/`, click-to-load embeds, Social Poller's 400-day (YouTube 30-day) history retention. Ownership language points to the press page's existing media usage conditions rather than restating them.
- Noted, not changed: `404.html` gives the contact address as `contact@akasammythepup.me`, a typo for `contact@akasammythepuppy.me`.

## Admin sign-in blocked by form-action — 2026-10-26

- After the admin secrets were set, `/admin/` showed "Sign in with GitHub" but the button did nothing. Reproduced in headless Chrome against production: `GET /admin/login` was sent, then Chrome logged a `form-action` violation and stayed on `/admin/`. `ADMIN_CSP` named the four platform consent origins but not `https://github.com`, and Chrome applies `form-action` to the 303 that follows the form.
- `GITHUB_AUTHORIZE` is now one constant used by `startGithubLogin` and by the policy's `FORM_TARGETS`. New check in `tools/test-admin-connections.mjs` follows the real `/admin/login` redirect and requires its origin in `form-action`; removing GitHub from `FORM_TARGETS` made it fail; restored.
- Verified the fix in Chrome against `npm run preview` with throwaway values in a temporary, git-ignored `astro/.dev.vars` (deleted afterwards): the click reached GitHub's sign-in page with no console errors. Not yet verified: a completed sign-in with the production GitHub App, which needs the owner's account.

## Admin grant store bound — 2026-10-25

- Created the `ADMIN_GRANTS` KV namespace (`fbd6932d25c14a5f85acc26522118d66`) with the `cf` CLI, because the global `wrangler` OAuth login had expired ("Authentication error [code: 10000]"), and bound it in `wrangler.jsonc`. `npx wrangler deploy --dry-run` resolves it.
- With only the binding present, `/admin/` still answers 503 (`no-store`, `noindex, nofollow`) and now lists exactly the missing secrets: `ADMIN_SESSION_KEY`, `ADMIN_GRANT_KEY`, `ADMIN_GITHUB_CLIENT_ID`, `ADMIN_GITHUB_CLIENT_SECRET`. `tools/test-admin-connections.mjs` 21 of 21. No secret is set by this change; the content pipeline is unaffected until `ADMIN_GRANT_ENDPOINT` and `ADMIN_POLLER_TOKEN` exist in GitHub.

## Evidence uploads made best-effort — 2026-10-25

- Validation run `40231806341` passed every build and test step and failed at "Upload validation evidence": "Failed to CreateArtifact: Artifact storage quota has been hit". The quota is account-wide; this repository holds 6 MB of artifacts, while `sentriq-moderation` holds 808 MB, left in place at the owner's request.
- All six `actions/upload-artifact` steps (validation, three feed refreshes, Search Console watch, weekly health report) now carry `continue-on-error: true`, so a full quota no longer turns a passing run red. Evidence is still uploaded whenever storage allows. All workflow files were parsed with the `yaml` package to confirm every upload step carries the flag.

## Feeds off the build, part 2: pages render the latest snapshot — 2026-10-25

- New `worker/src/feed-pages.js`: for `/`, `/work/` and `/community/`, a valid KV snapshot is rendered into the feed containers with HTMLRewriter using the shared renderer; without one the built page is served untouched. The page ETag becomes the built ETag plus a snapshot tag, and the built page is always fetched without the browser's conditional headers.
- `tools/test-feed-pages.mjs` (`test:built`) runs the esbuild-bundled Worker in Miniflare against `dist/`. First run failed on setup only: Miniflare 5.20261019.2-beta rejects the documented top-level options ("Unrecognized keys … expected array, received undefined" at `workers`); the test now passes them through the exported `convertV4MiniflareOptions`. A probe confirmed KV, a function service binding and HTMLRewriter all work that way.
- Mutation check: forwarding the conditional headers to the asset stand-in made the stale-304 test fail; restored.
- `/api/feeds` confirmed in production after `7403d10` deployed: all three feeds 200 from the build fallback, byte-equal to the packaged files, 304 on a matching ETag, 405 for POST, 404 for an unknown feed.

## Feeds off the build, part 1: shared renderer and read path — 2026-10-25

- Social and community card markup moved from `static-social-feed.ts` and `static-community-feed.ts` into `src/lib/feed-render.js`, which the Worker can import. Verified as a pure refactor: a baseline build before the move and a build after it were compared with `diff -r`, and all 262 files in `dist/` were byte-identical.
- Created the `FEEDS` KV namespace (`f59e6ae65d804d07a6be280ed51d8907`) with the global `wrangler` 4.118. The project-local `npx wrangler` 4.152 failed with "Authentication error [code: 10000]" because its stored OAuth login was not the one the global install refreshes; not a repository problem.
- New `worker/src/feeds.js` serves `/api/feeds/:name` from KV after validating with `FEED_VALIDATORS`, falling back to the packaged snapshot. `tools/test-feeds-api.mjs` (`test:worker`) covers KV, fallback for empty, unreachable and unbound KV, eight kinds of rejected snapshot, 304, HEAD, 405, 404 and 503. A deliberate mutation that disabled the social item checks made the rejection test fail as it should; restored.

## Old blog address redirect — 2026-10-25

- After `1c4d1d0` deployed, `/blog/2026-10-24-life-update-after-moving/` answered 404. It had served the post as a bare Markdown page for about four hours on `37967a9`, and IndexNow ran on that release.
- The Worker now answers addresses in `MOVED_PATHS` with a 301 (`cache-control: public, max-age=86400`) to the replacement, normalising a missing trailing slash and `/index.html`, preserving the query string, and running after the HTTP-to-HTTPS 308.
- `tools/test-worker.mjs` asserts the 301 and `Location` for each form, the preserved query, the 308 taking precedence over HTTP, and that the replacement still serves 200. New `tools/test-moved-paths.mjs` (`test:built`) fails if a target is not built or not in the sitemap, or if an old address is built again. Ledger row `moved-addresses-land-on-real-pages` added; no checks failed on the way.
- Verified end to end through `npm run preview` with `curl`: 301 for `/…-moving/`, `/…-moving` and `/…-moving/?utm_source=x`, each followed to a 200 at `/blog/life-update-after-streaming/`.

## Deploys restored and blog placement — 2026-10-25

- Cloudflare Workers Builds failed for `4101646` and `9e97742` at dependency install: npm 10.9.2 `npm ci` stopped with `EUSAGE` — "lock file's undici@7.30.1 does not satisfy undici@7.29.1". The `overrides` entry forcing `undici` 7.30.1 under `miniflare` (which pins 7.29.1) is accepted by npm 11 but not npm 10. Production stayed on `37967a9`. Reproduced locally with `npx npm@10.9.2 ci --dry-run`; removing the override fixes it. `miniflare` is dev-only, so `npm audit --omit=dev --audit-level=high` still reports 0; one high `undici` advisory remains inside the local simulator.
- The validation workflow failed at "Install locked dependencies" on `37967a9`, then at "Run page delivery regression tests" on `4101646` and `9e97742`. The delivery failure was `test-lanyard-presence.mjs` reading `connect-src` with a double-quote-only pattern after the directive became a template literal; the policy was correct. The pattern now matches either delimiter and still fails when `wss://api.lanyard.rest` is absent.
- Behind that, `test-worker.mjs` failed on `https://*.clarity.ms` in `script-src` (wildcards forbidden). Removed; Clarity loads from `www.clarity.ms` and `scripts.clarity.ms`, both named. Unused Google Fonts origins removed from `style-src` and `font-src`.
- `src/pages/blog/2026-10-24-life-update-after-moving.md` rendered as a bare Markdown page — no site chrome, canonical or robots — and was missing from the blog index and sitemap; `test-site-chrome.mjs`, the indexing-declaration check and the audit's sitemap inventory all failed on it. Moved into `src/content/blog/`; its body's duplicate title heading removed so the page keeps one H1.
- `_collection.md` had `draft: false`, publishing the collection description as `/blog/collection/`. Restored to a draft.
- Three dependency backups (`package*.before-*.json`, about 15,000 lines) were committed; deleted, and `astro/*.before-*.json` is now ignored.
- `tools/indexing-surface.json` rewritten deliberately for the new post's route and sitemap entry, and for this changelog entry.

## Live Discord presence island — 2026-10-24

- Replaced the 60-second Lanyard REST poll in `site-v18.js` with a Svelte island on Lanyard's WebSocket (`src/components/LanyardPresence.svelte`, pure logic in `src/lib/lanyard-presence.js`). Added `@astrojs/svelte` 9.1.1 and `svelte` 5.57.2, pinned. `PageDocument.astro` renders named slots at `<!--island:NAME-->` markers in page sources.
- The release audit failed with "index.html: visible authored text changed during Astro build": the card's text moved from `home.html` into the component. Fixed by excluding `astro-island` from the authored-text comparison, as the site chrome already is, with the built text asserted by `tools/test-live-islands.mjs`. The assertion was not weakened for any authored copy.
- `test-route-lastmod.mjs` failed twice in `test:delivery` before the build: the committed dates were stale against the edited shared inputs until `prebuild` regenerated `tools/route-lastmod.json` and `public/sitemap.xml`. Expected; both pass after regeneration. All eight authored routes move to 2026-10-24 because `PageDocument.astro` and `site-v18.css` changed.
- Found by reading, not by a failing check: the per-page CSS purge only scanned `public/assets/js` for runtime classes, so `.status-pill.online`/`.offline` — now set only from the island bundle — would have been purged site-wide. `optimize-delivery.mjs` now scans `dist/_astro` too; `test-live-islands.mjs` guards it.
- Also found by reading: `.scene-copy > *` carries the reveal transition and stacking, and `<astro-island>` is `display: contents`, so the island fills the page-owned `.presence-line` box instead of replacing it. `.presence-line > img` became `.presence-line img`.
- `connect-src` gained `wss://api.lanyard.rest`; without it the socket is blocked and the card stays on its loading text.
- Not a site defect: the desktop app's browser pane renders no frames while hidden, so IntersectionObserver never fired and `client:visible` could not hydrate there. The live behaviour was verified in headless Chrome instead (hydration on scroll, protocol frames, close-on-hidden with code 1000, reopen with fresh state, automatic reconnect after an unexpected close, zero CSP violations and console errors).
- Local Windows note: a checkout whose path pushes `node_modules\@esbuild\win32-x64\esbuild.exe` past 260 characters cannot spawn esbuild, which fails minification and seven generated-asset checks with `ENOENT`. Not reproducible in CI or from a short path.

## Furry Con Archives redesign case study — 2026-09-12

- Added canonical `/projects/furry-con-archives/` as a first-party contributor case study, distinct from the five source-backed software records.
- The case study links Furry Con Archives, Consurf and Mello Zone contextually while keeping them separate in visible copy and structured data; it makes no `sameAs`, ownership, endorsement or shared-governance claim between those entities.
- Added the route to the project hub, generated sitemap, Cloudflare Worker indexability allowlist, `llms.txt` discovery directory and release-audit inventory. The shared project template now reports the actual Open Graph image MIME type.
- Implementation validation run `34704428485` passed the Astro build, packaged feed checks, Worker regression suite, rendered-release audit, crawler/robots checks and Wrangler configuration validation.
- A later changelog-only commit exposed a duplicate HTML title through the release audit; the release-note title was made distinct instead of weakening the uniqueness assertion. No failed audit is counted as passing evidence.
- Public deployment and search indexing are recorded only after direct verification. This work makes no backlink, ranking or domain-authority guarantee.

## Crawler semantics and feed stabilization — 2026-09-10

- Normalized the rendered Meta noscript tracking image to `alt=""`, `aria-hidden="true"` and `role="presentation"` while preserving its tracking request URL. Ordinary authored images are unchanged.
- Added a focused delivery regression proving the tracking pixel remains functional without surfacing as page-image content to semantic extractors.
- Creator validation run 34546182897 passed 17/17 page-delivery tests, 7/7 feed-delivery tests, the static Astro build, 49/49 feature and Worker tests, the 28-canonical-page release audit, the built robots source check and the Wrangler deployment dry run.
- The independent Social Poller now sorts bounded post samples deterministically, accepts corrected same-observation payloads without inventing zero-duration trends, validates creator-identifiable permalink paths, validates titles after sanitization, and rejects impossible publication timestamps.
- Social Poller validation run 34546116612 passed `npm test`, `npm run check`, `npm run build` and `npm run build:stratus`. A pre-existing UTC-midnight-dependent history test was made deterministic after CI exposed it.
- Explicit empty content samples remain an intentional withdrawal/replacement behavior and were not converted into collector-failure semantics.
- Installation still reports three high-severity dependency audit findings in the build-tool dependency graph. This entry does not claim those warnings are resolved or that they are shipped as browser runtime dependencies.
- Live production verification of the tracking-pixel semantic output is recorded only after the deployed origin is observed with the new bytes.

## TikTok consent handoff and Stratus custom domain — 2026-09-08

- Main Stratus links, chart embeds and its canonical origin now use the owner's
  `https://stratussocial.mellozone.site` hostname. The exact already-registered
  TikTok callback remains on the Worker hostname, without a trailing slash.
- Added a one-time operator consent process: browser-bound state, a fifteen-minute
  encrypted handoff, and single-use retrieval. Provider secrets and tokens never
  enter the callback Worker. The connection command accepts its secret privately.
- A replacement grant must return all four account totals and the exact enrolled
  identity before one atomic Actions secret is saved. The existing encrypted
  feed state adopts a verified revision once; Instagram state is preserved.
- Added regression tests for failed scopes/identity, expired grants, preserving
  working state, zero-valued counts, handoff replay, expiry and browser mismatch.
- New consent is pending owner approval; this change alone does not unlock totals.
  Build, production delivery and OAuth end-to-end results are recorded below.
- Build, Python release audit (27 pages), Worker suite, 48 feature tests, 16
  delivery tests, seven feed checks and 17 browser behavior checks passed.
- Callback deployed on Stratus version 0e130985-6551-443e-9fa3-7311f764f1f7.
  Both domains return a ready callback with no-store/noindex/no-referrer;
  the custom-domain homepage/docs return their correct indexable canonicals.
- Live handoff preparation succeeded but the CLI rejected a 1.7-second positive
  server clock skew. Added bounded one-minute skew tolerance while retaining the
  fifteen-minute database expiry and local polling cap. No token was exchanged.
- CI run 34217334286 rejected the literal GitHub repository name as an old
  website hostname. The operator now uses GitHub CLI's current-checkout repository
  resolution; the canonical-domain guard remains unchanged.
- Corrected CI run 34217611875 passed. Live media-kit links and frame CSP include
  the custom domain; the real embedded history graph loaded there without a
  JavaScript exception. Seventeen production behavior checks, all 27 canonical
  routes under three user agents, discovery/redirect checks and all ten platform
  data-to-DOM coverage checks passed. Existing TikTok sample still has twenty
  records; full account consent remains pending, not reported as connected.
- Post-release mobile Lighthouse: 98/100/100/100, LCP 2.140 s, TBT 8 ms, CLS 0,
  no warnings. A one-time consent link was supplied; no grant had been received
  when these results were recorded.
- The first consent handoff was consumed, but the operator stopped before saving
  a verified grant. Added stage-specific, allowlisted OAuth diagnostics (no raw
  bodies or credentials) and a regression test before another consent attempt.
  The existing video grant remains unchanged.

## Media-kit unavailable-card follow-up — 2026-09-08

- Confirmed GitHub lookup reports `upstream_limited`; authenticated Actions
  public-data collection now uses the job's ephemeral GitHub token on fixed
  GitHub routes only. Private repository records are excluded, redirects fail.
- Separate collector fix preserves an independently refreshed published metric
  when an anonymous lookup fails, including its actual observation date. Valid
  enrolled GitHub publications avoid redundant anonymous reads.
- Overview now shows raw YouTube subscribers without a comparison bar or audience
  sum; dated GitHub counts remain visible with stale labeling. TikTok sample views
  and Kick concurrent viewers are shown separately, never as follower substitutes.
- TikTok account-statistics scopes remain pending owner action. Facebook is a
  personal profile, not a Page. The Kick channel API supplies no follower total.
- Added unit/browser regressions for all of the above: build, 27-page Python
  release audit, Worker regression suite, 45 feature tests, 16 delivery tests and
  17 browser checks pass. Collector: 76 tests, types and dry-run pass. Production
  verification completed: Actions run 34214777537 succeeded; live GitHub has four
  followers, eight following and nine public repositories, with the new source
  time preserved. YouTube's 566 rounded subscribers are visible separately.
- Production checks passed: 27 canonical routes under three user agents, 409
  HTTP/revalidation checks, 17 browser checks, and 32 metric fields across ten
  platform panels plus 108 content records. Unknown values stayed unknown.
- Mobile media-kit Lighthouse: 98 performance / 100 accessibility / 100 best
  practices / 100 SEO, LCP 2.134 s, TBT 0 ms and CLS 0. Isolated browser trace:
  LCP 392 ms, CLS 0; no speculative performance changes were made.

## Stratus Social and media-kit chart release — 2026-09-08

- Preserved main, active Astro deployment, approved biography, routes and robots.
- Added static, accessible platform audience bars with shared freshness rules;
  unknown/stale values have no visible bar and genuine zero remains measurable.
- Added bounded metric/date selectors and click-loaded Stratus widgets using
  the existing creator theme. CSP adds only the exact new Worker frame origin.
  Existing collector relay and schedules are unchanged.
- Shared chart rendering adds explicit axis bounds, first/latest observations,
  source-URL/sample-size separation and gap preservation. No fabricated history.
- A separate branded read-only Worker retains the existing collector rather
  than duplicating platform requests. Its 50 unit tests pass; the supplied X
  starter's 23 tests also pass but no live X adapter is enabled.
- Build, release audit, browser and production checks are pending below.
- Refreshed the already-public snapshot at 06:06 UTC: four current audience
  sources total 310; TikTok has video-sample metrics but no follower count.
  Added an explicit release-time sync tool reusing the bounded relay validator;
  it never receives platform credentials or invokes a paid provider.
- Build, Python audit (27 canonical routes), Worker regression suite, 27 feature
  tests, 16 delivery tests, 14 behavior checks and eight responsive/axe checks
  passed. Python was not on PATH; the bundled Python ran the required audit.
- Local Wrangler returned a redirect loop. Built-file Astro preview passed
  layout checks; production HTTP/robots/cache verification remains separate.
- Live canonical delivery passed for 27 routes under three user agents, plus
  12 redirects and five discovery endpoints. Fourteen production behavior checks
  passed. Mobile Lighthouse measured 99 performance and 100 accessibility,
  best practices and SEO for both /media-kit/ and /press/, with zero layout shift.
- GET/HEAD/conditional-cache regression report contains zero failures. The
  actual cross-origin graph (not a browser fixture) loads with the correct theme
  and no JavaScript exceptions. Source captures are in the ignored
  .astro/regression/stratus-integrated-live directory.
- Follow-up infrastructure work is isolated in the separate Stratus repository:
  a rootless VPS container stores selected already-public observations for
  seven days. It adds no site dependency, provider credentials or public port.
  The site and existing Cloudflare schedules remain in place; details and
  container regression results are in Social Poller's change/regression logs.
- Reconciled two incoming automated content commits before publishing. The only
  overlap was the media-kit snapshot; every incoming measured value had the same
  or a later observation in the release, including unchanged demographic rows.
  Kept the source-labeled release values and all incoming community/feed changes.
- After reconciliation, the production build, 27-route Python audit, Worker
  assertions, 27 feature tests and 16 delivery tests passed again.

## Optional offline saved-page counters — 2026-09-08

- Added X following to the media-kit field definitions and an explicit
  owner-supplied snapshot label for imported public-page counters. No CSS,
  navigation, robots policy, collector schedule or initial network dependency
  changed. Saved-page parsing runs locally in the separate Social Poller repo.
- Public changelog records recognized formats, privacy boundaries and the
  difference between owner-supplied snapshots and automatic collection.
- Added a unit assertion for provenance, date/precision retention, six-hour
  expiry and X following coverage. Existing imported values survive fallback.
- Passed locally: build, 26-route release audit, Worker assertions, 26 feature
  tests, 16 delivery tests, 13 media-kit behavior checks and eight responsive
  design/axe checks. Browser fixtures cover X following with owner-supplied and
  rounded labels. Mobile/desktop captures retain the original copper/gold theme.
- No saved page has supplied new creator counts; browser values are fixtures,
  not published measurements. Production verification is recorded after deploy.
- Production 98b7d25: 26 canonical routes across three user agents, 12 redirects,
  five discovery endpoints and 394 HTTP/cache checks passed. Thirteen media-kit
  behavior checks and eight original-design/axe cases passed again live.
- The Worker follow-up normalizes old cached profiles with unknown defaults;
  no observation data is replaced. Its 44 tests/types/dry run and live profile,
  widget and creator/site relays pass. Missing X following remains null.
- Live robots bytes match the committed Git blob. An initial comparison against
  the Windows CRLF working copy was a test-environment mismatch, not a changed
  deployed policy; no robots file was edited.
- The web-performance skill's isolated desktop trace measured 367 ms LCP and
  zero CLS; inspected scripts/styles/relay returned 200 with no console errors
  or warnings. No estimated render-blocking savings warranted another change.
- Isolated mobile Lighthouse: 100 performance, 100 accessibility, 100 best
  practices and 100 SEO; LCP 1539 ms, TBT 0 ms and CLS 0. Single laboratory
  sample, not a field-performance or permanent-score guarantee.

## Keyless Twitch counter integration

- Added five-minute collection through the separate Social Poller Worker.
  DecAPI is explicitly labeled as a cached third-party public counter source.
- Site freshness matches the Worker's ten-minute expiry. Metrics still refresh
  after load through the existing same-origin relay; no new rendering dependency,
  social iframe, platform credential or CSS change was added.
- New unit coverage checks source attribution and audience expiry. Source
  adapter tests include invalid IDs, error text, partial failure and offline zero.
- Build, 26-route release audit, Worker assertions, 25 feature tests and 16
  delivery tests passed. Twelve local media-kit behavior checks and eight
  original-design/axe cases passed locally and in production.
- The initial preview omitted Wrangler's explicit local host and redirected
  to itself. Restarting with --ip 127.0.0.1 --host 127.0.0.1 resolved the test
  setup issue without changing production routing.
- The separate live Worker passed 26 responsive widget cases, including Twitch
  source cards/history; its API and persisted history returned attributed counts.
- Production commit 2803103 passed the 26-page/three-user-agent delivery sweep,
  12 canonical redirects, five discovery endpoints and 394 HTTP/cache variants.
  Live robots.txt exactly matched the committed authority. An isolated browser
  confirmed the real relay's 25 Twitch followers, third-party label, current
  observation date and no page errors (not fixture data).
- Mobile Lighthouse: 99 performance, 100 accessibility, 100 best practices,
  100 SEO; LCP 1696 ms, TBT 28 ms, CLS 0. No new media/chart payload was added.
  The shared DevTools trace changed navigation target; the isolated Lighthouse
  run and browser checks are the authoritative page-specific results.
- General-service verification: a different public Twitch username resolved
  independently through the same API. Public lookups/widgets are reusable;
  permanent histories and scheduled collection remain registered-owner-only.

## Creator reference design restoration

- Cause: media-kit.css and press.css hardcoded an independent purple palette,
  rounded cards and Arial overrides on top of the existing warm site theme.
- Reused global creator tokens/fonts, copper/gold borders and square panels;
  matched bounded main widths, responsive headings and press browser theme color.
- Opt-in Social Poller creator theme prevents mismatched embedded displays.
  No metrics, approved bios, source connectors or indexing policies changed.
- Added an eight-case computed-style/boundary/axe check, including 360 CSS pixels
  for the reflow space of a 1440px viewport at 400% zoom. Expanded widget checks
  protect both default and creator themes.
- Passed: build, 26-page audit, Worker assertions, 24 feature tests, 16 delivery
  tests, eight design/axe cases and twelve media-kit behavior checks. Desktop
  and mobile screenshots were reviewed. Cloudflare's Git build for be27c97
  deployed successfully; production repeated all eight design/axe and twelve
  media-kit behavior checks without failures. The real data relay returned 200.
- Production: all 26 canonical routes passed matching HTML/HTTP indexing checks,
  all 394 cache-response variants passed, and robots.txt was byte-identical to
  its committed source. Mobile Lighthouse scored 100/100/100/100 on both routes:
  media-kit LCP 1.54s, press LCP 1.45s, both zero TBT and CLS. These are individual
  laboratory samples, not field-performance or search-indexing guarantees.
- Separate Worker: 25 unit tests, generated types and dry run passed; deployed
  version 6e1dcc87-80c9-4be5-b53a-a9c4ea99bc74 passed 20 responsive widget checks.
  The performance skill's occupied browser profile required the isolated runner.

## 2026-09-07 — Social Poller history and media-kit expansion

- Added creator-role summaries from the approved bio, attribution links, a
  collaboration checklist, and Facebook/Kick/LinkedIn/Reddit metric panels.
- Eleven panels cover ten follower/subscriber platforms plus Reddit karma.
  Karma is excluded from audience totals; graph requests select its own metric.
- Added profile coverage and export provenance. A seven-platform saved fallback
  cannot erase newer export-only platform values.
- Added click-to-load graph/carousel/ticker displays from the exact separate
  Worker origin. No initial iframe or chart library; baseline cards stay static.
  CSP adds only that frame origin; indexing and robots policies are unchanged.
- The local CSV/JSON parser publishes only allowlisted aggregate columns with
  explicit sources, dates and reporting periods. Raw exports stay local.
- Pre-release: build, 26-route Python audit, Worker assertions, 24 feature tests,
  16 delivery tests and seven feed tests passed. Twelve media-kit browser checks
  passed, including zoom, saved fallback, print and requested display creation.
- Production e245463: all 26 browser routes passed, along with 394 HTTP/cache
  variants, three user-agent canonical checks, 12 redirects, five discovery
  endpoints and twelve focused media-kit checks. No detected console, CSP,
  accessibility or overflow failures in the browser sweep.
- Live mobile Lighthouse: 100/100/100/100, LCP 1476 ms, TBT 54 ms, CLS 0.
  This is a lab sample, not a guarantee. The DevTools MCP profile was occupied;
  the project's isolated Chrome/Lighthouse runner provided these measurements.
- Publisher workflow 34179474042 stored real observations successfully. Its
  overall degraded-upstream check failed because YouTube's public RSS returned
  404; previous cached posts remain available. No health check was suppressed.
- Final functional release 15ef41e deployed in successful build
  92a7ac68-0ed1-4159-b600-c66f9687dacb. Eleven static panels, index/follow HTTP
  policy, no initial iframe and byte-identical robots.txt were verified live.
  Twelve focused behavior checks passed again. The final Lighthouse sample was
  99/100/100/100 (LCP 2007 ms, TBT 1 ms, CLS 0), documenting normal lab variation
  from the preceding all-100 sample rather than guaranteeing a fixed score.

## 2026-09-07 — secondary Social Poller integration

- Added a fixed service-binding relay at /api/social-poller/media-kit with a
  bounded JSON validator and saved-asset fallback. No visitor credentials or
  arbitrary URLs are forwarded; no platform API calls run during page rendering.
- Kept static media-kit HTML and existing index/follow page headers. Updated the
  five-minute refresh endpoint and focused browser interception test together.
- Added an hourly sanitized-aggregate publisher after the existing release gates;
  publication failure is nonfatal to the static feed deployment and is visible
  as an Actions warning. Platform authorization remains in the original workflow.
- Three relay unit tests passed, covering service routing, missing binding,
  upstream failures, invalid/oversized payloads, fallback, HEAD and rejected writes.
- Independent Social Poller worktree is ignored by the creator repository.
- The release audit correctly rejected a visible link to the runtime-only relay
  as a missing static file. Changed that link to the actual external service API;
  the internal refresh still uses the binding relay. No audit rule was weakened.
- Added a per-platform/metric/demographic merge guard: a public GitHub refresh
  must not let an older imported Instagram value replace a newer static build.
  Added a regression for old platform snapshots, older fields and current=false.
- Live service: eight responsive/axe/console checks and the search form passed.
  Secure import accepted seven snapshots; workflow 34176494518 confirmed the
  hourly publisher step succeeded. The public repository CI also passed.
- Final functional site release c8521b5 deployed successfully in Cloudflare build
  71fce236-ddfe-4231-b3de-8ce34df63b92. Collection workflow 34176494518 completed
  successfully, including the sanitized publisher and live feed verification.
- Final live tests: 26 browser routes, zero failures; 10 media-kit behavior checks;
  394 HTTP/cache checks; canonical pages with three request user agents, 12
  redirect cases and five discovery endpoints. Robots equals the Git blob bytes.
- Separate service: eight 320/1440px page checks, axe/console/overflow checks,
  exact-handle search, and a real cross-origin iframe created by embed.js passed.
- Mobile Lighthouse: media kit 100/100/100/100, LCP 1541 ms, TBT 30 ms, CLS 0;
  press 99/100/100/100, LCP 1557 ms, TBT 36 ms, CLS 0. Evidence is ignored under
  .astro/regression/social-poller-live-final and social-poller-live.
- Unthrottled DevTools sample: LCP 379 ms, CLS 0; metrics fetch is post-load.
  Render-blocking CSS showed zero estimated FCP/LCP saving; no speculative
  removal was made. No field CrUX sample was available in the trace.

## 2026-09-07 — Active media kit

Production collection and delivery follow-up:
- Published feature `22d3e46`, expanded metrics `7387632`, and authenticated
  snapshot `1b58a8e`. Cloudflare build `e774399b-c611-4d3b-b311-7da23b8510ce`
  succeeded. Refresh workflow `34173180059`, repository validation, Google
  discovery and IndexNow workflows succeeded; this does not prove indexing.
- The 2026-09-08T00:24:17.870Z collection returned Instagram 6/6 metrics and
  3/3 demographic breakdowns, TikTok 3/7 metrics (video-sample averages), Twitch
  1/2, Bluesky 3/3 and GitHub 4/4. YouTube and X remain unconnected. Other
  directory profiles are not working analytics integrations. Do not describe
  this as complete platform coverage or use the partial sum as unique reach.
- Final snapshot build, 19 unit tests, Worker tests and the 26-page release audit
  passed. Production canonical delivery passed 26 pages with three user-agent
  strings, 12 redirect cases and five discovery endpoints. All 394 production
  cache/revalidation checks passed. Live robots.txt is byte-identical to its Git
  source (SHA-256 48683f37131f468420a3f5ae56274ddba4758869345dd8c9a5df11863170f91f).
- The first live browser sweep completed 26 routes and found only two test
  false positives: no-JS/failed-JS checks counted the intentionally hidden
  demographic empty messages after real static charts became available. Narrowed
  the exception to a hidden empty message with populated meter rows, and added
  actual meter visibility to the same check. No page content was hidden to pass.
- Desktop full-page capture again did not trigger below-fold lazy previews.
  The browser gate now scrolls and decodes all media-kit previews at each captured
  width. Retained the original report under `.astro/regression/media-kit-live`;
  the corrected production run uses `media-kit-live-final`.
- DevTools screenshot capture timed out; isolated Playwright image captures are
  used instead. No user browser profile was closed or reset.
- Corrected production sweep completed all 26 routes with zero failures: 104
  viewport checks, 52 axe scans, 52 no-JS/failed-external-JS checks, keyboard navigation,
  schema, cache, CSP and console checks. All ten focused media-kit behavior tests
  passed, including refreshed charts, outages, older/malformed payload rejection,
  hidden-tab suppression, 80/125/200/400% CSS zoom, print and decoded thumbnails.
- Final mobile Lighthouse on live /media-kit/: 100 Performance, 100 Accessibility,
  100 Best Practices, 100 SEO; FCP 1.167 s, LCP 1.535 s, TBT 18 ms, CLS 0 and
  Speed Index 1.984 s. Live /press/: 100/100/100/100, LCP 1.549 s, TBT 5 ms,
  CLS 0. Neither run reported a runtime error or warning. These are individual
  lab runs, not field metrics, SEO rankings or guaranteed future scores.
- Final delivery/feed suites passed another 23 tests and all three built feed
  checks. With the 19 feature tests above, all 42 unit tests plus Worker checks
  passed. The expanded page script is 6280 uncompressed bytes; no new dependencies.
- Production evidence and decoded screenshots: ignored
  `.astro/regression/media-kit-live-final`. The follow-up source edits after these
  runs change only test coverage, operations documentation and release records.

Follow-up authorized during deployment: publish aggregate age/gender/country data
when a connected platform returns it; only the existing Facebook creator profile.
Added an opt-in Instagram Insights collector with dimension/value allowlists,
independent snapshot dates, native accessible meters, and empty states. Added
following counts, sampled Instagram likes, and complete public-repository stars.
TikTok profile scope was unavailable in the first authenticated run; video.list
can establish account identity using exact returned profile share URLs, so sample
metrics no longer unnecessarily depend on user.info.profile. Account-level stats
still require user.info.stats. Tests cover scope separation, aggregate-only charts,
and per-breakdown outage handling. No estimated reach or invented follower counts.
One follow-up build hit a Windows EPERM directory lock while the local Wrangler
asset preview was still running. Stopped that preview before rebuilding; this was
a local generated-output lock, not a production deployment failure.
A pending audit/browser call overlapped that rebuild and saw temporarily missing
generated files. Those runs are invalid local checks, retained as failed evidence;
the next build/audit sequence completed in order with all 26 pages and 19 unit
checks passing. Do not rebuild dist while a release audit or browser sweep reads it.
The first demographic follow-up unit run correctly exposed an outdated test that
prohibited the entire demographics key. Narrowed it to reject private fields and
assert that unrecognized demographic payloads produce empty public rows. Known
TikTok account mismatches still fail closed; absent profile scope may use verified
share URLs instead. Status labels now account for newly added, unavailable fields.

Baseline: `7b8cb54`, clean main. Add /media-kit/ without replacing /press/ or
rewriting its protected biography and downloads. Use supplied screenshots only
as design references, never as verified current counts or demographic evidence.
Preserve robots authority, existing routes, primary navigation, feed token rotation,
static primary content and creator identity. Metrics collector reads encrypted
tokens only after the existing feed poller; no new browser API credentials.

Baseline live Press trace: mobile 390px, 4x CPU, no network throttling; LCP 1212 ms,
CLS 0. No unrelated render-blocking changes (estimated savings 0 ms).
Initial local collection could not fetch public APIs inside the restricted network;
it wrote honest unavailable states rather than invented numbers. Rerun with network
approval before treating this as an upstream failure.

Added aggregate-only collectors, per-metric freshness, partial-failure retention,
six-hour audience cutoff, static platform sections, approved biography reuse,
local recent-post images, print layout and lightweight visible-tab revalidation.
The initial release omitted demographics pending permission; the approved follow-up
above adds only platform-provided aggregate insights. Unsupported analytics remain absent.
Corrected build: 26-page release audit, 394 local HTTP checks, Worker suite,
39 unit/delivery/feed tests, and nine focused browser checks passed. Recent-post
previews were individually scrolled into view and decoded; captured real images
in `.astro/regression/media-kit-local/media-kit-posts.png`. The earlier full-page
screenshot had not exercised lazy loading at the final desktop width.
Local mobile Lighthouse: 100/100/100/100; LCP 1244.6 ms, TBT 0, CLS 0. New
Astro page script is 4912 uncompressed bytes; no new package dependencies.
The corrected full local browser sweep (`media-kit-local-v2`) passed all 26 routes:
104 viewport checks, 52 axe scans and 52 no-JS/failed-external-JS checks. No console
exceptions, first-party HTTP failures, CSP violations, overflow or broken images.
Local Worker/indexing checks passed all 394 request variants. The first browser
sweep found no layout, axe, or console defects, but its legacy-only script-name
allowlist rejected Astro's correctly fingerprinted media-kit bundle. Extended the
guard to recognize Astro's eight-character hash and require served bytes to match
the audited build; unversioned scripts are still rejected. Eight targeted browser
checks passed for outages, fresh/older/malformed responses, hidden-tab suppression,
80/125/200/400% CSS zoom, printing and JavaScript exceptions.
The initial release audit rejected a runtime-added footer label and four decorative
thumbnail title omissions. Moved navigation additions into authored source HTML
(keeping the copy-integrity audit intact), and marked decorative thumbnail images
aria-hidden with empty alt text. All 39 unit/delivery/feed tests already passed.
The first build failed because a filesystem biography import resolved relative to
Astro's prerender bundle. Switched to Astro/Vite's build-time raw import, retaining
the exact same approved biography. No failed build was deployed. Approved network
collection then returned all three public metrics each for Bluesky and GitHub.

## 2026-09-07 — Press identity and source references

Baseline: `1dad03c`. Improve the existing /press/ page, not a new duplicate route.
Preserve approved biography text, aliases, four downloads, all canonical routes,
robots authority, cache behavior, Worker configuration, and historical source.
Use ProfilePage with shared Person #sammy; align visible official profiles with
sameAs, including the supplied X handle. Separate the verified WikiFur user page
from its userspace biography draft (subjectOf, explicitly Draft), repository
evidence, and affiliated Mello Zone context. Link the five existing project guides
and preserve repository destinations; mirror source labels in press.md.

No independent coverage claims, invented endorsements, external account edits,
outreach, new visitor scripts, embeds, or dependencies. Add press regression tests
to the existing Worker test gate. Extend the original substantive press changelog
entry rather than publishing a thin new release page.

Read-only mobile DevTools baseline: 4x CPU, no network throttling, LCP 1352 ms,
CLS 0; 11 successful requests (200/204/304), no failed requests. Estimated
render-blocking savings were 0 ms, so no unrelated CSS optimization was applied.
Wrangler 4.127.1 version/help succeeded but reported sandbox-denied log writes
outside the workspace; this is a tooling restriction, not a site failure.
The first new identity test incorrectly assumed About used the #page suffix;
its existing stable page ID is #webpage. Both pages correctly resolve #sammy.
Corrected the test to locate the ProfilePage by its canonical URL without changing
About's established ID. The 24-page generated release audit and 16 delivery plus
7 feed tests passed on that initial build; the Worker/press gate required a rerun.
The first local browser/cache run omitted the previously documented Wrangler
`--host 127.0.0.1` override and hit a loopback 308 redirect loop. Retain the failed
`press-identity-local` evidence; restarting with that override resolved the local
configuration issue without altering production redirects. Corrected-run label:
`press-identity-local-v2`. All 364 fresh GET/HEAD and conditional 304 checks passed.
Worker tests plus all nine project/press tests and built-feed checks now pass.
Local browser verification passed all 24 routes: 96 viewport checks (320, 390,
768, 1440 CSS pixels), 48 axe scans, and 48 no-JS/failed-external-JS checks.
Press has no detected console exceptions, HTTP errors, CSP violations, broken
images, duplicate IDs, hidden primary content, or horizontal overflow. All four
press previews decoded; desktop/mobile screenshots were visually reviewed.
Automated axe results do not resolve all gradient/pseudo-element contrast cases
or replace assistive-technology testing. No new CSS or runtime bundles were added.
Published `9535c23065f25dd171629d35ee681d6f9d20d403` through the existing
Cloudflare Git integration rooted at /astro. Build
`27b740fd-3982-42dc-b0bd-46653a7c8fb8` succeeded. GitHub validation 34167808273,
Google discovery 34167808208, and IndexNow 34167808231 succeeded; submission
does not prove indexing. Live ProfilePage/mainEntity and eight profiles verified.
All 24 canonical pages passed fresh delivery under three user-agent strings,
12 redirect cases and five discovery endpoints. All 364 production cache/header
checks passed. An ad-hoc byte comparison against Windows dist first reported its
CRLF/LF difference; live robots.txt was then confirmed byte-identical to the
committed public/robots.txt, while local dist matches its local source unchanged.
No robots policy or Cloudflare managed-robots setting was modified.

Mobile Lighthouse evidence in `press-identity-live`: /press/ 100 Performance,
100 Accessibility, 100 Best Practices, 100 SEO; FCP 1.109 s, LCP 1.164 s,
TBT 5 ms, CLS 0. /about/ 90/100/100/100 (TBT 316 ms); the press changelog entry
99/100/100/100. All runs had no runtime error or warning. A browser sweep was
also running, so these are laboratory samples, not isolated benchmarks or field
Core Web Vitals. About's source was not changed. Preserve all results rather than
claiming every page scored 100 or promising indexing/authority improvements.
The completed live browser pass covered all 24 routes, 96 viewport checks,
48 axe scans, and 48 no-JS/failed-JS checks with zero detected failures. Press
again had no console exceptions, first-party HTTP errors, CSP violations,
horizontal overflow, or broken media. Final follow-up changes only this evidence
log and the existing press changelog entry; the verified press page and all
visitor scripts/styles remain unchanged.

## 2026-09-07 — developer project reference hub

Baseline: `d57761e`. Added `/projects/` and five explicitly requested source-backed
detail routes, plus one substantive release record. Existing canonical routes,
robots policy, calendar permissions and historical sources remain unchanged.

Coverage: local project records and pinned repository evidence; categorized cards;
static setup, features, limitations, licensing, releases and authorship; real local
screenshots/source captures; responsive images; consistent primary navigation;
Work-to-project links; sitemap/LLM directory; Worker 200/304 indexability and unknown
project handling. No external repository edits or backlink outreach performed.

Initial issues caught during implementation: the screenshot writer treated an
encoded Windows URL as a filesystem path (fixed with fileURLToPath); the toolkit
domain's root serves documentation, so its workbench link/capture uses verified
`/docs/`. Generated navigation patches failed validation before applying; the
final patch uses non-overlapping minimal hunks. These are not passing test results.

Initial local browser pass: the six project routes passed; Work had two axe
landmark warnings because a pure-insertion patch placed the hub-link paragraph
after `</html>`. Moved it into Development and added an audit guard for trailing
document content. Retain the failed `projects-local` report; rerun as
`projects-local-v2`. The first release audit also required the shared fail-open
reveal guard on the new template; added it without introducing animated content.

Build, 22-route release audit, Worker/project tests and 16 delivery tests pass.
Mobile CPU-4x hub trace: LCP 1390 ms, CLS 0, eight first-party requests and no
third-party startup requests. This local trace is not a production Lighthouse score.
Local full browser rerun: 22 routes, 88 viewport checks, 44 axe scans and 44
no-JS/failed-script checks passed. Focused project reflow/fragment tests: 36 pass.
Local mobile Lighthouse: hub 99 performance; PearConnect and Rank Math 100;
all three 100 accessibility/best practices/SEO. An unscored visible-label mismatch
on hub image links was corrected by including the image badge in its accessible name.

At the user's request, replaced the two documentation captures: Rank Math now
shows the real pinned-source local dashboard with providers disconnected. UnityCord
has a source-derived, explicitly labeled integration diagram. A Unity editor was
available, but no configured Unity/Discord session was exercised or public presence
changed. Capture scripts are editorial-only; no preview dependencies enter Git.
Merged upstream press release `c088fff` without replacing its authored content,
media, metadata or regression checks. Combined inventory is 24 canonical pages.
Combined build, release audit, Worker/project checks and 16 delivery tests pass.
Final combined local browser suite: **24 routes, zero failures**, including 96
viewport checks, 48 axe scans, 48 no-JS/failed-script cases and cached 304 checks.
Focused final project layout suite: **36 passes** at 320–1440 CSS pixels, including
direct installation-section navigation. Reports: `projects-merged-local` and
`projects-merged-layout`. The existing press-specific media checks also pass.
Production release: `bee3a9d`; Cloudflare build
`4ec0664f-5458-4a59-a574-f01619142cc4` succeeded from `/astro`.
GitHub validation, Google Search Discovery and IndexNow workflows succeeded.
These notifications are not confirmations of search-engine indexing.

- Live delivery: 24 routes × three user agents, 12 redirects and five discovery
  endpoints pass. HTML and HTTP index/follow directives agree; supplied robots
  policy is preserved.
- Conditional-response matrix: **364 checks, zero failures**, including missing
  routes and cached GET/HEAD behavior.
- Production Chrome suite: **24 routes, zero failures**, with 96 viewport checks,
  48 axe scans, 48 no-JS/failed-script cases and real 304 reload checks. No script
  exceptions, first-party HTTP failures or CSP violations reported.
- Evidence: ignored `.astro/regression/projects-live/`.

Production mobile Lighthouse: all nine sampled routes scored 100 Accessibility,
Best Practices and SEO; every measured CLS was zero. Project hub/details scored
98–100 Performance; Work 99 and Press 100. Project TBT was 0 ms except SEO-INDEX
at 16 ms. Images remain responsive local WebP with no added client media handler.

| Route | Performance | LCP (ms) | TBT (ms) |
| --- | ---: | ---: | ---: |
| /projects/ | 98 | 2384 | 0 |
| /projects/seo-index-variscripts/ | 100 | 1388 | 16 |
| /projects/pearconnect/ | 99 | 1976 | 0 |
| /projects/tikcord/ | 100 | 1388 | 0 |
| /projects/unitycord/ | 99 | 1971 | 0 |
| /projects/rank-math-nextjs/ | 99 | 2000 | 0 |

Retain the first suite's exit 1: Home scored 83 with 527 ms TBT. Its trace
attributes 1039 ms to Style/Layout and 747 ms to Other versus 55 ms to script
evaluation. No homepage CSS or JS changed in this release; its source diff is
navigation/footer links. Two preselected, unchanged-build confirmation runs
scored 99 and 96 with TBT 0 in both (three-sample median 96). This did not reproduce
a persistent new blocking-task regression. Do not replace the low sample or
claim identical scores for every visitor. Reports: `projects-home-confirm-1/2`.
Remaining image-delivery/render-blocking suggestions are recorded, not hidden by
removing useful media or introducing risky CSS/animation changes.

## 2026-09-07 — feed publication and remaining delivery issues

Baseline: `84c4e43`. No canonical routes, creator claims, robots policy, calendar
sharing permissions, analytics integrations or historical sources changed.

Confirmed defects: the social/community pollers wrote under `astro/assets/`
instead of the `astro/public/assets/` build input. Successful jobs therefore
left public snapshots stale. The GitHub Bluesky variable also referenced a
retired handle; corrected it to `akasammythepuppy.me`. Instagram's authenticated
job fetched 12 posts, so its empty public panel was a publication-path problem.

Repairs and guards:

- Shared public-root contract, recent private SHA-256 receipts, explicit source,
  build and production comparison. Fail the health step for degraded upstream
  refreshes; do not mistake unchanged offline state for a failed check.
- Feed workflows validate the release before committing and verify the actual
  public snapshot/cards after Cloudflare's existing Git integration deploys.
  Stage new cache files and sitemap changes as well as tracked modifications.
- Community's three visible article cards now render from current cached JSON
  at build time. The authored-text guard exempts only the feed container and
  separately checks its links/headlines against that JSON; surrounding copy
  must still match. Six obsolete generated thumbnails were removed by the cache
  refresher, recoverable from Git; original artwork was not removed.
- Work's CSS background image is preloaded. Offscreen Work sections defer
  layout in the first candidate only; this optimization was subsequently removed
  after a direct-fragment navigation regression (see follow-up below).
- Public calendar initially returned iframe 401 / ICS 404. Following the user's
  supplied public links, both returned 200. No permission changes were made.
  Tests now check the actual iframe response and ICS contents, not visibility alone.
- Live-state checks compare the rendered status label as well as JSON. Livestream
  Google notifications now run after verified publication (previously before
  commit/deploy). JSON-LD serialization escapes script-closing text from upstream
  titles, covered by a round-trip regression test.
- All changes are recorded in the existing substantive changelog entry;
  automated content refreshes maintain a bounded recent-update ledger there.

Verification so far:

- Feed tests, 16 delivery tests, Worker tests and Python release audit pass.
- Local browser: 15 routes, zero failures; 60 viewport checks, 30 axe scans,
  30 disabled/failed-JavaScript checks, actual browser 304 responses checked.
- Interaction checks: 20 Work section/width combinations, print, keyboard
  carousel controls, successful Discord/calendar embeds and calendar subscription.
  Analytics smoke: zero CSP violations/exceptions; measurement requests stubbed.
- Local Work Lighthouse: 98 Performance, 100 Accessibility/Best Practices/SEO;
  LCP 2.36 s, TBT 0 ms, CLS 0. No claim of a fixed 100 performance score.
- Local mobile CPU-4x trace: LCP 937 ms, CLS 0; prior production trace LCP
  1413 ms. Different delivery origins prevent treating this as a controlled
  production improvement percentage.
- Initial local browser attempts failed because Wrangler used the production
  custom-domain upstream with HTTP, causing a development-only redirect loop.
  Explicit `--local-upstream 127.0.0.1` resolved the test configuration; production
  redirect logic was not weakened. Initial Python audit correctly flagged changed
  community feed text before its dedicated JSON/content check was added.

Evidence labels: `feeds-local`, `feeds-local-v2` in ignored `.astro/regression/`.
Production verification and authenticated social publication follow before handoff.

Initial production confirmation: application fix `a7d9669` and social refresh
`d452c52` deployed successfully through Cloudflare's native Git integration.
Social run `34157012452` fetched TikTok 12, Instagram 12, Bluesky 11 and YouTube
13; published a balanced 16-card snapshot; passed source, build, public HTML
and upstream-health checks. The automation recorded its refresh in the public
changelog. Encrypted integration state remained excluded from deployed assets.

Dispatching three feed jobs exposed GitHub's default single-pending-run behavior:
Community run `34157014006` was cancelled while Social ran and Live queued.
Follow-up: `queue: max` retains pending jobs in the shared serialized group;
explicit `ref: main` prevents a waiting job from starting on an outdated trigger
commit. Added a workflow regression test. This cancellation is not recorded as
a successful Community validation; a new run is required.

Production visual inspection at `/work/#latest` exposed a regression in the
content-visibility candidate: the target heading ended up about 939px above the
viewport after earlier skipped sections laid out. The original interaction test
called `scrollIntoViewIfNeeded` before checking and therefore masked this failure.
Removed section containment entirely, retained only the hero preload, and made
the regression test assert the actual direct-fragment landing position without
corrective scrolling. The candidate's 98 Lighthouse result is not the final
release's performance claim. Interrupted the candidate-wide Lighthouse scan;
run a fresh full scan after this correction.

### Corrected release and target-aware follow-up

Release `b791984` passed the full production browser suite (15 routes, 60 viewport
checks, 30 axe scans, 30 disabled/failed-JavaScript checks), all interaction tests,
and 229/229 HTTP revalidation cases. Worker version
`72061462-d1ac-4e84-8975-40a03afc668f` served the expected feeds and robots policy.
Community rerun `34157362142` succeeded after the queue correction; Social
`34157513784` and Live `34157015998` also passed their publication/health checks.

The complete `feeds-final` Lighthouse scan measured 100 Accessibility, Best
Practices and SEO on all 15 pages, with CLS 0 throughout. Performance: home 99,
About 100, Work 86, Community 95, Schedule 98, Live 98, Connect 99, Blog 100,
Changelog 98; the six changelog entries scored 99–100. Work still spent 1,002 ms
in style/layout and had 452 ms TBT. This is retained as a real failing performance
sample, not replaced by the earlier candidate's 98.

The follow-up gates Work's offscreen layout with `:not(:has(:target))`: every
known section target disables skipping before native fragment navigation;
printing also uses normal layout. Browsers without `:has` support ignore the
optimization. No content is removed or made dependent on JavaScript.
The local candidate measured 98/100/100/100, TBT 0 and CLS 0. The original
20 direct-fragment checks and four in-page clicks passed before adding slower
device and history checks.

Additional test development exposed observation issues: a fixed 700 ms wait
sampled native smooth scrolling before completion under 4x CPU throttling, and
checking visibility alone could start the next navigation before that scroll
settled. Both page-side and initial host-side variants failed a no-JavaScript
sequence. The isolated reproduction passed fresh loads, same-document navigation
and actual link clicks once scrolling finished. The test now requires repeated
stable, visible heading positions within a bounded interval, without corrective
scrolling. A separate trace of both deep links settled at heading positions
198–221 px; the mobile Music screenshot confirmed visible, bounded content.

Final local interaction label `feeds-target-guard-history-v5` passes all 20 direct
section/width combinations, four in-page links, four back/forward sequences,
four CPU-4x normal/no-JavaScript landings, printing, carousels and public embeds.
Zero CSP violations, script exceptions or external HTTP errors; analytics
measurements were stubbed. The preceding v4 run overlapped a local rebuild and
failed an asset response; it is not counted as a site regression or a pass.
Build, 7 feed tests, 16 delivery tests, built-feed checks, Worker tests and the
Python release audit pass. Production target-aware verification follows release.

Final review found that the new validation helper's filename expression also
accepted `.`/`..` and trailing dots. It is used for read-only existence checks,
not arbitrary file writes, but could incorrectly accept a directory as an image.
Restricted filenames to nonempty dot-separated name segments and extended the
existing path-boundary test. Existing generated filenames are unchanged.

### Final production verification

Runtime release: `e5af833`, Cloudflare version
`c6141594-2e90-4484-b16c-ec98274e9c08` at 100% traffic. Cloudflare build
`6cfb94cf-76f3-4a37-ac63-2922947006e6` and GitHub validation/discovery runs
`34159127682`, `34159127716`, `34159127733` succeeded.

Evidence: ignored `.astro/regression/feeds-guard-production/` and the preselected
second Work sample in `feeds-guard-production-repeat/`.

- 229/229 HTTP checks passed, including actual conditional 304 GET/HEAD cases.
  All 15 canonical pages agree on index/follow; genuine errors remain noindex.
- 15 pages × three user agents, 12 origin/path redirects and five discovery
  endpoints passed. Supplied robots policy remains unchanged.
- All three feed snapshots match production JSON and initial HTML. Public
  social cards include four each from TikTok, Instagram, Bluesky and YouTube.
- Browser suite: 15 routes, zero failures; 60 width checks, 30 axe scans,
  30 disabled/failed-JavaScript checks, no console/CSP errors or failed assets.
- Expanded interaction suite passed all section landings/history, slow-device
  and no-JavaScript cases, print and keyboard controls. Discord and Google
  Calendar embeds returned 200; the public ICS contains calendar data. Analytics
  executed without CSP exceptions; four measurement requests were safely stubbed.
- All 15 pages scored 100 Accessibility, Best Practices and SEO with CLS 0.
  Performance scores below are the full scan, not cherry-picked reruns.

| Page | Mobile Performance |
| --- | ---: |
| Home | 98 |
| About | 94 |
| Work | 99 |
| Community | 100 |
| Schedule | 98 |
| Live | 98 |
| Connect | 99 |
| Blog | 100 |
| Changelog | 100 |
| Rendering resilience and build-rendered social feeds | 99 |
| Astro and Cloudflare Worker release | 100 |
| Creator search identity and indexing governance | 100 |
| Portfolio, creator systems, and professional evidence | 100 |
| Creator page redesign and local social feed | 100 |
| Creator site foundation | 99 |

Work's two planned production samples scored 99/99, with LCP 1.877/1.850 s,
TBT 1/11 ms and CLS 0/0. The preceding normal-layout release's 86 and the rejected
first candidate remain documented above. Image-delivery/render-blocking hints
still appear on some otherwise passing pages; no universal 100 or zero-diagnostic
claim is made. Search inclusion, backlinks, unavailable field data and mail-domain
DMARC policy are not resolved by these page-code changes; see SEO-VERIFICATION.md (removed
2026-11-24, kept in git history).

## 2026-09-07 — browser verification and targeted fixes

Baseline: `cb89683` on `main`. Production Worker before this change:
`94be54c5-d25d-4784-b1f4-872795c00e9b`.

Scope: correct the supplied X identity, fill the unpopulated audit areas with
independent tests, and repair verified defects. Preserve authored copy, all
15 canonical routes, static primary content, existing integrations, crawler
policy, image originals, and the historical release.

### Baseline evidence

- All 15 production pages: HTTP 200, one H1, self-canonical, index/follow HTML
  and response directives, and parseable JSON-LD. No missing image alt attributes.
- 12 origin/path redirects and five discovery endpoints pass `check:live`.
- Supplied and production robots policies match after CRLF/LF normalization.
- Homepage DevTools trace: unthrottled LCP 334 ms, CLS 0, no CrUX field data.
  Render-blocking estimated savings: 0 ms; no change planned for this finding.
- Screaming Frog's accessibility, rendered-HTML, PageSpeed and schema-validation
  results were not populated. Their blank reports are not pass evidence.
- Confirmed: old X URL unavailable, no HTML Content Security Policy, changelog
  description only "Changelog", and five larger images without responsive variants.
- Existing limitation: the Schedule calendar requires sign-in. Do not change
  calendar sharing permissions or publish private events during this work.

### Change and verification ledger

| Change | Risk / guard | Result |
| --- | --- | --- |
| X identity to `https://x.com/akasammythepup` | Update links, visible handle, `rel=me`, structured identity and discovery documents together. | Release audit and browser metadata checks pass; other platform handles unchanged. |
| Independent browser / accessibility / structured-data tests | Raw diagnostic artifacts stay ignored under `.astro/`; tests must expose skipped or incomplete checks. | Final local run: 15 routes, zero failures; 60 width checks, 30 axe runs, and 30 no-JS/failed-script page checks. |
| Keyboard and landmark fixes | Retain visible copy and appearance. | Back-to-top is inside main; photo strips focus and scroll with ArrowRight; labeled groups and ASCII graphic have valid roles. |
| Navigation startup | Preserve each stylesheet's breakpoint and menu focus behavior. | Removed full-page `getComputedStyle` layout flush. Navigation unit tests and all 15 browser menu checks pass. |
| Content Security Policy | Test existing resources, embeds, analytics and interactions before enforcement; no changes to CAPI or sharing permissions. | Exact inline hashes generated after HTML optimization. All local HTML passes; normal-visitor Meta/Clarity loaders execute with zero CSP violations/exceptions. Test measurement submissions were stubbed. |
| Optional embeds | Keep destinations and sharing permissions; provide no-JS links. | No iframe requests before activation; Discord and calendar load after keyboard activation and receive focus. |
| Responsive image variants | Build-time only, retain original sources and dimensions; verify visual clarity and actual byte savings. | Five targeted image sources have 640px variants 30.4–60.3% smaller. Screenshot/artwork review completed. Existing optimized homepage image retained. |
| Script caching | Do not serve new HTML with old immutable script URLs. | Build emits content-hashed URLs for all three first-party bundles; identity/idempotence tests pass. Old source bundles remain available. |
| Metadata | Keep route intent and creator identity; no fabricated articles or keyword padding. | Changelog description expanded; long article search titles shortened without changing visible headlines. Sparse Blog left intact. |
| Release | Build, release audit, Worker and delivery tests before deployment; production checks after deployment. | Build, Python audit, Worker tests, 14 delivery tests, dry run and full production checks pass. See results below. |

### Test coverage and limitations

- Baseline axe found six failing route/viewport combinations: homepage landmark,
  Work keyboard scrolling, and Community keyboard scrolling. Final local run has
  zero violations in the tested WCAG A/AA and best-practice rules. Only contrast
  review items remain, because gradients/pseudo-elements cannot be resolved by axe.
  Screenshots were reviewed, but this is **not** a full assistive-technology or
  contrast-conformance certification.
- Schema checks cover JSON parsing, current Schema.org vocabulary, creator and
  publisher relationships, dates and ordered breadcrumbs. They do not validate
  every domain/range combination or guarantee Google rich-result eligibility.
- Viewports: 320, 390, 768 and 1440 CSS pixels. The 320px check covers the reflow
  width of a 1280px desktop at 400% zoom; it is not a claim to have tested every
  browser's native zoom implementation.
- Manual visual checks: homepage feed badges/cards, desktop Connect directory,
  Work gallery, reduced-size reference artwork, Discord and calendar load panels.
- Calendar activation still receives Google's existing HTTP 401/sign-in response.
  No calendar sharing was changed. Instagram remains an explicit pending source;
  no fabricated feed items were inserted to disguise the missing connection.
- Lighthouse measurements are mobile lab runs, with DNT/GPC enabled, not CrUX
  field data. Normal-visitor analytics were tested separately. Loading external
  embeds after activation may still incur their own cookies and performance costs.

### Regression catches during implementation

- Release audit initially rejected the corrected X handle because its expectation
  still named the former handle; updated the identity assertion.
- Initial localhost preview inherited the production host and redirected to itself.
  Use explicit `--host 127.0.0.1`; production routing was not changed.
- Rebuilding can briefly stop the local asset watcher. Only results obtained from
  a responding preview were accepted.
- A menu test pressed Enter before a queued resize event; the event correctly
  closed the menu. Waiting for the resize to settle removed the test race. The
  complete 15-route rerun then passed.
- Worker tests import the generated CSP manifest. CI now runs those tests after
  the build, while pure delivery tests still run before the build.

### Reproduction

Run from `astro/`, on a clean checkout with `npm ci`:

```text
npm run build
python tools/audit.py
npm run test:worker
npm run test:delivery
npx wrangler dev --ip 127.0.0.1 --host 127.0.0.1 --port 8787
```

In a second terminal, with Chrome installed:

```text
npm run test:browser -- http://127.0.0.1:8787 local-review
npm run test:interactions -- http://127.0.0.1:8787 local-review
npm run test:lighthouse -- http://127.0.0.1:8787 local-lighthouse
npx wrangler deploy --dry-run
```

Set `CHROME_PATH` if Lighthouse cannot find Chrome. Use a fresh Lighthouse label
for each code version: the script resumes completed pages within an existing
label. Run performance tests without competing browser tests. Raw results,
screenshots, and isolated Chrome profiles stay under ignored `.astro/regression/`.
After deployment run `npm run check:live` and repeat the browser/Lighthouse tests
against the canonical HTTPS origin with fresh labels.

### Production verification — 2026-09-07

Worker version: `ae340d92-f7ac-4e1f-a9ef-ef98af341842`.

- All 15 canonical routes, 12 redirect cases, and five discovery endpoints pass.
- Production browser suite: zero failures, JavaScript exceptions or CSP violations.
- All 60 viewport checks, 30 axe runs and 30 no-JS/failed-script page checks pass.
- Keyboard carousel and opt-in embed tests pass; analytics-loader smoke passes with measurement requests stubbed.
- Supplied robots policy matches production after CRLF/LF normalization. Normalized SHA-256: `48683f37131f468420a3f5ae56274ddba4758869345dd8c9a5df11863170f91f`.
- All 15 mobile Lighthouse runs: Accessibility **100**, Best Practices **100**, SEO **100**; Performance **96–100**. Small score fluctuations are lab variability, not a promise of identical future results.
- Work TBT: **492 → 39 ms**. Community LCP: **10.16 → 1.69 seconds**; its Best Practices score improved **77 → 100** before optional embed activation.
- Source images, historical release, canonical routes and robots policy were not changed.

| Route | Baseline performance | Production performance | Production LCP (s) | Production TBT (ms) |
| --- | ---: | ---: | ---: | ---: |
| / | 96 | 96 | 2.68 | 69 |
| /about/ | 99 | 98 | 2.34 | 0 |
| /work/ | 85 | 96 | 2.68 | 39 |
| /community/ | 66 | 99 | 1.69 | 0 |
| /schedule/ | 96 | 100 | 1.39 | 0 |
| /live/ | 100 | 99 | 2.21 | 9 |
| /connect/ | 100 | 99 | 1.70 | 0 |
| /blog/ | 100 | 98 | 2.28 | 0 |
| /changelog/ | 98 | 100 | 1.69 | 0 |
| /changelog/rendering-resilience-and-build-rendered-social-feeds/ | 99 | 100 | 1.39 | 4 |
| /changelog/astro-and-cloudflare-worker-release/ | 99 | 99 | 1.99 | 0 |
| /changelog/creator-search-identity-and-indexing-governance/ | 100 | 100 | 1.39 | 0 |
| /changelog/portfolio-creator-systems-and-professional-evidence/ | 100 | 99 | 1.97 | 0 |
| /changelog/creator-page-redesign-and-local-social-feed/ | 99 | 100 | 1.39 | 2 |
| /changelog/creator-site-foundation/ | 99 | 100 | 1.39 | 17 |

Low-priority image-delivery/render-blocking diagnostics remain on some pages; these are recorded in the raw reports. No speculative critical-CSS or additional lossy-image rewrite was introduced solely to erase every diagnostic.

### Recovery

Do not roll back unrelated changes or rewrite Git history. If production delivery
regresses, use the previously recorded Worker version as the recovery target,
then correct the specific commit with a forward fix. Re-run the failed check and
the full release suite before redeploying.

## 2026-09-07 — Immediate homepage and crawler-directive verification

Baseline: commit `683b09a`; Worker `ae340d92-f7ac-4e1f-a9ef-ef98af341842`.

### Changes and checks

- Removed the first-visit intro overlay, progress/tail sequence, session-storage
  gate, timed navigation/hero entrances and continuous hero animations. Retained
  the static artwork, titles, authored copy, navigation and optional pointer trail.
- Removed dead intro CSS/JS rather than leaving an invisible startup sequence.
  Minified motion JS: 3,700 → 816 bytes (gzip 1,335 → 491). Homepage source CSS:
  26,494 → 24,364 bytes. Build fingerprints invalidate old script/style caches.
- Fresh HTTP 200 responses on all 15 canonical pages passed the baseline checks
  for ordinary, Googlebot and Bingbot user agents, with matching meta/HTTP robots.
  This was not sufficient: the user's subsequent screenshot led to a confirmed
  304 revalidation bug (recorded below). Existing error/duplicate exclusions
  remain deliberate.
- Expanded release guards for every sitemap page, query strings, errors at
  canonical paths, duplicate/conflicting directives, source robots policy and
  six search/answer crawlers. These are access tests, not indexing confirmation.
- Added startup tests with unavailable storage, reduced motion, coarse pointers
  and missing Web Animations support. No startup timers or content mutations.
- First browser pass (`intro-local`) caught two hero pseudo-element transitions.
  Disabled those transitions explicitly and reran (`intro-local-final`). No
  changes to menus, feeds, content or layout were made to suppress the test.
- Build, Python release audit, Worker tests and 16 delivery tests pass.
- Reviewed the SEOptimer homepage report and documented external/non-applicable
  recommendations in `SEO-VERIFICATION.md` (removed 2026-11-24, kept in git history). No
  speculative schema, manufactured backlinks, public personal contact data or extra startup trackers added.

Production verification is recorded below after deployment.

### Cached-response bug discovered during deeper analysis

- Intro-only deployment: `9be8bbd5-ac00-4f3f-b75b-3c91b6bd10b5`. Fresh-response
  browser suite passed all 15 pages, but did not cover cached HTTP metadata.
- Reproduced on production: GET 200 and HEAD 200 returned index/follow;
  If-None-Match returned 304 with noindex/follow. This updates metadata on the
  cached representation, conflicting with its static robots tags.
- Cause: `applyPageHeaders()` treated every non-2xx HTML response as nonindexable,
  including successful 304 cache validation. Lighthouse's fresh navigation and
  the initial crawler scan did not exercise that branch.
- Added the regression first: Worker tests failed on the homepage's conditional
  GET exactly as expected. Expanded it to every sitemap route, GET/HEAD, optional
  Content-Type, duplicated inherited headers, unchanged ETags and empty bodies.
- Fix: canonical 304 responses receive the same single index/follow header as
  200 responses. Preserve status, ETag, cache validation and empty response body.
  Missing pages still receive 404/noindex; this is not a blanket indexing override.
- Added `npm run test:revalidation -- ORIGIN LABEL`: 225 page-request cases plus
  four missing-page cases. Before/after evidence remains in ignored reports.
- Production pre-fix matrix: **90 failures / 229 checks**, exactly the six
  conditional GET/HEAD cases (three user agents) on each of 15 canonical pages.
  Local corrected matrix: **0 failures / 229 checks**.
- Local Chrome network inspection independently confirmed raw 200/index,
  raw 304/index and the browser's merged cached 200/index representation.
- The enhanced browser suite now verifies an actual 304 through Chrome's network
  events on every page reload, not merely the browser's merged 200 status.

### Production verification of the cached-response fix

Worker version: `cdf12158-ee41-41a6-9906-5725505b0742`.

- HTTP matrix: **229 checks, zero failures**, versus 90 failures before the fix.
- Separate delivery check: 15 pages × three user agents, 12 origin/path
  redirects and five discovery endpoints pass. Live robots policy matches its
  supplied source after CRLF/LF normalization; the build copy is byte-identical.
- Browser suite: **15 pages, zero failures and zero JavaScript exceptions**.
  All 15 reloads exercised real network 304 responses and verified both the wire
  header and Chrome's merged cached document retained index/follow.
- All 60 viewport checks, 30 axe runs and 30 no-JS/failed-external-script checks
  pass. Primary content remains visible, with no intro or hero/header animations.
- Keyboard carousels and click-to-load controls pass. Analytics-loader smoke
  passes with four measurement requests stubbed and no CSP violations or script
  exceptions. The optional Google Calendar iframe returned HTTP 401 after
  activation; control/focus tests do not establish external calendar availability.
  Calendar permissions/account access require review; no calendar visibility or
  external account settings were changed during this indexing fix.
- Mobile Lighthouse: all 15 pages score **100 Accessibility, 100 Best Practices,
  and 100 SEO**. Homepage scores **100 Performance**, LCP 1.70 seconds, TBT 0 ms,
  CLS 0. Every page's measured CLS is zero.
- The first full Lighthouse command exited 1 because `/work/` scored 87, below
  its 90 threshold. Keep this failed sample: do not substitute the best rerun.
  Two preselected confirmation runs, with no code/deployment changes, returned
  95 and 92 for work (median **92**) and 99 and 98 for community (median **98**).
- Work TBT samples were 439, 24 and 132 ms; community samples were 218, 10 and
  5 ms. The first work long task was labelled with the unchanged analytics-loader
  URL, but its breakdown attributed 489 ms to Other and 0 to script evaluation.
  Subsequent samples attributed the longest tasks to the document. This is not
  evidence that third-party analytics executed on startup. Layout/main-thread
  cost and lab timing remain performance follow-ups, not indexing blockers.
- No speculative tracking, CSS or content changes were made to chase a perfect
  lab score. Low-priority image-delivery and render-blocking diagnostics remain.

| Route | First production performance | LCP (s) | TBT (ms) |
| --- | ---: | ---: | ---: |
| / | 100 | 1.70 | 0 |
| /about/ | 98 | 2.29 | 0 |
| /work/ | 87 | 2.34 | 439 |
| /community/ | 95 | 1.97 | 218 |
| /schedule/ | 99 | 1.97 | 0 |
| /live/ | 98 | 2.21 | 0 |
| /connect/ | 98 | 2.30 | 0 |
| /blog/ | 98 | 2.28 | 0 |
| /changelog/ | 99 | 1.84 | 0 |
| /changelog/rendering-resilience-and-build-rendered-social-feeds/ | 99 | 1.97 | 0 |
| /changelog/astro-and-cloudflare-worker-release/ | 99 | 1.97 | 0 |
| /changelog/creator-search-identity-and-indexing-governance/ | 99 | 1.96 | 0 |
| /changelog/portfolio-creator-systems-and-professional-evidence/ | 100 | 1.40 | 0 |
| /changelog/creator-page-redesign-and-local-social-feed/ | 100 | 1.39 | 2 |
| /changelog/creator-site-foundation/ | 99 | 2.00 | 0 |

Evidence labels: `revalidation-before`, `revalidation-local`,
`revalidation-production`, `revalidation-confirm-1`, `revalidation-confirm-2`
under ignored `.astro/regression/`. Do not commit browser profiles or raw traces.

## 2026-09-07 — Permanent press reference page

Scope: add /press/ to the personal creator site, not Mello Zone. Baseline main
d57761e. Existing slugs, robots.txt, privacy behavior, bindings, and deployment
configuration are preserved. New content is authorized by the owner's explicit
press-page request and grounded in the existing About, Work, and Connect pages.

- Added 62-word quick and 185-word full bios, four official names, seven areas of
  work, five repository links, the Mello Zone founder relationship, seven profile
  links, four existing media downloads, credit guidance, and /connect/#contact.
- WikiFur is the verified user page, not independent editorial coverage.
- Banner uses the existing wide profile artwork; the older social-card image has
  an outdated address embedded in it and is not offered as the new media asset.
- Extended the existing keyword/identity layer, canonical sitemap, Markdown/LLM
  discovery, and Worker indexable route list. Press receives the same GET/HEAD/304
  indexability policy as other canonical pages. It is not a blog article.
- Added footer discovery without crowding primary navigation. New presentation
  is static, scoped CSS with no new runtime package, remote embed, or animation.
- DevTools MCP could not attach because its dedicated profile was already in use.
  Keep that browser intact; use existing isolated Playwright/Lighthouse scripts.
- The first whole-page screenshot showed empty lazy-image frames. A focused
  scroll-and-decode test proved all four originals load at their true dimensions
  (520, 1200, 512, and 1200 pixels wide). This was a screenshot timing gap, not a
  broken URL. The browser gate now visits and decodes every press preview and
  checks visible dimensions before taking screenshots.
- Local production build, 16 delivery tests, 7 feed tests, Worker regression
  tests, feed checks, 17-page Python audit, and Wrangler deployment dry run passed.
  The Python executable is supplied by the bundled runtime because python/py
  are not on PATH. Wrangler preview required sandbox escalation for its compiler
  and local log directory. A test-command approval timed out; the same unit suite
  passed in the ordinary sandbox. No security policy was disabled.
- Initial browser pass: 17 routes, zero failures; 68 responsive layouts, 34 axe
  scans, and 34 no-JS/failed-JS checks. Local revalidation: 259 HTTP checks, zero
  failures. A mistakenly passed local argument to the production-only canonical
  checker produced sandbox EACCES failures; that run is not site-health evidence.
- Final media-aware local browser pass (`press-local-final`): 17 routes, zero
  failures, including four decoded media previews. The 17-page generated audit
  and Worker suite passed again afterward. This Astro package has no separate
  lint or typecheck script; its production build and repository gates were used.
- Published main commit `83357f73b9a3c40363477ed489dd42bf41fb0c0b`.
  Cloudflare build `46979da4-efe9-41bf-be29-6754c729cd63` succeeded;
  version `59160b89-ec24-4dd7-b897-ee8c69fffac4` received 100% of traffic.
  GitHub validation `34164290317`, Google discovery `34164290307`, and
  IndexNow `34164290386` succeeded. Submission is not proof of indexing.
- Production /press/ returned 200 with its self-canonical URL and matching
  HTML/HTTP index/follow directives. Production revalidation: 259 HTTP checks,
  zero failures. Canonical delivery: all 17 pages with three user-agent strings,
  12 permanent redirect cases, and five discovery endpoints passed. User-agent
  tests do not establish actual verified crawler traffic or index inclusion.
- Mobile Lighthouse on live /press/: Performance 97, Accessibility 100,
  Best Practices 100, SEO 100; FCP 1.151 s, LCP 1.637 s, TBT 129 ms, CLS 0,
  Speed Index 3.997 s. No runtime error or run warning. This is one laboratory
  run, not field Core Web Vitals, a ranking guarantee, or a claim of perfection.
- Evidence: ignored `.astro/regression/press-local-final` and
  `.astro/regression/press-live`. Final production browser pass: 17 routes,
  zero failures; 68 viewport checks, 34 axe scans, 34 no-JS/failed-JS checks;
  no first-party HTTP errors, JavaScript exceptions, or CSP violations detected.
- Direct GET checks confirmed /press.md and all four original downloads return
  200 with the expected Markdown/JPEG/WebP MIME types. A naive robots byte check
  against the Windows working copy flagged CRLF/LF differences; live robots.txt
  was then confirmed byte-identical to the committed Git source.
- After publishing the measured results in the changelog, the production build,
  all 23 delivery/feed tests, Worker suite, feed checks, and complete 17-page
  generated route/link/schema/sitemap audit passed again. This follow-up changes
  only the changelog and regression evidence, not the press page or runtime.
# 2026-09-08 — missing metric and chart follow-up

- Baseline live bundle: Instagram totals/demographics, TikTok video averages,
  Twitch counters, Bluesky and GitHub available. YouTube key not configured in
  Actions; TikTok account totals unavailable. Existing history returned one
  daily point despite repeated collections.
- Public FxEmbed profile endpoint responded with application code 200 for the
  explicitly supplied X handle. No paid endpoint, cookie or login was used.
- Implementation: short-range hourly history, source/sample-safe SQL grouping,
  available-metric defaults, bounded X adapter, handle-based YouTube lookup and
  sanitized collector diagnostics. The supplied YouTube key was saved to
  encrypted GitHub Actions secrets after explicit user approval.
- Local production build and 27-route Python release audit passed. Worker suite
  plus 31 feature/relay tests and 16 delivery tests passed. All 14 media-kit
  browser behavior checks passed; evidence: .astro/regression/coverage-followup-local.
- YouTube API statistics use an ignored transient publisher file, not Git
  snapshots; the same exclusion applies to community-source X snapshots.
  YouTube counts are displayed separately, outside combined audience arithmetic.
- Stratus history migration retained all 236 preexisting observations. VPS
  snapshot service was checked healthy; no host settings or services changed.
- Refresh 34199345680 completed successfully, with sanitized diagnostics:
  TikTok profile and account statistics require additional scope; YouTube did
  not accept the current request; Twitch's official collector returned 403.
  Independent working public counters remain intact. Added a masked, memory-only
  provider probe to distinguish configuration errors without logging credentials.
- Production canonical check: 27 pages x three user agents, twelve redirects,
  robots.txt and four other discovery endpoints passed. Real cross-origin graph
  loaded in the original creator theme with no JavaScript exceptions.
- Mobile media-kit Lighthouse: Performance 98, Accessibility 100, Best Practices
  100, SEO 100; LCP 2.13 s, TBT 0, CLS 0, no run warning. This is one lab sample.
  Evidence: .astro/regression/coverage-followup-live.
- The supplied Twitch app pair authenticated successfully in a masked diagnostic;
  saved the verified pair in encrypted Actions secrets under the owner's approval.
  No user-only follower/event authorization or paid fallback is implied.
- Google rejected the screenshot-transcribed YouTube key. An in-memory Windows
  OCR check could not reliably recover the complete key. Requested that the owner
  enter its original value directly in Actions secrets; no raw error/key logged.
- Sanitized diagnostics now distinguish invalid Google credentials, disabled APIs,
  and expired Meta grants; regression fixtures verify no secret-bearing errors.
- The owner supplied a replacement YouTube key; the masked probe verified all
  three public channel statistics against the exact approved handle. Actual
  provider values are not copied into this permanent regression file.
- Final local build, 27-route release audit, Worker suite and all 31 feature/relay
  tests passed again. Stratus passed 69 tests, TypeScript and both dry-run builds.
- Refresh 34201214684 succeeded with the verified replacement YouTube/Twitch
  secrets. The production relay returned all three current YouTube totals and
  Twitch's authorized viewer count alongside its independent public followers.
  Extended the live browser gate to compare rendered YouTube/X fields to the real
  relay and confirm TikTok chooses an available sample-history metric.
- The extended live gate passed: all six YouTube/X fields match current relay
  values, TikTok selects averageViews, both real chart frames load, and no page
  exceptions occur. CI validation 34201176320 also passed on published main.

## 2026-09-08 — platform content expansion (in progress)

- Owner requested LinkedIn removal from statistics, richer platform-specific
  content rankings/charts, full TikTok integration and Kick/Facebook/Reddit access.
- Removed LinkedIn from media-kit dataset definitions and stale-snapshot merge;
  official identity links elsewhere remain outside this dataset-only removal.
- Verified TikTok video.list is usable but profile/statistics scopes are missing.
  Kick documents app/user tokens; Reddit requires registered OAuth; Facebook
  Page insights need a Page grant. App secrets alone do not supply these grants.
## 2026-09-08 — Platform content samples and connection follow-up

- Removed LinkedIn from current media-kit definitions, collector outputs, profile lookup and content imports. Historical authored entries and identity references outside the dataset are preserved.
- Confirmed Facebook is a personal profile. Removed Page likes and disabled the Page-only content adapter; no Page authorization or analytics is implied.
- Added bounded recent-content collectors, private authenticated sample publication, read-only relays, sample ranking/bar charts and observed-change views. Missing values remain null; YouTube uses raw counters only; Reddit scores are not likes; Kick covers the current broadcast only.
- Kick credentials were stored in the authorized Actions secrets. A masked read-only live probe succeeded and returned zero live viewers. No stream key or stream URL was published.
- Samples remain outside Git, retain at most two observations, expire at the older record's 24-hour deadline, and discard absent posts on refresh. Source/identity failures do not create estimated replacements.
- Unit checkpoint: 74 backend tests and 8 new collector/relay/ranking tests passed. The first backend run caught an outdated Facebook Page-likes expectation; it was corrected to the confirmed personal-profile model. Final build, browser and deployment verification pending below.
- Release checkpoint: Astro build passed; 27-canonical-page release audit passed; Worker checks plus 39 feature tests and 16 delivery tests passed. New content-browser checks passed for click-only requests, sorting, interval gains, outage handling, 375/768px reflow, accessibility and no JavaScript exceptions. All 14 existing media-kit behavior checks passed. Desktop/tablet chart screenshots were visually reviewed in the original copper/gold theme.
- Public-source probes returned 20 enrolled X records, 19 own Bluesky records and 9 GitHub repositories. These are bounded samples, not lifetime coverage. Backend type checks, 75 tests and both dry-run builds passed before final deployment.
- Production release: backend `3c7b2655-d170-455b-ac25-2073b7280221`, Stratus `7aad0b59-a21b-4f0d-bcc2-427724a6120f`; creator source `5d0fe97`. Workflow 34205406368 completed successfully, publishing eight aggregate platform snapshots and content samples: TikTok 20, Instagram 20, YouTube 20, X 20, Bluesky 19, GitHub 9. Twitch returned zero retained videos; Kick was offline, with zero viewers and no current broadcast sample. Facebook/Reddit correctly had no connected content source.
- Live relay verification found one identity-normalization bug: Reddit's display handle retained a capital F while backend IDs were lowercase, returning 503 instead of connection_required. Normalized transport/data-attribute IDs without changing the displayed handle and added an explicit relay regression test.
- Storage inventory: no LinkedIn observations, no Facebook Page-likes observations, and no LinkedIn lookup/export keys. No material records were deleted. Production media-kit HTML contains ten panels, no LinkedIn panel, and complete index/follow HTTP directives.
- Post-deployment delivery: 27 canonical routes × three user agents, 12 redirects and five discovery resources passed. Revalidation passed 409 HTTP checks, including GET/HEAD/conditional responses. Latest mobile Lighthouse sample: performance 98, accessibility 100, best practices 100, SEO 100; LCP 1.895 seconds, TBT 46 ms, CLS 0, no warnings. No perfect-performance guarantee is claimed.
- Extended the production browser check to assert real TikTok sample rankings and observed changes, plus Reddit's explicit missing-connection response; final result follows.
- Final production browser result: passed. Current YouTube/X totals render, TikTok defaults to available sample history, raw post rankings match the API, two real content observations enable interval-change charts, Reddit now returns HTTP 200 connection_required, and live cross-origin graphs retain the creator theme without JavaScript exceptions. The second collection (34205844852) succeeded. No Facebook/Reddit grant, TikTok account-statistics scope or historical Twitch videos were invented to fill unavailable data.

## 2026-09-08 — Complete ingested-data display (released and verified)

- Traced the current aggregate and content relays. All ten expected platform records exist; content was hidden behind both a closed disclosure and an extra load click.
- Expanded content panels by default and added viewport-driven cached reads, bounded refreshes and a manual fallback. No initial off-screen content reads, provider requests or hidden-tab polling are introduced.
- Added a twenty-record/all-collected view, preserving entries with missing ranking fields or publication dates, plus explicit field coverage. Samples are revalidated as time passes so expired metrics and stale growth options cannot stay current-looking indefinitely.
- Made period-report fields and core reporting coverage visible, fixed extra reports incorrectly affecting core status, and added platform-specific history controls. Updated metric choices after snapshot refresh.
- Added full media-kit coverage regression: aggregate field mapping, API/card values, every sample record/raw metric, missing connection states, demographic group coverage, responsive widths and console. Existing click-only browser expectations updated to lazy automatic behavior. Tests/deployment results follow after execution.
- The first test run found a duplicate test import; removed it. The static-link audit initially rejected legitimate Worker JSON routes, so its exact ten-route allowlist is now backed by real Worker GET/HEAD tests (no broad API exemption). Browser setup initially bound localhost instead of explicit IPv4 loopback; restarted only the task's preview at 127.0.0.1.
- Local checkpoint passed: build, 27-page release audit, Worker suite plus 43 feature tests, 16 delivery tests, content-chart browser/accessibility/mobile tests and 14 existing media-kit behavior checks. The new local-to-live coverage gate passed all ten platforms, all 32 defined core fields, all 108 currently collected content records and their supplied raw metrics, Instagram demographics, three viewport widths and zero browser exceptions. Missing authorizations remain explicit. Additional report/history browser assertions and production verification follow.
- Final predeploy gate passed after adding report/history assertions: 16 media-kit behavior checks, refreshed build, 43 feature tests plus Worker assertions and the 27-page audit. Published main `d1cad83`; GitHub validation run 34208233422 passed.
- Production coverage passed all ten platforms: 32 defined core fields (including explicit nulls), 108 collected records and every supplied raw content field, three Instagram demographic dimensions, 375/768/1440px reflow and no page exceptions. Real embedded history and two-observation TikTok gains also passed. No unsupported account metrics were created.
- Canonical checks passed 27 routes across three user agents, 12 redirects and five discovery endpoints; GET/HEAD/revalidation passed 409 checks with zero failures. Mobile Lighthouse: 99 performance / 100 accessibility / 100 best practices / 100 SEO, LCP 1.686 seconds, TBT 0 ms, CLS 0, no warnings. Separate unthrottled DevTools trace: LCP 302 ms, CLS 0; render-blocking CSS estimated savings 0 ms, so no unrelated CSS changes. Its network log confirmed no initial content-sample or third-party widget requests. Only the task's isolated trace tab was closed.


## Connect social and mutual-growth router — 2026-09-08

- Kept `/connect/` as the existing canonical social-identity page and added no new public routing, sitemap target, robots rule, canonical or client-only widget.
- Added an authored Start Here router for Watch, Follow, Build and Join intents, plus explicit outward discovery to Mello Zone Featured Creators and Partnered Communities so the creator property can support mutual rather than one-way growth.
- Preserved every existing verified social/profile destination and mirrored the high-level router in `public/connect.md` for non-visual discovery clients.
- The first implementation attempted build-time visible-copy injection. The repository's authored-text regression guard rejected it as intended; the copy was moved into `src/page-source/connect.html` rather than weakening the guard.
- Final validation run 34289670104 passed: 16/16 delivery tests, 7/7 feed tests, 49/49 Worker/feature tests, 28-canonical-page release audit, robots source-byte match, feed packaging checks and Wrangler deployment dry run.
- This release changes discovery flow for humans without claiming that social traffic guarantees indexing or ranking. Search architecture remains stable.


## 2026-09-30 — Engineering audit: verification pipeline, print, stylesheet sources, shared chrome

- `wrangler dev` was returning `308 Permanent Redirect` with a `Location` identical to the request URL for every worker-first path, including `/api/*`. Cause: the Worker is bound to `akasammythepuppy.me` as a custom domain, so the local dev router never matched and never invoked the Worker. Confirmed by removing `routes` from `wrangler.jsonc` (200 with CSP and `X-Robots-Tag` applied) and by patching `worker.js` to log inside `fetch` (no log ever emitted). Not caused by `run_worker_first`, `html_handling`, or the wrangler version: reproduced identically on 4.127.1 and 4.145.0, and with `html_handling` set to `auto-trailing-slash`, `drop-trailing-slash` and `none`. Fixed with `--route "localhost/*" --route "127.0.0.1/*"` on `preview`; production configuration unchanged. `tools/test-preview-config.mjs` locks the override and the presence of `dev:worker`, which README documented but `package.json` lacked.
- With the preview working, `test:browser` failed on a live `https://schema.org/version/latest/schemaorg-current-https.jsonld` fetch. Replaced with the pinned snapshot `tools/schema-vocabulary.json` (release 30.0, 3,219 terms) plus `tools/update-schema-vocabulary.mjs` for deliberate refreshes. Removes a third-party dependency from the test path.
- `test:lighthouse` exited 0 when the sitemap fetch returned no routes, reporting success over zero measured pages. It now throws. Also honours `LIGHTHOUSE_CHROME_FLAGS` so a container running as root can pass `--no-sandbox` without editing the tool.
- `site-v18.min.css` (127,727 bytes), `site-home-v19.min.css`, `site-portfolio-v24.min.css` and `site-feed-v23.min.css` had no unminified source in the repository. Added `src/styles/*.css` as the source and extended `tools/minify-assets.mjs` to generate the CSS bundles. Verified the change delivers nothing new: all 39 built HTML documents and all 30 per-page purged stylesheets byte-identical, `site-v18.min.css` byte-identical. The three partially minified bundles shrank 689 bytes in total (stray comments and trailing semicolons), which is why they were not byte-identical. `tools/test-generated-assets.mjs` now fails if a bundle stops matching its source.
- First dead-CSS removal was too aggressive. Reachability was computed from built HTML only, so nine rules of degraded-state styling (`.social-feed-fallback`, `.feed-source-links`, `.content-article-figure`) looked unreachable; they are authored fallbacks that a build replaces when the feed cache has data, and would have rendered unstyled the first time a source was unavailable. Caught by cross-checking every removed selector against `src/` and `tools/` before proceeding. `tools/report-dead-css.mjs` now reads authored sources as well as built output, and the three template-expression cases are documented exceptions. Net removal: 343 rules from `site-v18.css` (155,668 → 115,400 bytes), 3 from `content-v1.css`, 0 from `site-home-v19.css`. All 24 per-page purged stylesheets and all 39 HTML documents byte-identical afterwards.
- Header and footer existed in twelve copies (ten page sources, `ArticlePage.astro`, `ProjectDocument.astro`) and had drifted: `ArticlePage.astro`'s footer omitted `/media-kit/`, affecting thirteen blog and changelog pages, and only `/press/` set `aria-current` on its own footer link. Consolidated into `src/lib/site-chrome.ts` with placeholder comments in the page sources. Every DOM difference across the 39 built documents was enumerated and is one of those two corrections; nothing else changed. `viewbox` on the nav-toggle SVG normalised to `viewBox` in nine files. `audit.py` now excludes the shared chrome from its authored-text comparison, which otherwise failed on all ten mapped routes, and `tools/test-site-chrome.mjs` checks every canonical route's navigation against one declared spec.
- Five `@mediaprint` at-rules in `site-v18.css` meant no print rule on the site had ever applied. After correcting them, measurement showed body text computing to `rgb(255, 247, 231)` on `/about/`, `/work/`, `/press/`, `/connect/` and `/blog/` — near-white on white paper — and `h1` computing to `rgba(0, 0, 0, 0)` from `background-clip: text`, printing as nothing. First fix attempt used a universal `body *` rule, which lost to roughly forty screen colours set with `!important` at class specificity; corrected with `[class]` and `[class][class]` specificity tiers. A second attempt appended overrides to `connect-v20.css`, `media-kit.css` and `site-portfolio-v24.css`; reverted in favour of the tiers, which cover every stylesheet combination. Verified on ten routes: header hidden, zero transparent or too-light text samples.
- Accessibility coverage gap: `test-browser.mjs` ran axe once per route at 1440×900 in the initial state only. Added `tools/test-responsive-a11y.mjs` (`npm run test:a11y`) covering 390×844 and 768×1024, the open mobile navigation, Enter/Escape with `aria-expanded` tracking, entry visibility when open, horizontal overflow, and printed-text brightness. Note that axe cannot be injected with `page.addScriptTag` here — the site's CSP has no `unsafe-inline` — so it is evaluated through the debugger instead. Result: 72 checks, 0 failures, 0 axe violations in any state.
- Sitemap `lastmod` for the eight authored routes was hand-maintained and every value read `2026-09-05`, so edited pages reported themselves unchanged. Now derived from a hash of each route's page source, stylesheets, shared chrome and metadata layer, recorded in `tools/route-lastmod.json`. Cached social and community feeds are deliberately excluded so a feed refresh does not churn the sitemap. Verified idempotent across repeat runs.
- Two changelog meta descriptions were truncating in results (166 and 175 characters); trimmed to 152 with the same meaning. `/blog/` remains flagged and unchanged: it has no published posts, so it is an indexed 14-word page linked from all 31 others. Whether to publish a first post or to `noindex` it while empty is a content-policy decision, and AGENTS.md rule 7 requires index/follow on canonical routes.
- Copy: measured the built text for generic-AI vocabulary before editing anything. Zero occurrences of delve, tapestry, testament, leverage, seamless, holistic, robust, empower, foster, elevate, unlock or dive into; zero for "clear paths", "visible support", "public evidence", "community-first" and "safer space"; one for "belonging". Ten passages on `/`, `/community/` and `/live/` did explain the site's own information architecture and search strategy to the reader, including "competing for the same search intent" and pointing visitors "and crawlers" at a canonical URL. Those were rewritten to state the fact instead of the arrangement. No metric, credential, date, name, link or outcome was altered, and the changelog and project pages keep their existing register.
- `assets/js/site-analytics.js` was being deployed alongside its bundle, unlike `site-v18.js` and `site-motion.js`; added to `.assetsignore`.
- Reported, not changed: post-build HTML adds a `title` attribute to every anchor and every captioned image. 1,316 of 1,360 anchor titles duplicate the visible link text exactly, costing about 42 KB across the build (4.8% of delivered HTML) and producing a tooltip and a possible duplicate screen-reader announcement for every link. `audit.py` requires those titles, so this is an intentional decision and is left for review rather than reversed.
- Not run in this environment: `test:interactions` requires the public Google Calendar embed to load, and `check:live` requires the production origin; neither is reachable from the audit sandbox. Both should be run before deployment.
- Removed the post-build `title` injection after review. Measured first: 1,365 anchor titles and 127 image titles, 42,347 bytes of attributes across 39 documents, with 1,316 of the anchor titles exactly equal to their own visible link text. Replaced with an accessible-name guarantee — `tools/test-link-names.mjs` checks every link in every built page for a name from its text, an `aria-label`, or a contained image's alt text, and fails when a title merely repeats that name or an image's own alt. `audit.py` no longer requires a title on links or images.
- That change immediately surfaced what the titles had been masking: axe counts `title` as a link name, so six pages had links with no other name and still reported zero violations. Four were the media-kit social cards' inner duplicate links, correctly marked `aria-hidden="true" tabindex="-1"` — the test now skips links removed from the accessibility tree. The project-gallery links did have `aria-label`; the first version of the test could not see it because its attribute matcher was written with a doubled escape (`\\\\b` instead of `\\b`), matching a literal backslash. Both fixed before proceeding.
- Also removed two image `title` attributes in `static-social-feed.ts` and `static-community-feed.ts` that interpolated the same value as their `alt`, and two in authored page markup. The feed card anchors keep their authored `title`, which is the post headline rather than a copy of the card's full accessible name.
- Result: delivered title attributes down from 42,347 to 2,131 bytes. Verified build, 32-page release audit, 49 Worker tests, 271 delivery tests, 7 feed tests, browser suite across 32 routes with zero failures, 74 responsive/print checks with zero failures, and Lighthouse accessibility still 100 on `/`, `/work/`, `/community/` and `/media-kit/` — which is the evidence that no accessible name was lost with the tooltips.
- Merged the per-page purged stylesheets into one request. `optimize-delivery.mjs` previously emitted one purged file per original `<link>`, so 27 pages requested two render-blocking stylesheets and `/work/` requested three; Lighthouse attributed about 150 ms of the `/work/` render-blocking estimate to the extra two. Pruned output is now concatenated in link order, with the first link keeping its position in the head so its cascade position relative to any following inline `<style>` is unchanged. A `media`-scoped stylesheet is excluded from the merge, since merging would change what it applies to; no page currently has one. Verified by reassembling each page's delivered CSS from its links before and after: byte-identical on all 40 built documents. `/work/` render-blocking estimate 150 ms to 0 ms and LCP 2.37 s to 2.28 s; `/`, `/community/`, `/press/` and `/media-kit/` moved to 100 performance. Build, 32-page audit, 271 delivery tests, 49 Worker tests, 7 feed tests, browser suite across 32 routes and 74 responsive/print checks all passed with zero failures.
- The new checks were not wired into CI, and three of them would have failed there. `deploy-cloudflare.yml` runs `test:delivery` before `npm run build`; `test-dead-css.mjs`, `test-site-chrome.mjs` and `test-link-names.mjs` all read `dist/`, which does not exist at that point on a fresh checkout. Verified by deleting `dist/` locally and running the suite in CI's order. Split into `test:delivery` (32 assertions, source only) and `test:built` (239 assertions, built output); the workflow now runs the first before the build and the second after it.
- The workflow also ran no browser-level checks at all, so `test:browser` and `test:a11y` would have gated nothing. Added steps that start `npm run preview`, assert `/`, `/about/`, `/work/` and `/press/` answer 200 rather than redirecting to themselves — the exact failure that made the preview useless before this audit — then run both suites with `CHROME_PATH=/usr/bin/google-chrome`, and stop the preview with `if: always()`. `.astro/regression/` and the delivery report are kept as build artifacts.
- Audited the seven non-deployment workflows for the same defect class. `indexnow.yml`, `search-console-watch.yml` and `site-health-report.yml` run without `npm ci`; checked every tool they invoke and all of them import only node builtins and relative modules, so those three are correct as written. No workflow was broken.
- `site-health-report.yml` could not fail, which made the weekly production Lighthouse run a report rather than a check. `summarize-lighthouse.mjs` read a missing category as `Number(undefined||0)`, so a page Lighthouse could not load tabled as four zeros — indistinguishable from a real collapse, and hiding the actual cause — and no score threshold was enforced at all. It now records an unmeasured category as `null` and prints "not measured", surfaces `runtimeError`, fails below 90 per category (matching `test-lighthouse.mjs` so the weekly and pre-deploy bars cannot diverge), puts the verdict at the top of the report, and honours `LIGHTHOUSE_MIN_SCORE`.
- Verified both failure paths against fixtures before committing: a report with `performance: 0.42` exits 1 naming the page and the score; a report with an `ERRORED_DOCUMENT_REQUEST` runtime error and no categories exits 1 saying each category was not measured rather than scoring it 0. `tools/test-lighthouse-summary.mjs` holds all five behaviours, including that an empty raw directory is an error rather than an empty success. The script's output directory is now settable with `LIGHTHOUSE_REPORT_DIR` so the test does not write over the real report.
- The workflow fetched `lighthouse@12.8.2` through `npx --yes` while `package-lock.json` pins 13.4.1, so weekly production scores came from a different major version than the pre-deploy scores and were not comparable. It now runs `npm ci` and `npx --no-install lighthouse`. `astro/.reports/` added to `.gitignore`.
- Reported, not changed: `indexnow.yml` sets `INDEXNOW_PAUSE_UNTIL: 2026-09-15T00:00:00Z`. That quiet period expired on 15 September, so automatic IndexNow submission has been active again since then. Whether to extend it is an indexing-policy decision.
- Action version drift across workflows (`actions/checkout@v5` and `upload-artifact@v4` in the scheduled jobs, `@v6` in the deployment job) is left alone; bumping a major version changes behaviour that cannot be verified from here.


## 2026-10-01/02 — Regression ledger, indexing-surface guard, and the CSS defects

- Formalised the ledger the log had only described in prose. `tools/regression-ledger.json` carries one row per behaviour that must not break again: what must hold, what went wrong, the check that holds it, and the suite that runs it. `tools/regression-ledger.mjs --write` renders `REGRESSION-LEDGER.md` from it, and `tools/test-regression-ledger.mjs` makes each row falsifiable — the named file must exist, must appear in the npm script the row claims, every suite named must be a real script, every guard in `tools/` must have a row, every check wired into `test:delivery` or `test:built` must have a row, the rendered markdown must match the data, and a check that reads `dist/` must not sit in `test:delivery`, which runs before the build. Verified all four failure paths by hand: a row naming a nonexistent file, a row claiming a suite that does not run its check, a stale `REGRESSION-LEDGER.md`, and a `dist/`-reading check moved into `test:delivery` — each fails with a specific message. 20 invariants recorded.
- Fixed a check of my own that could not fail. The horizontal-overflow assertion in `test-responsive-a11y.mjs` compared `documentElement.scrollWidth` with `clientWidth`, and the site sets `body { overflow-x: hidden }`, which clamps `scrollWidth` — content could be clipped off the right edge while the check reported a clean page. Rewritten to measure element edges, excluding decorative off-canvas elements (`pointer-events: none`, `aria-hidden`, negative `z-index`) and content inside a *scrolling* ancestor. A clipping ancestor deliberately does **not** excuse overflow: there the content is lost, which is the failure worth catching. Proved both directions: an overflowing paragraph injected into `<main>` is reported now and was invisible to the old check (`scrollWidth` 390 of 390), while the same paragraph in `<body>` was caught by both.
- Two legitimate overflows found during that work and confirmed intentional rather than fixed: `.instance-portal` on the home page reaches 448px at a 320px viewport and `.about-date-splash-number` reaches 1496px at 1440px. Both are absolutely positioned decoration with `pointer-events: none` behind the content, one inside a container with `overflow: hidden`. Reported, not changed.
- `color: var(--muted-2)` in `site-v18.css` referenced a custom property defined nowhere, so the declaration was invalid at computed-value time and silently dropped. Removed the declaration only: the surrounding `.inner-page .brand-copy small` block also sets `font-size`, `letter-spacing` and `text-transform`, which are live, and a later block at line 4959 already supplies the colour. Measured the rendered colour before touching it (`rgb(239, 186, 101)` on every inner page) to confirm there was no visual effect.
- Caught and reverted a wrong removal mid-change. An AST-based token scan reported `--blue` as defined-but-unused and it was removed; a computed-style snapshot across 12 routes then showed differences. Cause: css-tree keeps custom-property values as `Raw` tokens, so `--zone: var(--blue)` never exposes `var()` as a function node and the scan cannot see it. `tools/css-tokens.mjs` now scans raw text for `var(--name)`, strips comments first (a comment mentioning `var(--x)` is not a reference), and uses `matchAll` for definitions because several of these stylesheets are authored on single long lines, where a single match records only the first definition. That last bug had reported `--connect-gold` and `--connect-muted` as undefined when both are defined.
- With the corrected scan: 0 undefined references and 11 genuinely unreferenced tokens, removed (`--surface`, `--surface-soft`, `--dim`, `--green`, `--line-strong`, `--radius`, `--creator-brown`, `--creator-panel`, `--creator-soft-line`, `--instance-ink`, `--mint`). `tools/test-css-tokens.mjs` holds both at zero. `test-generated-assets.mjs` and `test-route-lastmod.mjs` correctly failed in between, because the bundles and the lastmod manifest were stale until the next build regenerated them.
- Computed-style verification note: `/work/` is not deterministic between runs. Two snapshots of the *same* build differ in 12 of 3,742 computed-style rows, all on that route, with or without a settle step for lazy media. The before/after difference for these edits was 9 rows on the same route — smaller than the noise floor — so there is no detectable style regression. Recorded because the technique is only trustworthy with that baseline measured.
- Added an indexing-surface guard after a question about whether any of this work could affect Google, Bing or Yandex. `tools/indexing-surface.mjs` captures everything a crawler keys on — `robots.txt` by hash, the sitemap inventory with changefreq/priority/image counts, and per route the canonical, `robots`/`googlebot`/`bingbot` directives, hreflang, author and describedby links, Open Graph and Twitter identity, H1 count and the full set of JSON-LD `@type` values — plus the Worker's `INDEXABLE_ROBOTS`, `NON_INDEXABLE_ROBOTS` and cache-control strings, the `_redirects` hash, and the discovery files (`llms.txt`, `security.txt`, `video-sitemap.xml`, the seven `.md` mirrors). `tools/indexing-surface.json` is the committed expectation and `tools/test-indexing-surface.mjs` compares each build against it. `<lastmod>` is deliberately outside the compared surface because it is meant to move, and `sitemap.xml`'s own hash with it; the sitemap is compared entry by entry instead.
- Measured the whole audit against the pristine baseline with that tool: **4 differences in the entire crawler-facing surface.** Two are the one new changelog page (its route and its sitemap entry). Two are the changelog meta descriptions deliberately shortened from 166 and 175 characters, which were truncating in results. Nothing else moved — not one canonical, robots directive, hreflang, Open Graph value, schema type, H1 count, redirect rule, discovery file or `robots.txt` byte.
- The indexing test initially failed on the legacy `.html` redirect stubs, which correctly carry `noindex, follow` and a canonical pointing at their replacement. The test was wrong, not the site: it now scopes the index/self-canonical rule to directory routes and separately asserts that each stub stays `noindex` and points at its replacement, since a stub that lost its `noindex` would compete with the real URL.
- Dropped `Inter` from the font stack after measuring the gap. No `@font-face`, no font link and no `.woff2` existed anywhere in the repository, so `Inter` applied only to visitors who happened to have it installed and everyone else silently got the next family. Measured in a browser by serving a real Inter build against the live fallback: Inter sets about 6.8% narrower, running the home page 239px shorter, About 896px shorter and Press 358px shorter — a layout difference, not a cosmetic one. Self-hosting was considered and rejected: the full variable woff2 is 344 KB, a subset would still add a request and a swap risk to a site whose delivered CSS is already purged per page and whose CLS is 0.000 on every route. Declaring only what is actually delivered makes the design identical for every visitor at no network cost. `tools/test-font-stack.mjs` now fails if a family is named without being loaded, and if any stylesheet would fetch a font from a third-party host.
- Verified the font change is invisible to crawlers by restoring the committed `tools/indexing-surface.json` and re-running `test-indexing-surface.mjs` against the new build rather than regenerating the snapshot: 6 of 6 passing with no diff, so nothing in the crawler-facing surface moved.
- Added a preflight to `test-lighthouse.mjs`. A run against a dead or dying origin does not error — it returns real-looking but degraded scores. One run here reported best-practices 96 and SEO 92 on the home page purely because the preview had exited part-way through; a clean re-run gave 100 and 100. The tool now fetches the base URL first and refuses to measure with a clear message naming the origin. Verified against a closed port.
- Noted for anyone reading the numbers: the home page's performance score varies run to run in this environment (93, 99, 99, 100 across four runs of identical bytes) because it is the heaviest route. Accessibility, best practices, SEO and CLS were stable at 100/100/100/0.000 throughout, so those are the figures worth holding to a threshold.


## 2026-10-02 — Social poller: a stalled pipeline nothing could see

- The hourly content refresh had not committed since 18 September. `social-feed.json` was last written at 09:44 UTC that day and `media-kit.json` at 14:31, against a `17 * * * *` schedule — roughly 330 runs that never reached the commit step. `poll-media-kit.mjs` writes a fresh `generatedAt` on every run whether or not a number moved and the commit step stages that file, so a completed run could not have left it untouched; that is what dates the stall rather than inference from the feed. The upstream cause is not visible from here (the connected folder is a zip extract with no `.git` and no Actions history): candidates are the first step failing on token state, `poll-media-kit.mjs` throwing, or the bot's three-attempt `git push origin HEAD:main` being rejected — branch protection on `main` would produce exactly this signature. Sammy can distinguish them from the run log; every one of them is now reported rather than silent.
- Root cause of the invisibility, which is the part worth fixing: every poller writes only when content changed, so the newest timestamp in the repository was the date of the last new post and a dead pipeline was indistinguishable from a quiet fortnight. The workflow's own `check-feed-delivery.mjs health` step runs inside the workflow, so a job failing earlier never reaches it. No delivery check or release audit assertion looks at age. And the site printed "Feed refreshed September 18", built from that same last-change date.
- Both pollers now record `polledAt` as the UTC day, included in the change comparison so the first run of each day writes it and `generatedAt` is preserved when only the day moved. Day granularity is deliberate: one line a week in Git rather than 168, while still making a stall visible within a day. The live-status poller is deliberately excluded — it records a broadcast state, writes only on a real state change, and a daily bump would commit a no-op and re-notify Google every day; that exemption is written into `tools/feed-freshness.json` rather than left implicit.
- `tools/check-feed-freshness.mjs` (`npm run check:freshness`) reads only committed public data, no network and no credentials, against budgets in `tools/feed-freshness.json`. Wired into the hourly social workflow and the six-hourly community workflow with `if: always()`, so it names the stalled pipeline even when an earlier step failed, and into `site-health-report.yml`, which is the only one of the three that can catch a workflow that is disabled or not running at all. In the weekly report it is `continue-on-error` with a separate gate step, so a stalled poller and a Lighthouse regression are both reported in one run instead of the first hiding the second.
- Per-platform coverage, checked for the first time, found three collectors that had stopped. TikTok: `video.list` returns videos but no follower, following, post or like count has ever been collected, so the grant lacks the statistics scope. Twitch: concurrent viewers refresh, follower totals stopped on 8 September, ten days before the last successful run. Kick: viewers refresh, followers have never arrived. Invisible on the page because a panel with an uncollected metric shows the previous number with an older date, and invisible to `check-media-kit-coverage.mjs`, which asserts that the API and the display agree — `formatNumber(null)` renders "Unavailable" on both sides and passes.
- Those three are recorded as waivers rather than silenced or left to fail: each names the date it started, what was observed and the credential change that would clear it, prints on every run, and does not fail the job. The mechanism matters as much as the entries — a check that is red for the same three reasons every hour stops being read. `test-feed-freshness.mjs` asserts a waiver only covers a metric the check actually requires, carries a date, and says both what was observed and what would clear it.
- Four paths through the poller could empty a platform. (1) An authorized call returning zero items replaced the cached entries with an empty list and reported `ok: true`; now reported degraded with the cache kept, while an account with genuinely nothing in it still publishes an empty list. (2) `fetchYouTube` required `/shorts/` in each link, so full-length uploads were discarded before reaching the feed and a run of ordinary videos emptied the panel while the source reported a successful fetch of zero items. (3) The Instagram refresh branch required `INSTAGRAM_AUTH_MODE === 'instagram'`, a variable the workflow leaves unset, so under the default `auto` the branch was unreachable and a long-lived token would expire at 60 days with no way to extend it; it now refreshes for every mode except Facebook login, also triggering when the recorded expiry is within 20 days, and a refusal to extend warns instead of losing the platform. (4) TikTok's `refreshExpiresIn` was recorded and never read; it is now checked every run and reported 14 days ahead.
- First attempt at (2) also added a Shorts-first preference to the selection, so the Work page's "Recent Shorts" section would keep showing Shorts. Removed it: `selectFeedItems` re-sorts by date at the end, so the preference changed which items were stored but not which four the panel renders — it would have been dead complexity defending a claim the renderer did not honour. Keeping the Shorts preference honest would have meant duplicating the rule in the renderer and in `check-feed-delivery.mjs`'s `visibleItems`, the same drift problem the shared chrome fix removed. Instead the panel shows the newest YouTube content whatever its format and the heading, jump-nav entry and outbound link say "videos".
- Added a 3-attempt retry for 408/425/429/500/502/503/504 honouring a numeric `Retry-After` up to 10s, with 401/403/400 deliberately not retried. A single transient 503 previously dropped a platform to its cache for a whole hour and reported it as a source failure.
- The two Social Poller publisher steps stay `continue-on-error` — an unreachable Worker must not stop the site refreshing its own data — but nothing checked their outcome afterwards, so ingestion could have been broken for weeks behind a green run. Their outcomes are now enforced in a step after the commit, and `poll-platform-content.mjs` prints a closing summary naming which platforms published, which await a connection and which are failing, so the reason is the last line of the log rather than something to reconstruct from ten interleaved lines.
- Refactored the per-source decision and the item selection out of `main()` as `resolveSource` and `selectFeedItems` so each branch is testable without credentials; `tools/test-social-poll-sources.mjs` holds ten of them, including an empty authorized response, a thrown fetch, an unconfigured source, an account that really is empty, the per-source four-slot reservation, and full uploads reaching the feed.
- `test-feed-freshness.mjs` deliberately asserts the mechanism, not today's data: the budgets parse, every feed has a budget or a written exemption, the media-kit exemptions match what `durableSnapshot()` actually strips (parsed out of the source, so the two cannot drift), both pollers record a bounded `polledAt`, and the check is wired into both workflows. Ten synthetic fixtures prove it can fail — stalled poll, absent `polledAt`, cached source, unconfigured source, missing platform, stale community feed, old media kit, non-current core metric, never-collected metric, malformed file — and three clock positions prove a poll from earlier today is never reported stale. The first version of the fixture helper shared one object between cases, so one case's breakage leaked into the next and two tests failed for the wrong reason; fixed with `structuredClone`.
- Hardened the check against a malformed feed after that test: a file parsing as JSON but not shaped like a feed threw `TypeError: filter is not a function` rather than reporting a problem. Non-zero exit either way, but the message was useless.
- `check-feed-delivery.mjs health` now names what is degraded — the failing sources and the receipt's concerns — instead of "see the poll log", a log that had already scrolled past. Credential concerns go in the private run receipt and never into the public changelog line built from `detail`.
- Current state of the three remaining findings, all of which clear on the first successful run: `social` and `community` report no `polledAt` because the committed snapshots predate this change, and the media kit is 14 days old because the pipeline is still stalled. The check is reporting the truth, not a false positive.
- Reported, not changed: the published feed covers four platforms while content collectors exist for ten. Twitch, Kick, X, Reddit, GitHub and Facebook reach the media kit and the Social Poller Worker but not the rendered feed. Adding them means new authored sections on `/work/`, which is a content decision. The home page's three-card rotation also omits YouTube, which is in the feed — same category.
- Verified: 142 delivery tests, 251 built-output tests, 49 Worker and feature tests, 7 feed-delivery tests, `check:feeds`, the 33-page release audit, browser suite across 33 routes with 0 failures, 76 responsive/keyboard/print checks with 0 failures. `/work/`'s sitemap `lastmod` moved for the YouTube copy edit, which is the lastmod guard working. The indexing-surface comparison passed unchanged through `test:built` before the new changelog entry was added.
- Scoped the freshness step per workflow after noticing the first version made the hourly social job red for a community-feed stall it does not control: the social workflow now checks `social mediaKit`, the community workflow `community`, and the weekly report everything. The script rejects an unknown pipeline name rather than checking nothing and passing, which would have been the worst available failure mode for a check of this kind; a test asserts both the rejection and the exact arguments each workflow passes.


## 2026-10-02 — Platform connections on an admin endpoint

- Working out what the three credential waivers actually needed showed the real problem: a Twitch *user* token lasts about four hours, and `helix/channels/followers` returns a total only for a user token carrying `moderator:read:followers`. The collector's `client_credentials` fallback can read `helix/streams` (viewers are public) but not followers, which is exactly the observed shape — viewers refreshing while follower totals stopped on 8 September. No secret pasted by hand survives a four-hour expiry, so for Twitch an OAuth page is not a convenience, it is the only maintainable way to hold the credential.
- `/admin/*` on the site Worker, in `worker/src/admin-connections.js`. Sign-in is a GitHub OAuth app limited to `foulfoxhacks` and requesting **no scopes**, because the unauthenticated user endpoint already returns the login the identity check needs; asking for more would be asking for access to Sammy's repositories. Session is a signed cookie compared through HMAC rather than `===`, since a character-by-character compare on a secret leaks its prefix through response timing.
- The long-lived credential never leaves the Worker. `GET /admin/api/grant/<platform>` with a bearer returns the access token, its expiry, the granted scopes and the verified account, refreshing first only when the token is inside a 15-minute margin so an hourly poll does not rotate an hourly credential. A reply containing a refresh token is refused by the poller and asserted against from both ends.
- A grant is stored only after its granted scopes cover what was requested and its account identity matches the expected handle — the same discipline `tiktok-grant.mjs` already applied to the reconnect bundle, generalised. A consent screen completed on the wrong account reports the account name on the page and changes nothing. Grants are sealed with AES-GCM before they reach KV, so a namespace listing is not a credential; a grant sealed under a rotated key is reported as unreadable rather than treated as connected.
- The store is optional on purpose. A pipeline fixed this same day for stalling silently must not gain a new single point of failure, so `tools/platform-grants.mjs` falls back to the existing Actions secret on 401, 404, 409, 503, an unreachable Worker or a reply with no token, and names the platform and the reason each time. Only a broken contract — a refresh token in the reply, or a platform name that is not `[a-z]+` — throws. The destination is pinned to `https://akasammythepuppy.me` the same way `publish-social-poller.mjs` pins its own.
- Endpoints are data, in one `PLATFORMS` table, with a `proven` flag per entry. TikTok and Twitch are proven: the poller already calls those token endpoints hourly. Instagram and Kick are not — Meta's documentation requires a login and `docs.kick.com` is disallowed by robots, so neither could be read from this environment. Rather than present a guess as settled, those entries carry a `confirm` note saying what to check and where, a test fails an unproven entry that does not carry one, and a wrong value surfaces the platform's own error text on the page instead of failing silently.
- 21 assertions on the admin surface, all of them failure paths: no session, another GitHub account (403, no session issued), a rewritten session payload, a rewritten signature, a missing signature, an unsigned payload, an expired session, a mismatched OAuth state, a missing state cookie, an invented state, a replayed state, a GET where a POST is required for connect and for disconnect, absent client credentials, a missing scope, a wrong account, a refusing token endpoint, a cancelled consent screen, a rotated encryption key, an absent KV binding, and the machine route with no bearer, a wrong bearer, a near-miss bearer and a browser cookie.
- Two bugs caught while writing those: a redirect set two cookies by joining them with a comma into one `Set-Cookie` header, which is not how that header works — they are now appended individually; and the admin error messages were a mix of `+`-encoded and percent-encoded, so one of them decoded differently from the rest. Both found by the tests rather than in production.
- The admin pages carry `default-src 'none'; script-src 'none'; base-uri 'none'; frame-ancestors 'none'` and a `form-action` built from the authorize origins in the platform table, because a browser applies `form-action` to the redirect that follows a form submission and every Connect button is a form that redirects to a consent screen. `no-store`, `noindex, nofollow` and `X-Frame-Options: DENY` on every response.
- The KV binding is left commented in `wrangler.jsonc`: a placeholder namespace id fails `wrangler deploy`, and the surface degrades to a 503 listing what is missing until the real id is in place. Verified against a real `wrangler dev` runtime, not only the node harness: 503 with the missing bindings named, correct headers and policy, the machine route 503, and the rest of the site unaffected.
- `/admin/*` is Worker-served rather than built, so it adds no sitemap entry, no page to the release audit and nothing to the crawler-facing surface. Verified: 154 delivery, 77 Worker, 257 built, 7 feed-delivery, `check:feeds`, the 34-page audit, 34 browser routes and 78 responsive/print checks, all with zero failures; the indexing snapshot gained 40 insertions and no deletions, which is this changelog entry and its sitemap record.
- Open on Sammy's side: create the KV namespace and uncomment the binding, register the GitHub OAuth app, set the five admin secrets plus each platform's client credentials, and add the redirect URI `https://akasammythepuppy.me/admin/oauth/<platform>/callback` in each developer console. Whether any Kick endpoint exposes a follower total at all is still unanswered; if it does not, the honest fix is to drop that metric from the panel rather than publish an empty one.


## 2026-10-03 — Declarations that could not apply

- Closed the last open item from the September audit list: duplicate selector blocks in `site-v18.css`. Measured first with `tools/css-duplicates.mjs`: 67 declarations across 30 selectors are overridden by a later identical selector in the same at-rule context, so they can never apply. Every other stylesheet in the repository is clean. Worst cases: `.status-pill` (line 379) states seven properties that line 1032 replaces; `.inner-page` (line 423) states a background and four brand custom properties that line 4900 replaces; `.site-footer-inner` (line 538) states seven that line 4376 replaces.
- The rule applied is deliberately narrow: identical selector text in the same context means identical specificity, so source order decides and the earlier declaration of a property declared in both is dead. Nothing is reordered and no blocks are merged, so every surviving declaration keeps its exact cascade position. An earlier `!important` against a later normal declaration is left alone, and both directions are asserted.
- First attempt at the rewrite regenerated each affected block from its surviving declarations, which collapsed thirty multi-line blocks onto single lines: a 337-line diff for 67 deletions, unreviewable. Rewritten to delete only each dead declaration's own span, taking the whole line when the declaration was alone on it. Result: 8 insertions, 156 deletions, all of them the removals plus blank-line collapses.
- Verification is deterministic, not visual. `cascadeDifferences` flattens every (at-rule context, selector, property) to the winning declaration, honouring importance, and compares: 2,725 winning declarations before, 2,725 after, zero differences. That is the actual claim — only losers were removed — and it does not depend on a browser.
- Removing them exposed a second layer: `--bg`, `--electric-blue`, `--electric-purple` and `--sammy-orange` were referenced only by the superseded declarations, so once those went the four tokens had no reader. `test-css-tokens.mjs` failed immediately and correctly, which is the guard from 1 October doing its job on dead code that only became reachable after the first layer was cleared. Five definitions removed (two `--bg` sites); `--sammy-gold` has 32 live references and stays. Those five are the only entries in the cascade diff, and nothing reads them.
- Measurement lesson worth keeping. The computed-style snapshot across 14 routes at 2 widths (434,220 rows) first appeared to show 40 differences, then 19, then 30 — and chasing them wasted real time. Two causes. First, `/work/` is far noisier than the 12-of-3,742 figure recorded on 1 October: four runs of byte-identical output differ from each other by 11 to 30 rows at 1440 and 390, always in the platform feed headers, whose text wraps differently depending on whether a lazily loaded platform icon has arrived. Second, the comparison was positional, and removing three inherited custom properties means every element on every inner page stops emitting those rows — 24,996 of them — which shifts the arrays and makes everything after the first gap mismatch. That produced an alarming 360,230-row "difference" that was entirely an artifact of the comparison. Compared by key instead: 16 rows changed value, all on `/work/`, inside that route's own noise floor; 24,996 absent for the deliberate token removal; none appeared.
- `tools/test-css-duplicates.mjs` holds the invariant in `test:delivery`, with eight fixtures that prove the mechanism rather than assuming it: the loser is deleted and the winner kept, an unrelated rule between the two is untouched, an earlier `!important` survives while an `!important` displaced by a later `!important` does not, an emptied rule is removed entirely, a custom property follows the same rule, a selector list is not the same rule as one of its parts, a media query is a different context, and the three-layer case collapses to the last layer only. Ledger invariant `no-overridden-declarations`, and `npm run report:duplicate-css` prints the report.
- Authored stylesheet 117,936 to 114,398 bytes; bundle 94,928 to 92,194. Delivered CSS is unchanged in character — the per-page purge already excluded these rules from what pages download, which is why none of this was visible to Lighthouse. Unreachable CSS stays at 0 of 202,098 bytes.
- Verified: 165 delivery, 263 built, 77 Worker, 7 feed-delivery, `check:feeds`, the 35-page audit, 35 browser routes and 80 responsive/print checks, all zero failures.

## 2026-11-03 — The developer guides move to foulfoxhacks.dev

- The six software guides and the Furry Con Archives case study left this site for `foulfoxhacks.dev/tools/` and `/case-studies/`. Each old address joined `MOVED_PATHS` with a 301 to its new one and left `INDEXABLE_PATHS` and the sitemap. `/projects/` stays, translated, as the bridge; its cards and ItemList point at the new addresses.
- Reason, from the 25 October Search Console export: developer queries are about specific problems (`tikcord`, `pear desktop discord rich presence not working`, `discord game sdk dll`), and those guides sat in positions 9 to 15 here. They drew 6 clicks in that export, so little was at risk in moving them. Expect a short ranking dip while the new domain gains authority.
- `test-moved-paths.mjs` skips its build check for a target on foulfoxhacks.dev; that site's `test:built` requires every tool to have a page. `test-projects.mjs` now holds the opposite of what it did: the hub links out, and moved guides stay out of the sitemap.
- Removing the guides left 34 rules in `projects-v1.css` that nothing could match. `test-dead-css` caught them; they were removed by line and selector from the report.
- Failed checks on the way. The first build stopped on this release's own changelog entry, whose 200-character summary needs a `description`; the tests that ran after that read a stale `dist/` and reported the old pages as still built, which looked like a redirect failure until the build output was read directly. `test:a11y` then found two real text-fit problems: "foulfoxhacks.dev" could not fit an H1 at 320 px, so the title no longer names it, and a bulk link rewrite had lengthened a code span in the historical SDRNova entry, which also changed what that entry said. That line was restored; a changelog entry records the address as it was.
- Harness note: a 280-second `timeout` around `test:browser` cut it off while it was still printing clean routes, and `test:a11y` then produced nothing. A clean tail is not a finished run. Both were rerun to completion with full logs.
- Verified: 208 delivery, 90 Worker, 1,655 built, the release audit (52 canonical pages), `test:browser` with 0 failures across 52 routes and 19 privacy-signal checks, and `test:a11y` with 0 failures across 268 responsive checks, text fit on 130 routes and both themes on 130 routes.

## The child safety page had to be registered in five places - 2026-11-11

- The build stopped with `No evidence-backed page keywords configured for
  https://akasammythepuppy.me/mellozone/safety/`. `src/lib/page-topics.ts` is the only source of a
  page's keywords, so the new route needed an entry there before it could render.
- `npm run test:worker` then failed: the Worker's `isIndexablePath` policy lists canonical routes by
  hand, so the page was served `noindex, follow` while its HTML said `index, follow`. The route is
  now in `INDEXABLE_PATHS` beside the other legal and trust pages.
- `tools/audit.py` keeps its own route inventory and failed with a sitemap canonical mismatch,
  naming the new URL as extra. It is in the audit's route and source maps now.
- `npm run test:built` failed on purpose: `tools/indexing-surface.json` is the committed crawler
  snapshot, and a new route plus its sitemap entry are intended changes. The snapshot was updated
  with `node tools/indexing-surface.mjs --write`, and the changelog records it.
- The page is linked from Trust and safety so it is not orphaned, and it is in the sitemap, the
  route-lastmod map and the page keyword map.

## Mello Zone Control: integration registry foundation — 2026-11-26

- **New:** `worker/src/integration-registry.js` is a declarative, immutable provider catalogue. Existing TikTok, Twitch, Instagram and Kick providers are represented separately from Facebook Pages and other planned integrations.
- **Capability honesty:** provider capabilities carry explicit states (`supported`, `limited`, `requires_scope`, `unverified`, `planned`). Facebook Pages, Insights and publishing remain planned; no unsupported Meta capability is advertised as working.
- **Security boundary:** registry validation rejects invalid identifiers, unknown auth/category/status values, malformed scopes, duplicate capabilities, arbitrary endpoint fields and executable hook fields. The registry itself performs no network calls and contains no credentials.
- **Tests:** `tools/test-integration-registry.mjs` covers existing provider IDs, planned Facebook capabilities, immutability, safe lookups, endpoint/code injection rejection and schema validation. It is wired into `npm run test:worker`.
- **Files changed:** `worker/src/integration-registry.js`, `tools/test-integration-registry.mjs`, `package.json`, `src/content/changelog/2026-11-26-mello-zone-control-registry.md`, repository-root `expansion.md`, and this regression log.
- **Verification:** tests have been added but have not yet been executed in a local project checkout. CI/build/release checks are pending. No deployment, remote migration, secret change or production data write was performed.

- **Follow-up correction:** registry lifecycle state is named `implemented`, not `connected-provider`, because provider support and a user's live account connection are separate facts. Planned providers have no credential-group binding until their actual credential schema is implemented.
- **CI observation:** GitHub Actions validation runs on the implementation commits completed as failures before any runner steps appeared (empty runner name, zero steps). This is recorded as a runner-start/infrastructure blockage; it is not counted as a code-test result. Local test execution remains pending.

- **Additional hardening:** the provider and capability schemas now use strict property allowlists (rather than a blacklist of known-dangerous names), reject duplicate provider IDs, and accept URL-shaped OAuth scope identifiers without allowing whitespace or arbitrary scope payloads.

- **Release-safety correction:** repository DEPLOY.md says Cloudflare Workers Builds deploys the creator Worker on pushes to main. No manual Wrangler deployment or remote migration was run, but the commits may have triggered automatic production builds/deployment. The Cloudflare deployment outcome is not available through the current GitHub connection and remains unverified; the changelog and expansion.md now state this accurately.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:dc09c4e99c1554d596beac157a9563c3440cf316a1604455cac3e387fc30a730 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:12402bbb80da3b8f9b681e3d7612a245c34612f17aa7d6aa4a0b1515e2b7d886 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:de5d5fb7ffa4a0e3b054c03a4ae3b32a63438635e539002dd2e1b11c6c8605fc -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3aeed93550e2a5a377f118113704036f08174942d004a42cef4e9ce247d579ce -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:68c164ab52503498fa72a9ed9797aead1c362b10cc5320f09671dbacfe208b25 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:48bacd0e42fd7dfad193cb6cf2ca0923da884e5e76476cf92488c81b4cfe0c4f -->

## Internal job failure outbox — 2026-12-03

The site runner and internal event ledger record a job failure in an atomic D1 batch. The event
only stores job name and claimed run time, excluding error text. SQLite and local D1 fixtures
covered idempotence, batch rollback, missing-ledger fallback, migration compatibility, owner
access and pagination. A synthetic mobile preview displayed a sample event without horizontal
overflow. Delivery and retention are unfinished.

<!-- /coderabbit-ai-generated:v1 -->

## Integration inventory and readiness — 2026-12-03

The existing private connections response now reports a boolean OAuth application-credential
readiness and an allowlisted set of scope names recorded on each grant. It omits unrequested
scope strings from both the new list and the existing detail text. Offline backend tests cover
missing credentials, encrypted grants, unknown scopes and token exclusion. The catalogue uses the
existing keys endpoint only for settings managers and renders group titles and readiness, never
key field values. The capability matrix can be filtered by direction and state. Planned and
unverified entries do not become active capabilities.

## Provider catalogue grant status — 2026-12-03

<!-- /coderabbit-ai-generated:v1 -->

The catalogue uses the existing private connections response to report known provider grant
states, unknown when unavailable, and an unverified endpoint warning. The built console test
covers connected, missing and expired states, unavailable data, escaped details and anonymous
access. Existing instance labels continue to describe unconnected reserved names.

<!-- /coderabbit-ai-generated:v1 -->

## Editorial collection views — 2026-12-03

Both collections now have separately bookmarked views and scoped category and review links. An
initial built test run failed two presentation assertions: one expected the removed collection
dropdown and one expected scheduled entries under the Drafts tile. Updated the assertions for
the selected link and the dedicated scheduled count. The existing scheduler time, fallback, edit
links, and query behavior remain tested. All 61 built console tests passed on the next run.
The shared cloud preview showed the expected records and taxonomy links at 390px.

## Private global search — 2026-12-03

<!-- /coderabbit-ai-generated:v1 -->

The SiteClock now refreshes a private D1 FTS5 index built from the creator build report, shared
Git records and the declarative provider catalogue. The console checks the requested record types
against the user's permissions and returns only fixed console links. The refresh keeps the prior
snapshot if a read or batch fails and skips rewriting identical documents.

The SQLite tests cover a populated migration, a prefix search with diacritics, literal query
syntax, refresh idempotency, rollback and removal. The built console tests cover private read
access, method refusal, type filtering and HTML escaping. The local Wrangler migration applied
successfully and a second run was a no-op. The cloud Chromium preview confirmed filtering on mobile.

## Admin validation on a clean install — 2026-12-03

<!-- /coderabbit-ai-generated:v1 -->

The admin validation workflow failed in the library tests because the social feed Worker imported
the creator site's Sentry package, which is absent when only the console dependencies are installed.
The failure was reproduced from an archive of the merge commit with only `admin/npm ci`.

The post key pattern now lives in a dependency-free module shared by the console and feed Worker.
The original Worker export remains available. The admin validation workflow also watches the new
shared module. In the clean checkout, all 26 admin unit tests and 59 built tests passed, as did the
build, production dependency audit and Wrangler dry run. The creator Worker suite passed 360 tests.

## Editorial categories and connection labels — 2026-12-02

<!-- /coderabbit-ai-generated:v1 -->

Categories are optional on existing entries. The record editor retains each category's ID and
collection on rename, and refuses deletion. An older editor submission that omits the category
preserves it. New tests cover cross-collection rejection, clearing a category, private catalogue
access, duplicate labels and audited instance creation. The local D1 migration applied once; a
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:de11c6c29571d04a5735736edbdf5c693ad49640bc3b86304b5ade2e05c98237 -->

second run reported no outstanding migrations. No production migration or grant change was made.

Project Manager, Editorial taxonomy and Integration catalogue are linked in the sidebar, mobile menu and command palette. The 26 console unit tests and 59 built tests passed. In the shared Chromium preview at 390 px, opening the mobile menu with Enter exposed all three links and marked only the active catalogue link as current.

<!-- /coderabbit-ai-generated:v1 -->


## Google Generative AI report imports and Search Analytics segments — 2026-12-07

The SEO admin console accepts official Search Console Generative AI Search table CSV exports for Pages, Dates, Countries and Devices. The parser handles quoted fields, UTF-8 BOM, CTR percentages and the documented tilde/dash zero markers; it validates the selected dimension, date range and page URLs against the active HTTPS property. Normalized rows and import metadata are sealed in the existing ADMIN_GRANTS KV namespace. The original CSV is not retained, and the stored imports are scoped by property and tagged with the Search Console Web text-based or Web multimodal report filter. Date trends are not combined across those filters. The existing daily google-reporting SiteClock job refreshes API-derived segments; CSV imports remain manual.

Search Analytics API reporting separately requests the webMultimodal type and brandedClassification dimension. Regression cases cover the request shapes, branded classifications, import parsing, property scoping and ciphertext-only storage. GitHub Actions validation is the acceptance gate; no production deployment or new infrastructure is included.


### PR #42 first CI pass — 2026-12-08

The first validation run identified two test/build issues, not runtime failures in the Google integration:

- Astro content validation rejected the new changelog description because it exceeded the collection's 160-character limit. The description was shortened to fit the schema.
- The built admin SEO fixture globally returned a configured Google integration, which added the new Google charts to an unrelated daily-snapshot chart-count test. The fixture is now opt-in for the dedicated Google SEO page test and resets in a finally block, keeping the daily-snapshot test isolated.

The failed steps were Astro site build and the built admin Worker regression suite. Both are corrected on this feature branch; all checks must rerun against the new head before any merge decision.


A follow-up CI pass caught a syntax error in the test fixture's opt-in Generative AI status response (the conditional branch was missing its if statement). The fixture now uses an explicit if/return block; no application code or production configuration was changed for this correction.


## Unpublished stable release monitor synchronization — 2026-12-07

GitHub returned 404 from the latest stable release endpoints for Ametherian-NodeJS, ExpandVRC-Core, OpenRadio-Network and SEO-INDEX-VariScripts. Ametherian publishes prereleases; OpenRadio and SEO-INDEX returned empty release lists. The registry already defines these probes as paused/private, but sync_fields omitted enabled. Explicit registry sync now applies enabled and public to these four definitions. Existing status checks, incident history, targets, expected status codes and other monitors are preserved. Admin notifications already exclude disabled monitors. Regression coverage exercises planning and actual D1 sync with previously enabled monitors and retained 404 history. CI validation is pending; no production settings have been changed.


## SEO console corrections — 2026-12-08

The previous release-monitor PR failed its 320px text-fit check because the changelog heading contained the long word “synchronization”. Shorten the heading without changing its route or content. Remove duplicate provider links, give URL inspection a stacked input, and expose allowlisted Google authorization status or key parsing errors rather than masking them. Manual IndexNow submissions now share the scheduled job's existing 24-hour cooldown on HTTP 429. No live Google permissions, credentials, or production configuration were changed. CI validation pending.


### SEO provider links regression — 2026-12-08

PR #44 removed the duplicate provider links row, but its built admin test counted Bing Webmaster Tools links throughout the page, including the intentional Search tools list. Both the PR and main push admin workflows failed on the assertion (2 versus 1). Scope the assertion to the three-link paragraph and independently verify the separate tools list remains present. No runtime change is necessary. CI verification pending.

## Responsive reading and image delivery — 2026-12-28

Live 320px homepage and sampled public pages showed primary copy below 16px and small freshness/record text; tablet scene copy reserved 70svh independently of content. Adjusted source typography, tablet and phone section spacing, narrow language-menu width, and responsive AVIF candidates. Local generation and full regression checks are required before deployment. Initial local delivery suite reported 345 passes and three failures: one Windows file-URL path in the link registry test and two stale route-lastmod checks following the source edits. Corrected the portable path conversion and regenerate authored sitemap dates using the existing tooling. No live changes yet.

Local validation: 348 delivery tests passed; Astro and its postbuild pipeline completed; 578 Worker tests passed after changing the media fixture to use the platform temporary directory. All six built performance checks and 66 focused layout guards passed. Full built suite had 4476 passes and 14 failures in Miniflare feed/settings tests with internal connection errors; this is not a full pass, and Linux CI is required. Isolated preview measurements at 320/390/768/1440/2560 and short landscape recorded one hero request, primary text at least 16px and no document overflow. Local 390px DPR2 hero is 33,641 bytes (600px), 1440px DPR1 hero 44,764 bytes (1536px). Four fresh TikTok JPEG conversions at quality 74 reduced representative output from 70,214 to 59,364 bytes, without repeated recompression. Added a check against actual source-set descriptors.

## Authentication security history - 2026-12-28

Add additive D1 security history with domain-separated encrypted IP, bounded browser-reported metadata, retention, manual Discord invitation and independently verified community registration. Existing age-role gate is retained. New focused tests passed 4/4; full creator and admin regression checks and remote migration preflight remain mandatory. No live changes.

Creator delivery: 351/351; full creator build and Wrangler dry-run succeeded. The first full Worker run passed 581/582, with a Windows-only CRLF/LF SQL statement comparison failure; normalized line endings without relaxing the schema check. Focused revalidation of migration, authorization, i18n and site-job checks: 74/74, including six new auth tests with actual in-memory SQLite and synthetic Discord/provider interactions. Admin unit revalidation: 69/69, independent build and dry-run succeeded; local built-output suite reported internal Miniflare connection errors, so Linux CI is required before merging. All seven current privacy translations were updated. No production writes or Discord joins; the production D1 migration list and Time Travel information were checked read-only.
