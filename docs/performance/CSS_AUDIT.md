# CSS audit

- Stylesheets are edited at their source, `astro/src/styles/*.css`, and minified into
  `astro/public/assets/css/*.min.css` by `npm run minify:assets`. The site-wide sheet,
  `site-display.min.css`, is 206 KB (27.7 KB gzipped).
- **No page loads that sheet whole.** In postbuild, `tools/optimize-delivery.mjs` keeps only the
  rules whose classes and IDs can occur in each page: its markup, its inline scripts and every
  shipped script. It merges what's left into one render-blocking request per page, and moves the
  light and high-contrast theme rules into their own sheets, loaded only when that theme is
  chosen.
  - Measured: about 276 KB of stylesheet per page before pruning, 127 KB after (330 pages, from
    `.astro/delivery-report.json`).
  - Transferred per page: 13–22 KB.
  - 99 distinct page bundles serve the 330 pages.
- Lightning CSS against esbuild: the brief asks for a benchmark before any switch. esbuild's
  minifier takes well under a second in total, now that the stylesheet cache builds only 99
  bundles instead of 330. A faster minifier couldn't save more than that, so no switch was made
  and no benchmark was needed to decide it.
- The CSS build cost was elsewhere: re-parsing and pruning for every page. That is fixed
  (BUILD_PROFILE.md).
- Layout safety: shared `min-width: 0` and `overflow-wrap` guards (`src/lib/layout-safety.ts`)
  keep long names and links from widening a page. The text-fit, header-fit and layout-guard suites
  check 320 to 1440 px. They passed in this session, and found 0 px of overflow on every measured
  route.
