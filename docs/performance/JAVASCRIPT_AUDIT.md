# JavaScript audit

From `dist/` after the build, and the route measurements (BASELINE.md). Sizes are bytes as built
and gzipped at level 9.

| Script | Built | Gzip | Loaded by |
|---|---|---|---|
| `site-v18.min.*.js`: navigation, display preferences, the live badge, small widgets | 24,453 | 8,304 | 330 pages, `defer` |
| `site-analytics.min.*.js`: cookieless first-party counts | 9,093 | 3,960 | 94 pages, `defer` |
| `site-motion.min.*.js`: reveal on scroll, honours reduced motion | 877 | 550 | 242 pages, `defer` |
| `_astro/client.*.js`: Svelte runtime | 29,857 | 11,671 | the home page, once the Discord card is visible (`client:visible`) |
| `_astro/LanyardPresence.*.js`: Discord presence card | 4,501 | 2,288 | the home page, with the runtime |
| `_astro/PlatformContent…js` | 8,796 | 3,448 | platform content pages |
| `_astro/media-kit…js` (two chunks) | 13,951 | 5,650 | `/media-kit/` |
| `live-alerts`, `guestbook`, `report-form` | 2,500–2,900 each | 1,300 each | only the pages with those forms |

- Already split by route: scripts are per page, deferred and fingerprinted, and none load on pages
  that don't use them. Nothing blocks first render; the inline head script (display preferences,
  about 10 KB with JSON-LD and the CSP-hashed snippets) is the only script before paint.
- **The one framework dependency is Svelte**, for a single island: the home page's Discord presence
  card, about 34 KB with its runtime (14 KB gzipped). Rewriting that one card as a small plain
  script would remove the runtime from the site. It isn't a framework migration, but it changes a
  shipped component, so it is listed as an opportunity (REMAINING_BLOCKERS.md), not done here.
- **Long tasks:** the home page had the most on mobile at 4× CPU (320 ms cold, 32 ms warm). Since
  the warm figure is small, it is mostly parsing and compiling on first load. The card's runtime
  loads only once the card scrolls into view, so it doesn't delay first paint.
- No third-party script runs before consent or a click, except the home page's Discord card, which contacts Lanyard once it scrolls into view (THIRD_PARTY_AUDIT.md).
