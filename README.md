# AKASammyThePuppy creator site

The active site is the Astro project in [`astro/`](astro/). It builds to `astro/dist/` and deploys as the fresh Cloudflare Worker named `akasammythepuppy-creator-astro`.

The preserved pre-Astro release is in [`old/static-html-css-js/`](old/static-html-css-js/). It remains available as historical source and is not part of the active deployment.

## Active development

```powershell
cd astro
npm ci
npm run build
npm run test:worker
```

Run the dependency-free release audit with Python 3:

```powershell
py -3 tools/audit.py
```

For a local Worker preview:

```powershell
cd astro
npm run dev:worker
```

For the production Worker deployment:

```powershell
cd astro
npm run deploy
```

## Publishing

Blog entries belong in `astro/src/content/blog/`. Changelog entries belong in `astro/src/content/changelog/`. Both use Markdown frontmatter validated by the Astro content schemas and the release audit.

## Search policy

Canonical metadata, complete robots meta directives, `X-Robots-Tag` response headers, structured data, sitemaps, link validation, image dimensions, and first-party publishing metadata are enforced by the build and audit tools. No `robots.txt` is stored in the repository because the production Cloudflare configuration owns that response.
