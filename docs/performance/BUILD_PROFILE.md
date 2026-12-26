# Build profile

`astro/tools/profile-build.mjs [label]` runs each command of `npm run build` (prebuild, build,
postbuild) on its own and records its wall time and peak resident memory. Memory is sampled from
`/proc` every 50 ms across the whole process tree. The container has no `/usr/bin/time`.
Results go to `astro/.astro/perf/<label>/build.json`; the copies here are in `data/`.

Runs, on the same 4-vCPU container and Node 22.24.0:

- **Cold:** `dist/`, `.astro/` (apart from the measurements) and `node_modules/.astro` and
  `.vite` deleted first.
- **Warm:** run straight after the cold build, with the caches in place.
- **After:** a warm build with the stylesheet cache in `optimize-delivery.mjs` (OPTIMIZATION_REPORT.md).

Install time wasn't profiled: `npm ci` needs the network, and this container's registry access goes
through a proxy, so its timing wouldn't represent CI or Workers Builds.

| Phase | Command | Cold ms | Warm ms | After ms | Peak RSS MB (cold) |
|---|---|---|---|---|---|
| prebuild | `node tools/dependency-inventory.mjs` | 68 | 58 | 60 | 0 |
| prebuild | `node tools/autopost-queue.mjs` | 77 | 77 | 77 | 0 |
| prebuild | `node tools/autopost-cards.mjs` | 78 | 77 | 73 | 0 |
| prebuild | `node tools/convert-feed-images.mjs` | 1173 | 31 | 1119 | 111 |
| prebuild | `node tools/convert-video-thumbs.mjs` | 43 | 38 | 36 | 0 |
| prebuild | `node tools/generate-sitemap.mjs` | 187 | 165 | 162 | 61 |
| prebuild | `node tools/minify-assets.mjs` | 418 | 397 | 392 | 120 |
| build | `astro build` | 2915 | 2877 | 3255 | 688 |
| postbuild | `node tools/responsive-media.mjs` | 4419 | 274 | 350 | 203 |
| postbuild | `node tools/finalize-html.mjs` | 395 | 363 | 482 | 59 |
| postbuild | `node tools/i18n.mjs apply` | 1187 | 1121 | 1375 | 116 |
| postbuild | `node tools/apply-links.mjs` | 33 | 32 | 34 | 0 |
| postbuild | `node tools/stamp-build.mjs` | 297 | 307 | 359 | 58 |
| postbuild | `node tools/optimize-delivery.mjs` | 25993 | 24628 | 3694 | 144 |
| postbuild | `node tools/fingerprint-scripts.mjs` | 317 | 300 | 282 | 56 |
| postbuild | `node tools/generate-csp.mjs` | 175 | 165 | 162 | 52 |
| postbuild | `node tools/admin-report.mjs` | 964 | 947 | 937 | 207 |
| **total** | | **38800** | **31912** | **12907** | |
v22.24.0 {"files":809,"bytes":36268131}

Output in every run: 809 files, 34.6 MB.

## Findings

1. `optimize-delivery.mjs` took **26.0 s of the cold build's 38.8 s**, and 24.6 s of the warm build.
   It parsed, pruned, merged, split by theme and minified every stylesheet separately for each of
   330 pages, though pages from one template give identical results. Fixed with a cache keyed on
   which of a sheet's selectors can match the page: **3.7 s, output byte-identical** (451 pages and
   stylesheets compared by SHA-256).
2. `responsive-media.mjs` is 4.4 s cold and near zero warm: it already caches in
   `.astro/media-cache`.
3. `astro build` is 2.9 s, with the highest peak memory at 688 MB. Nothing to change.
4. Everything else is under 1.2 s. `i18n.mjs apply` (1.1 s) and `admin-report.mjs` (0.95 s) are the
   next largest, and not worth the complexity of a cache now.
5. Peak memory never passed 700 MB, well inside Workers Builds' and GitHub runners' limits.

Bounded parallelism isn't needed: with the cache, the build is 12.9 s warm, and the remaining steps
depend on each other's output in order.
