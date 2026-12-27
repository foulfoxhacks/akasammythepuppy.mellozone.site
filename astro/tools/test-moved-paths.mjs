// Moved addresses, checked against the build.
//
// The Worker answers each old address in MOVED_PATHS with a 301 to its replacement. That is only
// right while the replacement is a real page and the old address is not: a slug change could send
// the redirect to a 404, and a page rebuilt at the old address would be hidden behind the
// redirect. tools/test-worker.mjs checks the redirect itself.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MOVED_PATHS } from '../worker/src/worker.js';
import { archiveNoindex } from '../src/lib/search-inventory.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const SITE = 'https://akasammythepuppy.me';
const built = (route) => fs.access(path.join(dist, ...route.split('/').filter(Boolean), 'index.html')).then(() => true, () => false);
const sitemap = await fs.readFile(path.join(dist, 'sitemap.xml'), 'utf8');

test('there is at least one moved address to check', () => {
  assert.ok(MOVED_PATHS.size > 0);
});

for (const [from, to] of MOVED_PATHS) {
  test(`${from} redirects to a page the build produces`, async () => {
    // A guide that moved to the developer site is checked by that site's own build.
    if (to.startsWith('https://foulfoxhacks.dev/')) return;
    assert.ok(await built(to), `${to} is not in the build, so the redirect would land on a 404`);
    assert.equal(sitemap.includes(`<loc>${SITE}${to}</loc>`), !archiveNoindex(to), `${to} sitemap eligibility must match the curated archive policy`);
  });

  test(`${from} is no longer built or listed`, async () => {
    assert.equal(await built(from), false, `${from} is built again; the redirect would hide it`);
    assert.ok(!sitemap.includes(`<loc>${SITE}${from}</loc>`), `${from} is still in the sitemap`);
  });
}
