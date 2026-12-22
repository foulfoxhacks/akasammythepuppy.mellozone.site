# foulfoxhacks.dev rebuild, December 2026

The working record of the ground-up rebuild of `dev/`: what was there, what was kept, the three
concepts considered, the one chosen, and the design system it produced. Branch
`rebuild/foulfoxhacks-dev`; the site as it was before the rebuild is tagged
`foulfoxhacks-dev-pre-rebuild` (origin/main at `85c6a20`, 2026-12-21).

## Phase 1: audit

### Repository

`dev/` is one of six projects in the `akasammythepuppy.mellozone.site` monorepo (`astro/` creator
site, `admin/` creator console, `dev/` this site, `retro-static/`, `social-poller/`, `gumroad/`).
`AGENTS.md` rules 1, 3, 7, 8, 10, 14 and 15–19 govern `dev/`. Workers Builds deploys `dev/` on every
push to `main`, which is why the rebuild lives on a branch: nothing reaches production until it is
merged.

### Architecture before the rebuild

| Layer | Files | Kept? |
| --- | --- | --- |
| Static Astro 7 build, `trailingSlash: 'always'`, per-page hashed CSP | `astro.config.mjs` | Kept, Svelte and Tailwind removed |
| Shared data read from `../astro` at build time | `src/lib/shared.ts`, `tools/copy-shared-assets.mjs` | Kept unchanged (rule 16) |
| Project directory joined with GitHub data | `src/lib/directory.ts`, `src/data/github-projects.json` | Kept unchanged |
| SEO, structured data, sitemap, llms.txt, feeds | `src/lib/seo.ts`, `src/lib/atom.ts`, `src/pages/*.ts` | Kept unchanged |
| Copy quoted from creator pages | `src/lib/profile.ts`, `src/lib/about.ts` | Kept unchanged (rule 16) |
| Content collections: blog (1), changelog (9), case studies (1) | `src/content/` | Kept, one changelog entry added |
| Worker: alias 301s, `/projects/` 301s, security headers, gzip, Spotify endpoint | `worker/src/` | Kept unchanged (the retro site reads the Spotify endpoint) |
| Presentation: layout, header, footer, cards, 2,183-line global stylesheet | `src/layouts`, `src/components`, `src/styles` | **Replaced** |
| Svelte islands: Discord presence, Spotify ticker, display settings | `src/components/*.svelte` | **Replaced** by small TypeScript modules |
| Checks: 129 built-page tests, 17 Worker tests | `tools/test-built.mjs`, `tools/test-worker.mjs` | Kept; browser tests added |

### Public routes (all preserved at the same address)

`/`, `/about/`, `/tools/`, `/tools/<slug>/` (6), `/tools/<slug>.md`, `/tools/<slug>/releases.xml`,
`/releases/`, `/releases.xml`, `/contribute/`, `/case-studies/`, `/case-studies/furry-con-archives/`,
`/blog/`, `/blog/building-foulfoxhacks-dev/`, `/changelog/` and 9 entries, `/rss.xml`,
`/sitemap.xml`, `/llms.txt`, `/robots.txt`, `/.well-known/security.txt`, `/404`. The Worker's
`/projects/*` → `/tools/*` 301s stay. No route changes, so no new redirects are needed.

### Projects (from `astro/src/data/projects.json`, reviewed records)

| Slug | Category | Status | Media |
| --- | --- | --- | --- |
| seo-index-variscripts | Web diagnostics | Source release · v1.4.0 in README | Workbench screenshot |
| pearconnect | Streaming tools | Beta · v0.3.0-beta.5 | Desktop screenshot |
| tikcord | Streaming tools | Released · v1.0.1 | Presence screenshot (731 × 496) |
| unitycord | Editor integrations | Source integration · release tag | Integration diagram |
| rank-math-nextjs | Web diagnostics | Source port · no published GitHub release | Local dashboard screenshot |
| sdrnova-t25 | Radio & SDR | Pre-release · v0.4.2 | Architecture diagram |

Every field shown on the rebuilt pages comes from these records or from GitHub's data in
`github-projects.json`. Nothing about a project was written for the rebuild.

### Media

Project screenshots and diagrams, the logo, favicons, the social card and Atkinson Hyperlegible
live in `astro/public/assets/` and are copied in by `npm run shared:assets`; originals are never
edited. `ProjectImage.astro` builds AVIF/WebP derivatives at build time. The logo is the creator
site's illustrated fox; the rebuild keeps it as the favicon, social card and About portrait, and
adds a geometric insignia of its own for the site's identity (below).

### Administration

`dev/` never had an administration panel. The repository's only admin console is `admin/`, which
belongs to akasammythepuppy.me; on Sammy's instruction (2026-12-21) it is left untouched.

### Dependencies before

Runtime: `astro`, `@astrojs/svelte`, `svelte`, `@fontsource-variable/bricolage-grotesque`,
`@fontsource-variable/inter`, `@fontsource/jetbrains-mono`. Dev: `tailwindcss`,
`@tailwindcss/vite`, `wrangler`, five `@foulfoxhacks/ametherian-*` packages.

### Limits found

- The local `node_modules` was stale and the build failed until `npm ci`; after it, the old site
  built 24 pages and passed 129 + 17 tests.
- `npm run preview` needs `workerd`, whose install script `allowScripts` does not list for the
  current version; browser checks therefore run against `astro preview` (static `dist/`), and the
  Worker keeps its own unit tests.

## Phase 2: three concepts

### A. Routing sheet

The site as a machine-shop traveller: every page a numbered operation sheet, projects as work
orders, a paper-and-graphite palette, a condensed grotesk set like stamped labels. WebGL: a slowly
turning lathe stock that is cut, pass by pass, as the visitor scrolls. Strong process story, but a
light, printed look fights the dark materials the brief asks for, and the lathe reads as a
generic "manufacturing" metaphor rather than as FoulFoxHacks.

### B. Signal room

A dark radio-room: SDR waterfall textures, phosphor accents, oscilloscope traces between
sections, a WebGL spectrum terrain that reacts to the pointer. Ties to SDRNova and streaming
tools, but it describes one project, not the practice, and waterfall-and-glow is close to the
"random glowing" look the brief rejects.

### C. Exploded view (chosen)

Grounded in Sammy's own sentence on the About page: *"I enjoy discovering how something works,
taking it apart, and realizing I could probably build my own version."*

- **Subject.** The FoulFoxHacks insignia: an abstract fox mask built from flat machined plates
  (ears, brow, cheeks, muzzle). It is never a mascot: it is a part assembly.
- **Environment.** Obsidian void, a drafting-table floor engraved with a fine grid, slow dust
  in a raking light.
- **Camera.** Three-quarter, slightly low, like a product photograph; pulled back on phones.
- **Light.** One raking copper key from the upper left, a cold silver rim, and a scan beam that
  sweeps the assembly now and then, leaving the plate edges drawn as linework where it passes.
- **Materials.** Brushed metal plates (procedural streaks along each plate), one copper plate.
- **Movement.** Scrolling the opening section takes the assembly apart into an exploded view.
- **Interaction.** The plates are the six projects. The opening section holds a bill of materials
  (a real, linked list of the projects); pointing at a row lifts its plate, pointing at a plate
  lights its row.
- **Page relationship.** The same plate geometry, as 2D linework, is the header mark, the
  fallback image and each project page's "part drawing", so the WebGL scene and the static pages
  share one source (`src/lib/insignia.ts`).
- **Desktop / mobile.** Desktop: scene right, parts list left. Phone: scene above at a lower
  pixel ratio with fewer particles, parts list below.

Why C: it is the only one of the three whose central image comes from the site's own words, it
makes the projects the subject of the WebGL rather than decoration beside them, and its drawing
language (callouts, part numbers, dimension lines) gives the documentation pages a natural,
quiet vocabulary that needs no effects.

## Design system

See `src/styles/tokens.css` (the single source) and the comments there.

- **Type.** Archivo (variable width and weight) for display and interface; Source Serif 4
  (optical sizes) for long reading; JetBrains Mono for code, part numbers and data. Atkinson
  Hyperlegible replaces all three when a visitor picks the readable font.
- **Colour.** Obsidian, carbon, graphite, silver, paper-white text, copper and amber as the
  material accents, one cold "phosphor" accent reserved for focus and live states.
- **Shape.** Square corners, 1 px hairlines, no shadows-as-decoration, no pills.
- **Motion.** GSAP for the wordmark, scroll-scrubbed dimension lines and the exploded view; CSS
  for hover and focus; cross-document view transitions between pages; all of it off under reduced
  motion.

## Results (December 21, 2026, measured locally)

All figures come from the built site served by `astro preview` on this machine, in Chrome, with a
cold cache per page (`npm run capture`). They are local measurements, not field data: no network
throttling, no CDN, no compression (the preview serves files uncompressed; Cloudflare compresses in
production).

### Tests

| Suite | Result |
| --- | --- |
| `npm run test:built` (SEO, structure, links, sitemap, feeds) | 134 / 134 pass |
| `npm run test:worker` (redirects, headers, caching, Spotify endpoint) | 17 / 17 pass |
| `npm run test:browser` (Chrome, Playwright + axe-core) | 106 / 106 pass |

The browser suite opens all 24 routes. For each it checks for console errors, failed requests and
serious or critical axe violations (none were found), and for horizontal overflow at 375, 768 and
1440 px. It then checks internal links, the 404 status, the skip link, the phone menu (focus trap
and Escape), the display settings surviving a reload, the copy buttons, the WebGL scene rendering
(0 textures), the fallback with WebGL disabled, the page without JavaScript, and reduced motion.

### Load (desktop 1440 × 900 and phone 375 × 812)

| | Home | Inner pages |
| --- | --- | --- |
| LCP | 264 ms desktop, 276 ms phone (hero paragraph) | 116–256 ms |
| CLS | 0.045 desktop, 0 phone | 0 to 0.03 |
| Script transferred | 200 KB before the scene loads | 2.9 KB |
| Fonts transferred | 215 KB | 163 KB (Archivo with its width axis, Source Serif 4 by weight, JetBrains Mono) |

The home scene's chunks (raw / gzip -9): `stage` (three.js and the scene) 582 KB / 145 KB, GSAP
70 KB / 27 KB, ScrollTrigger 43 KB / 17 KB. They load on idle, only on the home page, once the scene
is near the screen. In the browser pane the scene used 14 draw calls, 302 triangles, 4 programs and
0 textures.

### Independent review

A separate reviewer agent inspected screenshots of 13 pages at both sizes, plus scripted states
(mid-explode, light theme, the phone menu, the display dialog), and listed 22 findings. Fixed: the
colliding callouts (now part numbers with short leaders and end dots, the name shown on focus), the
strong scan band, the decorative dust and glowing floor, the unsourced stats row, the provenance
note and the duplicated About story on the home page, the phone wordmark overflowing its gutter,
the part-drawing leaders, the light theme in the scene, the menu's close glyph, the dialog height,
the focus-ring radius, the phone section rules, and the length of note lines.

Kept, with reasons:
- The wordmark sits at the foot of the desktop title block. Within a 900 px window it is above the
  fold.
- The Releases breadcrumb is the original site's structured-data trail.
- The Blog index and the screenshot captions are existing content and an existing route.
- The Lifecycle underline is a real link.

Two findings came from the capture method, not the site: a "500 px gap" (full-page screenshots
resize the viewport) and a teal tint (sub-pixel text fringing; the computed colour is neutral grey).

### Not verified

- Safari and Firefox (only Chrome was tested), real phones and GPUs, field Core Web Vitals.
- The page through the Worker (`npm run preview`, needs `workerd`, which `npm ci` did not install
  here because its install script is blocked by the local npm policy).
- Screen readers. Only axe and keyboard checks were run.

## Revision, 2026-12-22

Sammy asked for the design to stop describing itself. The bill of materials, the plate labels and
callouts, and the per-project plate drawings were removed; the mask stays as a picture. The opening,
"How I work" and the project collection now use Sammy's own words from the GitHub profile. See the
changelog entry "In Sammy's words, with every project".
