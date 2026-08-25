# V17 audit remediation

V17 addresses the actionable items from the second SEOoptimer pass while protecting the existing Lighthouse/PageSpeed profile.

## Implemented

- Clean canonical routes: `/about/`, `/work/`, `/community/`, `/schedule/`, `/connect/`.
- Legacy `.html` entry points are noindex compatibility stubs; `_redirects` provides true 301 rules on compatible hosts.
- Homepage title and description now align with Sammy The Femboy Puppy, creator, VRChat, Mello Zone, and community search intent.
- Homepage community H2 now names Mello Zone directly.
- Homepage static explanatory copy expanded beyond the previous ~670-word audit result with useful creator, VRChat, community, streaming, and development context.
- Both homepage `site-logo-96.webp` instances now have non-empty alt attributes while the decorative brand logo remains inside an `aria-hidden` wrapper.
- Google Tag Manager `GTM-WTGQCKMT`, Microsoft Clarity `y7m4r2kc59`, and Meta Pixel `1366628518782776` are installed. Their network scripts are scheduled after window load and browser idle time to protect FCP/LCP/TBT as much as practical.
- GTM and Meta Pixel noscript fallbacks are included.
- Shared asset URLs and feed fetches are root-relative so directory routes work correctly.
- Sitemap, canonical, Open Graph, structured data, nav, breadcrumbs, Markdown mirrors, and internal links now point to the clean routes.

## Intentionally not implemented

### AMP
AMP is not required for Google Top Stories eligibility and is not needed for this already-fast static creator site. Adding a parallel AMP surface would create duplicate maintenance for no clear search benefit.

### LocalBusiness address/phone schema
The creator site is not a local storefront. Inventing a public street address or LocalBusiness schema would be semantically wrong and would expose unnecessary personal information.

### LinkedIn
No profile is added until a canonical public URL is intentionally supplied.

### DMARC/SPF
These are DNS/email-authentication controls, not HTML fixes. They should be configured for the domain actually used to send mail, not fabricated on the creator subdomain to satisfy a webpage scanner.

### Backlinks
Referring domains cannot be created honestly in page source. Authority must come from real profiles, editorial coverage, community references, and other sites choosing to link here.

## Clean-URL hosting note
`_redirects` works on hosts that support that format. If the site remains GitHub Pages behind Cloudflare, configure equivalent Cloudflare Redirect Rules for true edge-level 301 responses from the old `.html` URLs. The included HTML stubs keep old bookmarks usable until that is done.
