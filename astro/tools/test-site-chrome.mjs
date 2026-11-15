// The header and footer must be the same on every page.
//
// They were not: the footer rendered by ArticlePage.astro omitted /media-kit/, so thirteen blog
// and changelog pages linked to a different footer than the rest of the site, and only /press/
// marked its own footer link with aria-current. Both came from the chrome existing in twelve
// separate copies. src/lib/site-chrome.ts is now the single source; this test holds the line.
//
// The 404 page used to be the exception, with no header and a reduced footer, so a visitor who
// followed a dead link lost the site navigation exactly when they needed it. It is not exempt.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { htmlFiles } from './optimize-delivery.mjs';
import { LOCALES, TRANSLATED_ROUTES, localeOfPath, localizedPath } from '../src/i18n/locales.mjs';

// Declared here rather than imported from src/lib/site-chrome.ts on purpose: the test states what
// the navigation should be, independently of the code that renders it. A change to either one has
// to be made deliberately in both places.
const EXPECTED_PRIMARY = [
  '/about/', '/work/', '/projects/', '/community/', '/schedule/', '/live/', '/connect/',
  'https://discord.com/invite/BUvasrwDWP'
];
const EXPECTED_FOOTER = [
  '/', '/about/', '/work/', '/projects/', '/community/', '/schedule/', '/live/', '/connect/',
  '/press/', '/media-kit/', '/blog/', '/changelog/', '/now/', '/avatars/', '/buttons/', '/guestbook/', 'https://mellozone.site/'
];
// Policy pages are linked on the copyright line, not in the footer navigation.
const EXPECTED_LEGAL = ['/privacy/', '/terms/', '/trust/'];
const COPYRIGHT = 'Nexium Development Group, LLC // Sammy Belcastro. All Rights Reserved.';
// Sammy's profiles, as round icons in the footer, in this order. The Discord invite and Mello Zone
// are community destinations rather than Sammy's own profiles, so only the others carry rel="me".
const EXPECTED_SOCIAL = [
  'https://discord.com/invite/BUvasrwDWP', 'https://www.twitch.tv/akasammythepuppy', 'https://kick.com/akasammythepuppy',
  'https://www.youtube.com/@akasammythepuppy', 'https://www.tiktok.com/@akasammythepuppy',
  'https://www.instagram.com/akasammythepuppy', 'https://bsky.app/profile/akasammythepuppy.me',
  'https://x.com/akasammythepup', 'https://github.com/foulfoxhacks', 'https://mellozone.site/'
];
const NOT_OWN_PROFILES = new Set(['https://discord.com/invite/BUvasrwDWP', 'https://mellozone.site/']);
// The machine-readable files, linked from every footer; an indexed language links its own sitemap.
const EXPECTED_MACHINES = ['/rss.xml', '/sitemap.xml', '/llms.txt', '/profile.json', '/robots.txt', '/.well-known/security.txt'];

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

// A translated page links to the same destinations in its own language wherever that page has a
// translation, so /es/about/ links to /es/work/ but still to /blog/ and /media-kit/.
const inLanguage = (destinations, locale) => !locale ? destinations : destinations.map((href) => {
  const [route, rest = ''] = href.split(/(?=#)/);
  return TRANSLATED_ROUTES.includes(route) ? localizedPath(route, locale) + rest : href;
});

const block = (html, pattern) => html.match(pattern)?.[0] ?? null;
const hrefs = (markup) => [...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1]);

// Canonical pages are directory index documents plus the error page. The other HTML in dist/ is
// legacy .html redirect stubs kept for old inbound links and a search-console verification file;
// none of them render site chrome.
const isCanonicalPage = (file) => {
  const name = path.basename(file);
  return name === 'index.html' || name === '404.html';
};

// The languages this build contains: every page's header offers each of them.
const builtLanguages = [];
for (const locale of LOCALES) {
  if (await fs.stat(path.join(dist, ...locale.prefix.split('/').filter(Boolean), 'index.html')).then(() => true, () => false)) builtLanguages.push(locale);
}

const documents = [];
for (const file of (await htmlFiles(dist)).filter(isCanonicalPage)) {
  const html = await fs.readFile(file, 'utf8');
  const route = '/' + path.relative(dist, file).replaceAll(path.sep, '/').replace(/index\.html$/, '');
  const translated = localeOfPath(route);
  documents.push({
    route,
    englishRoute: translated?.route ?? route,
    locale: translated?.locale ?? null,
    file,
    header: block(html, /<header[^>]*class="site-header[^"]*"[\s\S]*?<\/header>/),
    footerNav: block(html, /<nav[^>]*class="footer-links"[\s\S]*?<\/nav>/),
    legal: block(html, /<p class="footer-legal">[\s\S]*?<\/p>/),
    privacySignal: block(html, /<p class="footer-privacy-signal"[\s\S]*?<\/p>/),
    displayDialog: block(html, /<dialog[^>]*id="display-settings"[\s\S]*?<\/dialog>/),
    social: block(html, /<nav aria-label="[^"]*" class="footer-social">[\s\S]*?<\/nav>/),
    machines: block(html, /<nav aria-label="[^"]*" class="footer-machines">[\s\S]*?<\/nav>/),
    languageMenu: block(html, /<details class="language-menu"[\s\S]*?<\/details>/),
    head: html.split('</head>')[0],
    breadcrumbs: [...html.matchAll(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>[\s\S]*?<\/nav>/g)].map((match) => match[0])
  });
}

test('the build produced documents to check', () => {
  assert.ok(documents.length > 0, 'run npm run build first');
});

for (const document of documents) {
  test(`${document.route} renders the shared primary navigation`, () => {
    assert.ok(document.header, `${document.route} has no site header`);
    assert.deepEqual(hrefs(document.header.match(/<nav[^>]*class="site-nav"[\s\S]*?<\/nav>/)[0]), inLanguage(EXPECTED_PRIMARY, document.locale));
  });

  test(`${document.route} renders the shared footer navigation`, () => {
    assert.ok(document.footerNav, `${document.route} has no footer navigation`);
    assert.deepEqual(hrefs(document.footerNav), inLanguage(EXPECTED_FOOTER, document.locale));
  });

  // site-v18.js swaps in the sentence for the visitor's own signal; the page must carry all three,
  // a general sentence for visitors without JavaScript, and the way to the privacy choices.
  // The Display settings button sits in the header and opens one dialog, and the head script
  // applies saved choices before the first paint. Every page needs all three, or a saved theme or
  // text size would apply on some pages and not others.
  test(`${document.route} carries the display settings`, () => {
    assert.match(document.header ?? '', /<button[^>]*aria-controls="display-settings"[^>]*data-display-open/, `${document.route}: no settings button in the header`);
    assert.ok(document.displayDialog, `${document.route}: no settings dialog`);
    for (const name of ['theme', 'text', 'spacing', 'font', 'links', 'motion']) {
      assert.match(document.displayDialog, new RegExp(`name="${name}"`), `${document.route}: the dialog has no ${name} control`);
    }
    assert.ok(document.head.includes("localStorage.getItem('sammy-display')"), `${document.route}: the saved-preferences script is not in <head>`);
  });

  test(`${document.route} links Sammy's profiles as footer icons`, () => {
    assert.ok(document.social, `${document.route} has no profile icons in the footer`);
    const links = [...document.social.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
    assert.deepEqual(hrefs(document.social), EXPECTED_SOCIAL);
    for (const link of links) {
      const href = link.match(/href="([^"]+)"/)[1];
      assert.match(link, /aria-label="[^"]+"/, `${document.route}: the ${href} icon has no name`);
      assert.equal(/\brel="me"/.test(link), !NOT_OWN_PROFILES.has(href), `${document.route}: rel="me" on ${href}`);
    }
  });

  test(`${document.route} links the machine-readable files`, () => {
    assert.ok(document.machines, `${document.route} has no For machines links`);
    const sitemap = document.locale?.status === 'indexed' ? `${document.locale.prefix}/sitemap.xml` : '/sitemap.xml';
    assert.deepEqual(hrefs(document.machines), EXPECTED_MACHINES.map((href) => href === '/sitemap.xml' ? sitemap : href));
  });

  test(`${document.route} offers every built language in the header`, () => {
    if (!builtLanguages.length) return assert.equal(document.languageMenu, null, `${document.route}: a language menu with no languages built`);
    assert.ok(document.languageMenu && document.header?.includes(document.languageMenu), `${document.route}: no language menu in the header`);
    const items = [...document.languageMenu.matchAll(/<a\b[^>]*\bhreflang="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(items, ['en', ...builtLanguages.map((locale) => locale.hreflang)], `${document.route}: language menu entries`);
    const current = document.languageMenu.match(/<a aria-current="true"[^>]*hreflang="([^"]+)"/)?.[1];
    assert.equal(current, document.locale?.hreflang ?? 'en', `${document.route}: the page's own language is not marked`);
  });

  test(`${document.route} shows the visitor's privacy signal in the footer`, () => {
    assert.ok(document.privacySignal, `${document.route} has no privacy signal in the footer`);
    for (const state of ['gpc', 'dnt', 'none']) {
      assert.match(document.privacySignal, new RegExp(`data-text-${state}="[^"]+"`), `${document.route}: no ${state} sentence`);
    }
    assert.match(document.privacySignal, /<span data-privacy-signal-text>[^<]+<\/span>/);
    assert.deepEqual(hrefs(document.privacySignal), inLanguage(['/privacy/#choices'], document.locale));
  });

  test(`${document.route} links the policy pages beside an unchanged copyright line`, () => {
    assert.ok(document.legal, `${document.route} has no footer legal line`);
    const policy = block(document.legal, /<span class="footer-policy">[\s\S]*?<\/span>/);
    assert.ok(policy, `${document.route} has no policy links on the legal line`);
    assert.deepEqual(hrefs(policy), inLanguage(EXPECTED_LEGAL, document.locale));
    assert.ok(document.legal.includes(COPYRIGHT), `${document.route} changed the copyright wording`);
    // Taking consent back must be as easy as giving it, from every page.
    assert.match(policy, /<button class="footer-cookie-choices" data-cookie-choices(?:="")? type="button">[^<]+<\/button>/, `${document.route} has no Cookie choices button beside the policy links`);
  });
}

test('each page marks its own destination in the footer navigation', () => {
  const footerDestinations = new Set(EXPECTED_FOOTER);
  const legalDestinations = new Set(EXPECTED_LEGAL);
  for (const document of documents) {
    const markup = footerDestinations.has(document.englishRoute) ? document.footerNav
      : legalDestinations.has(document.englishRoute) ? document.legal
      : null;
    if (!markup) continue;
    assert.match(
      markup,
      new RegExp(`<a aria-current="page" href="${document.route.replace(/\//g, '\\/')}"`),
      `${document.route} should mark its own footer link with aria-current="page"`
    );
  }
});

// Breadcrumbs had four looks: the press, privacy and terms pages had their own class, and the
// media kit and project pages restyled the shared one. Only the press and project pages marked the
// current page. One class, styled once in site-v18.css, and the current page marked everywhere.
test('every breadcrumb uses the shared class and marks the current page last', () => {
  for (const document of documents) {
    for (const nav of document.breadcrumbs) {
      assert.match(nav, /^<nav\b[^>]*\bclass="breadcrumbs"/, `${document.route} has a breadcrumb without the shared class`);
      assert.match(nav, /<span aria-current="page">[^<]+<\/span>\s*<\/nav>$/,`${document.route} does not mark its last breadcrumb as the current page`);
    }
  }
});

test('no page carries more than one aria-current="page" per navigation', () => {
  for (const document of documents) {
    for (const [name, markup] of [['header', document.header], ['footer', document.footerNav], ['legal line', document.legal]]) {
      if (!markup) continue;
      const count = markup.match(/aria-current="page"/g)?.length ?? 0;
      assert.ok(count <= 1, `${document.route} ${name} has ${count} aria-current="page" links`);
    }
  }
});

// Every footer links /profile.json. It must say exactly what the Connect page, the directory of
// Sammy's official profiles, says about Sammy, so a crawler reading either gets the same identity.
test('profile.json is the Person record the Connect page publishes', async () => {
  const profile = JSON.parse(await fs.readFile(path.join(dist, 'profile.json'), 'utf8'));
  const connect = await fs.readFile(path.join(dist, 'connect', 'index.html'), 'utf8');
  const person = [...connect.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap(([, json]) => { const data = JSON.parse(json); return data['@graph'] ?? [data]; })
    .find((node) => node['@id'] === 'https://akasammythepuppy.me/#sammy' && [node['@type']].flat().includes('Person'));
  assert.ok(person, 'the built Connect page has no Person record for /#sammy');
  assert.equal(profile['@context'], 'https://schema.org');
  const { '@context': _context, ...record } = profile;
  assert.deepEqual(record, person);
});
