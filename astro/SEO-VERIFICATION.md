# Search and answer-engine verification

Canonical origin: https://akasammythepuppy.me

This is a creator portfolio, not a local storefront. Preserve authored copy and
the Person/publisher identity; do not add invented business addresses, telephone
numbers, reviews, ratings, or FAQ answers to satisfy generic scanner suggestions.

## Release checks

- Every published canonical page returns 200 with one H1, unique metadata,
  self-canonical URL, static primary content, internal links, and sitemap coverage.
- Robots, Googlebot, Bingbot and HTTP X-Robots-Tag agree on index/follow with
  unrestricted snippet lengths and large image previews.
- `public/robots.txt` is the policy authority. The build checks search/answer
  crawler access and a byte-exact copy. Live checks compare policy text while
  allowing the repository's CRLF versus deployment LF line endings.
- Existing JSON-LD and visible content stay consistent. Browser tests validate
  Schema.org terms, creator/publisher identity and breadcrumbs.
- Content and navigation remain accessible without JavaScript. No loading
  screen, session-storage gate or hero entrance animation may obscure them.
- Errors remain noindex. Legacy aliases redirect; duplicate Markdown documents
  and discovery files are not additional search landing pages.

Run the build, Python release audit, delivery tests, Worker tests, browser suite
and Lighthouse suite from `astro/`. `npm run check:live` checks every canonical
page with ordinary, Googlebot and Bingbot user agents. These requests are not
verified search-engine IPs and do not prove indexing or crawler log activity.

Also run `npm run test:revalidation -- ORIGIN LABEL`. A fresh 200-only scan missed
a real bug found in this review: 304 cache-validation responses were replacing
index/follow with noindex/follow. The Worker fix preserves the policy on both
fresh and cached responses; the new matrix covers GET, HEAD, conditional requests,
content negotiation and real missing pages. See `REGRESSION-LOG.md` for evidence.

## Confirmed indexing incident and fix

The screenshot was not just a scanner false positive. Before the correction,
fresh GET/HEAD requests returned index/follow, but cached GET/HEAD requests with
If-None-Match returned 304 with noindex/follow on every canonical page.
The Worker classified non-2xx responses as nonindexable, accidentally including
304 cache validation. Browsers merge that response's metadata with their stored
HTML, producing the observed conflict. Fresh-navigation tests missed it.

The corrected Worker treats a canonical 304 as revalidation of the existing page,
even without Content-Type. It sets one consistent X-Robots-Tag and preserves the
304 status, ETag and empty body. It does not turn error responses into indexable
pages, remove cache validation, or edit the supplied robots policy.

Production version: `cdf12158-ee41-41a6-9906-5725505b0742`.
The post-fix scan passed **229 / 229** HTTP checks. Each page has 15 cases:
three user agents × fresh GET, HEAD, conditional GET, conditional HEAD and
Markdown Accept. Four additional checks cover real 404 responses.

| Canonical page | Failed cached cases before | Failed cases after |
| --- | ---: | ---: |
| [/](https://akasammythepuppy.me/) | 6 | 0 |
| [/about/](https://akasammythepuppy.me/about/) | 6 | 0 |
| [/work/](https://akasammythepuppy.me/work/) | 6 | 0 |
| [/community/](https://akasammythepuppy.me/community/) | 6 | 0 |
| [/schedule/](https://akasammythepuppy.me/schedule/) | 6 | 0 |
| [/live/](https://akasammythepuppy.me/live/) | 6 | 0 |
| [/connect/](https://akasammythepuppy.me/connect/) | 6 | 0 |
| [/blog/](https://akasammythepuppy.me/blog/) | 6 | 0 |
| [/changelog/](https://akasammythepuppy.me/changelog/) | 6 | 0 |
| [/changelog/rendering-resilience-and-build-rendered-social-feeds/](https://akasammythepuppy.me/changelog/rendering-resilience-and-build-rendered-social-feeds/) | 6 | 0 |
| [/changelog/astro-and-cloudflare-worker-release/](https://akasammythepuppy.me/changelog/astro-and-cloudflare-worker-release/) | 6 | 0 |
| [/changelog/creator-search-identity-and-indexing-governance/](https://akasammythepuppy.me/changelog/creator-search-identity-and-indexing-governance/) | 6 | 0 |
| [/changelog/portfolio-creator-systems-and-professional-evidence/](https://akasammythepuppy.me/changelog/portfolio-creator-systems-and-professional-evidence/) | 6 | 0 |
| [/changelog/creator-page-redesign-and-local-social-feed/](https://akasammythepuppy.me/changelog/creator-page-redesign-and-local-social-feed/) | 6 | 0 |
| [/changelog/creator-site-foundation/](https://akasammythepuppy.me/changelog/creator-site-foundation/) | 6 | 0 |

All fresh responses also match the static robots, Googlebot and Bingbot meta
directives. Origin/path redirects and discovery endpoints pass separately.
The browser suite additionally inspects raw Chrome 304 network responses and
the resulting cached document. See the regression log for browser/Lighthouse
results and the remaining manual-review limits.

### Earlier September 7 performance and accessibility

The pre-feed-repair production scan gave every canonical page 100 for Lighthouse SEO,
accessibility and best practices. The homepage also scores 100 performance after
intro removal (1.70-second LCP, zero TBT and CLS). Performance is not uniformly
100: work measured 87/95/92 across three unchanged-release samples (median 92),
and community 95/99/98 (median 98). Other pages measured 98–100 in the full scan.
The initial below-90 failure is retained in the regression log, alongside the
reruns and outstanding layout/image-delivery diagnostics. Automated scores do
not replace manual accessibility review or real-user performance data.

The production browser scan passes all 15 pages, including 60 responsive layout
checks, script-disabled/failed-script checks, and actual cached 304 responses.
No JavaScript exceptions were observed. These results establish technical
eligibility and tested delivery behavior, not a promise of search inclusion.

Historical observation (resolved September 7 after the supplied public calendar
became accessible): the optional Google Calendar iframe on
the schedule page returned HTTP 401 after activation in the interaction test.
The canonical schedule page and its static content remain accessible/indexable;
calendar access was not proven by the old iframe-control test. The strengthened
September 7 test now confirms public HTTP 200 for the embed and valid ICS data.
No sharing permissions or private events were changed by the site release.

### Latest feed and layout release — September 7

Release `e5af833` / Worker `c6141594-2e90-4484-b16c-ec98274e9c08` passed a fresh
15-page production browser scan, 229 HTTP revalidation cases, all redirects and
discovery checks, and strengthened navigation/calendar interaction checks.
The public JSON and initial HTML agree for social, community and live feeds.
Instagram, TikTok, Bluesky and YouTube each have four packaged social cards.

The complete mobile Lighthouse scan measured 94–100 Performance and 100
Accessibility, Best Practices and SEO on all 15 pages, with CLS 0 throughout.
The Work page scored 99 in both planned samples (LCP 1.877/1.850 s; TBT 1/11 ms).
Its offscreen-layout optimization only applies without a section target; direct
section visits and print retain normal layout. Tests cover native link landing,
browser history, 4x CPU slowdown and disabled JavaScript. Full per-page scores,
the rejected first optimization and all failed-test follow-ups are recorded in
REGRESSION-LOG.md. These results supersede the earlier release's performance
figures without implying permanent scores or guaranteed indexing.

## SEOptimer observation — 2026-09-07, 18:27 UTC

The public homepage report loaded during this review, before this release was
deployed: overall **A**; on-page SEO, GEO, usability and performance **A+**;
backlinks **F**. It reported PageSpeed performance of 99 mobile and 100 desktop.
These are the report's homepage results, not independent all-page measurements.
The free daily-report limit was also shown, so further reruns/child-page reports
were not attempted. Premium-only analysis was not available.

Remaining suggestions and dispositions:

| Finding | Disposition |
| --- | --- |
| Backlinks | External reputation/discovery work; cannot be corrected by adding markup or manufactured links. |
| Analytics / Facebook Pixel not detected | Existing deferred tracking is retained, including privacy preferences. Verify execution with the interaction test; do not load trackers earlier solely for a scanner. |
| Address, phone and LocalBusiness schema | Not established for this creator property; no invented or private contact details added. |
| Missing DMARC | Mail-domain policy, outside this page release. Requires verifying legitimate senders and the intended reporting/enforcement policy. |
| Insufficient field Core Web Vitals data | Reported as unavailable, not a failed lab score or evidence of blocked crawling. |

## Limits and primary references

Indexable is not the same as indexed. Search engines choose whether and when to
crawl, index, rank or cite pages. Scores can change with device, network,
third-party responses, scanner data and testing location. AEO/GEO has no universal
100-point certification. Google states that its AI search features use the same
SEO foundations and need no special AI schema or additional machine-readable file.

- [Google robots meta and X-Robots-Tag](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag)
- [Google AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)
- [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a)
- [Observed SEOptimer homepage report](https://www.seoptimer.com/akasammythepuppy.me)
