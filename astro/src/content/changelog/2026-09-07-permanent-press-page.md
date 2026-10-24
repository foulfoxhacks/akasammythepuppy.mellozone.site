---
title: "A permanent press and media page"
summary: "Find official creator bios, project links, profiles, downloadable media, credit guidance, and interview contact together at /press/."
date: 2026-09-07
slug: permanent-press-page
keywords:
  - Sammy The Femboy Puppy
  - press page
  - media kit
  - creator biography
  - official profiles
---

The creator site now has a permanent [press and media reference page](/press/) for journalists, podcasters, creators, and collaborators. It is separate from the blog and provides a focused destination to share when a homepage is not the right introduction.

## What is included

The page brings together a 62-word quick bio and a 185-word full bio, official creator names, areas of work, and links to five public software projects. It identifies Sammy as the founder of [Mello Zone Furry Community](https://mellozone.site/) and lists eight profile destinations, with WikiFur clearly described as a user page.

Four existing media files are available to download: a personal avatar render, profile artwork, the creator logo, and wide banner artwork. Credit instructions and permission guidance accompany the files; downloading does not grant unrestricted rights to third-party artwork or avatar assets.

## Publishing and access

The page uses the existing static HTML publishing pipeline, canonical URL, indexing headers, sitemap, and structured creator identity. It adds no media embeds or animation libraries. A [Markdown version](/press.md) is available alongside the canonical HTML page.

For coverage or interviews, use the [existing contact route](/connect/#contact).

## Release verification

### Original creator design restored

Press now shares the site's copper/gold accents, cream text, bold headings,
square media panels, bounded content width and responsive layout. The theme
color also matches the creator site. Approved biographies, original downloads,
identity markup and contact destinations were preserved; no claims or metrics
were added. The active media kit and its requested widgets use the same palette.
The approved-copy regression, 26-page build audit, Worker and delivery tests,
and eight desktop/mobile design and accessibility cases passed before release.
The eight design/accessibility cases also passed against the deployed pages,
with screenshots reviewed and no JavaScript exceptions detected. Production
indexing, discovery and 394 cache-response checks passed. The press page's
mobile Lighthouse sample scored 100 in Performance, Accessibility, Best
Practices and SEO, with 1.45-second LCP, zero blocking time and zero layout shift.
These are individual laboratory measurements rather than field guarantees.

### Profile identity and source-reference follow-up

The existing press page now declares `ProfilePage` with the same stable `Person` identity used by About. Its `sameAs` list matches the visible official profiles, including the supplied X handle. The approved bios and four media downloads are unchanged.

A new sources section distinguishes the self-published WikiFur profile, its userspace biography draft, first-party software evidence, and affiliated community context. The draft is linked as a work about Sammy, with its draft status explicit in structured data; it is not presented as independent coverage or added to `sameAs`. No unrelated platform accounts, reviews, or endorsements were added.

All five project names now link to their permanent project guides while retaining direct repository links. The Markdown companion carries the same source labels. These references support clear attribution and useful citations, not guaranteed rankings or an authority score. No external websites or profiles were edited.

Automated regression checks protect the shared identity, profile list, draft labeling, project links, approved bios, and original media downloads.

The follow-up passed the 24-page release audit, Worker tests, nine project/press checks, 16 delivery tests, and seven feed tests. Local browser verification passed all 24 routes at four viewport widths, with 48 automated accessibility scans and 48 JavaScript-failure checks. All 364 local fresh and cached HTTP checks passed. Automated checks do not replace manual assistive-technology review.

After deployment, all 24 canonical pages passed delivery checks, and all 364 production cache/header checks passed. The live press page measured 100 in all four Lighthouse categories, with 1.16-second LCP, 5 ms TBT, and zero layout shift. The unchanged About page measured 90 Performance and the press changelog entry 99; both scored 100 in the other categories. These are individual laboratory samples, not field metrics or a ranking guarantee.

The completed live browser sweep also passed all 24 routes, including 96 viewport checks and checks for console errors, hidden primary content, broken media, and cached indexing directives.

### Original press-page release

The production build and generated-site audit passed for all 17 canonical pages. Local and live browser checks covered responsive layouts, keyboard navigation, accessibility, media previews, and content without JavaScript. The live HTTP and cache audit passed 259 checks.

A mobile Lighthouse run on the live press page measured 97 Performance and 100 Accessibility, Best Practices, and SEO, with zero layout shift. These are laboratory results, not field performance or a guarantee of search indexing.
