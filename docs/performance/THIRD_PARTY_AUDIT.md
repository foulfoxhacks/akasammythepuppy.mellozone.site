# Third-party audit

## What loads, and when

| Third party | When it loads | Where it's decided |
|---|---|---|
| Cookie consent library (self-hosted, `assets/vendor/cookieconsent/3.1.0/`) | Only when there's something to ask, or the visitor opens Cookie choices | `public/assets/js/site-analytics.js` |
| Google Analytics 4 (`googletagmanager.com`) | After the visitor accepts Analytics | same |
| Microsoft Clarity (`clarity.ms`) | After the visitor accepts Analytics | same |
| Metricool visit pixel | After the visitor accepts Analytics | same |
| Meta pixel (`connect.facebook.net`) | After the visitor accepts Marketing; server-side events also go through `/api/meta/events` | same, and the Worker reads `cc_cookie` |
| Sentry browser SDK (self-hosted, reports to `ingest.us.sentry.io`) | Error reporting, per the consent rules in the same file | same |
| Lanyard (`api.lanyard.rest`, HTTPS and WebSocket) | The home page's Discord presence card, once it scrolls into view | `src/lib/lanyard-presence.js` |
| Furry webring widget (`furryring.neocities.org`, two deferred scripts) | On first load of `/buttons/` only; disclosed in the privacy policy | `src/page-source/buttons.html` |
| YouTube (no-cookie), TikTok and Instagram players | After a click on a watch page's play button | `src/pages/social/videos/[slug].astro` |

- Nothing optional loads when the browser sends **Global Privacy Control or Do Not Track**: no
  analytics, no pixels.
- The script also skips all of them on a local preview (`localhost`, `127.0.0.1`). The route
  measurements ran against a local preview with no consent given, so they show **no third-party
  requests on any of the 21 routes measured**. `/buttons/` wasn't among them; it loads the webring widget for every visitor, and `tools/test-performance-budget.mjs` allows that one by name. That is the true first load for a visitor who hasn't consented, not a
  measurement of a visitor who has.
- Fonts are self-hosted: two WOFF2 files, 34 KB.

## Findings

- `cloudflareinsights.com` is allowed in the CSP's `connect-src`, but no page of the creator site
  loads the beacon. It only runs on the retro site, which has its own policy. Removing it from this
  site's CSP is a safe tightening, but it changes the security headers, so it's listed in
  REMAINING_BLOCKERS.md rather than done here.
- **Not measured: the cost after consent.** That needs a browser that accepts the cookie bar against
  the production site, which wasn't reachable from this session.
