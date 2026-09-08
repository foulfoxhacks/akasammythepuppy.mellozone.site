# Screaming Frog follow-up regression log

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
  viewport checks, 52 axe scans, 52 no-JS/failed-JS checks, keyboard navigation,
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
DMARC policy are not resolved by these page-code changes; see SEO-VERIFICATION.md.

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
  recommendations in `SEO-VERIFICATION.md`. No speculative schema, manufactured
  backlinks, public personal contact data or extra startup trackers added.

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
| /changelog/creator-page-redesign-and-local-social-feed/ | 100 | 1.39 | 0 |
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
