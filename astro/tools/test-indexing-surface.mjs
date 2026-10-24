// Holds the crawler-facing surface of the site still.
//
// Google, Bing, Yandex and the AI crawlers read the same small set of signals: robots.txt, the
// sitemap inventory, each page's canonical, its robots directives, hreflang and Open Graph
// identity, its structured-data types, the Worker's HTTP robots header, and the discovery files.
// A styling or markup refactor must not move any of them, and before this nothing checked — so
// "this change is indexing-neutral" was an assertion rather than a measurement.
//
// tools/indexing-surface.json is the committed expectation. When a change to indexing IS intended,
// update it deliberately with `node tools/indexing-surface.mjs --write` and say so in the changelog.
//
// <lastmod> is deliberately outside the compared surface: it is supposed to move when content
// moves, and tools/test-route-lastmod.mjs covers it separately.

import test from 'node:test';
import assert from 'node:assert/strict';
import { indexingSurface, readSnapshot, diffSurface } from './indexing-surface.mjs';

const snapshot = await readSnapshot();
const { surface } = await indexingSurface();

test('the snapshot covers a full build', () => {
  assert.ok(Object.keys(snapshot.surface.routes).length > 20, 'the committed snapshot looks truncated');
  assert.ok(Object.keys(surface.routes).length > 20, 'dist/ looks incomplete; run npm run build first');
});

test('every crawler signal matches the committed snapshot', () => {
  const differences = diffSurface(snapshot.surface, surface);
  const listed = differences
    .map((d) => `${d.at}\n      expected: ${JSON.stringify(d.expected)}\n      actual:   ${JSON.stringify(d.actual)}`)
    .join('\n  ');
  assert.equal(
    differences.length,
    0,
    `${differences.length} crawler-facing difference(s) from tools/indexing-surface.json:\n  ${listed}\n\n` +
    'If the change to indexing is intended, run `node tools/indexing-surface.mjs --write` and record it in /changelog.'
  );
});

// Canonical pages are the directory indexes. The bare *.html files are legacy redirect stubs kept
// for old inbound links, and the verification file is not a page; both are checked separately below.
const canonicalRoutes = Object.entries(surface.routes).filter(([route]) => route.endsWith('/'));
const legacyStubs = Object.entries(surface.routes).filter(([route]) => /^\/[a-z-]+\.html$/.test(route));

test('every canonical page declares index and a self-canonical', () => {
  assert.ok(canonicalRoutes.length > 20, `only ${canonicalRoutes.length} canonical routes found`);
  const problems = [];
  for (const [route, page] of canonicalRoutes) {
    if (!/(^|[,\s])index\b/.test(page.robots || '')) problems.push(`${route}: robots "${page.robots}"`);
    if (!page.canonical.some((href) => href.endsWith(route))) problems.push(`${route}: canonical ${page.canonical.join(', ') || '(none)'}`);
    if (page.h1Count !== 1) problems.push(`${route}: ${page.h1Count} H1 elements`);
  }
  assert.deepEqual(problems, [], `routes with a broken indexing declaration:\n  ${problems.join('\n  ')}`);
});

test('every legacy redirect stub stays noindex and points at its replacement', () => {
  // A stub that lost its noindex would compete with the real URL for the same content.
  const problems = [];
  for (const [route, page] of legacyStubs) {
    if (!/\bnoindex\b/.test(page.robots || '')) problems.push(`${route}: robots "${page.robots}" should be noindex`);
    const replacement = `${route.replace(/\.html$/, '')}/`;
    if (!page.canonical.some((href) => href.endsWith(replacement))) {
      problems.push(`${route}: canonical ${page.canonical.join(', ') || '(none)'} should point at ${replacement}`);
    }
  }
  assert.deepEqual(problems, [], `legacy stubs with a broken declaration:\n  ${problems.join('\n  ')}`);
});

test('the Worker still sends an indexable HTTP robots directive', () => {
  assert.match(surface.worker.INDEXABLE_ROBOTS || '', /\bindex\b/);
  assert.match(surface.worker.INDEXABLE_ROBOTS || '', /\bfollow\b/);
  assert.match(surface.worker.NON_INDEXABLE_ROBOTS || '', /\bnoindex\b/);
});

test('no discovery resource is missing', () => {
  const missing = Object.entries(surface.discovery).filter(([, value]) => value === 'MISSING').map(([name]) => name);
  assert.deepEqual(missing, [], `discovery files absent from the build: ${missing.join(', ')}`);
});
