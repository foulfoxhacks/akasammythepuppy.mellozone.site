#!/usr/bin/env node
// Captures everything a search crawler keys on, so a change to the site cannot quietly change how
// it is indexed.
//
// Google, Bing, Yandex and the AI crawlers all read the same small set of signals: robots.txt, the
// sitemap inventory, each page's canonical, its robots directives, its hreflang and Open Graph
// identity, its structured-data types, and the discovery files (llms.txt, security.txt, the .md
// mirrors). Styling and markup refactors should never move any of them — but nothing was checking,
// so "this change is indexing-neutral" was an assertion rather than a measurement.
//
// lastmod is recorded separately from the comparable surface, because lastmod is *supposed* to
// change when content changes. Everything else is expected to stay fixed.
//
//   node tools/indexing-surface.mjs            # print the surface
//   node tools/indexing-surface.mjs --json     # machine-readable
//   node tools/indexing-surface.mjs --write    # update the committed snapshot, deliberately
//   node tools/indexing-surface.mjs --dir DIR  # read a different build directory
//
// Requires a current build in dist/ (or the directory given with --dir).

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const SNAPSHOT = path.join(root, 'tools', 'indexing-surface.json');

const sha = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16);
const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1] ?? null;

async function htmlDocuments(dir) {
  const found = [];
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.html')) found.push(full);
    }
  }
  await walk(dir);
  return found.sort();
}

function pageSurface(html) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const meta = (key, kind = 'name') => {
    const tag = metas.find((candidate) => (attribute(candidate, kind) || '').toLowerCase() === key);
    return tag ? attribute(tag, 'content') : null;
  };
  const linkHref = (rel) => links
    .filter((tag) => (attribute(tag, 'rel') || '').toLowerCase().split(/\s+/).includes(rel))
    .map((tag) => `${attribute(tag, 'href')}${attribute(tag, 'hreflang') ? ` [${attribute(tag, 'hreflang')}]` : ''}`)
    .sort();

  const schemaTypes = new Set();
  for (const block of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(block[1]);
      const visit = (node) => {
        if (Array.isArray(node)) return node.forEach(visit);
        if (!node || typeof node !== 'object') return;
        const type = node['@type'];
        if (typeof type === 'string') schemaTypes.add(type);
        else if (Array.isArray(type)) type.forEach((value) => schemaTypes.add(value));
        for (const value of Object.values(node)) visit(value);
      };
      visit(data);
    } catch {
      schemaTypes.add('INVALID_JSON_LD');
    }
  }

  return {
    title: (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] ?? null,
    description: meta('description'),
    robots: meta('robots'),
    googlebot: meta('googlebot'),
    bingbot: meta('bingbot'),
    canonical: linkHref('canonical'),
    alternate: linkHref('alternate'),
    author: linkHref('author'),
    describedby: linkHref('describedby'),
    ogType: meta('og:type', 'property'),
    ogUrl: meta('og:url', 'property'),
    ogTitle: meta('og:title', 'property'),
    ogImage: meta('og:image', 'property'),
    twitterCard: meta('twitter:card'),
    h1Count: (html.match(/<h1\b/gi) || []).length,
    schemaTypes: [...schemaTypes].sort()
  };
}

export async function indexingSurface(dir = path.join(root, 'dist')) {
  const surface = { routes: {}, discovery: {}, sitemap: { entries: [] }, worker: {} };
  const volatile = { sitemapLastmod: {} };

  for (const file of await htmlDocuments(dir)) {
    const route = `/${path.relative(dir, file).replaceAll(path.sep, '/').replace(/index\.html$/, '')}`;
    surface.routes[route] = pageSurface(await fs.readFile(file, 'utf8'));
  }

  // robots.txt and the other discovery resources are compared by content hash: any edit to crawler
  // policy should be a deliberate snapshot update, never a side effect.
  // sitemap.xml is deliberately absent: its bytes embed <lastmod>, which is meant to move. Its
  // inventory is compared entry by entry in surface.sitemap instead.
  // video-sitemap.xml grows with every video Sammy posts, so only its presence is compared here;
  // tools/test-video-archive.mjs checks every entry in it.
  for (const name of ['robots.txt', 'llms.txt', '.well-known/security.txt', 'index.md', 'about.md', 'work.md', 'community.md', 'schedule.md', 'live.md', 'connect.md', 'press.md']) {
    const body = await fs.readFile(path.join(dir, name), 'utf8').catch(() => null);
    surface.discovery[name] = body === null ? 'MISSING' : sha(body);
  }
  const videoSitemap = await fs.readFile(path.join(dir, 'video-sitemap.xml'), 'utf8').catch(() => null);
  surface.discovery['video-sitemap.xml'] = videoSitemap === null ? 'MISSING' : /<urlset\b[^>]*sitemap-video\/1\.1/.test(videoSitemap) ? 'PRESENT' : 'INVALID';

  const sitemap = await fs.readFile(path.join(dir, 'sitemap.xml'), 'utf8').catch(() => '');
  for (const entry of sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const block = entry[1];
    const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1];
    if (!loc) continue;
    surface.sitemap.entries.push({
      loc,
      changefreq: (block.match(/<changefreq>([^<]+)<\/changefreq>/) || [])[1] ?? null,
      priority: (block.match(/<priority>([^<]+)<\/priority>/) || [])[1] ?? null,
      images: (block.match(/<image:loc>/g) || []).length
    });
    volatile.sitemapLastmod[loc] = (block.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] ?? null;
  }
  surface.sitemap.entries.sort((a, b) => a.loc.localeCompare(b.loc));

  // The Worker sets the HTTP robots directives, which are a crawler signal the HTML cannot show.
  const worker = await fs.readFile(path.join(root, 'worker/src/worker.js'), 'utf8').catch(() => '');
  for (const name of ['INDEXABLE_ROBOTS', 'NON_INDEXABLE_ROBOTS', 'PAGE_CACHE_CONTROL']) {
    surface.worker[name] = (worker.match(new RegExp(`${name}\\s*=\\s*['"\`]([^'"\`]*)['"\`]`)) || [])[1] ?? null;
  }
  const redirects = await fs.readFile(path.join(dir, '_redirects'), 'utf8').catch(() => null);
  surface.worker.redirects = redirects === null ? 'MISSING' : sha(redirects);

  return { surface, volatile };
}

export async function readSnapshot() {
  return JSON.parse(await fs.readFile(SNAPSHOT, 'utf8'));
}

export function diffSurface(expected, actual, trail = '') {
  const differences = [];
  const keys = new Set([...Object.keys(expected ?? {}), ...Object.keys(actual ?? {})]);
  for (const key of keys) {
    const here = trail ? `${trail}.${key}` : key;
    const a = expected?.[key];
    const b = actual?.[key];
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
      differences.push(...diffSurface(a, b, here));
    } else if (JSON.stringify(a) !== JSON.stringify(b)) {
      differences.push({ at: here, expected: a === undefined ? '(absent)' : a, actual: b === undefined ? '(absent)' : b });
    }
  }
  return differences;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const dirFlag = process.argv.indexOf('--dir');
  const dir = dirFlag > -1 ? path.resolve(process.argv[dirFlag + 1]) : path.join(root, 'dist');
  const { surface, volatile } = await indexingSurface(dir);

  if (process.argv.includes('--write')) {
    await fs.writeFile(SNAPSHOT, `${JSON.stringify({
      note: 'Generated by tools/indexing-surface.mjs --write. Updating this file is a deliberate change to how the site is indexed.',
      updated: new Date().toISOString().slice(0, 10),
      surface
    }, null, 2)}\n`);
    console.log(`[indexing-surface] snapshot written: ${Object.keys(surface.routes).length} route(s)`);
  } else if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ surface, volatile }, null, 2));
  } else {
    console.log(`[indexing-surface] ${dir}`);
    console.log(`  documents: ${Object.keys(surface.routes).length}`);
    console.log(`  sitemap entries: ${surface.sitemap.entries.length}`);
    console.log(`  discovery files: ${Object.entries(surface.discovery).filter(([, v]) => v !== 'MISSING').length} present, ${Object.entries(surface.discovery).filter(([, v]) => v === 'MISSING').length} missing`);
    console.log(`  worker robots: ${surface.worker.INDEXABLE_ROBOTS}`);
    const indexable = Object.entries(surface.routes).filter(([, page]) => /(^|[,\s])index\b/.test(page.robots || ''));
    console.log(`  pages declaring index: ${indexable.length} of ${Object.keys(surface.routes).length}`);
    const noCanonical = Object.entries(surface.routes).filter(([, page]) => !page.canonical.length).map(([route]) => route);
    if (noCanonical.length) console.log(`  pages with no canonical: ${noCanonical.join(', ')}`);
  }
}
