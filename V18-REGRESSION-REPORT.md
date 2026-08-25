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
