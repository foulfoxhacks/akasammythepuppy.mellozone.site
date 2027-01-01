// The site's own addresses: which pages are canonical, which old addresses the code redirects, and
// which files never reach the Worker. The Worker uses them to serve pages; the admin console imports
// this file at build time (redirects.js) to refuse a redirect that would hide one of them. So it
// imports nothing but the language list, which has no imports of its own.

import { localeOfPath } from '../../src/i18n/locales.mjs';
import { archiveNoindex } from '../../src/lib/search-inventory.mjs';

export const SITE_ORIGIN = 'https://akasammythepuppy.me';

export const INDEXABLE_PATHS = new Set(['/', '/about/', '/work/', '/community/', '/schedule/', '/live/', '/connect/', '/press/', '/privacy/', '/terms/', '/blog/', '/changelog/', '/projects/']);
INDEXABLE_PATHS.add('/media-kit/');
// Built from the core records (worker/src/records.js).
INDEXABLE_PATHS.add('/accounts/');
INDEXABLE_PATHS.add('/timeline/');
// The social archive (src/pages/social.astro), built from the packaged social snapshot.
INDEXABLE_PATHS.add('/social/');
// Sammy's own posts (src/pages/social/posts.astro), rendered in by the Worker (site-posts.js).
INDEXABLE_PATHS.add('/social/posts/');
for (const path of ['/trust/', '/stream-rules/', '/conduct/', '/mellozone/safety/', '/do-not-share/', '/report/', '/trust/gdpr/', '/trust/responsible-ai/', '/trust/coppa/', '/now/', '/avatars/', '/buttons/', '/guestbook/']) INDEXABLE_PATHS.add(path);

// The status pages (worker/src/status-pages.js), rendered by the Worker from D1 rather than built.
// The overview, archive, maintenance and methodology pages, each service and each incident are
// indexable; feeds, JSON, badges and paged archives are not.
export const STATUS_PAGE = /^\/status\/(?:|incidents\/|maintenance\/|methodology\/|services\/[a-z0-9]+(?:-[a-z0-9]+)*\/|incidents\/[a-z0-9-]{8,90}\/)$/;

export function isIndexablePath(pathname) {
  if (archiveNoindex(pathname)) return false;
  if (STATUS_PAGE.test(pathname)) return true;
  // A translated page is indexable only once its language is marked indexed: until someone fluent
  // has read it, it is served noindex (src/i18n/locales.mjs).
  const translated = localeOfPath(pathname);
  if (translated) return translated.locale.status === 'indexed';
  // A video's watch page is built from the video archive (src/pages/social/videos/[slug].astro).
  return INDEXABLE_PATHS.has(pathname) || /^\/(?:blog|changelog)\/[^/]+\/$/.test(pathname) || /^\/social\/videos\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(pathname);
}

/** A fixed page of the site in any language: one of INDEXABLE_PATHS, or its translation. */
export const isCanonicalRoute = (pathname) => INDEXABLE_PATHS.has(pathname) || Boolean(localeOfPath(pathname));

// Addresses that moved. A permanent redirect hands their inbound links and any search-engine
// record to the page that replaced them. tools/test-worker.mjs checks the redirects;
// tools/test-moved-paths.mjs checks against the build that every target is a real page and that
// no old address is still built as one. Redirects added from the console live in D1 instead
// (redirects.js); these stay in code because they are part of the site's history.
export const MOVED_PATHS = new Map([
  // English lives at the root; preserve inbound links to the former language prefix.
  ['/en/', '/'],
  // Cross-platform copies with the same distinctive caption and publication window.
  ['/social/videos/same-goals-different-methods-but-that-s-what/', '/social/videos/same-goals-different-methods/'],
  ['/social/videos/avoiding-accountability-instead-deflecting-i-saw-wrong-so/', '/social/videos/i-saw-wrong-so-i-called-it-out/'],
  // Served for about four hours on 24 October 2026 as a bare Markdown page, before the post
  // joined the blog collection under its own slug.
  ['/blog/2026-10-24-life-update-after-moving/', '/blog/life-update-after-streaming/'],
  // Until 29 December 2026 tools/submit-indexnow.mjs announced entries at their file names. These
  // are the ones whose slug is worded differently; datedEntryTarget below covers the rest.
  ['/blog/2026-11-07-a-new-chapter-creating-and-growing/', '/blog/new-chapter-creating-and-growing/'],
  ['/blog/2026-11-07-a-new-chapter-rebuilding-creating/', '/blog/new-chapter-creating-and-growing/'],
  ['/changelog/2026-08-23-creator-page-redesign/', '/changelog/creator-page-redesign-and-local-social-feed/'],
  ['/changelog/2026-08-25-portfolio-and-creator-systems/', '/changelog/portfolio-creator-systems-and-professional-evidence/'],
  ['/changelog/2026-08-29-creator-search-governance/', '/changelog/creator-search-identity-and-indexing-governance/'],
  ['/changelog/2026-08-31-astro-cloudflare-release/', '/changelog/astro-and-cloudflare-worker-release/'],
  ['/changelog/2026-09-05-rendering-resilience-and-static-social-feeds/', '/changelog/rendering-resilience-and-build-rendered-social-feeds/'],
  ['/changelog/2026-09-07-project-reference-hub/', '/changelog/developer-project-reference-hub/'],
  ['/changelog/2026-09-08-social-growth-router/', '/changelog/social-growth-router-on-connect/'],
  ['/changelog/2026-11-16-mellozone-hero-cta/', '/changelog/mellozone-18plus-hero-cta/'],
  ['/changelog/2026-11-26-mello-zone-control-registry/', '/changelog/mello-zone-control-integration-registry/'],
  // The developer guides moved to foulfoxhacks.dev, Sammy's developer site, in November 2026.
  // /projects/ stays here as the bridge to them.
  ['/projects/seo-index-variscripts/', 'https://foulfoxhacks.dev/tools/seo-index-variscripts/'],
  ['/projects/pearconnect/', 'https://foulfoxhacks.dev/tools/pearconnect/'],
  ['/projects/tikcord/', 'https://foulfoxhacks.dev/tools/tikcord/'],
  ['/projects/unitycord/', 'https://foulfoxhacks.dev/tools/unitycord/'],
  ['/projects/rank-math-nextjs/', 'https://foulfoxhacks.dev/tools/rank-math-nextjs/'],
  ['/projects/sdrnova-t25/', 'https://foulfoxhacks.dev/tools/sdrnova-t25/'],
  ['/projects/furry-con-archives/', 'https://foulfoxhacks.dev/case-studies/furry-con-archives/']
]);

// Old links may name the directory with or without its slash, or its index.html.
export function movedTarget(url) {
  const key = url.pathname.replace(/\/index\.html$/, '/').replace(/([^/])$/, '$1/');
  const target = MOVED_PATHS.get(key);
  if (!target) return null;
  const location = new URL(target, url);
  location.search = url.search;
  return location;
}

// An entry's file name is its date and then, usually, its slug: /changelog/2026-12-26-feeder/ was
// announced to search engines for the page at /changelog/feeder/. This only names the address
// without the date. The Worker redirects to it only when nothing is served at the dated address and
// a page is served at this one, so it can neither hide a page nor lead to a 404.
const DATED_ENTRY = /^\/(blog|changelog)\/\d{4}-\d{2}-\d{2}-([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|\/index\.html)?$/;
export function datedEntryTarget(url) {
  const match = url.pathname.match(DATED_ENTRY);
  if (!match) return null;
  const location = new URL(`/${match[1]}/${match[2]}/`, url);
  location.search = url.search;
  return location;
}

// What the asset layer serves without running the Worker (assets.run_worker_first in
// wrangler.jsonc): nothing the Worker does, a redirect included, can apply to these.
// tools/test-site-structure.mjs checks this list against the config.
export const WORKER_SKIPS = {
  prefixes: ['/assets/'],
  extensions: ['.md', '.txt', '.xml', '.webmanifest', '.png', '.jpg', '.webp', '.svg']
};
export const skipsWorker = (pathname) => WORKER_SKIPS.prefixes.some((prefix) => pathname.startsWith(prefix))
  || WORKER_SKIPS.extensions.some((extension) => pathname.toLowerCase().endsWith(extension));
