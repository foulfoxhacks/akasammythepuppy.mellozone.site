// The Media pages' shared reading: filters from the address, where each item is used (from the
// deployed build's report, asked through the backend) and the figures for the quota meter. The
// storage itself, the checks and the tables are the site Worker's own (astro/worker/src/media.js).

import { backendAnswer } from './backend.js';
import { TYPE_IDS, getMedia, listMedia, readQuotaSetting, usageByItem, usedBytes } from '../../../astro/worker/src/media.js';

export const USAGE_FILTERS = [['', 'Any use'], ['used', 'Used'], ['unused', 'Not used']];
export const ALT_FILTERS = [['', 'With or without alt text'], ['missing', 'Needs alt text'], ['present', 'Has alt text']];
export const VIEWS = [['grid', 'Grid'], ['list', 'List']];

/** The library's filters, from the query string, each limited to the values it can take. */
export function readMediaFilters(url) {
  const get = (name) => url.searchParams.get(name) ?? '';
  const pick = (name, options) => (options.some(([value]) => value === get(name)) ? get(name) : options[0][0]);
  return {
    q: get('q').replace(/\s+/g, ' ').trim().slice(0, 100),
    type: TYPE_IDS[get('type')] ? get('type') : '',
    usage: pick('usage', USAGE_FILTERS),
    alt: pick('alt', ALT_FILTERS),
    view: pick('view', VIEWS)
  };
}

export const filtering = (filters) => Boolean(filters.q || filters.type || filters.usage || filters.alt);

/** The address of the library with these filters, leaving out the defaults. */
export function mediaQuery(filters, changes = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({...filters, ...changes})) {
    if (value && !(key === 'view' && value === 'grid')) params.set(key, value);
  }
  const query = params.toString();
  return `/admin/media${query ? `?${query}` : ''}`;
}

/**
 * Where items are used: {usage: Map | null, generatedAt, reason}. usage is null when the deployed
 * report can't be read or predates the media library; then no item can be called unused.
 */
export async function loadUsage(env, request, items) {
  const {status, data} = await backendAnswer(env, request, '/report');
  const report = status === 200 ? data?.report : null;
  if (!report) return {usage: null, generatedAt: null, reason: 'The site’s build report couldn’t be read, so where images are used isn’t known just now.'};
  const usage = usageByItem(report.media, items);
  if (!usage) return {usage: null, generatedAt: report.generatedAt ?? null, reason: 'The deployed build predates the media library, so where images are used isn’t known until the next build.'};
  return {usage, generatedAt: report.generatedAt ?? null, reason: null};
}

export function filterByUsage(items, usage, filter) {
  if (!filter || !usage) return items;
  return items.filter((item) => (usage.get(item.hash)?.length ? 'used' : 'unused') === filter);
}

/** The smallest stored copy, for a thumbnail. */
export const thumbFor = (item) => item.variants?.[0] ?? {hash: item.hash, width: item.width, height: item.height};
export const fileUrl = (hash) => `/admin/api/media/file/${hash}`;

/** Bytes used, the limit and the meter's tone. */
export async function quotaFigures(db) {
  const [{bytes, items}, quota] = await Promise.all([usedBytes(db), readQuotaSetting(db)]);
  const percent = quota ? Math.min(100, Math.round((bytes / quota) * 1000) / 10) : 0;
  return {bytes, items, quota, percent, tone: percent >= 95 ? 'bad' : percent >= 80 ? 'warn' : 'ok'};
}

/** Unused items: those the report names nowhere. [] when usage isn't known. */
export async function orphans(env, request) {
  const items = await listMedia(env.SITE_DB);
  const loaded = await loadUsage(env, request, items);
  return {...loaded, items: loaded.usage ? items.filter((item) => !loaded.usage.get(item.hash)?.length) : []};
}

/** One item with its places, for the detail page and deletion. */
export async function itemWithUsage(env, request, hash) {
  const item = await getMedia(env.SITE_DB, hash);
  if (!item) return {item: null};
  const loaded = await loadUsage(env, request, [item]);
  return {item, ...loaded, places: loaded.usage ? loaded.usage.get(hash) ?? [] : null};
}
