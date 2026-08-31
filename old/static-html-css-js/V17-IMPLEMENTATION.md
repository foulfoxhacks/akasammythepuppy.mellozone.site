# V17 implementation summary

V17 adds a privacy-aware Meta Conversions API direct integration and the search/discovery infrastructure proposed after the V16 audit.

## Meta

- Pixel ID remains `1366628518782776`.
- Browser Pixel and server CAPI use the same event name + `event_id` for deduplication.
- Active events: `PageView`, `ViewContent`, and `Contact`.
- Future hooks exist for `Lead`, `Subscribe`, `Search`, and `LeadSubmitted`, but are not fired without a real matching action.
- Meta access token is a Cloudflare Worker secret only.
- GPC / DNT requests skip the Meta event path.

## Edge/search

- Cloudflare Worker provides real 301s for `.html` migration routes.
- Markdown mirrors get `X-Robots-Tag: noindex, follow` and HTTP canonical links.
- Versioned CSS/JS gets immutable cache headers.
- Known crawler visits are emitted to Cloudflare Worker logs.
- IndexNow runs automatically after changed canonical URLs are pushed.
- Optional Search Console URL Inspection watchdog is included.
- `/live/` is a stable watch page with optional Twitch live-state automation, `VideoObject` + `BroadcastEvent`, video sitemap updates, and Google Indexing API notifications on live-state transitions.

## Structured data

- Canonical pages retain breadcrumb markup.
- `primaryImageOfPage` is supplied across the canonical page set.
- Person/ProfilePage imagery now includes 1:1, 4:3, and 16:9 identity images.
