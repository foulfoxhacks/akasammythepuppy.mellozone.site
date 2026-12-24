// Derives <lastmod> for the site's authored routes from the content that produces them.
//
// The static routes in public/sitemap.xml carried hand-maintained lastmod values. They all read
// 2026-09-05 regardless of what had changed since, so the sitemap told crawlers that pages which
// had in fact been edited were untouched — the opposite of the signal it exists to give, and
// something nobody would remember to update by hand on every edit.
//
// A route's lastmod now moves when the content that renders it moves: its page source, the
// stylesheets it loads, the shared header and footer, and the metadata layer. It deliberately
// does NOT move when a build-time injection changes — the cached social and community feeds
// refresh on their own schedule, and treating that as an edit to /work/ would churn the sitemap
// daily for content the crawler has already seen.
//
// tools/route-lastmod.json records the hash behind each date so a rebuild that changes nothing
// keeps the date it had.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const MANIFEST = path.join(root, 'tools', 'route-lastmod.json');

// Inputs every authored route depends on.
const SHARED_INPUTS = [
  'src/lib/site-chrome.ts',
  'src/data/site-menu.json',
  'src/lib/page-topics.ts',
  'src/lib/layout-safety.ts',
  'src/lib/display-preferences.ts',
  'src/styles/site-display.css',
  'src/components/PageDocument.astro'
];

// Route -> the page source behind it. Stylesheet inputs are read out of the page source itself.
export const AUTHORED_ROUTES = {
  '/': 'home.html',
  '/about/': 'about.html',
  '/work/': 'work.html',
  '/community/': 'community.html',
  '/schedule/': 'schedule.html',
  '/live/': 'live.html',
  '/connect/': 'connect.html',
  '/press/': 'press.html',
  '/privacy/': 'privacy.html',
  '/terms/': 'terms.html',
  '/trust/': 'trust.html',
  '/stream-rules/': 'stream-rules.html',
  '/conduct/': 'conduct.html',
  '/mellozone/safety/': 'mellozone-safety.html',
  '/do-not-share/': 'do-not-share.html',
  '/report/': 'report.html',
  '/trust/gdpr/': 'gdpr.html',
  '/trust/responsible-ai/': 'responsible-ai.html',
  '/trust/coppa/': 'coppa.html',
  '/now/': 'now.html',
  '/avatars/': 'avatars.html',
  '/buttons/': 'buttons.html',
  '/guestbook/': 'guestbook.html'
};

// Islands a page source renders through <!--island:NAME--> markers. Their server-rendered markup is
// part of the page a crawler reads, so editing them is editing the route.
const ISLAND_INPUTS = {
  'home.html': ['src/components/LanyardPresence.svelte', 'src/lib/lanyard-presence.js']
};

// A referenced *.min.css is generated; its source in src/styles is what an edit actually touches.
const stylesheetSource = (href) => (href.endsWith('.min.css')
  ? `src/styles/${href.replace('.min.css', '.css')}`
  : `public/assets/css/${href}`);

// Line endings are normalized so a date follows the content, not the checkout: a Windows clone
// with CRLF endings would otherwise date every route to the day it was built.
async function readIfPresent(relative) {
  try {
    return (await fs.readFile(path.join(root, relative), 'utf8')).replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
}

async function routeHash(sourceName) {
  const pageSource = await readIfPresent(`src/page-source/${sourceName}`);
  const stylesheets = [...new Set([...pageSource.matchAll(/href="\/assets\/css\/([^"?]+)/g)].map((m) => m[1]))];
  const hash = createHash('sha256');
  hash.update(pageSource);
  for (const href of stylesheets.sort()) hash.update(await readIfPresent(stylesheetSource(href)));
  for (const shared of SHARED_INPUTS) hash.update(await readIfPresent(shared));
  for (const island of ISLAND_INPUTS[sourceName] ?? []) hash.update(await readIfPresent(island));
  return hash.digest('hex').slice(0, 32);
}

/**
 * Returns { route: 'YYYY-MM-DD' } for every authored route, updating tools/route-lastmod.json in
 * place when a route's inputs have changed. `today` is injectable so tests are deterministic.
 */
export async function authoredRouteLastmod({ today = new Date().toISOString().slice(0, 10), write = true } = {}) {
  let manifest = {};
  try {
    manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8')).routes ?? {};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const result = {};
  const next = {};
  let changed = 0;
  for (const [route, sourceName] of Object.entries(AUTHORED_ROUTES)) {
    const hash = await routeHash(sourceName);
    const recorded = manifest[route];
    if (recorded?.hash === hash) {
      next[route] = recorded;
    } else {
      // Dates only move forward: a rebuilt older checkout must not roll a lastmod backwards.
      const lastmod = recorded && recorded.lastmod > today ? recorded.lastmod : today;
      next[route] = { hash, lastmod };
      changed += 1;
    }
    result[route] = next[route].lastmod;
  }

  if (write && changed) {
    await fs.writeFile(MANIFEST, `${JSON.stringify({
      note: 'Generated by tools/route-lastmod.mjs during prebuild. Do not edit by hand.',
      routes: next
    }, null, 2)}\n`);
  }
  return { lastmod: result, changed };
}
