// Phase 7, SEO: the shared checks (astro/worker/src/seo-checks.js), the console's views of them
// (src/lib/seo-panel.js), the editor's share-image fields (astro/worker/src/entries.js), the routes
// and the link checker's console queries against the site's real schema.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import {
  checkStructuredData, clip, entryPageTitle, expectedTypesMissing, headingOutline, imageAlts, jsonLdBlocks, markdownSignals,
  pageLinks, qualitySignals, shareImageChecks, validShareImagePath
} from '../../astro/worker/src/seo-checks.js';
import {
  entryQuality, entryRoute, qualityRows, qualitySort, resolveShareImage, shareImageCandidates, sitemapInspection, structuredView
} from '../src/lib/seo-panel.js';
import { entryFields, readEntryForm, serializeEntry } from '../../astro/worker/src/entries.js';
import { requirementFor } from '../src/lib/permissions.js';
import { GROUPS } from '../src/lib/navigation.js';
import { linkReport, linkStates, recheckProblems, restartLinkPass } from '../../astro/worker/src/seo-links.js';

const SITE = 'https://akasammythepuppy.me';
const ld = (graph) => `<script type="application/ld+json">${JSON.stringify({'@context': 'https://schema.org', '@graph': graph})}</script>`;
const ARTICLE_GRAPH = [
  {'@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Sammy', url: `${SITE}/`, publisher: {'@id': `${SITE}/#sammy`}},
  {'@type': 'Person', '@id': `${SITE}/#sammy`, name: 'Sammy', url: `${SITE}/`},
  {'@type': 'WebPage', '@id': `${SITE}/blog/a/#page`, url: `${SITE}/blog/a/`, name: 'A', description: 'D', isPartOf: {'@id': `${SITE}/#website`}},
  {'@type': 'ImageObject', '@id': `${SITE}/blog/a/#primaryimage`, url: `${SITE}/x.jpg`, width: 1200, height: 630},
  {'@type': 'BlogPosting', '@id': `${SITE}/blog/a/#article`, headline: 'A', datePublished: '2026-12-01', dateModified: '2026-12-02', author: {'@id': `${SITE}/#sammy`}, publisher: {'@id': `${SITE}/#sammy`}, image: {'@id': `${SITE}/blog/a/#primaryimage`}, mainEntityOfPage: {'@id': `${SITE}/blog/a/#page`}},
  {'@type': 'BreadcrumbList', itemListElement: [{'@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/`}, {'@type': 'ListItem', position: 2, name: 'A', item: `${SITE}/blog/a/`}]}
];

test('structured data passes when each type has what it needs, and says why it fails when not', () => {
  const good = checkStructuredData(jsonLdBlocks(ld(ARTICLE_GRAPH)));
  assert.equal(good.ok, true, JSON.stringify(good.nodes.filter((node) => node.status === 'fail')));
  assert.deepEqual(good.nodes.map((node) => node.type), ['WebSite', 'Person', 'WebPage', 'ImageObject', 'BlogPosting', 'BreadcrumbList']);
  assert.deepEqual(expectedTypesMissing(good), []);

  const broken = structuredClone(ARTICLE_GRAPH);
  delete broken[4].datePublished;
  broken[4].author = {'@id': `${SITE}/#nobody`};
  broken[5].itemListElement[1].position = 3;
  delete broken[0].url;
  const bad = checkStructuredData(jsonLdBlocks(ld(broken)));
  assert.equal(bad.ok, false);
  const reasons = Object.fromEntries(bad.nodes.map((node) => [node.type, node.problems]));
  assert.deepEqual(reasons.BlogPosting, ['No valid datePublished', 'No author, or its @id isn’t in the graph']);
  assert.deepEqual(reasons.BreadcrumbList, ['Item 2 has position 3, expected 2']);
  assert.deepEqual(reasons.WebSite, ['No url']);

  const unparsable = checkStructuredData(jsonLdBlocks('<script type="application/ld+json">{nope</script>'));
  assert.equal(unparsable.ok, false);
  assert.match(unparsable.nodes[0].problems[0], /doesn’t parse/);
  assert.deepEqual(checkStructuredData([]).nodes[0].problems, ['No structured data on the page']);
  assert.deepEqual(expectedTypesMissing(checkStructuredData(jsonLdBlocks(ld([ARTICLE_GRAPH[0]])))), ['Person', 'BlogPosting or Article', 'BreadcrumbList', 'ImageObject']);
});

test('heading order, alt text and links are read from built HTML', () => {
  assert.deepEqual(headingOutline('<h1>A</h1><h2>B</h2><h4>C</h4>').problems, ['Heading level 4 follows level 2, skipping 1 level']);
  assert.deepEqual(headingOutline('<h2>B</h2>').problems, ['No main heading (h1)']);
  assert.deepEqual(imageAlts('<img src="/a.png" alt=""><img src="/b.png">'), {count: 2, missingAlt: 1, missing: ['/b.png']});
  const links = pageLinks('<a href="/about/#x">About <b>me</b></a><a href="https://akasammythepuppy.me/work/?q=1">Work</a><a href="mailto:a@b.c">Mail</a><a href="#top">Top</a><a href="https://example.org/p#frag">Out</a><img src="/assets/images/a.jpg" alt="A">', `${SITE}/blog/a/`);
  assert.deepEqual(links.internal, [{path: '/about/', text: 'About me'}, {path: '/work/', text: 'Work'}, {path: '/assets/images/a.jpg', text: 'A'}]);
  assert.deepEqual(links.external, [{url: 'https://example.org/p', text: 'Out'}]);
});

test('entry signals: Markdown headings and alt text, thin content, and duplicates across entries', () => {
  const body = markdownSignals('Intro words here.\n\n### Skipped\n\n![](/a.png)\n\n```\n# not a heading\n![](/code.png)\n```\n\n<img src="/b.png" alt="B">\n');
  assert.deepEqual(body.levels, [3]);
  assert.deepEqual(body.headingProblems, ['Heading level 3 follows level 1, skipping 1 level']);
  assert.deepEqual(body.missingAlt, ['/a.png']);
  assert.equal(body.images, 2);
  const [first, second] = qualitySignals([
    {file: 'blog/a.md', collection: 'blog', title: 'Same title', summary: 'x'.repeat(200), description: '', words: 50, ...body},
    {file: 'blog/b.md', collection: 'blog', title: 'Same title', summary: 'Short.', description: 'Short.', words: 900, headingProblems: [], missingAlt: []}
  ]);
  const ids = (result) => result.signals.map((signal) => signal.id);
  assert.deepEqual(ids(first), ['no-description', 'thin', 'duplicate-title', 'missing-alt', 'heading-order']);
  assert.deepEqual(ids(second), ['short-description', 'duplicate-title']);
  assert.ok(first.score > second.score);
});

test('share images are checked against card sizes, shapes and weight', () => {
  assert.deepEqual(shareImageChecks({width: 1200, height: 630, bytes: 200_000}).map((check) => check.tone), ['ok', 'ok', 'ok']);
  assert.deepEqual(shareImageChecks({width: 800, height: 800, bytes: 6 * 1024 * 1024}).map((check) => check.tone), ['warn', 'bad', 'bad']);
  assert.deepEqual(shareImageChecks({width: 200, height: 100}).map((check) => check.tone), ['bad', 'ok']);
  assert.equal(shareImageChecks({}).at(0).tone, 'bad');
  assert.equal(validShareImagePath('/assets/images/social/card-v9.jpg'), true);
  for (const bad of ['/assets/images/../secret.jpg', 'https://x/a.jpg', '/assets/images/a.gif', '/public/a.jpg']) assert.equal(validShareImagePath(bad), false, bad);
});

test('the panel builds the self-canonical, previews and candidates from the report', () => {
  assert.deepEqual(entryRoute('blog', {slug: ''}, 'blog/2026-11-04-back-to-streaming.md'), {path: '/blog/back-to-streaming/', canonical: `${SITE}/blog/back-to-streaming/`});
  assert.equal(entryPageTitle('Short'), 'Short | Sammy The Femboy Puppy');
  assert.equal(entryPageTitle('A title that is longer than thirty characters'), 'A title that is longer than thirty characters | Sammy');
  assert.equal(clip('one two three four', 10), 'one two…');
  const report = {shareImages: [{src: '/assets/images/a.jpg', width: 1200, height: 630, bytes: 1}, {src: '/evil/../x.jpg', width: 1, height: 1}]};
  const media = [{src: '/assets/images/media/b.webp', width: 1600, height: 840, label: 'From the library'}];
  assert.deepEqual(shareImageCandidates(report, media).map((item) => item.src), ['/assets/images/a.jpg', '/assets/images/media/b.webp']);
  assert.deepEqual(resolveShareImage('/assets/images/a.jpg', shareImageCandidates(report), {imageWidth: '9', imageHeight: '9'}), {image: '/assets/images/a.jpg', imageWidth: '1200', imageHeight: '630'});
  assert.deepEqual(resolveShareImage('/assets/images/old.jpg', [], {imageWidth: '640', imageHeight: '360'}), {image: '/assets/images/old.jpg', imageWidth: '640', imageHeight: '360'});
  assert.deepEqual(resolveShareImage('', []), {image: '', imageWidth: '', imageHeight: ''});
  const withOthers = {content: {blog: [{file: 'astro/src/content/blog/x.md', title: 'Taken', summary: 'Other.'}, {file: 'astro/src/content/blog/me.md', title: 'Mine', summary: 'Mine.'}], changelog: []}};
  assert.ok(entryQuality(withOthers, 'blog', 'blog/new.md', {title: 'Taken', summary: 'S', body: ''}).some((signal) => signal.id === 'duplicate-title'));
  assert.ok(!entryQuality(withOthers, 'blog', 'blog/me.md', {title: 'Mine', summary: 'S', body: ''}).some((signal) => signal.id === 'duplicate-title'), 'an entry isn’t its own duplicate');
});

test('the quality report sorts and filters by the address, and only by known keys', () => {
  const report = {content: {
    blog: [{file: 'astro/src/content/blog/b.md', title: 'Beta', summary: 'S', words: 10, date: '2026-12-01', headingProblems: [], missingAlt: []}],
    changelog: [{file: 'astro/src/content/changelog/a.md', title: 'Alpha', summary: 'x'.repeat(100), description: 'y'.repeat(100), words: 500, date: '2026-12-05', headingProblems: [], missingAlt: []}]
  }};
  assert.deepEqual(qualityRows(report, {sort: 'title'}).map((row) => row.title), ['Alpha', 'Beta']);
  assert.deepEqual(qualityRows(report, {sort: 'date'}).map((row) => row.title), ['Alpha', 'Beta']);
  assert.deepEqual(qualityRows(report).map((row) => row.title), ['Beta', 'Alpha'], 'most to fix first');
  assert.deepEqual(qualityRows(report, {show: 'thin'}).map((row) => row.file), ['blog/b.md']);
  assert.deepEqual(qualityRows(report, {collection: 'changelog'}).map((row) => row.file), ['changelog/a.md']);
  for (const key of ['constructor', '__proto__', '', null]) assert.equal(qualitySort(key), 'score');
  assert.equal(structuredView('toString'), 'all');
});

test('the sitemap inspection flags missing pages, noindex, failed checks and omissions', () => {
  const report = {
    pages: [
      {path: '/', robots: 'index, follow', issues: []},
      {path: '/hidden/', robots: 'noindex, follow', issues: []},
      {path: '/forgotten/', robots: 'index, follow', issues: [], title: 'Forgotten'},
      {path: '/es/', robots: 'index, follow', issues: []}
    ],
    sitemapEntries: [
      {path: '/', lastmod: '2026-12-01', built: true, robots: 'index, follow', images: 1},
      {path: '/hidden/', lastmod: '2026-12-01', built: true, robots: 'noindex, follow', images: 0},
      {path: '/gone/', lastmod: null, built: false, robots: null, images: 0}
    ]
  };
  const links = new Map([['/', {state: 'ok', status: 200}], ['/gone/', {state: 'broken', status: 404, note: 'Not found'}]]);
  const {rows, missing, flagged} = sitemapInspection(report, links, Date.parse('2026-12-24'));
  assert.deepEqual(rows[0].flags, []);
  assert.deepEqual(rows[1].flags.map((flag) => flag.text), ['Listed, but the page says noindex']);
  assert.deepEqual(rows[2].flags.map((flag) => flag.text), ['No built page: it would answer 404', 'Link checker: Not found (HTTP 404)', 'No lastmod']);
  assert.deepEqual(missing.map((page) => page.path), ['/forgotten/'], 'translations have their own sitemaps');
  assert.equal(flagged, 2);
});

test('the editor reads, checks and writes the share image, and leaves it alone when not sent', () => {
  const file = '---\ntitle: "A"\nsummary: "S"\ndate: 2026-11-04\nkeywords:\n  - "a"\nimage: "/assets/images/a.jpg"\nimageAlt: "Alt"\nimageWidth: 1200\nimageHeight: 630\n---\n\nBody.\n';
  const fields = entryFields(file);
  assert.deepEqual([fields.image, fields.imageAlt, fields.imageWidth, fields.imageHeight], ['/assets/images/a.jpg', 'Alt', '1200', '630']);
  const base = {title: 'A', summary: 'S', date: '2026-11-04', slug: 'a', keywords: 'a\nb\nc', body: 'Body.'};
  const form = (extra) => ({get: (name) => ({...base, ...extra})[name] ?? null});
  // Not sent: the image lines are kept as written.
  const kept = serializeEntry(readEntryForm(form({}), {collection: 'blog', isNew: false}).value, file);
  assert.match(kept, /image: "\/assets\/images\/a\.jpg"\nimageAlt: "Alt"\nimageWidth: 1200\nimageHeight: 630/);
  // Changed: all four written together.
  const changed = readEntryForm(form({image: '/assets/images/b.webp', imageAlt: 'New alt', imageWidth: '1600', imageHeight: '840'}), {collection: 'blog', isNew: false});
  assert.equal(changed.errors, undefined);
  const text = serializeEntry(changed.value, file);
  assert.match(text, /image: "\/assets\/images\/b\.webp"\nimageAlt: "New alt"\nimageWidth: 1600\nimageHeight: 840\n---/);
  assert.equal(text.match(/^image:/gm).length, 1);
  // Cleared: none of the four remain.
  const cleared = serializeEntry(readEntryForm(form({image: '', imageAlt: 'x'}), {collection: 'blog', isNew: false}).value, file);
  assert.doesNotMatch(cleared, /^image/m);
  // Refused: a path outside the images, no alt text, an unknown size.
  assert.deepEqual(Object.keys(readEntryForm(form({image: '/etc/passwd', imageAlt: ''}), {collection: 'blog', isNew: false}).errors).sort(), ['image', 'imageAlt']);
  assert.match(readEntryForm(form({image: '/assets/images/c.jpg', imageAlt: 'C', imageWidth: '', imageHeight: ''}), {collection: 'blog', isNew: false}).errors.image, /size is unknown/);
});

test('the SEO pages are listed routes with read and manage permissions, and in the sidebar', () => {
  for (const path of ['/admin/seo/structured-data', '/admin/seo/sitemap/', '/admin/seo/quality', '/admin/seo/links']) assert.equal(requirementFor(path, 'GET'), 'seo:read:all', path);
  assert.equal(requirementFor('/admin/seo/links', 'POST'), 'seo:manage:all');
  assert.equal(requirementFor('/admin/seo/quality', 'POST'), null, 'a read-only page refuses writes');
  assert.equal(requirementFor('/admin/seo/other', 'GET'), null);
  const site = GROUPS.find((group) => group.label === 'Site').items.map((item) => item.href);
  for (const href of ['/admin/seo/quality', '/admin/seo/structured-data', '/admin/seo/sitemap', '/admin/seo/links']) assert.ok(site.includes(href), href);
});

const schema = await fs.readFile(new URL('../../astro/tools/site-db.sql', import.meta.url), 'utf8');
function d1(sql = schema) {
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  return {
    raw: db,
    prepare(text) {
      const statement = db.prepare(text);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({results: statement.all(...args)}),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}

test('the link checker page reads its tables, degrades before the migration, and asks for rechecks', async () => {
  const before = d1('CREATE TABLE jobs (name TEXT)');
  assert.deepEqual(await linkReport(before), {ready: false, state: null, counts: [], problems: []});
  assert.deepEqual([...(await linkStates(before, ['/']))], []);
  const db = d1();
  assert.equal((await linkReport(db)).state, null);
  db.raw.exec(`INSERT INTO seo_link_state (id, build, cursor, pages) VALUES (1, 'b1', 4, 10);
    INSERT INTO seo_links (target, kind, state, status, note) VALUES ('/gone/', 'internal', 'broken', 404, 'Not found'), ('/', 'internal', 'ok', 200, NULL), ('https://example.org/', 'external', 'blocked', 403, 'Refused');
    INSERT INTO seo_link_sources (source, target, label) VALUES ('/about/', '/gone/', 'Old page'), ('/sitemap.xml', '/gone/', NULL), ('/about/', '/', 'Home');`);
  const report = await linkReport(db);
  assert.equal(report.ready, true);
  assert.equal(report.state.cursor, 4);
  assert.deepEqual(report.problems.map((row) => row.target), ['/gone/', 'https://example.org/']);
  assert.deepEqual(report.problems[0].sources, [{source: '/about/', label: 'Old page'}, {source: '/sitemap.xml', label: null}]);
  assert.equal(report.problems[0].appearances, 2);
  assert.equal((await linkStates(db, ['/gone/', '/nope/'])).get('/gone/').status, 404);
  assert.equal(await recheckProblems(db), 2);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM seo_links WHERE checked_build IS NULL AND state IN ('broken', 'blocked')").get().n, 2);
  assert.equal(await restartLinkPass(db), 1);
  assert.equal(db.raw.prepare('SELECT build FROM seo_link_state').get().build, '');
});
