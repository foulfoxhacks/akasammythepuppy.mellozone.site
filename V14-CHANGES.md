# V14 changes

## Agent and LLM discovery

- Rebuilt `llms.txt` to match the current llms.txt v2 proposal.
- Added clean Markdown companions: `index.md`, `about.md`, `work.md`, `community.md`, `schedule.md`, `connect.md`.
- Added `rel="alternate" type="text/markdown"` and `rel="describedby"` links on every indexable HTML page.

## Sitemap

Every canonical HTML URL now contains `lastmod`, `changefreq`, and `priority` while preserving the existing image sitemap entries.

| URL | changefreq | priority |
| --- | --- | ---: |
| `/` | weekly | 1.0 |
| `/about.html` | monthly | 0.85 |
| `/work.html` | weekly | 0.90 |
| `/community.html` | weekly | 0.90 |
| `/schedule.html` | daily | 0.80 |
| `/connect.html` | monthly | 0.80 |

`lastmod` is the meaningful freshness signal for Google. `changefreq` and `priority` are retained for sitemap-protocol completeness and other consumers.

## Layout consistency

- Replaced every HTML footer with one exact shared component.
- Unified Home/inner/404 footer navigation, brand, copyright, and HTML5 UP attribution.
- Added consistent mobile footer stacking and two-column link layout.
- Added scroll offset for anchored sections below the fixed header.
- Added text balancing/pretty wrapping and small-screen smoothing for Connect and Schedule.

## Assets and caching

- Shared frontend assets are now `site-v14.css` and `site-v14.js`.
- `_headers` and `.htaccess.example` now describe long-lived caching for fingerprinted CSS/JS and 30-day image caching.
- HTML and generated feed JSON remain revalidated.

Note: GitHub Pages does not natively consume Netlify/Cloudflare-style `_headers`; verify the actual live response headers at the hosting/CDN layer if Lighthouse continues to flag cache lifetime.
