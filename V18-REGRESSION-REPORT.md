# V18 regression report

## Target quality gate

- Mobile PageSpeed: Performance >= 98, Accessibility 100, Best Practices 100, SEO 100.
- Desktop PageSpeed: Performance 100, Accessibility 100, Best Practices 100, SEO 100.
- Agentic Browsing: 3/3.
- No inline `style=` attributes in static HTML.
- One H1 per canonical page.
- Clean canonical routes with permanent redirects from old `.html` URLs.
- CAPI/browser Pixel deduplication preserved.
- Markdown mirrors remain `noindex` at the edge.

## Version-by-version findings

### V13-V15
- Stable editorial layout and zero static inline style attributes.
- Canonical pages still used `.html` routes.
- No GTM, Clarity, Meta Pixel or server CAPI.
- No `/live/` route or CAPI edge layer.

### V16
- Clean `/about/`, `/work/`, `/community/`, `/schedule/`, `/connect/` routes introduced.
- GTM, Clarity and Meta Pixel added.
- Regression introduced: GTM and Meta noscript fallbacks used two inline `style=` attributes per canonical page.
- Mobile performance initially fluctuated downward after analytics, then recovered with delayed loading and image/preload tuning.

### V17
- Added `/live/`, IndexNow automation, Search Console inspection workflow, CAPI and live structured data foundations.
- Preserved the V16 inline-style regression.
- Added server/browser Meta event deduplication.
- Added additional edge/deployment complexity that required V17.2 Worker hardening.

### V17.2
- Correct Worker identity hardened to `akasammythepuppy-mellozone-site`.
- Static Assets binding and safer asset exclusion rules.
- Improved CAPI validation and workflow concurrency.
- Improved IndexNow push-range handling.
- Fixed body-category lookup timing.

### V18
- Removes every static inline style attribute.
- Cache-busts shared CSS/JS to V18.
- Adds LinkedIn as a canonical identity (`rel=me` and `sameAs`).
- Adds a visible disclosure for professional/business contact information.
- Uses `Organization` + `PostalAddress` + `ContactPoint`; intentionally does not mislabel a mailing address as a walk-in `LocalBusiness`.
- Corrects the visible Connect canonical from `/connect.html` to `/connect/`.
- Raises Lighthouse CI category gates to the current target scores.
- Extends the static audit to fail on inline styles, stale V17 assets, missing LinkedIn, missing professional disclosure, missing NAP data, or legacy Connect canonical text.

## Postal-code consistency

The supplied company block included Rochester, PA with ZIP 15003, while a separate supplied address used 15074. Rochester's ZIP is 15074, so V18 uses `Rochester, Pennsylvania 15074` consistently. Confirm this before production if the mailing record itself differs.

## Local SEO scope

The address is treated as a business/mailing contact and **not** as a customer-facing storefront. The structured data therefore uses `Organization`, `PostalAddress`, `ContactPoint`, and `areaServed: United States`, rather than claiming a `LocalBusiness` location that users can visit.

## Production hardening audit — 2026-08-24

### P0 — duplicate Worker deployment path

- Regression discovered: `edge/wrangler.toml`, `edge/package.json`, and `SETUP-V17-EDGE.ps1` could deploy `sammy-creator-edge-v17` with `workers_dev = true` instead of updating the existing production Worker.
- Fix: removed the second Wrangler config; all edge scripts now explicitly use the repository-root `wrangler.jsonc`; the setup script refuses to continue unless the Worker name is `akasammythepuppy-mellozone-site`, `workers_dev` is false, the `ASSETS` binding exists, and no second edge config exists.
- New invariant: the repository has exactly one deployable Wrangler config, at `/wrangler.jsonc`; the production custom domain remains dashboard-managed.
- Regression checks: Worker syntax, JSON/JSONC parsing, PowerShell parsing, forbidden legacy-name/config scan, and the final Wrangler 4.125.0 production-config dry run all pass.

### P1 — V18 regression gates were unreachable

- Regression discovered: `tools/audit.py` exited immediately after the V17 checks, so the V18 inline-style and stale-asset gates never ran even though the audit returned success.
- Fix: removed the premature exit, retained one final exit after every gate, and updated the Worker-config check to enforce the single root production config.
- New invariant: `tools/audit.py` has one final `SystemExit`, after all versioned regression gates.
- Regression checks: the full static audit passes and a control-flow check confirms the V18 gate precedes the script's sole exit.

### P1 — directory-route media URLs were broken

- Regression discovered: V15-relative `assets/...` media URLs were carried into V16 clean directory routes. Work social cards resolved below `/work/`, Community blog cards resolved below `/community/`, and the Community hero `<source>` overrode its valid `<img>` fallback with a 404 URL.
- Fix: current social/community JSON caches and both feed generators now emit `/assets/...`; legacy cached values are normalized without deleting encrypted state or cached media; HTML `srcset`/preload candidates are root-relative.
- New invariant: every local feed image and HTML `source` candidate is root-relative and resolves to a real repository asset.
- Regression checks: generator syntax, cache JSON parsing, relative-asset scans, the full static audit, and rendered localhost checks pass. Six Work feed images, three Community blog images, and the Community hero load with non-zero intrinsic dimensions and no broken images.

### P1 — internal deployment and audit files were publishable assets

- Regression discovered: production returned `200` for internal PowerShell, email/DNS setup, backlink-planning, and audit-output files because the root Static Assets directory did not exclude their filename families.
- Fix: `.assetsignore` now excludes all PowerShell scripts, internal agent/config directories, audit outputs, backlink plans, and email setup documentation while retaining the intentional public Markdown mirrors and discovery files.
- New invariant: deployment source, automation source, local agent configuration, credentials/state, and internal operational documentation must match `.assetsignore`; public `.md` mirrors remain an explicit exception by filename.
- Regression checks: the static audit validates the required exclusion patterns; Wrangler debug output confirms each known exposed file plus `package.json` and `edge/src/worker.js` is reported as `Ignoring asset`; and the final Wrangler 4.125.0 bundle succeeds. Production will continue serving the old uploaded copies until the corrected asset manifest is deployed.

### P1 — multi-commit IndexNow and scheduled-writer race gaps

- Regression discovered: the IndexNow workflow checked out only two commits even though its script correctly prefers `github.event.before..github.sha`; a multi-commit push could therefore fall back to `HEAD^..HEAD`. Scheduled writers shared a non-cancelling concurrency group, but each still pushed a checkout that could become stale while queued.
- Fix: IndexNow and every main-writing workflow now fetch full history. Each writer rebases on `origin/main` immediately before an explicit `HEAD:main` push and retries a rejected push up to three times. IndexNow gained a network-free dry-run mode for range testing.
- New invariant: every scheduled workflow that writes feed/live state uses `sammy-content-feed-writes`, `cancel-in-progress: false`, `fetch-depth: 0`, and rebase/push retry logic; IndexNow always has enough history to inspect the complete push.
- Regression checks: the full static audit and Node syntax check pass. A dry run from V15 (`aeff843`) through current (`165e0ac`) selects all seven canonical URLs and no `.html` or Markdown mirror URLs.

### P2 — CAPI body buffering and upstream error-detail logging

- Regression discovered: `/api/meta/events` read the entire request into memory before applying its 12 KB limit, and a rejected Meta response could be copied into logs. Meta error bodies can contain diagnostics that do not belong in operational logs.
- Fix: the Worker now rejects an oversized declared body before reading and enforces the byte limit while streaming otherwise. Meta network failures return a controlled `502`; rejected responses log only status, event name, numeric codes, and a bounded error type—never the upstream message/body.
- New invariant: CAPI request memory is bounded before JSON parsing, the secret is never logged or returned, custom data remains allowlisted, and browser/server deduplication retains the same `event_name` and `event_id`.
- Regression checks: the new mock-only Worker suite covers method/origin/content-type/privacy guards, streaming oversize rejection, successful payload construction and deduplication fields, `fbp`/derived `fbc`, custom-data filtering, non-sensitive Meta error logs, Static Assets delegation, and response headers. Worker syntax, the full static audit, and Wrangler 4.125.0 dry-run with the `ASSETS` binding all pass. No real conversion event was sent.

### P2 — Clarity initialized twice

- Regression discovered: each page directly loaded Clarity project `y7m4r2kc59`, while the live GTM container also loaded the same project (`?ref=gtm`). This doubled Clarity initialization and avoidable third-party work without adding analytics coverage.
- Fix: removed only the direct Clarity loader and retained GTM as the canonical Clarity owner. GTM and the direct Meta Pixel remain single owners. The 404 analytics path now honors the same GPC/DNT opt-out used by canonical pages.
- New invariant: static HTML contains one GTM loader, one Meta Pixel loader, no direct `clarity.ms/tag/` loader, and all analytics initialization paths honor GPC/DNT. Clarity project changes are owned in GTM.
- Regression checks: the full static audit checks all eight HTML pages, every inline executable script parses, and a rendered localhost page contains one GTM script, one Meta Pixel script, and exactly one GTM-owned Clarity tag plus its runtime library.

### P2 — canonical navigation, footer, and slashless-route drift

- Regression discovered: Schedule and Connect omitted the canonical `/live/` route from primary navigation; every footer omitted it; slashless routes other than `/live` depended on platform normalization and returned temporary `307` redirects in production. The homepage brand's accessible name also inserted a possessive not present in its visible name.
- Fix: all inner-page primary navigation and every footer now include Live, all six slashless inner routes have explicit `301` rules, and the homepage brand accessible name matches its visible wording.
- New invariant: each inner primary navigation and canonical footer links all seven canonical routes; one current-page state is present per inner page; slashless inner routes and legacy `.html` routes are permanent redirects.
- Regression checks: the full static audit validates route completeness, one current state, identical canonical footers, and explicit slashless `301` rules. Rendered checks at desktop and 390×844 confirm one H1, Live in nav/footer, no horizontal scrolling, and the mobile menu opens and closes with Escape. Production redirect status will remain `307` until the updated `_redirects` is deployed.

### P2 — Search Console canonical and crawl-state blind spots

- Regression discovered: the watchdog warned only when `userCanonical` and `googleCanonical` disagreed, so it could miss both fields agreeing on the same wrong URL. It reported—but did not warn on—failed page fetch or blocked robots states.
- Fix: each returned canonical is compared independently with the inspected canonical URL, with additional warnings for non-successful fetch and non-allowed robots states. All requested inspection fields remain in the JSON report.
- New invariant: the watchdog inspects exactly the seven canonical pages; reports coverage, indexing, fetch, robots, crawl time, both canonicals, and crawler type; and treats missing credentials as an explicit successful skip.
- Regression checks: Node syntax and the full static audit pass, and a credentials-absent execution exits successfully with the expected skip message. Live URL Inspection results still require the repository secret and Google API access.

### P2 — deleted dependency lock and vulnerable Wrangler toolchain

- Regression discovered: current had deleted `package-lock.json`, making deploy tooling non-reproducible. Regenerating the old 4.118.0 pin exposed three advisory findings through Miniflare/Undici, including one high severity.
- Fix: restored the lockfile and pinned both root and edge helper packages to the registry-confirmed current stable Wrangler 4.125.0, which resolves the advisory chain without changing site runtime dependencies.
- New invariant: root/edge Wrangler pins and the root lockfile must match exactly; deploy tooling changes require a current-version dry run and advisory check.
- Regression checks: package/lock JSON parsing and version-consistency gates pass; `npm audit --package-lock-only` reports zero vulnerabilities; Wrangler 4.125.0 dry-runs the existing production Worker successfully with `workers_dev = false` and the `ASSETS` binding.

### P3 — Live Markdown mirror lacked an explicit canonical declaration

- Regression discovered: all other public Markdown mirrors named their canonical HTML page in content, but `live.md` did not. Its edge `Link` header was already correct, so this was an LLM/document-consumption consistency gap rather than an indexing duplicate.
- Fix: added the `/live/` canonical declaration to `live.md`.
- New invariant: every Markdown mirror begins with one H1 and contains the exact canonical HTML URL; edge headers continue to enforce `noindex, follow` and `rel="canonical"`.
- Regression checks: the full static audit now validates the H1 and canonical declaration for all seven mirrors and passes.

## Lighthouse performance follow-up — 2026-08-25

### P2 — GTM wrapped only the existing Clarity tag

- Regression discovered: the published `GTM-WTGQCKMT` container contained exactly one tag—Microsoft Clarity project `y7m4r2kc59`, fired on `gtm.js`. Keeping GTM as Clarity's owner added about 119 KiB of transfer plus measurable main-thread work without providing another active tag.
- Fix: removed the GTM loader and no-script iframe from all eight HTML documents and made the already verified Clarity project the single direct owner. Meta Pixel and first-party CAPI event IDs are unchanged.
- New invariant: each HTML document loads Clarity project `y7m4r2kc59` exactly once, loads Meta Pixel exactly once, and contains no GTM hostname or container ID. Deployment preflight enforces the same rule.
- Regression checks: the full static audit, Worker regression suite, PowerShell parser check, and a rendered localhost check pass. The rendered homepage contains one Clarity tag/runtime, one Meta Pixel script, zero GTM scripts, one H1, and no horizontal overflow.

### P2 — the homepage About image lacked a responsive candidate

- Regression discovered: `scene-about.webp` was always delivered at 900×1600 and 134,436 bytes even when Lighthouse rendered it near 720 physical pixels wide, producing an estimated 47 KiB image-delivery opportunity.
- Fix: added a visually verified 756×1344 WebP candidate at 91,590 bytes and a media-selected `<picture>` source for viewports through 1500px while keeping the original as the large-viewport fallback. An initial 720w candidate was rejected because Lighthouse's 1.75× mobile DPR requested about 721 physical pixels and therefore selected the 900w fallback; a width-descriptor `srcset` was also rejected after Lighthouse treated its density-corrected natural width as only 412px.
- New invariant: every local `<source srcset>` candidate must resolve to a repository asset; the homepage About picture must retain both its 756px source and 900px fallback with the original 9:16 aspect ratio, and the smaller source must cover the Lighthouse mobile DPR requirement without width-descriptor downscaling.
- Regression checks: the full static audit now validates image `srcset` assets; the generated file passes dimension, aspect-ratio, and size assertions; and the visually equivalent candidate passes direct inspection. The final local Lighthouse selection is rechecked with the stylesheet performance test.

### P2 — homepage paid for every inner-page stylesheet rule

- Regression discovered: the one shared 113,650-byte source stylesheet included several generations of inner About, Work, Community, Schedule, Connect, and Live layouts. Lighthouse measured 81.7% of its transferred homepage CSS as unused and identified it as the only render-blocking request.
- Fix: retained the existing shared stylesheet unchanged for all inner routes and added one PurgeCSS-derived homepage stylesheet built from `index.html`, `404.html`, and every dynamic class token in `site-v18.js`. The homepage source CSS is now 30,185 bytes, a 73% raw reduction, without adding another request or splitting critical styles across files.
- New invariant: the homepage uses exactly `site-home-v19.min.css`; the file stays below a 40 KB source budget and retains the creator layout, open-navigation, reveal, social-card, presence-status, and responsive breakpoint selectors. Inner pages continue using the full shared stylesheet.
- Regression checks: the full static audit and `git diff --check` pass. Local Lighthouse 13.4.1 reports the unused-CSS audit as passed. Rendered desktop and 390×844 checks cover the hero, About image/copy, live/presence state, dynamic social cards, community section, mobile menu open/Escape close, one H1, all seven sections, no broken loaded images, and no horizontal overflow. A single necessary stylesheet remains render-blocking; its production transfer/latency must be remeasured after Cloudflare deployment and compression.

### P3 — HSTS policy did not meet Lighthouse's strong-policy guidance

- Regression discovered: Static Assets and Worker HTML responses set HSTS for one year but omitted `includeSubDomains` and `preload`, so Lighthouse reported the strong-HSTS item as informational guidance.
- Fix: both response paths now use `max-age=63072000; includeSubDomains; preload`. This only declares preload eligibility; no preload-list submission was made.
- New invariant: `_headers` and `edge/src/worker.js` must emit the same two-year HSTS policy. Worker tests and the static audit enforce the exact value.
- Regression checks: Worker syntax, the mock-only Worker regression suite, the full static audit, and `git diff --check` pass. CSP, COOP, and Trusted Types remain deliberately unchanged because the site uses cross-origin analytics and embeds; those policies require a separate report-only compatibility rollout rather than an untested score-oriented change.
