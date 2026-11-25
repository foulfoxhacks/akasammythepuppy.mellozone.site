# Platform marks

Connect's inline platform marks use SVG paths from [Simple Icons](https://github.com/simple-icons/simple-icons), distributed under [CC0-1.0](https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md). Existing YouTube, TikTok, Instagram, and Bluesky marks are reused from the site's local assets. Brand marks remain the property of their respective owners and identify the linked official profiles; no affiliation is implied.

The vectors are embedded directly in HTML. No icon font, remote icon request, or browser icon library is required.

# Readable font

The Display settings "Readable font" option uses [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), Copyright 2020 Braille Institute of America, Inc., licensed under the [SIL Open Font License 1.1](https://openfontlicense.org/). The Latin regular and bold `.woff2` files in `public/assets/fonts/` come unmodified from the [`@fontsource/atkinson-hyperlegible`](https://www.npmjs.com/package/@fontsource/atkinson-hyperlegible) 5.3.0 package and are served from this site; they load only when a visitor turns the option on.

# Ametherian

The build and maintenance tools in `tools/`, and two parts of the Worker, use packages from [Ametherian](https://github.com/foulfoxhacks/Ametherian-NodeJS), Copyright 2026 FoulFoxHacks, licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0): `@foulfoxhacks/ametherian-frontmatter` reads the blog and changelog frontmatter for the sitemap; `@foulfoxhacks/ametherian-http` makes the tools' requests to outside services (`tools/lib/http.mjs`); and `@foulfoxhacks/ametherian-core`, `-guard`, `-resilience` and `-schema` support them. Each package is installed unmodified from the GitHub release `v0.1.0-build.5`, checked against that release's `SHA256SUMS`, and carries its own `LICENSE` and `NOTICE` files. `ametherian-http`'s edge build and the packages it needs are also bundled into the site's Worker, for the admin console's feed import and its commits to GitHub. No Ametherian code is sent to visitors' browsers.

It replaces [gray-matter](https://github.com/jonschlinkert/gray-matter) (MIT), which the sitemap generator used until 2026-11-25.
