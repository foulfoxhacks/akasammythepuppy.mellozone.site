// The Media pages' libraries without a build: the route map, the sidebar, the filters, the usage
// read from the build report through the backend, and the quota figures against the site's real
// schema in node:sqlite. The checks themselves are tested in ../astro/tools/test-media.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { ROUTES, requirementFor } from '../src/lib/permissions.js';
import { GROUPS, paletteEntries } from '../src/lib/navigation.js';
import { inspectEnvironment } from '../src/lib/environment.js';
import { filterByUsage, filtering, loadUsage, mediaQuery, orphans, quotaFigures, readMediaFilters, thumbFor } from '../src/lib/media.js';
import { CONSOLE_PATHS } from '../../astro/worker/src/admin-console.js';
import { MB, checkUpload, insertMedia, saveQuotaSetting } from '../../astro/worker/src/media.js';
import { jpeg, png, webp } from '../../astro/tools/lib/media-fixtures.mjs';

const schema = await fs.readFile(new URL('../../astro/tools/site-db.sql', import.meta.url), 'utf8');
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
      };
      return api;
    }
  };
}
const HASH = 'a'.repeat(64);
const request = new Request('https://akasammythepuppy.me/admin/media', { headers: { cookie: 'admin_session=x' } });
const siteAnswering = (report, status = 200) => ({ fetch: async () => new Response(JSON.stringify({ report }), { status, headers: { 'content-type': 'application/json' } }) });

test('every media route is mapped with the permission its method needs, and forwarded by the site Worker', () => {
  const expect = [
    ['/admin/media', 'GET', 'media:read:all'], ['/admin/media/', 'GET', 'media:read:all'], ['/admin/media', 'POST', null],
    ['/admin/media/orphans', 'GET', 'media:read:all'], ['/admin/media/orphans', 'POST', 'media:delete:all'],
    ['/admin/media/settings', 'GET', 'media:read:all'], ['/admin/media/settings', 'POST', 'media:manage:all'],
    [`/admin/media/${HASH}`, 'GET', 'media:read:all'], [`/admin/media/${HASH}`, 'POST', 'media:update:all'], [`/admin/media/${HASH}`, 'DELETE', null],
    ['/admin/api/media/upload', 'POST', 'media:create:all'], ['/admin/api/media/upload', 'GET', null],
    [`/admin/api/media/file/${HASH}`, 'GET', 'media:read:all'], [`/admin/api/media/file/${HASH}`, 'HEAD', 'media:read:all'], [`/admin/api/media/file/${HASH}`, 'POST', null],
    ['/admin/media/not-a-hash', 'GET', null], [`/admin/media/${'A'.repeat(64)}`, 'GET', null], [`/admin/api/media/file/${HASH}.png`, 'GET', null]
  ];
  for (const [path, method, needed] of expect) assert.equal(requirementFor(path, method), needed, `${method} ${path}`);
  for (const route of ROUTES.filter((item) => /media/.test(String(item.pattern)))) {
    if (route.POST) assert.match(route.action, /^media\./, `${route.pattern} audits as media.*`);
  }
  for (const path of ['/admin/media', '/admin/media/orphans', '/admin/media/settings', `/admin/media/${HASH}`, '/admin/api/media/upload', `/admin/api/media/file/${HASH}`]) {
    assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test(path)), `forwarded: ${path}`);
  }
});

test('the library, unused media and storage sit under Content, with an upload action in the palette', () => {
  const content = GROUPS.find((group) => group.label === 'Content').items.map((item) => item.href);
  for (const href of ['/admin/media', '/admin/media/orphans', '/admin/media/settings']) assert.ok(content.includes(href), href);
  assert.ok(paletteEntries({ role: 'owner' }).some((entry) => entry.href === '/admin/media#upload'));
  const media = inspectEnvironment({ MEDIA: { get() {}, put() {}, head() {}, createMultipartUpload() {} } }).find((item) => item.name === 'MEDIA');
  assert.deepEqual([media.present, media.found, media.matches, media.required], [true, 'R2 bucket', true, false]);
  assert.equal(inspectEnvironment({}).find((item) => item.name === 'MEDIA').present, false);
});

test('filters are read from the address, limited to their values, and written back without defaults', () => {
  const filters = readMediaFilters(new URL('https://x/admin/media?q=%20desk%20%20photo&type=svg&usage=unused&alt=bogus&view=list'));
  assert.deepEqual(filters, { q: 'desk photo', type: '', usage: 'unused', alt: '', view: 'list' });
  assert.equal(filtering(filters), true);
  assert.equal(filtering(readMediaFilters(new URL('https://x/admin/media?view=list'))), false, 'the view is not a filter');
  assert.equal(mediaQuery(filters), '/admin/media?q=desk+photo&usage=unused&view=list');
  assert.equal(mediaQuery({ view: 'grid' }), '/admin/media');
  const items = [{ hash: 'a' }, { hash: 'b' }];
  const usage = new Map([['a', [{ kind: 'page' }]]]);
  assert.deepEqual(filterByUsage(items, usage, 'used').map((item) => item.hash), ['a']);
  assert.deepEqual(filterByUsage(items, usage, 'unused').map((item) => item.hash), ['b']);
  assert.equal(filterByUsage(items, null, 'unused').length, 2, 'without usage nothing is filtered away');
  assert.deepEqual(thumbFor({ hash: 'x', width: 10, height: 5, variants: [{ hash: 'v', width: 640, height: 320 }] }), { hash: 'v', width: 640, height: 320 });
  assert.deepEqual(thumbFor({ hash: 'x', width: 10, height: 5, variants: [] }), { hash: 'x', width: 10, height: 5 });
});

test('usage comes from the deployed report; without it, or from before the library, nothing is unused', async () => {
  const items = [{ hash: HASH, variants: [] }];
  const known = await loadUsage({ SITE: siteAnswering({ generatedAt: '2026-12-24T00:00:00Z', media: [{ key: HASH, kind: 'blog', label: 'Post', href: '/admin/content/edit?file=x' }] }) }, request, items);
  assert.equal(known.usage.get(HASH).length, 1);
  assert.equal(known.generatedAt, '2026-12-24T00:00:00Z');
  const old = await loadUsage({ SITE: siteAnswering({ generatedAt: '2026-12-01T00:00:00Z' }) }, request, items);
  assert.equal(old.usage, null);
  assert.match(old.reason, /predates the media library/);
  const down = await loadUsage({ SITE: siteAnswering(null, 500) }, request, items);
  assert.equal(down.usage, null);
  assert.match(down.reason, /couldn’t be read/);
  assert.equal((await loadUsage({}, request, items)).usage, null, 'no SITE binding');
});

test('the quota meter and the unused list read the real tables', async () => {
  const db = d1();
  assert.deepEqual(await quotaFigures(db), { bytes: 0, items: 0, quota: 2048 * MB, percent: 0, tone: 'ok' });
  const used = (await checkUpload({ original: jpeg(2000, 1000), variants: [webp(640, 320)], alt: 'Used' })).value;
  const spare = (await checkUpload({ original: png(300, 300), name: 'spare.png' })).value;
  await insertMedia(db, used, { by: 'me' });
  await insertMedia(db, spare, { by: 'me' });
  await saveQuotaSetting(db, 50 * MB);
  const figures = await quotaFigures(db);
  assert.equal(figures.items, 2);
  assert.equal(figures.quota, 50 * MB);
  assert.equal(figures.tone, 'ok');
  const env = { SITE_DB: db, SITE: siteAnswering({ media: [{ key: used.variants[0].hash, kind: 'page', label: '/about/', href: '/about/' }] }) };
  const list = await orphans(env, request);
  assert.deepEqual(list.items.map((item) => item.name), ['spare.png'], 'an image whose variant is used is not unused');
  const unknown = await orphans({ SITE_DB: db, SITE: siteAnswering(null, 500) }, request);
  assert.deepEqual(unknown.items, []);
});
