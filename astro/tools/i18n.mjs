#!/usr/bin/env node
// Translated pages, rendered from the built English pages.
//
// Translating the built HTML, rather than the page sources, covers everything a visitor reads in
// one pass: page-source pages, pages Astro renders from templates (/projects/), the shared header,
// footer and Display settings panel, the <title> and meta descriptions, and the page's structured
// data. It runs after Astro builds and before the per-page CSS, script and CSP steps, so a
// translated page is optimised like any other.
//
// Text is translated in whole sentences: a paragraph, heading, list item or button is one segment,
// with its inline markup (links, bold, line breaks) kept inside it, because word order differs
// between languages. A translation must carry exactly the same tags as its English segment, so a
// translated link still goes where the English one does; one that does not is left in English and
// reported. Copy with no translation stays in English.
//
// Not translated: Sammy's own social posts and the Mello Zone articles (they are quoted, not
// authored for the page), code, and anything marked translate="no". Sentences that scripts write
// after the page loads, such as the live presence card, cannot be translated in the HTML; the
// page carries its language's versions of them as data instead (CLIENT_STRINGS below).
//
// A language file holds three kinds of entry: English sentence -> translation; "client:<English>"
// for the script sentences; and two labels, __language (the footer language list) and
// __legal_note (shown under the heading of the translated privacy policy and terms). It may also
// hold __hyphenation, the long words of that language's display headings with their break points
// marked by "|", so a word too long for its heading breaks with a hyphen at a syllable instead of
// wherever the line runs out.
//
//   node tools/i18n.mjs extract     write src/i18n/source.en.json, the English segments by page
//   node tools/i18n.mjs apply       render the built languages into dist/ (postbuild)
//   node tools/i18n.mjs status      count translated segments per language
//
// I18N_PREVIEW=1 builds draft languages too, for local review. See src/i18n/locales.mjs.

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_LOCALE, LOCALES, SITE, TRANSLATED_ROUTES, builtLocales, indexedLocales, localizedPath } from '../src/i18n/locales.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
export const SOURCE_FILE = path.join(root, 'src/i18n/source.en.json');
export const messagesFile = (code) => path.join(root, 'src/i18n/messages', `${code}.json`);

// Sentences written by public/assets/js/site-v18.js and src/lib/lanyard-presence.js after the page
// loads, exactly as they appear there; {name} placeholders are filled in the browser.
// test-i18n.mjs checks each one is still in one of those scripts.
export const CLIENT_STRINGS = [
  "Google Analytics also measures Core Web Vitals: loading, responsiveness and layout stability.",
  // The header live badge, which names the platform it can see
  'LIVE now on Twitch',
  'LIVE now on TikTok',
  'LIVE now on Twitch and TikTok',
  // The live Discord presence card
  'Checking...',
  'Live status loads when this section comes into view.',
  'Unavailable',
  'Live Discord presence is temporarily unavailable.',
  'Online', 'Idle', 'Do not disturb', 'Offline',
  'Playing', 'Streaming', 'Listening to', 'Watching', 'Competing in', 'Active in',
  'Listening to {song} by {artist}',
  'No shared activity right now.',
  'Active on Discord {devices}.',
  'web', 'desktop', 'mobile', 'embedded', 'VR',
  // The Mello Zone member count
  '{name}: {online} online now, {visible} members visible through the public widget.',
  'Live community status is available through the official Mello Zone Discord.',
  // The social feed headings, which change on each visit, and the feed cards
  'TikTok: Sammy in Motion', 'TikTok: Clips from Sammy’s Timeline', 'TikTok: Fox-Fast Moments',
  'Instagram: Content from the Life of Sammy', 'Instagram: Frames from Sammy’s World', 'Instagram: Through Sammy’s Lens',
  'Bluesky: Content from the Blue Cloud', 'Bluesky: Notes from the Blue Cloud', 'Bluesky: Sammy Across the Skyline',
  'YouTube: Recent Shorts from Sammy', 'YouTube Shorts: Sammy in Motion', 'YouTube Shorts: Fresh from the Fox',
  '{platform} post',
  'Open ↗',
  '{platform} feed pending',
  'Open my {platform} profile while this source is being connected.',
  'Feed refreshed {time}',
  'A social source may be temporarily unavailable; official profile links remain active.',
  // The Mello Zone article cards
  'Read article',
  'Blog cache refreshed {time}',
  'Showing the last packaged Mello Zone articles while the feed cache refreshes.',
  // The cookie bar and Cookie choices panel (public/assets/js/site-analytics.js)
  'Cookies on this site',
  'This site works without cookies. If you agree, Microsoft Clarity and Google Analytics measure how pages are used, Metricool counts website visits and country data, Meta Pixel measures visits that come from Facebook and Instagram, and Google AdSense shows ads on blog and changelog pages. None of them load until you choose.',
  'Privacy policy',
  'Accept all',
  'Reject all',
  'Choose',
  'Cookie choices',
  'Save choices',
  'Close',
  'Pick what may load. You can change this at any time with Cookie choices at the bottom of every page.',
  'Necessary',
  'Remembers this choice in a cookie on this site for six months, and keeps your display and language settings in your browser if you change them. Cloudflare handles each request to deliver and protect the site.',
  'Analytics',
  'Microsoft Clarity records how pages are used, such as clicks and scrolling. Google Analytics counts visits and the pages viewed. Metricool counts website visits and country data through a tracking pixel that does not set cookies. Sentry reports errors in the site’s scripts and sets none.',
  'Marketing',
  "Meta Pixel and the Meta Conversions API record page views so Sammy can measure visits from Meta's apps, using Meta's cookies (_fbp and _fbc). Google AdSense shows ads on blog and changelog pages and may set Google's advertising cookies.",
  "If your browser sends Global Privacy Control or Do Not Track, everything optional stays off and this banner isn't shown."
];

// ---- parsing --------------------------------------------------------------------------------

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const TAG = /<!--[\s\S]*?-->|<![a-zA-Z][^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function parseAttrs(text = '') {
  const attrs = {};
  for (const m of text.matchAll(ATTR)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return attrs;
}

/** A light tree of the document with source offsets. Built pages are well formed. */
export function parseHtml(html) {
  const top = { type: 'element', tag: '#root', attrs: {}, children: [], start: 0, end: html.length, innerStart: 0, innerEnd: html.length, parent: null };
  const stack = [top];
  const errors = [];
  let at = 0;
  TAG.lastIndex = 0;
  const addText = (start, end) => {
    if (end > start) stack[stack.length - 1].children.push({ type: 'text', start, end, parent: stack[stack.length - 1] });
  };
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    addText(at, m.index);
    at = TAG.lastIndex;
    if (m[0].startsWith('<!')) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      let depth = stack.length - 1;
      while (depth > 0 && stack[depth].tag !== tag) depth -= 1;
      if (depth === 0) { errors.push(`stray </${tag}> at ${m.index}`); continue; }
      while (stack.length - 1 > depth) {
        const open = stack.pop();
        errors.push(`unclosed <${open.tag}> at ${open.start}`);
        open.innerEnd = open.end = m.index;
      }
      const node = stack.pop();
      node.innerEnd = m.index;
      node.end = TAG.lastIndex;
      continue;
    }
    const tag = m[2].toLowerCase();
    const node = { type: 'element', tag, attrs: parseAttrs(m[3]), children: [], start: m.index, innerStart: TAG.lastIndex, parent: stack[stack.length - 1] };
    stack[stack.length - 1].children.push(node);
    if (VOID.has(tag) || m[4]) {
      node.innerEnd = node.end = TAG.lastIndex;
    } else if (RAW.has(tag)) {
      const close = html.toLowerCase().indexOf(`</${tag}`, TAG.lastIndex);
      const closeEnd = close < 0 ? html.length : html.indexOf('>', close) + 1;
      node.innerEnd = close < 0 ? html.length : close;
      node.end = closeEnd;
      node.children.push({ type: 'text', start: node.innerStart, end: node.innerEnd, parent: node });
      TAG.lastIndex = at = closeEnd;
    } else {
      stack.push(node);
    }
  }
  addText(at, html.length);
  while (stack.length > 1) {
    const open = stack.pop();
    errors.push(`unclosed <${open.tag}> at ${open.start}`);
    open.innerEnd = open.end = html.length;
  }
  return { root: top, errors };
}

// ---- segments ---------------------------------------------------------------------------------

const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'img', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'svg']);
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'pre', 'textarea', 'astro-island', 'head']);
const ATTRIBUTES = ['alt', 'title', 'aria-label', 'placeholder', 'data-text-gpc', 'data-text-dnt', 'data-text-none'];
const META_KEYS = new Set(['description', 'og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image:alt']);

const skipped = (node) => node.type === 'element' && (
  SKIP_TAGS.has(node.tag)
  || 'data-social-feed' in node.attrs || 'data-social-feed-updated' in node.attrs || 'data-mellozone-blog' in node.attrs
  || node.attrs.translate === 'no' || 'data-i18n-skip' in node.attrs
);

export const normalise = (text) => text.replace(/\s+/g, ' ').trim();
const hasLetters = (text) => /\p{L}/u.test(text);

function textOf(html, node) {
  if (node.type === 'text') return html.slice(node.start, node.end);
  if (node.tag === 'svg') return '';
  return node.children.map((child) => textOf(html, child)).join('');
}

function inlineOnly(node) {
  if (node.type === 'text') return true;
  if (!INLINE.has(node.tag) || skipped(node) && node.tag !== 'code') return false;
  if (node.tag === 'svg') return true;
  return node.children.every(inlineOnly);
}

/** Translatable segments of a document: [{ key, start, end, kind }]. */
export function segmentsOf(html, tree = parseHtml(html).root) {
  const segments = [];
  const pushRange = (start, end, kind) => {
    const raw = html.slice(start, end);
    const key = normalise(raw);
    if (!key || !hasLetters(key.replace(/<[^>]*>/g, ''))) return;
    const lead = raw.length - raw.trimStart().length;
    const trail = raw.length - raw.trimEnd().length;
    segments.push({ key, start: start + lead, end: end - trail, kind });
  };
  const walkAttrs = (node) => {
    if (node.type !== 'element' || skipped(node)) return;
    for (const name of ATTRIBUTES) {
      if (!(name in node.attrs) || !hasLetters(node.attrs[name])) continue;
      const tagText = html.slice(node.start, node.innerStart);
      const match = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tagText);
      if (match) pushRange(node.start + match.index + match[0].indexOf('"') + 1, node.start + match.index + match[0].length - 1, 'attr');
    }
    node.children.forEach(walkAttrs);
  };
  const walk = (node) => {
    if (skipped(node)) return;
    let run = [];
    // A run with text of its own ("I am Sammy, also known as <strong>…</strong>") is one sentence.
    // A run of wrappers with no text of their own (a nav link, a brand block of image and name)
    // is looked inside, so its key is "About", not the markup around it.
    const flush = () => {
      const ownText = run.some((child) => child.type === 'text' && hasLetters(html.slice(child.start, child.end)));
      if (ownText) pushRange(run[0].start, run[run.length - 1].end, 'html');
      else for (const child of run) if (child.type === 'element' && child.tag !== 'svg' && !skipped(child)) walk(child);
      run = [];
    };
    for (const child of node.children) {
      if (child.type === 'text' || (inlineOnly(child) && !skipped(child))) run.push(child);
      else { flush(); walk(child); }
    }
    flush();
  };
  const body = find(tree, (n) => n.tag === 'body');
  if (body) { walk(body); walkAttrs(body); }
  const head = find(tree, (n) => n.tag === 'head');
  if (head) {
    const title = find(head, (n) => n.tag === 'title');
    if (title) pushRange(title.innerStart, title.innerEnd, 'title');
    for (const meta of all(head, (n) => n.tag === 'meta')) {
      const key = meta.attrs.name || meta.attrs.property;
      if (!META_KEYS.has(key)) continue;
      const tagText = html.slice(meta.start, meta.end);
      const match = /\scontent\s*=\s*"([^"]*)"/i.exec(tagText);
      if (match) pushRange(meta.start + match.index + match[0].indexOf('"') + 1, meta.start + match.index + match[0].length - 1, 'meta');
    }
  }
  return segments;
}

function find(node, test) {
  if (node.type === 'element' && test(node)) return node;
  for (const child of node.children || []) {
    const hit = find(child, test);
    if (hit) return hit;
  }
  return null;
}

function all(node, test, out = []) {
  if (node.type === 'element' && test(node)) out.push(node);
  for (const child of node.children || []) all(child, test, out);
  return out;
}

// The tags in a segment, with their attributes, as a sorted list: a translation must match it.
export const tagsOf = (fragment) => (fragment.match(/<[^>]+>/g) || []).map((tag) => tag.replace(/\s+/g, ' ')).sort();

// ---- rendering a language ---------------------------------------------------------------------

const escapeAttr = (text) => text.replace(/&(?![a-z]+;|#\d+;|#x[\da-f]+;)/gi, '&amp;').replace(/"/g, '&quot;');
const routeUrl = (route, locale) => `${SITE}${localizedPath(route, locale)}`;

function localiseHref(href, locale) {
  const match = href.match(/^(?:https:\/\/akasammythepuppy\.me)?(\/[^?#"]*)([?#][^"]*)?$/);
  if (!match) return href;
  const route = match[1].endsWith('/') ? match[1] : `${match[1]}/`;
  if (!TRANSLATED_ROUTES.includes(route) || /\.[a-z0-9]+$/i.test(match[1])) return href;
  const local = localizedPath(route, locale) + (match[2] || '');
  return href.startsWith('http') ? `${SITE}${local}` : local;
}

/** Alternate-language links for a translated route, for the languages search engines index. */
export function hreflangLinks(route) {
  const indexed = indexedLocales();
  if (!indexed.length) return '';
  return [DEFAULT_LOCALE, ...indexed].map((locale) => `<link rel="alternate" hreflang="${locale.hreflang}" href="${routeUrl(route, locale)}"/>`).join('')
    + `<link rel="alternate" hreflang="x-default" href="${routeUrl(route, DEFAULT_LOCALE)}"/>`;
}

/** The footer language list for a translated route. */
export function languageSwitcher(route, current, locales, label = 'Language') {
  const links = [DEFAULT_LOCALE, ...locales].map((locale) => {
    const here = locale.code === current.code ? ' aria-current="true"' : '';
    return `<a${here} href="${localizedPath(route, locale)}" hreflang="${locale.hreflang}" lang="${locale.lang}">${locale.name}</a>`;
  }).join('');
  return `<nav aria-label="${escapeAttr(label)}" class="footer-languages" translate="no"><span>${label}</span>${links}</nav>`;
}

// What site-v18.js offers a visitor whose browser prefers another language the page has, in that
// language: `page` when the same page exists in it, `site` when only the language's home page does.
// Each language file carries its own as __suggest, __suggest_site, __suggest_go and
// __suggest_dismiss.
const ENGLISH_OFFER = {
  page: 'This page is also available in English.',
  site: 'Sammy’s site is also available in English.',
  go: 'Read it in English',
  dismiss: 'No thanks'
};
export const offerOf = (catalog) => ({
  page: catalog.__suggest, site: catalog.__suggest_site, go: catalog.__suggest_go, dismiss: catalog.__suggest_dismiss
});

const GLOBE_ICON = '<svg aria-hidden="true" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9s1.3-6.4 3.9-9Z"></path></svg>';

/**
 * The header language menu: a <details> element, so it opens and its links work without
 * JavaScript. `route` is the English route the page translates; a page with no translations
 * (blog, changelog, media kit, project details) passes `ownPath` instead and offers each
 * language's home page. `offers` maps a language code to its offer sentences.
 */
export function languageMenu({ route = null, ownPath = '/', current, locales, label = 'Language', offers = {} }) {
  const items = [DEFAULT_LOCALE, ...locales].map((locale) => {
    const href = route ? localizedPath(route, locale) : locale === DEFAULT_LOCALE ? ownPath : `${locale.prefix}/`;
    const offer = locale === DEFAULT_LOCALE ? ENGLISH_OFFER : offers[locale.code] || {};
    const sentence = route ? offer.page : offer.site;
    const data = sentence && offer.go && offer.dismiss
      ? ` data-offer="${escapeAttr(sentence)}" data-offer-go="${escapeAttr(offer.go)}" data-offer-dismiss="${escapeAttr(offer.dismiss)}"`
      : '';
    const here = locale.code === current.code ? ' aria-current="true"' : '';
    return `<li><a${here}${data} href="${href}" hreflang="${locale.hreflang}" lang="${locale.lang}">${locale.name}</a></li>`;
  }).join('');
  const summary = `<summary aria-label="${escapeAttr(`${label}: ${current.name}`)}">${GLOBE_ICON}<span>${current.short}</span></summary>`;
  return `<details class="language-menu" translate="no">${summary}<ul>${items}</ul></details>`;
}

const LANGUAGE_MENU = /<details class="language-menu"[\s\S]*?<\/details>/;
const FOOTER_LANGUAGES = /<nav aria-label="[^"]*" class="footer-languages"[\s\S]*?<\/nav>/;
const DISPLAY_BUTTON = '<button aria-controls="display-settings"';

/** A page without the language links this tool adds, so a page decorated before is decorated once. */
export const withoutLanguageLinks = (html) => html.replace(LANGUAGE_MENU, '').replace(FOOTER_LANGUAGES, '');

const addLanguageMenu = (html, menu) => html.replace(DISPLAY_BUTTON, `${menu}${DISPLAY_BUTTON}`);
const addFooterLanguages = (html, list) => html.replace('<div class="footer-meta">', `<div class="footer-meta">${list}`);

/** One language's sitemap: its translated pages, each with every indexed version as an alternate. */
export function languageSitemap(locale, englishSitemap) {
  const english = new Map([...englishSitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, entry]) => {
    const field = (name) => entry.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
    return [new URL(field('loc')).pathname, { lastmod: field('lastmod'), changefreq: field('changefreq'), priority: field('priority') }];
  }));
  const versions = [DEFAULT_LOCALE, ...indexedLocales()];
  const urls = TRANSLATED_ROUTES.map((route) => {
    const { lastmod, changefreq, priority } = english.get(route) || {};
    const alternates = versions.map((version) => `<xhtml:link rel="alternate" hreflang="${version.hreflang}" href="${routeUrl(route, version)}"/>`).join('')
      + `<xhtml:link rel="alternate" hreflang="x-default" href="${routeUrl(route, DEFAULT_LOCALE)}"/>`;
    return [
      '<url>',
      `<loc>${routeUrl(route, locale)}</loc>`,
      lastmod ? `<lastmod>${lastmod}</lastmod>` : '',
      changefreq ? `<changefreq>${changefreq}</changefreq>` : '',
      priority ? `<priority>${priority}</priority>` : '',
      alternates,
      '</url>'
    ].join('');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

function translateJsonLd(json, catalog, route, locale) {
  const englishUrl = routeUrl(route, DEFAULT_LOCALE);
  const localUrl = routeUrl(route, locale);
  const translate = (value) => (typeof value === 'string' && catalog[normalise(value)]) || value;
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const types = [].concat(node['@type'] || []);
    const isPage = types.some((type) => ['WebPage', 'ProfilePage', 'CollectionPage', 'AboutPage', 'ContactPage', 'FAQPage', 'Blog'].includes(type));
    if (isPage && (node.url === englishUrl || String(node['@id'] || '').startsWith(englishUrl))) {
      if (node.url === englishUrl) node.url = localUrl;
      if (node['@id']) node['@id'] = String(node['@id']).replace(englishUrl, localUrl);
      if (node.breadcrumb?.['@id'] === englishUrl + '#breadcrumb') {
        node.breadcrumb['@id'] = localUrl + '#breadcrumb';
      }
      node.inLanguage = locale.lang;
      for (const key of ['name', 'description', 'headline']) if (node[key]) node[key] = translate(node[key]);
    }
    if (types.includes('BreadcrumbList')) {
      if (node['@id']) node['@id'] = String(node['@id']).replace(englishUrl, localUrl);
      for (const item of node.itemListElement || []) {
        item.name = translate(item.name);
        if (typeof item.item === 'string') item.item = localiseHref(item.item, locale);
      }
      return;
    }
    if (types.includes('Question')) {
      node.name = translate(node.name);
      if (node.acceptedAnswer) node.acceptedAnswer.text = translate(node.acceptedAnswer.text);
    }
    for (const value of Object.values(node)) if (value && typeof value === 'object') visit(value);
  };
  visit(json);
  return json;
}

/** Inserts soft hyphens at the break points __hyphenation marks, e.g. "Daten|schutz|erklärung". */
function hyphenator(list = '') {
  const rules = list.split(/\s+/).filter((word) => word.includes('|')).map((word) => {
    const parts = word.split('|');
    const points = [];
    let at = 0;
    for (const part of parts.slice(0, -1)) points.push(at += part.length);
    const plain = parts.join('').replace(/[.*+?^${}()[\]\\]/g, '\\$&');
    return { pattern: new RegExp(`(?<!\\p{L})${plain}(?!\\p{L})`, 'giu'), points };
  });
  if (!rules.length) return null;
  const mark = (found, points) => points.reduceRight((word, point) => `${word.slice(0, point)}&shy;${word.slice(point)}`, found);
  return (text) => rules.reduce((out, { pattern, points }) => out.replace(pattern, (found) => mark(found, points)), text);
}

/**
 * Renders one language of a built English page. Returns { html, missing, rejected }: segments with
 * no translation, and translations refused because their tags differ from the English.
 */
export function translatePage(source, { route, locale, catalog, locales, offers = {} }) {
  const english = withoutLanguageLinks(source);
  const { root: tree } = parseHtml(english);
  const missing = [];
  const rejected = [];
  const edits = [];
  for (const segment of segmentsOf(english, tree)) {
    const translation = catalog[segment.key];
    if (translation === undefined) { missing.push(segment.key); continue; }
    if (segment.kind === 'html' && JSON.stringify(tagsOf(translation)) !== JSON.stringify(tagsOf(segment.key))) {
      rejected.push(segment.key);
      continue;
    }
    const text = segment.kind === 'html' ? translation : escapeAttr(translation.replace(/<[^>]*>/g, ''));
    edits.push([segment.start, segment.end, text]);
  }
  let html = english;
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) html = html.slice(0, start) + text + html.slice(end);
  // Display text: h1 and h2, and other large text a page marks with data-hyphenate.
  const hyphenate = hyphenator(catalog.__hyphenation);
  if (hyphenate) {
    const inside = (match, open, tag, inner, close) =>
      open + inner.replace(/(^|>)([^<]+)/g, (text, lead, words) => lead + hyphenate(words)) + close;
    html = html.replace(/(<(h1|h2)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, inside)
      .replace(/(<(div|p)\b[^>]*\sdata-hyphenate\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, inside);
  }

  const englishUrl = routeUrl(route, DEFAULT_LOCALE);
  const localUrl = routeUrl(route, locale);
  const robots = locale.status === 'indexed' ? null : 'noindex, follow';
  const [head, ...rest] = html.split('</head>');
  let headOut = head
    .replace(/<html\b([^>]*)\blang="[^"]*"/i, `<html$1lang="${locale.lang}"`)
    .replace(/<link[^>]*rel="alternate"[^>]*type="text\/markdown"[^>]*\/?>/gi, '')
    .replace(/(<link[^>]*rel="canonical"[^>]*href=")[^"]*(")/i, `$1${localUrl}$2`)
    .replace(/(<link[^>]*href=")[^"]*("[^>]*rel="canonical")/i, `$1${localUrl}$2`)
    .replace(/(<meta[^>]*property="og:url"[^>]*content=")[^"]*(")/i, `$1${localUrl}$2`)
    .replace(/(<meta[^>]*content=")[^"]*("[^>]*property="og:url")/i, `$1${localUrl}$2`)
    .replace(/(<meta[^>]*property="og:locale"[^>]*content=")[^"]*(")/i, `$1${locale.ogLocale}$2`)
    .replace(/(<meta[^>]*content=")[^"]*("[^>]*property="og:locale")/i, `$1${locale.ogLocale}$2`);
  if (robots) {
    headOut = headOut.replace(/(<meta[^>]*name="(?:robots|googlebot|bingbot)"[^>]*content=")[^"]*(")/gi, `$1${robots}$2`)
      .replace(/(<meta[^>]*content=")[^"]*("[^>]*name="(?:robots|googlebot|bingbot)")/gi, `$1${robots}$2`);
  }
  headOut = headOut.replace(/(<script[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/gi, (block, open, raw, close) => {
    try {
      return `${open}${JSON.stringify(translateJsonLd(JSON.parse(raw), catalog, route, locale)).replace(/</g, '\\u003c')}${close}`;
    } catch {
      return block;
    }
  });
  headOut += hreflangLinks(route);
  const client = Object.fromEntries(CLIENT_STRINGS.filter((english) => catalog[`client:${english}`])
    .map((english) => [english, catalog[`client:${english}`]]));
  if (Object.keys(client).length) {
    headOut += `<script type="application/json" id="client-strings">${JSON.stringify(client).replace(/</g, '\\u003c')}</script>`;
  }
  // The page's microdata names the page the way its JSON-LD does, so the two describe one page.
  // Left English, a translated press page declared a second ProfilePage with no mainEntity, which
  // Search Console reported as invalid.
  let bodyOut = rest.join('</head>')
    .replace(/(\shref=")([^"]+)(")/g, (match, open, href, close) => `${open}${localiseHref(href, locale)}${close}`)
    .replace(` itemid="${englishUrl}#page"`, ` itemid="${localUrl}#page"`);
  if (catalog.__legal_note && /^\/(privacy|terms)\/$/.test(route)) {
    bodyOut = bodyOut.replace(/(<h1\b[^>]*>[\s\S]*?<\/h1>)/i, `$1<p class="translation-note">${catalog.__legal_note}</p>`);
  }
  const label = catalog.__language || 'Language';
  bodyOut = addFooterLanguages(bodyOut, languageSwitcher(route, locale, locales, label));
  bodyOut = addLanguageMenu(bodyOut, languageMenu({ route, current: locale, locales, label, offers }));
  // An indexed language has its own sitemap; the footer's machine links point to it.
  if (locale.status === 'indexed') bodyOut = bodyOut.replace('<a href="/sitemap.xml" translate="no">', `<a href="${locale.prefix}/sitemap.xml" translate="no">`);
  void englishUrl;
  return { html: `${headOut}</head>${bodyOut}`, missing: [...new Set(missing)], rejected: [...new Set(rejected)] };
}

/**
 * The English page with its language links: the header menu on every page, and on a translated
 * route the footer list and, once a language is indexed, hreflang.
 */
export function decorateEnglish(source, { route = null, ownPath = route || '/', locales, offers = {} }) {
  const english = withoutLanguageLinks(source);
  const [head, ...rest] = english.split('</head>');
  let body = addLanguageMenu(rest.join('</head>'), languageMenu({ route, ownPath, current: DEFAULT_LOCALE, locales, offers }));
  if (!route) return `${head}</head>${body}`;
  body = addFooterLanguages(body, languageSwitcher(route, DEFAULT_LOCALE, locales));
  return `${head}${hreflangLinks(route)}</head>${body}`;
}

// ---- files ------------------------------------------------------------------------------------

const pageFile = (route, locale = DEFAULT_LOCALE) => path.join(dist, ...`${locale.prefix}${route}`.split('/').filter(Boolean), 'index.html');

/** The extra translation files of a language: src/i18n/messages/<code>/*.json, in name order. */
export const overlayDirectory = (code) => path.join(root, 'src/i18n/messages', code);

const readJson = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
};

/**
 * A language's translations: <code>.json, then each file in its <code>/ directory. The directory
 * lets several people translate new copy at once without editing the same file (a page-flow batch
 * writes <code>/<batch>.json; docs/page-flow.md); a sentence in two files is an error, so two
 * translations of one sentence can never disagree silently.
 */
export async function readCatalog(code) {
  const catalog = await readJson(messagesFile(code));
  const names = await fs.readdir(overlayDirectory(code)).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const name of names.filter((entry) => entry.endsWith('.json')).sort()) {
    const overlay = await readJson(path.join(overlayDirectory(code), name));
    for (const [key, value] of Object.entries(overlay)) {
      if (key in catalog && catalog[key] !== value) {
        throw new Error(`src/i18n/messages/${code}/${name} translates "${key.slice(0, 60)}" differently from an earlier file`);
      }
      catalog[key] = value;
    }
  }
  return catalog;
}

/** English segments of every translated route, from the built pages: { key: [routes] }. */
export async function extractSegments(directory = dist) {
  const byKey = new Map();
  for (const route of TRANSLATED_ROUTES) {
    const file = path.join(directory, ...route.split('/').filter(Boolean), 'index.html');
    const html = await fs.readFile(file, 'utf8');
    for (const { key } of segmentsOf(html)) {
      if (!byKey.has(key)) byKey.set(key, []);
      if (!byKey.get(key).includes(route)) byKey.get(key).push(route);
    }
  }
  return Object.fromEntries(byKey);
}

async function apply() {
  const preview = process.env.I18N_PREVIEW === '1';
  const locales = builtLocales(preview);
  if (!locales.length) {
    console.log('[i18n] no language is past draft; set I18N_PREVIEW=1 to build drafts for review');
    return;
  }
  const catalogs = Object.fromEntries(await Promise.all(locales.map(async (locale) => [locale.code, await readCatalog(locale.code)])));
  const offers = Object.fromEntries(locales.map((locale) => [locale.code, offerOf(catalogs[locale.code])]));
  for (const route of TRANSLATED_ROUTES) {
    const file = pageFile(route);
    const english = await fs.readFile(file, 'utf8');
    for (const locale of locales) {
      const { html, missing, rejected } = translatePage(english, { route, locale, catalog: catalogs[locale.code], locales, offers });
      const out = pageFile(route, locale);
      await fs.mkdir(path.dirname(out), { recursive: true });
      await fs.writeFile(out, html, 'utf8');
      const note = [missing.length && `${missing.length} untranslated`, rejected.length && `${rejected.length} rejected`].filter(Boolean).join(', ');
      console.log(`[i18n] ${localizedPath(route, locale)}${note ? ` (${note})` : ''}`);
    }
    await fs.writeFile(file, decorateEnglish(english, { route, locales, offers }), 'utf8');
  }
  // Every other page has the header menu too, offering each language's home page.
  let others = 0;
  for (const { file, ownPath } of await untranslatedPages()) {
    const html = await fs.readFile(file, 'utf8');
    if (!html.includes(DISPLAY_BUTTON)) continue;
    await fs.writeFile(file, decorateEnglish(html, { ownPath, locales, offers }), 'utf8');
    others++;
  }
  console.log(`[i18n] language menu on ${others} page(s) without translations`);
  const englishSitemap = await fs.readFile(path.join(dist, 'sitemap.xml'), 'utf8');
  for (const locale of locales.filter((item) => item.status === 'indexed')) {
    const out = path.join(dist, ...locale.prefix.split('/').filter(Boolean), 'sitemap.xml');
    await fs.writeFile(out, languageSitemap(locale, englishSitemap), 'utf8');
    console.log(`[i18n] ${locale.prefix}/sitemap.xml`);
  }
}

/** The built English pages that have no translations, with the path each is served at. */
async function untranslatedPages() {
  const prefixes = new Set(LOCALES.map((locale) => locale.prefix.slice(1)));
  const pages = [];
  const walk = async (directory, segments) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (segments.length === 0 && (prefixes.has(entry.name) || ['_astro', 'assets'].includes(entry.name))) continue;
        await walk(path.join(directory, entry.name), [...segments, entry.name]);
      } else if (entry.name === 'index.html' || (entry.name === '404.html' && segments.length === 0)) {
        const ownPath = entry.name === '404.html' ? '/' : `/${segments.map((segment) => `${segment}/`).join('')}`;
        if (entry.name === 'index.html' && TRANSLATED_ROUTES.includes(ownPath)) continue;
        pages.push({ file: path.join(directory, entry.name), ownPath });
      }
    }
  };
  await walk(dist, []);
  return pages;
}

async function main() {
  const command = process.argv[2];
  if (command === 'extract') {
    const segments = await extractSegments();
    await fs.writeFile(SOURCE_FILE, `${JSON.stringify(segments, null, 2)}\n`, 'utf8');
    const words = Object.keys(segments).reduce((sum, key) => sum + key.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length, 0);
    console.log(`[i18n] ${Object.keys(segments).length} segments, ${words} words -> ${path.relative(root, SOURCE_FILE)}`);
  } else if (command === 'apply') {
    await apply();
  } else if (command === 'status') {
    const source = JSON.parse(await fs.readFile(SOURCE_FILE, 'utf8'));
    for (const locale of LOCALES) {
      const catalog = await readCatalog(locale.code);
      const done = Object.keys(source).filter((key) => catalog[key] !== undefined).length;
      console.log(`[i18n] ${locale.code} (${locale.status}): ${done}/${Object.keys(source).length} segments`);
    }
  } else {
    console.error('usage: node tools/i18n.mjs extract|apply|status');
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();

