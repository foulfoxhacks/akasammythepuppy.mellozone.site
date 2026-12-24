// The built pages' structured data, checked with the same rules the admin console's Structured
// data page and editor panel show (worker/src/seo-checks.js), and the build report's SEO fields
// those pages read (tools/admin-report.mjs). Needs a current build in dist/.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkStructuredData, expectedTypesMissing, jsonLdBlocks } from '../worker/src/seo-checks.js';

const dist = path.resolve(import.meta.dirname, '..', 'dist');
const report = JSON.parse(await fs.readFile(path.join(dist, 'admin', 'report.json'), 'utf8'));

test('every built page’s JSON-LD has the properties its types require', () => {
  const failing = report.pages
    .filter((page) => page.structured?.errors)
    .map((page) => `${page.path}: ${page.structured.nodes.filter((node) => node.status === 'fail').map((node) => `${node.type} (${node.problems.join('; ')})`).join(', ')}`);
  assert.deepEqual(failing, []);
  assert.ok(report.pages.every((page) => page.structured), 'every page was checked');
});

test('posts and changelog entries carry an article, breadcrumbs, the site, the person and an image', async () => {
  const routes = report.pages.map((page) => page.path).filter((route) => /^\/(blog|changelog)\/[a-z0-9-]+\/$/.test(route) && !/\/\d+\/$/.test(route));
  assert.ok(routes.length > 0, 'there are entry pages');
  for (const route of routes) {
    const html = await fs.readFile(path.join(dist, route.slice(1), 'index.html'), 'utf8');
    const check = checkStructuredData(jsonLdBlocks(html));
    assert.deepEqual(expectedTypesMissing(check), [], route);
  }
});

test('the build report carries what the console’s SEO pages read', () => {
  assert.ok(report.sitemapEntries.length > 0);
  assert.ok(report.sitemapEntries.every((entry) => entry.path.startsWith('/') && 'lastmod' in entry && typeof entry.built === 'boolean'));
  assert.deepEqual(report.sitemapEntries.filter((entry) => !entry.built).map((entry) => entry.path), [], 'every listed address has a built page');
  assert.ok(report.shareImages.some((image) => image.src === '/assets/images/social/card-v9-blog.jpg' && image.width === 1200 && image.height === 630));
  assert.ok(report.shareImages.every((image) => image.src.startsWith('/assets/images/') && image.bytes > 0));
  for (const entry of [...report.content.blog, ...report.content.changelog]) {
    assert.ok(Array.isArray(entry.headingProblems) && Array.isArray(entry.missingAlt), entry.file);
  }
});
