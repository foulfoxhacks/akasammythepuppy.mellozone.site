# V15 audit remediation

V15 responds to the current SEOoptimer, Lighthouse, and PageSpeed findings without adding tracking or fake local-business signals.

## Implemented

- Expanded the homepage title to a descriptive 59-character title.
- Kept each page title distinct and tightened Community/Connect metadata.
- Added static H3 structure to the three project routes while preserving visual styling.
- Expanded useful homepage copy from the previous short landing-page footprint without turning it into filler.
- Added meaningful alt text to the hero, Discord presence avatar, and links imagery; intentionally decorative brand marks retain `alt=""` and `role="presentation"`.
- Added a 600px mobile hero and media-specific preload so mobile no longer preloads the landscape hero before displaying the portrait hero.
- Batched scroll-header DOM writes in `requestAnimationFrame` to avoid the prior read-after-write forced-reflow pattern.
- Minified the shared CSS while keeping one stylesheet request.
- Preserved deferred JavaScript, lazy below-fold imagery, explicit image dimensions, canonical tags, ProfilePage/Person/WebSite schema, llms.txt, Markdown alternates, and the V14 footer/sitemap cleanup.

## Audit findings intentionally not implemented

- **Local business address/phone/schema:** this is a personal creator site, not a storefront or local business. Inventing local-business data would be incorrect and could expose private information.
- **Facebook Pixel:** unnecessary third-party tracking and an avoidable performance/privacy cost.
- **Google Analytics:** Cloudflare Browser Insights is already detected by the audit. Adding another analytics library only to satisfy a scanner would add network work.
- **LinkedIn:** no verified canonical LinkedIn URL is included until one is explicitly confirmed.
- **Friendly URL rewrite:** `.html` URLs are valid and already indexed/canonicalized. Migrating to extensionless routes solely for an audit score would create a site-move problem with little search benefit.
- **SPF/DMARC:** these are DNS/email-authentication records, not HTML fixes. They must be configured for the domain that actually sends mail and matched to its mail provider.
- **Backlinks:** genuine referring domains cannot be manufactured in site code. The correct next step is profile/community/editorial outreach, not synthetic links.

## Hosting note

The repository still includes long-lived cache directives for versioned CSS/JS. If the live host is GitHub Pages behind Cloudflare, `_headers` may not control the final browser cache TTL. Remaining Lighthouse cache-lifetime warnings should be fixed with a Cloudflare cache/header rule at the serving layer rather than by duplicating CSS or inlining the whole stylesheet.
