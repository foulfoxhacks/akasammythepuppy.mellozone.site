import test from 'node:test';
import assert from 'node:assert/strict';
import { reportView, VIEWS } from '../src/lib/seo-views.js';

test('SEO filters distinguish translated routes from root sitemap membership', () => {
  const pages = [{path: '/work/', listed: true}, {path: '/es/work/', listed: true}, {path: '/press/', listed: false}, {path: '/ja/', listed: false}];
  assert.deepEqual(pages.filter(VIEWS.translations[1]).map(page => page.path), ['/es/work/', '/ja/']);
  assert.deepEqual(pages.filter(VIEWS.unlisted[1]).map(page => page.path), ['/press/', '/ja/']);
});

test('only declared SEO filters can be selected', () => {
  for (const key of [null, '', 'missing', 'constructor', '__proto__']) assert.equal(reportView(key), 'all');
  for (const key of Object.keys(VIEWS)) assert.equal(reportView(key), key);
});
