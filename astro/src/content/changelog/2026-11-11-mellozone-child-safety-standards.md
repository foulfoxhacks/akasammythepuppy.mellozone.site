---
title: "Mello Zone child safety standards"
summary: "A public child safety standards page at /mellozone/safety/ says plainly that sexual abuse and exploitation of children are never allowed, and how to report it."
description: "Mello Zone's child safety standards page sets out the prohibitions on child sexual abuse and exploitation and the routes for reporting it."
searchTitle: "Child safety standards"
date: 2026-11-11
slug: mellozone-child-safety-standards
keywords:
  - child safety
  - CSAE
  - CSAM
  - reporting
  - Mello Zone
  - NCMEC
---

Sammy asked for a child safety standards page that states the prohibitions on child sexual abuse and
exploitation (CSAE) and the reporting mechanisms, to link from the Mello Zone app's Play Store
listing.

## The page

It lives at [akasammythepuppy.me/mellozone/safety/](/mellozone/safety/) and is linked from the
**Community safety** section of [Trust and safety](/trust/).

## What it says

- Mello Zone and Sammy's spaces are 18+, and there is no place for anyone under 18.
- CSAE and CSAM are prohibited in every form, including drawings, computer-generated and AI-generated
  images, and links to them. So are grooming, sextortion, trafficking and using the spaces to reach a
  child.
- "It was a joke", "it was fiction", "it was AI" and not knowing someone's age are not defences.
- Reporting routes: NCMEC's CyberTipline, the hosting platform's report button, and the site's
  [report form](/report/) so the account is removed from Mello Zone. Emergency services first when a
  child is in immediate danger.
- People are told not to download, forward or investigate the material, because that destroys
  evidence and harms the child.
- What happens next: content removed, account banned without warning, evidence preserved, reports
  passed to NCMEC and law enforcement, and no appeal for a CSAE ban.
- A section for parents and guardians.

## Where it lives

Sammy asked for the page on his own site, at `/mellozone/safety/`, rather than only on
`mellozone.site`. The community's own standards and safety pages remain on `mellozone.site`; this
page is the public standard the app listing can point to.

## Updated November 12

A review against Google Play's child safety requirements found the page never named the app or said
how to report from inside it. It now says it is the published standard for the Mello Zone app on
Google Play, lists the app (`com.foulfoxhacks.mellozone`) and mellozone.site among the places it
covers, and gives the in-app route: the app's menu, **Report a concern** under Safety and help, which
opens Mello Zone's report form. Mello Zone's own report form and its Safety Center on mellozone.site
are linked beside this site's report form.

## Play Console

The listing's child safety standards field should point at
`https://akasammythepuppy.me/mellozone/safety/` once this release is live. Entering it is a Play
Console step for Sammy's Google account, not something the site can do.

## Verification

- `npm run build` builds `/mellozone/safety/` with one H1, a self-canonical, complete index/follow
  directives and WebPage and BreadcrumbList structured data.
- The route is in `public/sitemap.xml`, `tools/route-lastmod.mjs`, the Worker's indexable-path
  policy, the page keyword map and the release audit's route inventory.
- `tools/indexing-surface.json` was updated deliberately for the new route and its sitemap entry.
- `npm run test:delivery`, `npm run test:worker`, `npm run test:built` and `tools/audit.py` pass.
- The browser and accessibility suites are run against `npm run preview` before release.
