# Regression ledger

Generated from `tools/regression-ledger.json` by `node tools/regression-ledger.mjs --write`. Do not edit by hand.

Each row is a behaviour that broke, or could break silently, and the check that now holds it. `tools/test-regression-ledger.mjs` fails if a row names a check that does not exist or is not wired into the suite it claims, and if a guard test exists in `tools/` with no row here. `REGRESSION-LOG.md` carries the narrative: the investigation, the wrong turns, and what was ruled out.

67 invariants across 8 suites.

## audit

### mail-links-use-the-site-domain

**Must hold:** Every mailto: link in every built HTML file, the 404 page included, is an address on akasammythepuppy.me.

**What went wrong:** The 404 page's Person JSON-LD gave the contact address as contact@akasammythepup.me. The Person identity check covers canonical pages only, so nothing saw the error page.

**Enforced by:** `tools/audit.py`  
**First recorded:** 2026-10-26

### authored-text-survives-the-build

**Must hold:** The visible authored text of every mapped page is identical in the source and in the build, outside the shared chrome and the cached feeds.

**What went wrong:** Pre-existing guard. It correctly failed when the shared chrome was extracted, and was narrowed to exclude the chrome rather than weakened.

**Enforced by:** `tools/audit.py`  
**First recorded:** 2026-09-30

### robots-source-is-authoritative

**Must hold:** public/robots.txt is the only crawler policy in the repository and is copied to dist/robots.txt unchanged.

**What went wrong:** Pre-existing guard, kept here because it is the signal with the widest blast radius.

**Enforced by:** `tools/audit.py`  
**First recorded:** 2026-09-30


## check:feeds

### feed-labels-state-what-is-true

**Must hold:** The published feed label states when Sammy last posted and when the pipeline last checked, and never claims a refresh that did not happen.

**What went wrong:** The home and Work pages printed "Feed refreshed <generatedAt>", but generatedAt only moves when the content moves. On a quiet fortnight the site told visitors the feed had not been refreshed for a fortnight, and when the poller stopped entirely it said exactly the same thing, so the stall was invisible to Sammy and to visitors alike.

**Enforced by:** `tools/check-feed-delivery.mjs`  
**First recorded:** 2026-10-02


## test:a11y

### print-is-readable

**Must hold:** Printing hides the fixed header and renders every sampled text run dark enough to read on white paper, on a route for each stylesheet combination.

**What went wrong:** Five at-rules were written @mediaprint instead of @media print, so no print rule had ever applied. Inner pages printed near-white text on white paper and gradient h1 elements printed as nothing.

**Enforced by:** `tools/test-responsive-a11y.mjs`  
**First recorded:** 2026-09-30

### no-content-past-the-right-edge

**Must hold:** No text-bearing or interactive element extends past the viewport's right edge at 390 or 768 CSS pixels, excluding decorative off-canvas elements and content inside a scrolling ancestor.

**What went wrong:** The first version of this check compared documentElement.scrollWidth with clientWidth. body { overflow-x: hidden } clamps scrollWidth, so overflowing content was clipped and the check reported a clean page. Verified: an overflowing paragraph injected into <main> is caught now and was not caught before.

**Enforced by:** `tools/test-responsive-a11y.mjs`  
**First recorded:** 2026-10-01

### mobile-navigation-works-by-keyboard

**Must hold:** At phone and tablet width the collapsed navigation opens with Enter and closes with Escape, aria-expanded tracks the state, and every entry is visible when open.

**What went wrong:** test-browser.mjs only ran axe at 1440x900 in each page's initial state, so the open mobile menu — the state a keyboard or screen-reader user lands in — was never checked.

**Enforced by:** `tools/test-responsive-a11y.mjs`  
**First recorded:** 2026-09-30

### phone-header-and-corner-buttons-fit

**Must hold:** From 320px wide, the site name and tagline in the header overlap none of the header buttons and take at most two lines, every header button is at least 24px square, and at the end of a page the Ko-fi and Discord corner buttons do not cover the footer's last row.

**What went wrong:** The narrow-screen header rules still addressed the language menu as a direct child of .header-inner after it moved into .header-tools, so they matched nothing: at 320px the name ran under the language button and at 390px it took three lines. The responsive check starts at 390px and looks for overflow, not overlap, so nothing failed. Separately, the fixed corner buttons covered the copyright line and build number at the end of every page.

**Enforced by:** `tools/test-header-fit.mjs`  
**First recorded:** 2026-12-18


## test:browser

### every-route-passes-axe

**Must hold:** Every route in the sitemap passes axe, with no CSP violations and no failed external requests.

**What went wrong:** Pre-existing check, kept in the ledger because the preview regression above silently disabled it.

**Enforced by:** `tools/test-browser.mjs`  
**First recorded:** 2026-09-30


## test:built

### no-unreachable-css

**Must hold:** No stylesheet rule is unreachable from any built page or authored source.

**What went wrong:** 343 rules (17% of the CSS) were layers from the pre-Astro release and three redesigns since. The per-page purge keeps them out of delivered bytes, so they were invisible to Lighthouse.

**Enforced by:** `tools/test-dead-css.mjs`  
**First recorded:** 2026-09-30

### chrome-has-one-source

**Must hold:** Every canonical route, the 404 page included, renders the same header and footer navigation, links Privacy and Terms on the copyright line with the copyright wording unchanged, and marks its own destination with aria-current.

**What went wrong:** The chrome existed in twelve copies and had drifted: ArticlePage.astro's footer omitted /media-kit/ on thirteen pages, and only /press/ marked its own footer link. Later the 404 page was exempt and rendered no header and a reduced footer, so a visitor on a dead link lost the site navigation.

**Enforced by:** `tools/test-site-chrome.mjs`  
**First recorded:** 2026-09-30

### breadcrumbs-share-one-style

**Must hold:** Every breadcrumb uses the shared breadcrumbs class, styled once in site-v18.css, and marks its last item with aria-current="page".

**What went wrong:** Breadcrumbs had four looks: press, privacy and terms used their own press-breadcrumb class, the media kit and project pages restyled the shared one, and article breadcrumbs took the article body link colour. Only the press and project pages marked the current page.

**Enforced by:** `tools/test-site-chrome.mjs`  
**First recorded:** 2026-10-26

### links-have-accessible-names

**Must hold:** Every link has an accessible name from its text, an aria-label or a contained image's alt, and no title attribute merely repeats that name.

**What went wrong:** Post-build HTML added a title to 1,365 anchors and 127 images; 1,316 anchor titles duplicated their own visible text. Because axe counts title as a name, six pages had genuinely unnamed links and still reported zero violations.

**Enforced by:** `tools/test-link-names.mjs`  
**First recorded:** 2026-10-01

### indexing-surface-is-stable

**Must hold:** robots.txt, the sitemap inventory, every canonical, every robots directive, hreflang and Open Graph identity, structured-data types, the Worker's HTTP robots header and the discovery files all match a committed snapshot. Legacy .html stubs stay noindex and point at their replacement.

**What went wrong:** Nothing checked the crawler-facing surface, so any refactor's claim to be indexing-neutral was an assertion rather than a measurement.

**Enforced by:** `tools/test-indexing-surface.mjs`  
**First recorded:** 2026-10-01

### islands-ship-and-keep-runtime-styles

**Must hold:** Every <!--island:NAME--> marker is filled in the built page, the island chunks it loads exist in dist/_astro, and the per-page CSS purge keeps classes an island sets only at runtime.

**What went wrong:** The per-page purge kept runtime classes by scanning public/assets/js only. Once the presence card moved into an island bundle, .status-pill.online and .offline appeared in no scanned script and no HTML, so the purge would have deleted them from every page and the live status pill would lose its colours. optimize-delivery now scans dist/_astro too.

**Enforced by:** `tools/test-live-islands.mjs`  
**First recorded:** 2026-10-24

### moved-addresses-land-on-real-pages

**Must hold:** Every address in the Worker's MOVED_PATHS answers 301 with its replacement, the replacement is a page the build produces and lists in the sitemap, and the old address is no longer built.

**What went wrong:** The life update post was live for about four hours at /blog/2026-10-24-life-update-after-moving/ as a bare Markdown page, and IndexNow ran on that release. Moving it into the blog collection changed its address to /blog/life-update-after-streaming/, and the old address became a 404 for any link or search-engine record that had picked it up.

**Enforced by:** `tools/test-moved-paths.mjs`, plus `test:worker: tools/test-worker.mjs asserts the 301, its Location and query string for every form of the old address`  
**First recorded:** 2026-10-25

### feed-pages-render-kv-snapshots-safely

**Must hold:** The home, work and community pages show a valid KV feed snapshot with exactly the markup the build would produce, are served byte-identical to the build when there is none, and carry an ETag that includes the snapshot, so a browser holding an older version always revalidates to the current feed.

**What went wrong:** New surface for phase 1 of moving feeds off rebuilds. Rendering at request time can go wrong without any source test noticing: markup drifting from the build, a rejected snapshot leaking into a page, other pages being rewritten, or — the subtle one — forwarding the browser's If-None-Match to the asset layer, which answers 304 for the built page even though the feed inside it has moved on, so returning visitors would keep a stale feed indefinitely. HTMLRewriter exists only in workerd, so the check runs the bundled Worker in Miniflare; a deliberate mutation that forwarded the conditional headers made it fail.

**Enforced by:** `tools/test-feed-pages.mjs`  
**First recorded:** 2026-10-25

### translated-pages-stay-complete-and-unindexed

**Must hold:** Every translated page keeps each sentence's links and emphasis, links to translated pages in its own language, declares its language, address and sharing locale, is noindex until its language is marked indexed, lists every built language, and carries only known script sentences; a language past draft has no untranslated sentence, and an indexed language is in the sitemap.

**What went wrong:** New surface. Translated pages are rendered from the built English pages, so a translation that dropped or changed a link, a body link left pointing at the English page, a missing noindex on an unreviewed language, or a language published with English gaps would all reach visitors without failing any English check. The first draft also left the Discord presence card, the Mello Zone member count and the rotating feed headings in English, because scripts wrote them after load.

**Enforced by:** `tools/test-i18n.mjs`  
**First recorded:** 2026-10-27

### build-number-in-every-footer

**Must hold:** Every built page with a footer shows a real build number, made of the build date and commit, never the placeholder.

**What went wrong:** The number is stamped after translation because it cannot be a catalog key, so a page that skips that step would quietly ship saying dev.

**Enforced by:** `tools/test-build-number.mjs`  
**First recorded:** 2026-11-04

### page-endings-match-the-flow-table

**Must hold:** A page that ends with Where to next? links exactly to the three destinations src/lib/page-flow.ts gives it, in order, with the title and line that table gives each destination, and a translated page links to its own language where that page is built.

**What went wrong:** The ending is rendered at build time rather than written in the page source, so tools/audit.py cannot compare it with authored text and leaves it out. Without its own check a mistyped route, a stale description or a page pointing to itself would ship unnoticed.

**Enforced by:** `tools/test-page-flow.mjs`, plus `build: src/lib/page-flow.ts throws when a page carries <!--page-next--> without an entry, or names a destination it does not describe`  
**First recorded:** 2026-11-18

### built-structured-data-passes-the-console-rules

**Must hold:** Every built page's JSON-LD has the properties its types require under the rules the admin console's Structured data page and editor panel apply (worker/src/seo-checks.js), every post and changelog entry carries a WebSite, Person, BlogPosting or Article, BreadcrumbList and ImageObject, and the build report carries the sitemap, share-image and entry details those console pages read.

**What went wrong:** Structured data was only counted by type, so a page could lose an article's datePublished or point author at a node the graph doesn't have and every check stayed green; the console's new checks would then report failures the build never caught.

**Enforced by:** `tools/test-structured-data.mjs`  
**First recorded:** 2026-12-24

### pages-stay-within-performance-budgets

**Must hold:** Every built page stays within its budgets (HTML 150 KB; CSS 22 KB and scripts 20 KB gzipped; at most 6 scripts), loads no render-blocking or outside script except the webring widget named on /buttons/, gives every image its width and height, and names no image over 1.1 MB.

**What went wrong:** The site measured well on 2026-12-26 (CLS 0 on every route, one stylesheet request per page, deferred scripts only), but nothing failed the build if a change undid that: a framework on every page, an unpruned stylesheet, a blocking script or an image without its size.

**Enforced by:** `tools/test-performance-budget.mjs`  
**First recorded:** 2026-12-26


## test:delivery

### preview-runs-the-worker

**Must hold:** npm run preview serves pages rather than redirecting to itself, so every browser-level check runs against the real site.

**What went wrong:** The Worker is bound to akasammythepuppy.me as a custom domain. With that route active and no local override, wrangler dev never invoked the Worker: every worker-first path answered 308 with a Location identical to the request URL. test:browser, test:interactions, test:lighthouse and test:revalidation all ran against an endless self-redirect.

**Enforced by:** `tools/test-preview-config.mjs`, plus `ci: Confirm the preview serves pages rather than redirecting to itself`  
**First recorded:** 2026-09-30

### documented-scripts-exist

**Must hold:** Every npm script the README documents actually exists.

**What went wrong:** README documented npm run dev:worker; package.json had no such script.

**Enforced by:** `tools/test-preview-config.mjs`  
**First recorded:** 2026-09-30

### structured-data-checked-offline

**Must hold:** Structured-data validation uses the pinned schema.org snapshot, not a live fetch, so the suite is deterministic and runs offline.

**What went wrong:** test-browser.mjs fetched https://schema.org/version/latest/... mid-test, making a third-party host a dependency of every run.

**Enforced by:** `tools/test-preview-config.mjs`  
**First recorded:** 2026-09-30

### lighthouse-measures-pages

**Must hold:** A Lighthouse run never reports success over zero measured pages.

**What went wrong:** test-lighthouse.mjs exited 0 when the sitemap fetch failed or returned no <loc>, reporting a pass having measured nothing.

**Enforced by:** `tools/test-lighthouse-summary.mjs`  
**First recorded:** 2026-09-30

### weekly-report-can-fail

**Must hold:** The weekly production Lighthouse report fails on a below-threshold score, and reports an unmeasurable page as unmeasured rather than as zero.

**What went wrong:** summarize-lighthouse.mjs read a missing category as Number(undefined||0), tabling a page Lighthouse could not load as four zeros, and enforced no threshold at all, so every scheduled run succeeded whatever it found.

**Enforced by:** `tools/test-lighthouse-summary.mjs`  
**First recorded:** 2026-10-01

### css-bundles-are-generated

**Must hold:** Every *.min.css and *.min.js a page references is generated from a readable source, and matches it.

**What went wrong:** Four minified stylesheets totalling 162 KB had no source in the repository and could only be changed by editing minified text, which is how superseded redesign layers survived unnoticed.

**Enforced by:** `tools/test-generated-assets.mjs`  
**First recorded:** 2026-09-30

### custom-properties-resolve

**Must hold:** Every var() resolves to a definition or carries a fallback, and no custom property is defined and never referenced.

**What went wrong:** color: var(--muted-2) in site-v18.css referenced a property defined nowhere, so the declaration was invalid at computed-value time and dropped silently. Eleven further tokens were defined and never used.

**Enforced by:** `tools/test-css-tokens.mjs`  
**First recorded:** 2026-10-01

### header-and-footer-styles-have-one-source

**Must hold:** The home page's header and footer styles are derived from the header and footer rules in site-v18.css, keep their specificity, pin the size tokens they read, and the committed site-chrome.min.css matches a fresh derivation.

**What went wrong:** The markup had one source but the styles had two: site-home-v19.css carried its own copy of the header and footer rules, which drifted until the home page's navigation was uppercase and edge to edge, its Discord button square, and its menu breakpoint different from every other page.

**Enforced by:** `tools/test-generated-assets.mjs`  
**First recorded:** 2026-10-26

### sitemap-lastmod-follows-content

**Must hold:** Each authored route's sitemap lastmod is derived from the content that renders it, moves only when that content moves, and never moves backwards.

**What went wrong:** The eight authored routes carried hand-maintained lastmod values that all read 2026-09-05, so an edited page told crawlers it was untouched.

**Enforced by:** `tools/test-route-lastmod.mjs`  
**First recorded:** 2026-09-30

### checks-run-where-they-can-fail

**Must hold:** Checks that read built output run after the build, and the browser suites run against a verified preview in CI.

**What went wrong:** The workflow ran test:delivery before npm run build, so the three checks that read dist/ would have failed on the first push, and no browser-level check ran in CI at all.

**Enforced by:** `tools/test-regression-ledger.mjs`  
**First recorded:** 2026-10-01

### font-stack-ships-what-it-names

**Must hold:** Every family named in a font-family is either available on the visitor's machine without downloading, or loaded by the site. No stylesheet fetches a font from a third-party host.

**What went wrong:** Every stylesheet led with Inter while nothing served it: no @font-face, no font link, no .woff2 in the repository. It applied only to visitors who had Inter installed and everyone else silently got the next family. Measured in a browser, Inter sets about 6.8% narrower and ran pages 239 to 896 pixels shorter, so visitors were seeing materially different layouts.

**Enforced by:** `tools/test-font-stack.mjs`  
**First recorded:** 2026-10-02

### content-pipelines-report-staleness

**Must hold:** Every automated content pipeline records that it ran, and a check fails when one stops delivering inside its declared budget. The budget, and any waiver of it, is written down with the reason.

**What went wrong:** Every poller writes its file only when the content changed, so the newest timestamp in the repository was the date of the last new post and a pipeline that had stopped running looked exactly like a quiet fortnight. The social and media-kit refreshes had in fact stopped committing on 18 September 2026; fourteen days and roughly 330 missed hourly runs later, nothing in the repository, the workflows or the site said so. The site printed that date as "Feed refreshed".

**Enforced by:** `tools/test-feed-freshness.mjs`, plus `ci: Fail when a content pipeline has stopped delivering (hourly social and six-hourly community workflows)`, `ci: Check content pipeline freshness (weekly site health report, which catches a workflow that is not running at all)`  
**First recorded:** 2026-10-02

### a-source-cannot-vanish-silently

**Must hold:** A platform that returns nothing, fails, or loses its credentials keeps its cached entries and is reported as degraded. Only a platform with genuinely nothing to show publishes an empty list.

**What went wrong:** An authorized call returning zero items overwrote that platform's cached entries with an empty list while reporting ok: true, so a scope change or an upstream hiccup removed a platform from the home page and the Work panels with every check still passing. YouTube additionally required /shorts/ in each link, so full-length uploads were discarded before they reached the feed and a run of ordinary videos emptied the panel.

**Enforced by:** `tools/test-social-poll-sources.mjs`  
**First recorded:** 2026-10-02

### no-overridden-declarations

**Must hold:** No authored stylesheet declares a property that a later identical selector in the same at-rule context has already overridden, so reading the file gives the value that is actually in effect.

**What went wrong:** site-v18.css grew in three layers — a base release around line 400, a redesign around line 1000 and another around line 4400 — and each re-declared selectors the earlier ones had set. 67 declarations across 30 selectors could never apply, including .status-pill stating seven properties that a later identical rule replaced and .inner-page declaring four brand custom properties twice. The per-page purge keeps them out of delivered bytes, so they cost nothing to serve and were invisible to Lighthouse; what they cost was anyone reading the file to find out what a selector does.

**Enforced by:** `tools/test-css-duplicates.mjs`  
**First recorded:** 2026-10-03

### single-live-presence-client

**Must hold:** The home page Discord presence card has exactly one Lanyard client: the Svelte island speaking the documented socket protocol, which the CSP permits, inside the page-owned .presence-line box.

**What went wrong:** Moving the card from 60-second REST polling in site-v18.js to a WebSocket island can fail quietly in three ways: the old poller left running beside the socket, connect-src missing wss://api.lanyard.rest so the browser blocks the socket and the card sticks on its loading text, or the island rendered as a direct child of .scene-copy where the display:contents astro-island wrapper takes the reveal transition and z-index meant for the card.

**Enforced by:** `tools/test-lanyard-presence.mjs`  
**First recorded:** 2026-10-24

### ads-txt-names-a-real-publisher

**Must hold:** app-ads.txt and ads.txt at the root domain name Google as a direct seller with a real 16-digit publisher ID, and is served as plain text with noindex.

**What went wrong:** The files were first written with placeholder publisher IDs while the real ones were pending. Shipped like that, Google would treat the ads in the Y2K9 app as unauthorized and stop paying for them, with no error anywhere on this site.

**Enforced by:** `tools/test-ads-txt.mjs`  
**First recorded:** 2026-11-10

### scheduled-posts-go-out-once-on-time

**Must hold:** A post scheduled in the admin editor stays a draft until its publishAt has passed, is then published once by removing only its draft and publishAt lines, and every run of the publisher records polledAt so a stopped schedule is a freshness finding.

**What went wrong:** The console's Worker holds a GitHub key only inside a signed-in session and every Cloudflare cron trigger is in use, so scheduled publishing runs as a GitHub Actions workflow. A scheduler like that can stop silently, publish early on a time-zone slip, or rewrite more of a file than it means to; none of those would show on the site until a post was late or wrong.

**Enforced by:** `tools/test-scheduled-publishing.mjs`, plus `audit: tools/audit_schedule.py refuses publishAt on a published entry or without an offset`, `ci: Fail when scheduled publishing has stopped running (publish-scheduled-posts workflow), and the weekly site health report`  
**First recorded:** 2026-11-12

### page-scores-measure-the-built-html

**Must hold:** Every built page gets SEO, GEO and AEO scores from its own finished HTML, counting only its main content for content checks, with every failed check named and every check carrying a fix; broken structured data fails the structured-data check.

**What went wrong:** Scores computed from authored sources or from the whole document (navigation, footer) would credit pages for text and headings that are not theirs, and a score without the failed checks behind it gives Sammy nothing to act on.

**Enforced by:** `tools/test-page-scores.mjs`  
**First recorded:** 2026-11-26

### video-archive-keeps-every-video-with-a-sitemap-entry

**Must hold:** Every archived video remains available at its stable watch page. The video sitemap lists only the curated subset with original-caption context, a local thumbnail and eligible privacy-enhanced YouTube player; other watch pages are noindex.

**What went wrong:** The video sitemap shipped empty while /social linked only out to the platforms, so no video of Sammy's could appear in Google's video results under the site, and each video vanished from the site once the 16-post feed moved on.

**Enforced by:** `tools/test-video-archive.mjs`  
**First recorded:** 2026-12-25

### platform-links-registry-reaches-every-reference

**Must hold:** Every platform address in src/data/links.json still appears in the site's sources, the console can change only an entry's current address, and the build rewrites each changed address in every built text file (pages, languages, structured data, Markdown mirrors, scripts) without touching addresses that merely start with it.

**What went wrong:** A renamed account or a replaced Discord invite was written by hand in about sixty files across pages, seven translation catalogs, structured data and the Markdown mirrors, so a change missed some of them and the site kept sending people to a dead link.

**Enforced by:** `tools/test-link-registry.mjs`  
**First recorded:** 2026-12-26

### theme-studio-never-ships-failing-contrast

**Must hold:** Theme Studio colours are checked against every WCAG contrast pair in the console, again by the backend before it commits, and again by the build, which refuses to ship a failing set; the token manifest matches the shipped stylesheets, and the build changes only single-selector theme-root rules in dist, never the authored stylesheets or their bundles.

**What went wrong:** A colour saved from the console that dropped body text below 4.5:1, or a stale manifest that offered tokens the build couldn't change, would ship unreadable pages or silently do nothing.

**Enforced by:** `tools/test-theme-studio.mjs`  
**First recorded:** 2026-12-26

### page-studio-edits-only-sections-and-nothing-unsafe

**Must hold:** Page Studio edits only the outermost sections of a page source: nothing outside them may change, sections with forms, tool markers, script hooks, the H1 or text another build step reads can only be moved, new or edited sections may use only allowlisted tags and attributes (no script, style, frames, handlers or outside images), the page keeps one H1, unique ids and resolving references, anchors other pages link to stay, and no template placeholder can be published.

**What went wrong:** A console edit is deployed without the test suite (Workers Builds runs only the build), so a section editor without these checks could ship a script, a second H1, a broken anchor, a removed live-status marker or the media kit's missing bio.

**Enforced by:** `tools/test-page-studio.mjs`  
**First recorded:** 2026-12-26

### indexnow-announces-real-addresses

**Must hold:** tools/submit-indexnow.mjs announces a changed blog or changelog entry only at the address its page is built at, never for a draft, and only when search may list it. Every dated address announced before 29 December 2026 answers 301 to its entry's page, and a dated address with no such page is still a 404.

**What went wrong:** The script took the address from the file name, date included, so IndexNow was sent addresses like /changelog/2026-12-26-feeder/ for the page at /changelog/feeder/, and crawlers met a 404 on each one.

**Enforced by:** `tools/test-indexnow-addresses.mjs`, plus `test:worker: tools/test-site-structure.mjs asserts the 301 for GET, HEAD and conditional requests, and the 404 when no page matches`  
**First recorded:** 2026-12-29


## test:interactions

### embeds-stay-click-to-load

**Must hold:** Third-party embeds make no request until the visitor asks, except the expressly selected public watch pages that disclose a lazy, privacy-enhanced YouTube player. Click-to-load embeds transfer focus into the frame when asked.

**What went wrong:** Pre-existing check. Not runnable in the audit environment because it requires the public Google Calendar embed to load; it runs in CI and locally.

**Enforced by:** `tools/test-interactions.mjs`  
**First recorded:** 2026-09-30


## test:worker

### admin-surface-is-closed-by-default

**Must hold:** /admin/* is never cached, never indexed, never framed, and acts only for a signed session belonging to the one permitted GitHub account. An unconfigured deployment switches it off rather than opening it.

**What went wrong:** New surface, and the one with the widest blast radius in the repository: it holds live platform credentials. The failure modes are asserted rather than reasoned about — no session, another GitHub account, a tampered or expired session cookie, a mismatched or replayed OAuth state, a GET where a POST is required, and a missing binding.

**Enforced by:** `tools/test-admin-connections.mjs`  
**First recorded:** 2026-10-02

### a-grant-is-verified-before-it-is-stored

**Must hold:** A platform grant reaches the store only after its granted scopes cover what was asked for and its account identity matches the expected handle, and it is sealed before it reaches KV.

**What went wrong:** Without both checks, a consent screen completed on the wrong account, or granted without the scope the metric needs, would silently replace a working grant with one that cannot do the job — the same class of failure as the TikTok grant that returns videos but no statistics.

**Enforced by:** `tools/test-admin-connections.mjs`  
**First recorded:** 2026-10-02

### refresh-credentials-stay-in-the-worker

**Must hold:** The poller route returns an access token, its expiry, the scopes and the verified account, and never the refresh token. The poller refuses a reply that contains one.

**What went wrong:** A grant store that handed back refresh tokens would move the long-lived credential into Actions logs and runner memory, which is the exact exposure the store exists to remove. Asserted from both ends so neither side can quietly start doing it.

**Enforced by:** `tools/test-admin-connections.mjs`, `tools/test-platform-grants.mjs`  
**First recorded:** 2026-10-02

### the-grant-store-is-optional

**Must hold:** Every poller falls back to its configured Actions secret when the admin store is absent, unreachable, or has no usable grant, and says which platform fell back and why.

**What went wrong:** A pipeline that had just been fixed for stalling silently must not gain a new single point of failure. A 401, 404, 409, 503, an unreachable Worker and a malformed reply all fall back; only a broken contract throws.

**Enforced by:** `tools/test-platform-grants.mjs`  
**First recorded:** 2026-10-02

### feeds-api-serves-only-valid-snapshots

**Must hold:** /api/feeds/:name serves a KV snapshot only when it passes the same rules the build applies, and otherwise falls back to the snapshot packaged in the build, labelling which one it used.

**What went wrong:** New surface for phase 1 of moving feeds off rebuilds. A KV snapshot is rendered into public pages without a build in between, so nothing else stands between a malformed or hostile poller write and the live site: plain-HTTP links, images hotlinked from another origin, a foreign community article or a non-boolean live flag would all have reached visitors.

**Enforced by:** `tools/test-feeds-api.mjs`  
**First recorded:** 2026-10-25

### sentry-reports-keep-the-privacy-promise

**Must hold:** A Worker error report and timing span hold what failed, the page address, and the user agent and time zone, and never the IP address, cookies, other headers, the query string or the body. No report is sent without SENTRY_DSN, and an error still fails the request. The browser reporter is the pinned build, loads only after Analytics consent, and may send only to the origin the CSP names.

**What went wrong:** The first Sentry release called Sentry.init(), which @sentry/cloudflare does not have, so the Worker threw on every request and every scheduled workflow failed for three days. Rebuilding it, httpBodies: false made the SDK's own wrapper throw on every request with a body, even with no DSN. The SDK's default collection would also have contradicted the privacy policy.

**Enforced by:** `tools/test-sentry.mjs`  
**First recorded:** 2026-11-03

### social-feed-refreshes-without-actions

**Must hold:** The site clock refreshes the home page's social feed hourly, commits only when posts or a source's state change or once a UTC day for polledAt, keeps a failing or empty platform's cached posts, never publishes a credential from an error message, downloads at most three images of at most 600 KB that are real JPEG, PNG or WebP, and leaves out every post on the console's hide list.

**What went wrong:** The feed was refreshed only by a GitHub Actions workflow, which stopped on 2026-11-17 when Actions billing was blocked; the home page showed nine-day-old posts with nothing reporting it.

**Enforced by:** `tools/test-social-feed-job.mjs`  
**First recorded:** 2026-11-26

### security-watch-checks-every-installed-package

**Must hold:** Every package version in the projects' lockfiles is in the committed inventory, is checked against OSV every six hours within a bounded number of requests, gets NVD's CVSS and CISA's KEV status over later runs from a cache, and a package from outside the npm registry is reported as not covered rather than clean.

**What went wrong:** Vulnerabilities in deployed dependencies were noticed only when someone ran a check by hand, and a check that silently skipped packages no database knows would report them as clean.

**Enforced by:** `tools/test-security-watch.mjs`  
**First recorded:** 2026-11-26

### autopost-console-sends-only-approved-committed-posts

**Must hold:** A draft autopost week and a post switched off never reach the bundle the Worker sends from; the console commits a week together with its regenerated bundle, refuses a stale or failing week, keeps posting times at 8 AM or later and 45 minutes apart, leaves a platform switched off out of a run without logging it, and reads post figures only from Bluesky's public AppView, cached for 30 minutes.

**What went wrong:** Before the console page, every autopost change meant hand-editing JSON and regenerating the bundle; a week committed without its bundle failed check:autopost, and there was no way to hold a written week back for approval.

**Enforced by:** `tools/test-autopost-console.mjs`, `tools/test-autopost.mjs`  
**First recorded:** 2026-12-26

### autopost-import-checks-four-a-day-and-lands-as-draft

**Must hold:** A week imported in the console passes the week checks, has the posting rules' posts a day (4 by default) on all seven days, has no post in the past, and is committed as a draft unless approved; replacing needs the current sha and never touches an approved week that has started. Days off, the late limit and sends per run come from the saved rules.

**What went wrong:** Weeks could only be built post by post, and a bulk import with no count check could leave a day empty or overwrite posts already sent.

**Enforced by:** `tools/test-autopost-console.mjs`  
**First recorded:** 2026-12-26

### site-jobs-report-to-their-heartbeat-monitors

**Must hold:** Each site clock job that names a heartbeat monitor records a heartbeat after every run, without a token, only to an enabled unretired heartbeat monitor; a failed run reports down, and once a monitor has heard from its job, a missed run past the interval and grace marks it down.

**What went wrong:** The status page kept the site's own job monitors paused for weeks because nothing sent them heartbeats, so a stopped job showed nowhere.

**Enforced by:** `tools/test-status-monitor.mjs`, `tools/test-site-jobs.mjs`  
**First recorded:** 2026-12-26

### worker-fetch-never-asks-for-redirect-error

**Must hold:** No request made with the Worker's own fetch sets redirect: 'error'; redirects are refused by treating a 3xx as a failure, or by the shared createFetch client.

**What went wrong:** Google reporting and index coverage failed on every run because workerd refuses the error redirect mode, while the Node tests accepted it.

**Enforced by:** `tools/test-site-jobs.mjs`  
**First recorded:** 2026-12-26

### autopost-discord-never-pings-and-telegram-hides-its-token

**Must hold:** Autopost to Discord sends with allowed_mentions empty, so no post pings anyone; a failed Telegram send reports only its status and error code, never the bot token in its URL. Both wait for their keys.

**What went wrong:** Webhook text containing @everyone would ping the whole server, and a thrown Telegram error carrying the request URL would leak the token into autopost_log.

**Enforced by:** `tools/test-autopost.mjs`  
**First recorded:** 2026-12-26

### console-second-step-never-skipped-once-enrolled

**Must hold:** Once an authenticator, passkey or backup code is enrolled, no provider sign-in issues admin_session before /admin/verify passes; an unreadable factor store still requires the step, a used TOTP step never matches again, backup codes work once, and five wrong tries end the pending sign-in.

**What went wrong:** A provider callback that issued the session directly, or a sealed factor value that failed to open and read as 'no factors', would silently bypass the second step.

**Enforced by:** `tools/test-admin-mfa.mjs`, `tools/test-admin-connections.mjs`  
**First recorded:** 2026-12-26

### x-source-reads-only-public-https-mirrors-of-sammys-account

**Must hold:** The X counters and post collector read only the source chosen on the Settings page (fxtwitter until one is chosen), each answer is checked against @akasammythepup and its ID, a saved source is a public https hostname with no IP, port, path or credentials, and a vxTwitter-style source never pretends to list posts.

**What went wrong:** A hard-coded fxtwitter address left X empty whenever fxtwitter broke; a free-form source address could point the Worker at an internal or plain-http host, or a mirror answering for another account could be published as Sammy’s counts.

**Enforced by:** `tools/test-x-source.mjs`  
**First recorded:** 2026-12-26

### reddit-push-only-signed-fresh-and-sammys

**Must hold:** POST /api/reddit/push stores posts only when the HMAC-SHA256 signature over timestamp and body matches REDDIT_PUSH_SECRET, the timestamp is within five minutes and newer than the last accepted push, the username is u/luvzfurrz01998 and the body is within 64 KiB; NSFW or malformed posts are dropped, and nothing is linked in the social feed until the first push.

**What went wrong:** An unsigned or replayed request could publish anyone’s posts in Sammy’s feed, and an NSFW post would reach the public site.

**Enforced by:** `tools/test-reddit-push.mjs`  
**First recorded:** 2026-12-26

### feeder-never-posts-minors-or-nsfw-to-sfw

**Must hold:** The Feeder (worker/src/feeder.js) never takes an item tagged as a minor (BLOCKED_TAGS) from any source whatever its filters, sends NSFW only to destinations marked adult and never to Bluesky or X, posts e621 art as a link to its e621 page with the artist credited, keeps Discord and webhook addresses masked in everything the console sees (a masked value sent back keeps the saved one), starts paused, makes a dry run send and save nothing, and never posts the same item twice to a destination within its dedupe window.

**What went wrong:** Content of minors, or NSFW in a SFW channel or on Sammy’s main accounts, would be posted under Sammy’s name; a webhook token would leak to the console; a dry run would really post.

**Enforced by:** `tools/test-feeder.mjs`  
**First recorded:** 2026-12-26

### site-posts-never-nsfw-and-escaped

**Must hold:** /social/posts/ shows only Feeder posts marked for the site whose time has come, never one marked NSFW or deleted, with every value escaped and only https links and images (worker/src/site-posts.js); the birthday wall is on unless the age-gate-off flag is on (so pages stay byte for byte as built with nothing saved), and its script keeps only an 18+ answer in sessionStorage, sends nothing and skips automated browsers.

**What went wrong:** An NSFW post or injected markup would reach the public site, or the wall would store a birthday, outlive the session or block the site's own tests and crawlers.

**Enforced by:** `tools/test-site-posts.mjs`  
**First recorded:** 2026-12-26

### restricted-only-verified-members

**Must hold:** /restricted/ serves its feed only with a pass signed by RESTRICTED_SESSION_KEY or a key derived from ADMIN_SESSION_KEY, given only after Discord confirms membership of the configured server with an allowed role; the pass holds the Discord ID and an expiry only, is a session cookie refused after sessionHours, and the Discord token is revoked at once; the sign-in page is noindex and carries the RTA label; each verification is logged without mentions, IPs, codes or tokens, and members are counted by hash.

**What went wrong:** Someone without the age-verified role, or with a forged or expired pass, would see 18+ content, or a member's token or data would be kept or leaked to the log.

**Enforced by:** `tools/test-restricted.mjs`  
**First recorded:** 2026-12-26

### crawler-report-private-and-faithful

**Must hold:** Crawler visits are counted per day, crawler, path, status and verification only: no IP address or user agent is stored, and browsers are never counted. A visit is verified only against the operator's published address list. The audit renders pages through the Worker's own handler as each crawler and as a browser, never asks the site clock to start itself, reads robots.txt per RFC 9309, flags any crawler served differently from a browser, and treats robots.txt blocks on training crawlers as intended.

**What went wrong:** Visitor addresses or user agents would be kept, fake crawlers would be counted as real, or the report would miss cloaking or robots.txt blocks on search crawlers.

**Enforced by:** `tools/test-crawlers.mjs`  
**First recorded:** 2026-12-27

### auth-access-security-history

**Must hold:** Full IPs are encrypted and never listed in plaintext, expire after 30 days, and access history expires after 90 days. Community registration requires verified membership; screening, role checks and scoped revocation are preserved.

**What went wrong:** Untrusted network headers, silent joining, raw address disclosure, unbounded retention, or unauthorized access could expose private information.

**Enforced by:** `tools/test-auth-access.mjs`  
**First recorded:** 2026-12-28

