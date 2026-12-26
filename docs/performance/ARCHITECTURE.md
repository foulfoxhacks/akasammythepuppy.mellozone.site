# Delivery architecture (creator site)

```
src/ (Astro pages, page-source HTML, data)  ─┐
public/ (assets, minified CSS from src/styles) ─┤
                                              ▼
prebuild   dependency inventory → autopost queue and cards → feed images → video thumbnails
           → sitemaps → minify CSS
build      astro build (static HTML; one Svelte island: the home page's Discord card)
postbuild  responsive media (WebP widths, cached) → finalize HTML → translations (7 languages)
           → platform links → build stamp → optimize-delivery (per-page CSS: prune, merge,
             split themes, cached by selector signature) → fingerprint scripts → CSP hashes
           → console report
                                              ▼
dist/ ──► creator Worker (worker/src/worker.js): static assets, security headers and CSP,
          robots, redirects, the admin console's sign-in and its forwarded paths, APIs,
          and the site clock (autopost, social feed, metrics)
```

- **One stylesheet request per page.** `optimize-delivery.mjs` keeps only the rules a page can use,
  merges them in link order, and moves light and high-contrast theme rules into sheets loaded only
  for that theme.
- **Scripts:** three site scripts, all `defer` and fingerprinted by content. Page-specific scripts
  load only on their pages. Inline scripts are allowed by CSP hash, never `unsafe-inline`.
- **Images:** every `<img>` has its size. Heroes have responsive widths. Thumbnails and the video
  archive are lazy WebP.
- **Third parties** wait for consent or a click (THIRD_PARTY_AUDIT.md).
- **Rule of thumb:** a new step that touches every page has to be cached or linear. The build
  profile is the check (BUILD_PROFILE.md).

The developer site (`dev/`) and the retro site (`retro-static/`) are separate projects with their
own rules in AGENTS.md. They weren't profiled in this pass (REMAINING_BLOCKERS.md).
