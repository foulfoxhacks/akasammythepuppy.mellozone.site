# AKASammyThePuppy creator site

Canonical production site: **https://akasammythepuppy.me/**

This repository contains the source for Sammy The Femboy Puppy's creator website. The active implementation is the Astro project in [`astro/`](astro/).

The repository's historical name may still contain the former `akasammythepuppy.mellozone.site` hostname. That repository name is not the site's canonical identity. Production metadata and deployment configuration must use `akasammythepuppy.me`.

## Active implementation

```text
astro/
```

Build output:

```text
astro/dist/
```

Production Worker:

```text
akasammythepuppy-creator-astro
```

## Active development

```powershell
cd astro
npm ci
npm run build
npm run test:worker
```

Dependency-free release audit:

```powershell
py -3 tools/audit.py
```

Local Worker preview:

```powershell
cd astro
npm run dev:worker
```

Production deployment:

```powershell
cd astro
npm run deploy
```

## Publishing

Creator blog entries:

```text
astro/src/content/blog/
```

Changelog entries:

```text
astro/src/content/changelog/
```

Both use Markdown frontmatter validated by the Astro content schemas and release audit.

## Search / identity policy

The canonical creator origin is:

```text
https://akasammythepuppy.me
```

Active production surfaces should agree on that origin, including:

- Astro `site`
- canonical links
- `og:url`
- structured-data `url` / `@id`
- sitemap URLs
- CNAME / deployment host
- `Link` headers where used
- social-profile identity links
- IndexNow URL inventory
- Search Console URL checks
- Markdown/LLM-readable canonical references

The active Astro configuration and active CNAME use `akasammythepuppy.me`.

## Historical source

The preserved pre-Astro release is stored under:

```text
old/static-html-css-js/
```

That directory is historical source and is **not** part of the active deployment. It intentionally contains records of the former subdomain.

Do not use the archived files as current canonical/search configuration.

If this repository is ever made public, consider whether the archive should remain in Git history only rather than on the default branch, because code search can surface the former hostname even when production is correct.

## Creator identity

Canonical creator website:

https://akasammythepuppy.me/

Creator projects and skills:

https://akasammythepuppy.me/work/

Canonical Mello Zone community property:

https://mellozone.site/
