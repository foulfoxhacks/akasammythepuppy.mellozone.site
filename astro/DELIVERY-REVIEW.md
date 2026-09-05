# Page delivery review — September 5, 2026

Scope: all 15 canonical pages at https://akasammythepuppy.me and the error page. Existing copy, public routes, original media, motion, and creator identity are preserved.

## Page-by-page stylesheet results

Combined linked CSS sizes in bytes, before HTTP compression. These are asset-size measurements, not Lighthouse performance scores.

| Page | Before | After | Other delivery work |
| --- | ---: | ---: | --- |
| Home | 26,494 | 26,100 | Platform badges constrained to approximately 15px; shared analytics script |
| About | 127,727 | 42,419 | Browser analytics deferred until interaction |
| Work | 137,721 | 52,470 | Ten gallery lead images lazy-loaded; unused hero preload removed |
| Community | 127,727 | 44,706 | Deferred browser analytics; accessible Open link label corrected |
| Schedule | 127,727 | 34,721 | Browser analytics deferred until interaction |
| Live | 127,727 | 31,167 | Browser analytics deferred until interaction |
| Connect | 127,727 | 39,878 | Browser analytics deferred until interaction |
| Blog | 131,160 | 28,627 | Smaller listing styles; no invented posts |
| Changelog | 131,160 | 30,341 | Smaller listing styles; delivery changes documented |
| Changelog: rendering resilience and build-rendered social feeds | 131,160 | 27,870 | Smaller article styles |
| Changelog: Astro and Cloudflare Worker release | 131,160 | 27,870 | Smaller article styles |
| Changelog: creator search identity and indexing governance | 131,160 | 27,870 | Smaller article styles |
| Changelog: portfolio, creator systems and professional evidence | 131,160 | 27,870 | Smaller article styles |
| Changelog: creator page redesign and local social feed | 131,160 | 27,870 | Smaller article styles |
| Changelog: creator site foundation | 131,160 | 27,870 | Smaller article styles |
| Error page | 127,727 | 27,690 | Smaller shared layout styles; remains non-indexable |

The ten formerly eager Work gallery images total 621,662 bytes. The removed, unused hero preload referenced another 79,636-byte image. Originals and gallery controls are retained; the browser loads the gallery images as needed.

## Build and caching design

`tools/optimize-delivery.mjs` runs after HTML finalization. It removes only simple selectors whose required classes or IDs cannot occur on that page. Runtime JavaScript tokens are retained. Functional pseudo-classes, attribute selectors, escaped selectors, global declarations, keyframes, and applicable responsive rules are preserved conservatively. Each stylesheet stays in its original cascade position, and relative asset URLs are resolved against its original location.

Generated CSS filenames contain a hash of their contents. Live CSS and JavaScript retain `public, max-age=31536000, immutable`; HTML retains `public, no-cache, max-age=0, must-revalidate`. A changed stylesheet therefore gets a new URL without making page HTML permanently stale. The generated size report is in `.astro/delivery-report.json` and is not committed or published.

Analytics use the existing Home/Work behavior consistently across the seven main creator pages: CAPI records page views; browser Meta and Clarity scripts wait for interaction. Browser/server Meta event IDs remain shared for deduplication. GPC/DNT opt-outs remain respected. Local previews load neither browser analytics nor CAPI requests. Non-interacting visitors do not initiate Clarity sessions.

## Verification

- Build, Python release audit, Worker tests, and three stylesheet regression tests pass. The deployment workflow now also runs the delivery tests and release audit.
- All 16 rendered documents were compared against the original linked stylesheets at 390px and 1440px. Compared layout, typography, color, backgrounds, visibility, and related computed properties showed no differences. Mobile expanded navigation and the next-image gallery state were included. Home and Work also passed at 320px.
- No page-level horizontal overflow or top-level JavaScript exceptions appeared in those comparisons.
- All 15 live canonical routes returned HTTP 200, one H1, self-canonicals, and complete index/follow meta and response-header directives. The unknown-route check returned HTTP 404 and noindex.
- Live robots.txt, sitemap.xml, llms.txt, and security.txt returned HTTP 200 with their expected content types. This pass did not change crawler policy.
- Mobile Lighthouse checks on all nine main routes scored 100 for Accessibility, SEO, and Agentic Browsing. Home, About, Work, Live, Connect, Blog, and Changelog also scored 100 for Best Practices. Community and Schedule scored 77 because their Discord/Google Calendar embeds use third-party cookies and generate related browser issues. Their working embeds were preserved.
- Unthrottled production traces at 390px recorded Home LCP 365ms and Work LCP 459ms, both with CLS 0. These are local lab observations, not field data or simulated mobile performance scores.

## Deliberately unchanged

- Third-party widget cookies cannot be removed from this site's code while keeping those external widgets unchanged. A click-to-load replacement would be a separate interaction-design decision.
- Blog remains an authored-content destination without fabricated announcements. Its sparse empty state is a content limitation, not a delivery failure.
- No new generic SEO copy, routes, image illustrations, fonts, animation frameworks, or browser runtime dependencies were introduced. PostCSS is a build-only dependency.

## Reproduce

From `astro/`:

```text
npm ci
npm run build
python tools/audit.py
npm run test:worker
npm run test:delivery
```

For layout checks, serve `dist/`, compare the hashed styles against the original `/assets/css/` files at the viewports above, and exercise navigation and gallery controls. Repeat browser comparisons when introducing dynamically constructed class names that do not appear literally in source JavaScript or rendered HTML.
