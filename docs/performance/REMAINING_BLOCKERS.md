# Remaining work and blockers

## Blocked here

1. **Production measurements.** Lighthouse, real TTFB, CrUX field data and INP need the production
   site. This container can't reach `akasammythepuppy.me`, and requests from Sammy's computer were
   refused in this session. Next step: run Lighthouse from a browser, or PageSpeed Insights, on
   `/`, `/work/`, `/social/` and `/es/`, and add the figures to BASELINE.md.
2. **`/es/` first byte.** It measured 1.05–1.5 s once on the local preview and about 0.1 s when
   re-measured. Confirm on production with a fresh and a conditional (304) GET, as AGENTS.md
   rule 14 asks.
3. **Cost after cookie consent** (GA4, Clarity, the Meta pixel, Metricool) wasn't measured. It
   needs a browser that accepts the consent bar against production.

## Opportunities that need a decision

4. Rewrite the home page's Discord card without Svelte, removing the 30 KB runtime and the site's
   only framework dependency. It changes a shipped component.
5. 480 px thumbnail variants with `srcset` for the `/social/` video grid.
6. AVIF for the two hero images. sharp already supports it, so there's no cost.
7. Check and remove the 43 image files (3.9 MB) named by no page (IMAGE_AUDIT.md).
8. Remove `cloudflareinsights.com` from the creator site's CSP `connect-src`. It's unused there.
   This is a security-header change.
9. Profile `dev/` and `retro-static/` the same way. Retro has no build, so only its pages would be
   measured.
10. Responsive checks at 1920, 2560 and 3440 px. The suites stop at 1440; `measure-routes.mjs`
    takes widths, so adding them is a small change.
