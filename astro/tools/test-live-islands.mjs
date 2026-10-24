// Live islands as built: what dist/ actually ships for the Discord presence card.
//
// Three ways this can break without any source test noticing:
//   - a page keeps an <!--island:NAME--> marker but no component fills it, so the card silently
//     disappears from the page;
//   - the island's script chunks are missing from dist/_astro, so it never hydrates;
//   - the per-page CSS purge drops .status-pill.online / .offline, because those classes only
//     exist at runtime inside an island bundle, not in the HTML or in public/assets/js.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { htmlFiles } from './optimize-delivery.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const home = await fs.readFile(path.join(dist, 'index.html'), 'utf8');

const exists = (href) => fs.access(path.join(dist, href.split('?')[0])).then(() => true, () => false);

test('no built page is left holding an unfilled island marker', async () => {
  const leftovers = [];
  for (const file of await htmlFiles(dist)) {
    if ((await fs.readFile(file, 'utf8')).includes('<!--island:')) leftovers.push(path.relative(dist, file));
  }
  assert.deepEqual(leftovers, []);
});

test('the home page server-renders the presence card inside its own box, then hydrates it', async () => {
  const card = home.match(/<div class="presence-line" data-lanyard-card="">([\s\S]*?)<\/astro-island><\/div>/)?.[1];
  assert.ok(card, 'the presence island is not inside .presence-line');
  assert.match(card, /<astro-island\b[^>]*\bclient="visible"/, 'the card hydrates only when it scrolls near view');
  assert.match(card, /data-lanyard-avatar=""/);
  assert.match(card, /class="presence-name"/);
  assert.match(card, /Live status loads when this section comes into view\./, 'the card has content before any JavaScript runs');

  for (const attribute of ['component-url', 'renderer-url']) {
    const href = card.match(new RegExp(`\\b${attribute}="([^"]+)"`))?.[1];
    assert.ok(href?.startsWith('/_astro/'), `${attribute} should point into /_astro/, got ${href}`);
    assert.ok(await exists(href), `${attribute} ${href} is missing from the build`);
  }
});

test('the purged home page CSS keeps the states the island sets at runtime', async () => {
  const sheets = [...home.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi)]
    .map(([tag]) => tag.match(/\bhref=["']([^"']+)["']/i)?.[1])
    .filter((href) => href?.startsWith('/assets/css/pages/'));
  assert.ok(sheets.length, 'the home page links no purged stylesheet');
  const css = (await Promise.all(sheets.map((href) => fs.readFile(path.join(dist, href), 'utf8')))).join('');
  for (const selector of ['.status-pill.online', '.status-pill.offline', '.presence-line img']) {
    assert.ok(css.includes(selector), `${selector} was purged from the home page CSS`);
  }
});
