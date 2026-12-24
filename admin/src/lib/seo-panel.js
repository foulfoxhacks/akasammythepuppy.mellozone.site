// The console's SEO views (Phase 7): the editor's per-entry panel, and the Structured data,
// Sitemap and Content quality pages. Everything here works from the build's report
// (astro/tools/admin-report.mjs, read through the site Worker's /report) with the shared rules in
// astro/worker/src/seo-checks.js, so the console and the build never disagree about a check.

import { localeOfPath } from '../../../astro/src/i18n/locales.mjs';
import { SITE, clip, displayUrl, markdownSignals, qualitySignals, shareImageChecks, validShareImagePath } from '../../../astro/worker/src/seo-checks.js';

export { clip, displayUrl, shareImageChecks };
export const SEARCH_TITLE_CLIP = 60;
export const DESCRIPTION_CLIP = 160;
export const CARD_TITLE_CLIP = 70;
export const CARD_DESCRIPTION_CLIP = 120;
// What a published entry's robots directives are. Every public route must stay indexable
// (AGENTS.md rule 7), so the editor shows this and offers no switch: a draft stays off the site.
export const ENTRY_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
export const defaultShareImage = (collection) => `/assets/images/social/card-v9-${collection === 'changelog' ? 'changelog' : 'blog'}.jpg`;

/** The address an entry is published at, and its self-canonical (AGENTS.md rule 7). */
export function entryRoute(collection, entry = {}, file = '') {
  const slug = entry.slug || String(file).replace(/^[a-z]+\/\d{4}-\d{2}-\d{2}-|\.md$/g, '') || 'new-entry';
  const path = `/${collection}/${slug}/`;
  return {path, canonical: `${SITE}${path}`};
}

/**
 * The images an entry can choose as its share image: the build's list of site images, then any
 * the caller adds (the media library, once it exists, passes its items as `media`, each
 * {src, width, height, bytes, label}). Only paths the content schema accepts are offered.
 */
export function shareImageCandidates(report, media = []) {
  const seen = new Set();
  const out = [];
  for (const item of [...(report?.shareImages ?? []), ...media]) {
    if (!item || !validShareImagePath(item.src) || seen.has(item.src)) continue;
    seen.add(item.src);
    out.push({src: item.src, width: Number(item.width) || null, height: Number(item.height) || null, bytes: Number(item.bytes) || null, label: item.label ?? item.src.replace(/^\/assets\/images\//, '')});
  }
  return out;
}

/** The size a chosen image is saved with: the list's, else what the entry already had. */
export function resolveShareImage(src, candidates, fallback = {}) {
  if (!src) return {image: '', imageWidth: '', imageHeight: ''};
  const known = candidates.find((item) => item.src === src);
  if (known?.width && known?.height) return {image: src, imageWidth: String(known.width), imageHeight: String(known.height)};
  return {image: src, imageWidth: String(fallback.imageWidth ?? ''), imageHeight: String(fallback.imageHeight ?? '')};
}

const reportEntries = (report) => ['blog', 'changelog'].flatMap((collection) => (report?.content?.[collection] ?? []).map((entry) => ({...entry, collection})));
// The content folder's path in a report entry ("astro/src/content/blog/x.md") as the editor names it ("blog/x.md").
const shortFile = (file) => String(file ?? '').replace(/^astro\/src\/content\//, '');

/**
 * The quality signals for the entry being edited, as typed, compared against every other entry in
 * the build for duplicates.
 */
export function entryQuality(report, collection, file, entry) {
  const body = markdownSignals(entry.body ?? '');
  const current = {
    file: file || '(new)', collection,
    title: entry.title ?? '', searchTitle: entry.searchTitle ?? '', summary: entry.summary ?? '', description: entry.description ?? '',
    words: body.words, headingProblems: body.headingProblems, missingAlt: body.missingAlt,
    image: entry.image ?? '', imageAlt: entry.imageAlt ?? ''
  };
  const others = reportEntries(report).filter((item) => shortFile(item.file) !== file);
  return qualitySignals([current, ...others])[0].signals;
}

/** The build report's page for a path, if it was built. */
export const reportPage = (report, path) => (report?.pages ?? []).find((page) => page.path === path) ?? null;

// ---------------------------------------------------------------------------- Content quality

export const QUALITY_SORTS = {
  score: ['Most to fix', (a, b) => b.score - a.score || a.title.localeCompare(b.title)],
  title: ['Title', (a, b) => a.title.localeCompare(b.title)],
  words: ['Fewest words', (a, b) => a.words - b.words || a.title.localeCompare(b.title)],
  date: ['Newest', (a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || a.title.localeCompare(b.title)]
};
export const qualitySort = (key) => (Object.hasOwn(QUALITY_SORTS, key) ? key : 'score');

/** Every entry in the build with its signals, sorted; `show` narrows to one signal id. */
export function qualityRows(report, {sort = 'score', show = '', collection = ''} = {}) {
  const entries = reportEntries(report);
  const signals = qualitySignals(entries);
  let rows = entries.map((entry, index) => ({
    file: shortFile(entry.file), collection: entry.collection, route: entry.route, live: entry.live, draft: entry.draft,
    title: entry.title ?? '', date: entry.date ?? null, words: Number(entry.words) || 0,
    signals: signals[index].signals, score: signals[index].score,
    legacy: !Array.isArray(entry.headingProblems)
  }));
  if (collection) rows = rows.filter((row) => row.collection === collection);
  if (show) rows = rows.filter((row) => row.signals.some((signal) => signal.id === show));
  return rows.sort(QUALITY_SORTS[qualitySort(sort)][1]);
}

export const SIGNAL_LABELS = {
  'no-description': 'Missing description',
  'summary-as-description': 'Summary used as description',
  'short-description': 'Short description',
  'long-description': 'Long description',
  'long-title': 'Long title',
  thin: 'Too little content',
  'duplicate-title': 'Duplicate title',
  'duplicate-description': 'Duplicate description',
  'missing-alt': 'Missing alt text',
  'heading-order': 'Heading order'
};

// ---------------------------------------------------------------------------- Structured data

export const STRUCTURED_VIEWS = {
  all: ['All pages', () => true],
  fail: ['Failing', (page) => page.structured?.errors > 0],
  warn: ['Warnings', (page) => page.structured?.warnings > 0],
  entries: ['Posts and changelog', (page) => /^\/(blog|changelog)\/[^/]+\/$/.test(page.path)]
};
export const structuredView = (key) => (Object.hasOwn(STRUCTURED_VIEWS, key) ? key : 'all');

// ---------------------------------------------------------------------------- Sitemap

/**
 * The root sitemap's entries, each with what is wrong with it, and the indexable pages it leaves
 * out. `links` is the link checker's latest answer by path (seo-links.js, linkStates).
 */
export function sitemapInspection(report, links = new Map(), now = Date.now()) {
  const pages = new Map((report?.pages ?? []).map((page) => [page.path, page]));
  const entries = (report?.sitemapEntries ?? (report?.sitemap ?? []).map((path) => ({path, lastmod: pages.get(path)?.lastmod ?? null, built: pages.has(path), robots: pages.get(path)?.robots ?? null})));
  const listed = new Set(entries.map((entry) => entry.path));
  const rows = entries.map((entry) => {
    const flags = [];
    const robots = entry.robots ?? pages.get(entry.path)?.robots ?? '';
    if (!entry.built) flags.push({tone: 'bad', text: 'No built page: it would answer 404'});
    if (/noindex/i.test(robots)) flags.push({tone: 'bad', text: 'Listed, but the page says noindex'});
    const answer = links.get(entry.path);
    if (answer && !['ok', 'pending', 'skipped'].includes(answer.state)) flags.push({tone: answer.state === 'redirect' ? 'warn' : 'bad', text: `Link checker: ${answer.note ?? answer.state}${answer.status ? ` (HTTP ${answer.status})` : ''}`});
    if (!entry.lastmod) flags.push({tone: 'warn', text: 'No lastmod'});
    else if (Date.parse(entry.lastmod) > now + 86400000) flags.push({tone: 'warn', text: 'lastmod is in the future'});
    return {...entry, robots, checked: answer ?? null, flags};
  });
  // Pages meant for search (index, self-canonical, no flags saying otherwise) that the sitemap omits.
  // Translations have their own sitemaps, so only the root sitemap's own language is expected.
  const missing = [...pages.values()].filter((page) => !listed.has(page.path)
    && /\bindex\b/.test(page.robots ?? '') && !/noindex/.test(page.robots ?? '')
    && !(page.issues ?? []).includes('Canonical isn’t this page')
    && !localeOfPath(page.path));
  return {rows, missing, flagged: rows.filter((row) => row.flags.some((flag) => flag.tone === 'bad')).length};
}
