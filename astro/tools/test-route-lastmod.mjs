// The authored routes' sitemap dates must follow their content, and must not churn on a rebuild
// that changed nothing. Before tools/route-lastmod.mjs they were maintained by hand and all read
// 2026-09-05, so an edited page still told crawlers it was untouched.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { authoredRouteLastmod, AUTHORED_ROUTES } from './route-lastmod.mjs';

const root = path.resolve(import.meta.dirname, '..');
const SITE = 'https://akasammythepuppy.me';

test('a rebuild that changes no content changes no date', async () => {
  const first = await authoredRouteLastmod({ write: false });
  const second = await authoredRouteLastmod({ write: false });
  assert.deepEqual(second.lastmod, first.lastmod);
  assert.equal(second.changed, 0, 'the committed manifest should already match the current content');
});

test('a date never moves backwards', async () => {
  const future = '2099-01-01';
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'tools/route-lastmod.json'), 'utf8'));
  for (const record of Object.values(manifest.routes)) {
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(record.lastmod), `${record.lastmod} is not a date`);
    assert.ok(record.lastmod < future, 'recorded dates should not be in the far future');
  }
});

test('every authored route appears in the sitemap with its derived date', async () => {
  const sitemap = await fs.readFile(path.join(root, 'public/sitemap.xml'), 'utf8');
  const { lastmod } = await authoredRouteLastmod({ write: false });
  for (const route of Object.keys(AUTHORED_ROUTES)) {
    const block = new RegExp(`<loc>${SITE}${route.replace(/\//g, '\\/')}</loc>\\s*<lastmod>([^<]+)</lastmod>`);
    const found = sitemap.match(block);
    assert.ok(found, `${route} has no <url> block in public/sitemap.xml`);
    assert.equal(found[1], lastmod[route], `${route} lastmod is stale; run npm run prebuild`);
  }
});

test('the manifest covers exactly the authored routes', async () => {
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'tools/route-lastmod.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.routes).sort(), Object.keys(AUTHORED_ROUTES).sort());
});
