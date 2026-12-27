import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AUDIT_JOB, BOTS, ISSUES, openCrawlers, restartCrawlerPass } from '../../astro/worker/src/crawler-report.js';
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

test('admin crawler report has an independent, import-free shared module', async () => {
  const source = await readFile(new URL('../../astro/worker/src/crawler-report.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/pages/admin/seo/crawlers.astro', import.meta.url), 'utf8');
  // The previous dynamic import of worker.js meant Vite resolved the creator's generated CSP manifest
  // even though the admin page never ran the scheduled audit. The shared report must not import anything.
  assert.doesNotMatch(source, /(?:^\s*import\s|\bimport\s*\(|^\s*export\s+[^\n]*\sfrom\s)/m);
  assert.match(page, /from ['"][^'"]*\/crawler-report\.js['"]/);
  assert.doesNotMatch(page, /from ['"][^'"]*\/crawlers\.js['"]/);
  assert.equal(AUDIT_JOB.everyMinutes, 10);
  assert.ok(BOTS.some((bot) => bot.id === 'bingbot'));
  assert.ok(ISSUES['robots-reserved']);
  const [response, status] = await openCrawlers({});
  assert.equal(status, 503);
  assert.equal(response.error, 'unbound');
  const db = { prepare: (sql) => ({ run: async () => { assert.match(sql, /UPDATE crawler_state SET cursor = 0/); return { meta: { changes: 1 } }; } }) };
  assert.equal(await restartCrawlerPass(db), 1);
});
