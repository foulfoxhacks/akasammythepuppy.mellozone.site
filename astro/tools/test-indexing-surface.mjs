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
import { archiveNoindex, archiveRobots } from '../src/lib/search-inventory.mjs';
import fs from 'node:fs/promises';

const snapshot = await readSnapshot();
const { surface } = await indexingSurface();

test('the snapshot covers a full build', () => {
  assert.ok(Object.keys(snapshot.surface.routes).length > 20, 'the committed snapshot looks truncated');
  assert.ok(Object.keys(surface.routes).length > 20, 'dist/ looks incomplete; run npm run build first');
});

// Blog posts and changelog entries are written rather than built. Their titles, descriptions and
// share images, and whether they exist at all, change every time Sammy publishes, including from
// the admin panel, so this comparison leaves the words to the content schema and tools/audit.py.
// The structure of every entry that exists in both (canonical, robots, hreflang, Open Graph type,
// structured data, H1 count) is still compared, and the tests below check every page, entries
// included, for index, self-canonical and one H1.
// A video's watch page is added by the site clock whenever Sammy posts a video, so it is treated the
// same way.
const ENTRY = /^\/(?:blog|changelog|social\/videos)\/[^/]+\/$/;
const AUTHORED = ['title', 'description', 'ogTitle', 'ogImage'];

export function withoutAuthoredText(expected, actual) {
  const [before, after] = [structuredClone(expected), structuredClone(actual)];
  const entries = (side) => Object.keys(side.routes).filter((route) => ENTRY.test(route));
  for (const side of [before, after]) {
    const other = side === before ? after : before;
    for (const route of entries(side)) {
      if (!other.routes[route]) delete side.routes[route];
      else for (const field of AUTHORED) delete side.routes[route][field];
    }
    side.sitemap = { ...side.sitemap, entries: side.sitemap.entries.filter((entry) => !ENTRY.test(new URL(entry.loc).pathname)) };
  }
  return [before, after];
}

test('a post’s words can change, and posts can come and go, but nothing else moves unseen', () => {
  const page = (title, robots = 'index, follow') => ({ title, description: 'd', ogTitle: title, ogImage: 'i', robots, canonical: ['c'], schemaTypes: ['BlogPosting'] });
  const site = (routes, locs) => ({ routes, sitemap: { entries: locs.map((loc) => ({ loc: `https://akasammythepuppy.me${loc}`, changefreq: null, priority: null, images: 0 })) } });
  const before = site({ '/about/': page('About'), '/blog/a/': page('Old title') }, ['/about/', '/blog/a/']);
  const edited = site({ '/about/': page('About'), '/blog/a/': page('New title'), '/blog/b/': page('A new post') }, ['/about/', '/blog/a/', '/blog/b/']);
  assert.deepEqual(diffSurface(...withoutAuthoredText(before, edited)), [], 'a retitled post and a new post are not crawler regressions');
  const noindexed = site({ '/about/': page('About'), '/blog/a/': page('Old title', 'noindex') }, ['/about/', '/blog/a/']);
  assert.equal(diffSurface(...withoutAuthoredText(before, noindexed)).length, 1, 'a post that stops being indexable still fails');
  const retitledPage = site({ '/about/': page('About me'), '/blog/a/': page('Old title') }, ['/about/', '/blog/a/']);
  assert.equal(diffSurface(...withoutAuthoredText(before, retitledPage)).length, 2, 'every other page is still compared word for word');
});

test('every crawler signal matches the committed snapshot', () => {
  const differences = diffSurface(...withoutAuthoredText(snapshot.surface, surface));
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

test('every public page declares the expected indexing policy and a self-canonical', () => {
  assert.ok(canonicalRoutes.length > 20, `only ${canonicalRoutes.length} canonical routes found`);
  const problems = [];
  for (const [route, page] of canonicalRoutes) {
    if (page.robots !== archiveRobots(route)) problems.push(`${route}: robots "${page.robots}"`);
    if (page.googlebot !== page.robots || page.bingbot !== page.robots) problems.push(`${route}: crawler metas disagree`);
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

test('archive policy, sitemap eligibility, and initially discoverable video players agree', async () => {
  const sitemap = new Set(surface.sitemap.entries.map(entry => new URL(entry.loc).pathname));
  for (const [route, page] of canonicalRoutes) {
    if (!/^\/(?:changelog\/[^/]+|social\/videos\/[^/]+|social\/posts)\/$/.test(route)) continue;
    assert.equal(sitemap.has(route), !archiveNoindex(route), route);
    if (route.startsWith('/social/videos/')) {
      const html = await fs.readFile(new URL('../dist' + route + 'index.html', import.meta.url), 'utf8');
      const actual = /<iframe\b[^>]*\bsrc="https:\/\/www\.youtube-nocookie\.com\/embed\//i.test(html);
      assert.equal(actual, !archiveNoindex(route), route + ': initial player');
      if (actual) assert.match(html, /About this video/);
    }
  }
});


test('the video archive thumbnails have meaningful alt labels and all eligible watch pages are listed', async () => {
  const archiveHtml = await fs.readFile(new URL('../dist/social/index.html',import.meta.url),'utf8');
  const thumbs = [...archiveHtml.matchAll(/<img\b(?:[^>"]|"[^"]*")*>/gi)].map(m=>m[0]).filter(tag=>/\bsrc="[^"]*\/video-thumbs\//i.test(tag)); // a quoted alt may itself contain ">"
  assert.ok(thumbs.length>0);
  for(const tag of thumbs) assert.match(tag,/\balt="Thumbnail of [^"]+"/i);
  const videoSitemap = await fs.readFile(new URL('../dist/video-sitemap.xml',import.meta.url),'utf8');
  const listed = [...videoSitemap.matchAll(/<loc>https:\/\/akasammythepuppy\.me(\/social\/videos\/[^<]+)<\/loc>/g)].map(m=>m[1]).sort();
  const eligible=canonicalRoutes.map(([route])=>route).filter(route=>route.startsWith('/social/videos/')&&!archiveNoindex(route)).sort();
  assert.deepEqual(listed,eligible);
});

test('the well-known ARD manifest exposes a real, public read-only Agent Skill', async () => {
  const source = new URL('../public/', import.meta.url);
  const built = new URL('../dist/', import.meta.url);
  const manifestFile = '.well-known/ard.json';
  const manifestText = await fs.readFile(new URL(manifestFile, built), 'utf8');
  assert.equal(manifestText, await fs.readFile(new URL(manifestFile, source), 'utf8'));
  const manifest = JSON.parse(manifestText);
  assert.equal(manifest.specVersion, '1.0');
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length === 1);
  assert.ok(!Object.hasOwn(manifest, 'collections'));
  const entry = manifest.entries[0];
  assert.match(entry.identifier, /^urn:air:akasammythepuppy\.me:skills:creator-reference$/);
  assert.ok(typeof entry.displayName === 'string' && entry.displayName.trim());
  assert.equal(entry.type, 'application/agent-skills+md');
  assert.equal(Object.hasOwn(entry, 'url'), true);
  assert.equal(Object.hasOwn(entry, 'data'), false);
  assert.ok(Array.isArray(entry.representativeQueries) && entry.representativeQueries.length === 4);
  assert.ok(entry.representativeQueries.every(q => typeof q === 'string' && q.trim()));
  const resource = new URL(entry.url);
  assert.equal(resource.origin, 'https://akasammythepuppy.me');
  assert.equal(resource.pathname, '/skills/creator-reference/SKILL.md');
  const skill = await fs.readFile(new URL(resource.pathname.slice(1), built), 'utf8');
  assert.equal(skill, await fs.readFile(new URL(resource.pathname.slice(1), source), 'utf8'));
  assert.match(skill, /^---\nname: creator-reference\ndescription: [^\n]+\n---\n/);
  const headers = await fs.readFile(new URL('_headers', built), 'utf8');
  for (const [route, mediaType] of [['/.well-known/ard.json', 'application/ai-catalog+json'], [resource.pathname, 'text/markdown']]) {
    const block = headers.split(/\n\n+/).find(block => block.split('\n')[0] === route);
    assert.ok(block, route + ': missing headers');
    assert.ok(block.includes('Content-Type: ' + mediaType + '; charset=utf-8'));
    assert.ok(block.includes('X-Robots-Tag: noindex, follow'));
    assert.ok(block.includes('Cache-Control: public, max-age=3600, must-revalidate'));
    assert.ok(!surface.sitemap.entries.some(e => new URL(e.loc).pathname === route));
  }
});
