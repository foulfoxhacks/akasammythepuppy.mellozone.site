// The header and footer must be the same on every page.
//
// They were not: the footer rendered by ArticlePage.astro omitted /media-kit/, so thirteen blog
// and changelog pages linked to a different footer than the rest of the site, and only /press/
// marked its own footer link with aria-current. Both came from the chrome existing in twelve
// separate copies. src/lib/site-chrome.ts is now the single source; this test holds the line.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { htmlFiles } from './optimize-delivery.mjs';

// Declared here rather than imported from src/lib/site-chrome.ts on purpose: the test states what
// the navigation should be, independently of the code that renders it. A change to either one has
// to be made deliberately in both places.
const EXPECTED_PRIMARY = [
  '/about/', '/work/', '/projects/', '/community/', '/schedule/', '/live/', '/connect/',
  'https://discord.mellozone.site/'
];
const EXPECTED_FOOTER = [
  '/', '/about/', '/work/', '/projects/', '/community/', '/schedule/', '/live/', '/connect/',
  '/press/', '/media-kit/', '/blog/', '/changelog/', '/privacy/', '/terms/', 'https://mellozone.site/'
];
const EXPECTED_COMPACT = [
  '/', '/about/', '/work/', '/projects/', '/community/', '/schedule/', '/live/', '/connect/',
  'https://mellozone.site/'
];

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

const block = (html, pattern) => html.match(pattern)?.[0] ?? null;
const hrefs = (markup) => [...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1]);

// Canonical pages are directory index documents plus the error page. The other HTML in dist/ is
// legacy .html redirect stubs kept for old inbound links and a search-console verification file;
// none of them render site chrome.
const isCanonicalPage = (file) => {
  const name = path.basename(file);
  return name === 'index.html' || name === '404.html';
};

const documents = [];
for (const file of (await htmlFiles(dist)).filter(isCanonicalPage)) {
  const html = await fs.readFile(file, 'utf8');
  documents.push({
    route: '/' + path.relative(dist, file).replaceAll(path.sep, '/').replace(/index\.html$/, ''),
    file,
    header: block(html, /<header[^>]*class="site-header[^"]*"[\s\S]*?<\/header>/),
    footerNav: block(html, /<nav[^>]*class="footer-links"[\s\S]*?<\/nav>/)
  });
}

test('the build produced documents to check', () => {
  assert.ok(documents.length > 0, 'run npm run build first');
});

for (const document of documents) {
  const isErrorPage = document.file.endsWith('404.html');

  if (!isErrorPage) {
    test(`${document.route} renders the shared primary navigation`, () => {
      assert.ok(document.header, `${document.route} has no site header`);
      assert.deepEqual(hrefs(document.header.match(/<nav[^>]*class="site-nav"[\s\S]*?<\/nav>/)[0]), EXPECTED_PRIMARY);
    });
  }

  test(`${document.route} renders the shared footer navigation`, () => {
    assert.ok(document.footerNav, `${document.route} has no footer navigation`);
    assert.deepEqual(hrefs(document.footerNav), isErrorPage ? EXPECTED_COMPACT : EXPECTED_FOOTER);
  });
}

test('each page marks its own destination in the footer navigation', () => {
  const footerDestinations = new Set(EXPECTED_FOOTER);
  for (const document of documents) {
    if (!footerDestinations.has(document.route)) continue;
    assert.match(
      document.footerNav,
      new RegExp(`<a aria-current="page" href="${document.route.replace(/\//g, '\\/')}"`),
      `${document.route} should mark its own footer link with aria-current="page"`
    );
  }
});

test('no page carries more than one aria-current="page" per navigation', () => {
  for (const document of documents) {
    for (const [name, markup] of [['header', document.header], ['footer', document.footerNav]]) {
      if (!markup) continue;
      const count = markup.match(/aria-current="page"/g)?.length ?? 0;
      assert.ok(count <= 1, `${document.route} ${name} has ${count} aria-current="page" links`);
    }
  }
});
