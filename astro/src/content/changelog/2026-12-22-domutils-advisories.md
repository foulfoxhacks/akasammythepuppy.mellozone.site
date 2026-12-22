---
title: "Patched domutils under the site's build tools"
summary: "Both sites' builds now use domutils 4.1.2, which fixes six high-severity advisories published on December 22, 2026, so the release checks pass again."
date: 2026-12-22
slug: domutils-advisories
category: security
keywords:
  - security
  - dependencies
  - npm audit
---

On December 22, 2026, six high-severity advisories were published against domutils 4.0.2 and earlier: deeply nested or very wide documents could make it use excessive CPU, take quadratic time or overflow the call stack. The site does not call domutils itself. It arrives through Astro's SVG optimizer (Astro → svgo → css-select → domutils), and only ever reads the site's own SVG files at build time, so no visitor could reach it.

The release checks for this site and for foulfoxhacks.dev run `npm audit` on the production dependencies and stop at any high-severity issue, so both failed from that day. No version of css-select that svgo accepts uses a patched domutils yet, so both projects now pin domutils to 4.1.2 with an npm override (`package.json`, `overrides`). svgo's selector plugins were checked against the new version, and the audit reports no vulnerabilities.

## Checks

- `npm audit --omit=dev --audit-level=high`: no vulnerabilities, in `astro/` and `dev/`.
- `npm run test:delivery` 266 passed, `npm run build`, `npm run test:worker` 431 passed, `npm run test:built` 2887 passed, and `tools/audit.py` passed (153 canonical pages).
