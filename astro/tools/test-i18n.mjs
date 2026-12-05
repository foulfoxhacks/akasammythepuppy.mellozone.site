// Translated pages must be complete, correctly linked and correctly marked for search engines.
//
// tools/i18n.mjs renders each language from the built English pages. This test renders every
// language in memory, published or still a draft, so the machinery is exercised in every build even
// before any language goes live. It checks, for each translated page:
//   - every translation carries exactly the tags of its English sentence (no broken or redirected
//     links, no lost emphasis);
//   - the page declares its own language, canonical address and Open Graph locale, and is noindex
//     unless its language is marked indexed;
//   - every link to another translated page stays in the same language;
//   - the footer lists every built language, marking the current one;
//   - a language past draft has a translation for every English sentence recorded in
//     src/i18n/source.en.json, and for every sentence the page's scripts write (CLIENT_STRINGS).
//     Drafts only report their coverage;
//   - the script sentences are still the ones the scripts write, and a page that carries them
//     carries readable data;
//   - an indexed language is in the sitemap, so publishing one cannot skip that step.
//
// It also reports, without failing, English sentences that are new since source.en.json was last
// extracted: the live status line changes with the stream, so new English alone is not an error.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_LOCALE, LOCALES, SITE, TRANSLATED_ROUTES, builtLocales, localizedPath } from '../src/i18n/locales.mjs';
import { CLIENT_STRINGS, SOURCE_FILE, extractSegments, languageSitemap, offerOf, parseHtml, readCatalog, segmentsOf, translatePage, withoutLanguageLinks } from './i18n.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const englishOf = (route) => fs.readFile(path.join(dist, ...route.split('/').filter(Boolean), 'index.html'), 'utf8');
const source = JSON.parse(await fs.readFile(SOURCE_FILE, 'utf8'));
const englishPages = Object.fromEntries(await Promise.all(TRANSLATED_ROUTES.map(async (route) => {
  // The built English page may already carry the language list from a published language; strip
  // it so every language is rendered from the same English.
  const html = withoutLanguageLinks(await englishOf(route));
  return [route, html];
})));

test('the English pages parse cleanly', () => {
  for (const [route, html] of Object.entries(englishPages)) {
    assert.deepEqual(parseHtml(html).errors, [], `${route} does not parse cleanly`);
  }
});

test('source.en.json lists the English sentences of the built pages', async () => {
  const current = await extractSegments(dist);
  const added = Object.keys(current).filter((key) => !(key in source));
  const removed = Object.keys(source).filter((key) => !(key in current));
  if (added.length || removed.length) {
    console.log(`[i18n] ${added.length} English sentence(s) new since the last extract, ${removed.length} gone. Run npm run i18n:extract and update the translations.`);
  }
  assert.ok(Object.keys(source).length > 500, 'source.en.json looks empty');
});

const offers = Object.fromEntries(await Promise.all(LOCALES.map(async (locale) => [locale.code, offerOf(await readCatalog(locale.code))])));

for (const locale of LOCALES) {
  test(`${locale.code} (${locale.status}): every page renders correctly`, async () => {
    const catalog = await readCatalog(locale.code);
    const locales = builtLocales(true);
    const missingFromSource = new Set();
    for (const route of TRANSLATED_ROUTES) {
      const { html, missing, rejected } = translatePage(englishPages[route], { route, locale, catalog, locales, offers });
      assert.deepEqual(rejected, [], `${locale.code}${route}: translations whose tags differ from the English`);
      for (const key of missing) if (key in source) missingFromSource.add(key);

      const head = html.split('</head>')[0];
      const localUrl = `${SITE}${localizedPath(route, locale)}`;
      assert.match(head, new RegExp(`<html[^>]*lang="${locale.lang}"`), `${locale.code}${route}: html lang`);
      assert.match(head, new RegExp(`rel="canonical"[^>]*href="${localUrl}"|href="${localUrl}"[^>]*rel="canonical"`), `${locale.code}${route}: canonical`);
      assert.match(head, new RegExp(`og:locale"[^>]*content="${locale.ogLocale}"|content="${locale.ogLocale}"[^>]*og:locale"`), `${locale.code}${route}: og:locale`);
      const robots = locale.status === 'indexed' ? /index, follow/ : /noindex, follow/;
      assert.match(head.match(/<meta[^>]*name="robots"[^>]*>/)?.[0] ?? '', robots, `${locale.code}${route}: robots`);
      assert.doesNotMatch(head, /type="text\/markdown"/, `${locale.code}${route}: the English Markdown alternate is dropped`);
      assert.match(head, new RegExp(`"inLanguage":"${locale.lang}"`), `${locale.code}${route}: structured data language`);
      // The microdata on <body> names this page, as the JSON-LD does: an English itemid made a
      // translated press page a second, incomplete ProfilePage in Search Console.
      const itemid = html.match(/<body\b[^>]*\bitemid="([^"]+)"/)?.[1];
      assert.equal(itemid, `${localUrl}#page`, `${locale.code}${route}: body itemid`);
      const ids = [...head.matchAll(/"@id":"([^"]+)"/g)].map((match) => match[1]);
      if (/itemtype="https:\/\/schema\.org\/ProfilePage"/.test(html.match(/<body\b[^>]*>/)[0])) {
        assert.ok(ids.includes(itemid), `${locale.code}${route}: the ProfilePage microdata has no JSON-LD node to complete it`);
      }

      if (route === '/projects/') {
        const nodes = [...head.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
          .flatMap(([, raw]) => { const doc = JSON.parse(raw); return doc['@graph'] ?? [doc]; });
        const page = nodes.find(node => node['@id'] === itemid);
        assert.equal(page?.breadcrumb?.['@id'], localUrl + '#breadcrumb');
        const lists = nodes.filter(node => node['@id'] === page.breadcrumb['@id']);
        assert.equal(lists.length, 1);
        assert.equal(lists[0]['@type'], 'BreadcrumbList');
        assert.deepEqual(lists[0].itemListElement.map(({ position, item }) => [position, item]), [
          [1, SITE + localizedPath('/', locale)], [2, localUrl]
        ]);
      }

      // Links to translated pages stay in the language; the language list is the exception.
      const body = withoutLanguageLinks(html.split('</head>')[1]);
      for (const [, href] of body.matchAll(/\shref="([^"]+)"/g)) {
        const target = href.replace(/^https:\/\/akasammythepuppy\.me/, '').replace(/[?#].*$/, '');
        if (TRANSLATED_ROUTES.includes(target)) assert.fail(`${locale.code}${route}: link to English ${href}`);
      }

      const switcher = html.match(/<nav aria-label="[^"]*" class="footer-languages"[\s\S]*?<\/nav>/)?.[0];
      assert.ok(switcher, `${locale.code}${route}: no language list`);
      for (const other of [DEFAULT_LOCALE, ...locales]) {
        assert.ok(switcher.includes(`href="${localizedPath(route, other)}"`), `${locale.code}${route}: language list lacks ${other.code}`);
      }
      assert.match(switcher, new RegExp(`aria-current="true" href="${localizedPath(route, locale)}"`), `${locale.code}${route}: current language not marked`);
      const menu = html.match(/<details class="language-menu"[\s\S]*?<\/details>/)?.[0];
      assert.ok(menu && /<header[\s\S]*<details class="language-menu"[\s\S]*<\/header>/.test(html), `${locale.code}${route}: no language menu in the header`);
      assert.match(menu, new RegExp(`<a aria-current="true"[^>]*href="${localizedPath(route, locale)}"`), `${locale.code}${route}: the menu does not mark this language`);
      for (const other of locales) {
        assert.match(menu, new RegExp(`data-offer="[^"]+"[^>]*href="${localizedPath(route, other)}"`), `${locale.code}${route}: the menu has no offer sentence for ${other.code}`);
      }
      assert.deepEqual(parseHtml(html).errors, [], `${locale.code}${route}: the translated page does not parse cleanly`);
      const data = head.match(/<script type="application\/json" id="client-strings">([\s\S]*?)<\/script>/)?.[1];
      if (data) {
        for (const english of Object.keys(JSON.parse(data))) assert.ok(CLIENT_STRINGS.includes(english), `${locale.code}${route}: unknown script sentence "${english}"`);
      }
      // Soft hyphens mark break points in display headings only; a title or description must not carry one.
      assert.doesNotMatch(head, /&shy;|­/,`${locale.code}${route}: a soft hyphen in the page head`);
    }

    const total = Object.keys(source).length;
    const covered = total - missingFromSource.size;
    console.log(`[i18n] ${locale.code} (${locale.status}): ${covered}/${total} sentences translated`);
    const clientMissing = CLIENT_STRINGS.filter((english) => !catalog[`client:${english}`]);
    console.log(`[i18n] ${locale.code} (${locale.status}): ${CLIENT_STRINGS.length - clientMissing.length}/${CLIENT_STRINGS.length} script sentences translated`);
    if (locale.status !== 'draft') {
      assert.equal(missingFromSource.size, 0, `${locale.code} is published but ${missingFromSource.size} sentence(s) have no translation`);
      assert.deepEqual(clientMissing, [], `${locale.code} is published but script sentences have no translation`);
    }
    for (const english of CLIENT_STRINGS) {
      const translation = catalog[`client:${english}`];
      if (!translation) continue;
      const placeholders = (text) => (text.match(/\{\w+\}/g) || []).sort();
      assert.deepEqual(placeholders(translation), placeholders(english), `${locale.code}: "${english}" and its translation have different placeholders`);
    }
    for (const [key, value] of Object.entries(catalog)) {
      assert.equal(typeof value, 'string', `${locale.code}: translation of "${key.slice(0, 40)}" is not text`);
      assert.ok(value.trim(), `${locale.code}: translation of "${key.slice(0, 40)}" is empty`);
    }
  });
}

test('only languages past draft are built without I18N_PREVIEW', () => {
  for (const locale of builtLocales(false)) assert.notEqual(locale.status, 'draft');
});

test('a translated page keeps the English page\'s segment structure', () => {
  // Rendering with an empty catalog must reproduce the English text exactly.
  const route = '/about/';
  const { html } = translatePage(englishPages[route], { route, locale: LOCALES[0], catalog: {}, locales: [] });
  const keys = (h) => segmentsOf(h).map((segment) => segment.key);
  assert.deepEqual(keys(html).filter((key) => !/Language|English|Español|Português|Deutsch|Français/.test(key)), keys(englishPages[route]));
});

test('every script sentence is still written by a script', async () => {
  const scripts = (await Promise.all(['public/assets/js/site-v18.js', 'public/assets/js/site-analytics.js', 'src/lib/lanyard-presence.js']
    .map((file) => fs.readFile(path.join(root, file), 'utf8')))).join('\n');
  // A sentence with an apostrophe in it is written in double quotes.
  for (const english of CLIENT_STRINGS) assert.ok(scripts.includes(`'${english}'`) || scripts.includes(`"${english}"`), `no script writes "${english}"; update CLIENT_STRINGS in tools/i18n.mjs`);
});

// Each indexed language has its own sitemap, listed in robots.txt; a language that is not indexed
// has neither, so publishing or withdrawing one cannot skip a step.
test('every indexed language has its own sitemap, listed in robots.txt', async () => {
  const robots = await fs.readFile(path.join(root, 'public', 'robots.txt'), 'utf8');
  const englishSitemap = await fs.readFile(path.join(dist, 'sitemap.xml'), 'utf8');
  for (const locale of LOCALES) {
    const address = `${SITE}${locale.prefix}/sitemap.xml`;
    const file = path.join(dist, ...locale.prefix.split('/').filter(Boolean), 'sitemap.xml');
    const built = await fs.readFile(file, 'utf8').catch(() => null);
    if (locale.status !== 'indexed') {
      assert.equal(built, null, `${locale.code} is not indexed but has a sitemap`);
      assert.ok(!robots.includes(`Sitemap: ${address}`), `${locale.code} is not indexed but robots.txt lists its sitemap`);
      continue;
    }
    assert.ok(robots.includes(`Sitemap: ${address}`), `robots.txt does not list ${address}`);
    assert.equal(built, languageSitemap(locale, englishSitemap), `${locale.prefix}/sitemap.xml is stale`);
    for (const route of TRANSLATED_ROUTES) {
      assert.ok(built.includes(`<loc>${SITE}${localizedPath(route, locale)}</loc>`), `${locale.prefix}/sitemap.xml lacks ${localizedPath(route, locale)}`);
    }
    assert.ok(!englishSitemap.includes(`${SITE}${locale.prefix}/`), `the English sitemap lists ${locale.code} pages`);
  }
});
