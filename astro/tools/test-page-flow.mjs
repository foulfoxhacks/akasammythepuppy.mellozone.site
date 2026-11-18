// "Where to next?": every page that ends with onward links ends with exactly the ones
// src/lib/page-flow.ts gives it, each described the way that table describes it, in English and in
// every translated copy of the page. tools/audit.py leaves this block out of its authored-text
// comparison because it is rendered rather than written in the page source; this is its check.
//
// Requires a current build in dist/.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DESTINATIONS, NEXT_HEADING, PAGE_NEXT, pageNextKey } from '../src/lib/page-flow.ts';

const dist = path.resolve(import.meta.dirname, '..', 'dist');
const pages = (await fs.readdir(dist, { recursive: true })).filter((file) => file.endsWith('index.html'));
const routeOf = (file) => `/${path.dirname(file).replaceAll('\\', '/')}/`.replace(/^\/\.\/$/, '/').replace(/\/+/g, '/');
const LOCALE = /^\/(es|pt-br|de|fr|ru|ja|zh-cn)\//;

const withNext = [];
for (const file of pages) {
  const html = await fs.readFile(path.join(dist, file), 'utf8');
  const block = html.match(/<nav[^>]*data-page-next[^>]*>[\s\S]*?<\/nav>/);
  if (block) withNext.push({ route: routeOf(file), block: block[0] });
}

test('the home page ends with its onward links, in English and every language', () => {
  const routes = withNext.map((page) => page.route);
  assert.ok(routes.includes('/'), 'the English home page');
  for (const locale of ['es', 'pt-br', 'de', 'fr', 'ru', 'ja', 'zh-cn']) assert.ok(routes.includes(`/${locale}/`), `the ${locale} home page`);
});

test('each page links exactly where page-flow.ts says, in that order', () => {
  for (const { route, block } of withNext) {
    const english = route.replace(LOCALE, '/');
    const expected = PAGE_NEXT[pageNextKey(english)];
    assert.ok(expected, `${route} has an ending but no entry in PAGE_NEXT`);
    const locale = route.match(LOCALE)?.[1];
    const hrefs = [...block.matchAll(/<a[^>]*class="flow-card"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*class="flow-card"/g)].map((m) => m[1] ?? m[2]);
    // A translated page links to the same page in its own language where one is built, and to the
    // English page where it isn't (the blog, for example), as the rest of the page does.
    const built = new Set(pages.map(routeOf));
    const localised = expected.map((href) => (locale && href.startsWith('/') && built.has(`/${locale}${href}`) ? `/${locale}${href}` : href));
    assert.deepEqual(hrefs, localised, route);
  }
});

test('the English endings use the table’s titles and lines, escaped', () => {
  for (const { route, block } of withNext.filter((page) => !LOCALE.test(page.route))) {
    assert.ok(block.includes(`>${NEXT_HEADING}<`), `${route}: the heading`);
    for (const href of PAGE_NEXT[pageNextKey(route)]) {
      const { title, line } = DESTINATIONS[href];
      const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      assert.ok(block.includes(`<h3>${escaped(title)}</h3>`), `${route}: ${title}`);
      assert.ok(block.includes(`<p>${escaped(line)}</p>`), `${route}: ${line}`);
    }
  }
});

test('every destination a page points to is described, and no page points to itself', () => {
  for (const [key, targets] of Object.entries(PAGE_NEXT)) {
    assert.equal(new Set(targets).size, 3, `${key}: three different destinations`);
    for (const href of targets) {
      assert.ok(DESTINATIONS[href], `${key} points to ${href}, which has no description`);
      assert.notEqual(href, key, `${key} points to itself`);
    }
  }
});
