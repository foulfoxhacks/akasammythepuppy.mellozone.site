// The content library's filters (admin/README.md, phase 3): collection, status, "needs a look" and a search on
// title and address, all in the query string so a view can be bookmarked. The entries come from
// the build's report (astro/tools/admin-report.mjs).

export const COLLECTION_LABELS = {blog: 'Blog posts', changelog: 'Changelog'};
export const STATUSES = {published: 'Published', draft: 'Draft', scheduled: 'Scheduled', unbuilt: 'Not built'};
const QUERY_MAX = 100;

/** Where an entry stands: scheduled is a draft with a time to go live. */
export function entryStatus(entry) {
  if (entry.draft) return entry.publishAt ? 'scheduled' : 'draft';
  return entry.live ? 'published' : 'unbuilt';
}

/** The filters in a URL's query string. Anything that isn't one of the choices is ignored. */
export function readFilters(params) {
  const pick = (name, allowed) => (Object.hasOwn(allowed, params.get(name) ?? '') ? params.get(name) : '');
  return {
    ...(params.get('category') ? {category: params.get('category').slice(0, 60)} : {}),
    q: (params.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX),
    collection: pick('collection', COLLECTION_LABELS),
    status: pick('status', STATUSES),
    look: params.get('look') === '1'
  };
}

export const filtering = (filters) => Boolean(filters.category || filters.q || filters.collection || filters.status || filters.look);

/** The query string for a set of filters, leaving out the empty ones: "?status=scheduled". */
export function filterQuery(filters) {
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.collection) query.set('collection', filters.collection);
  if (filters.status) query.set('status', filters.status);
  if (filters.look) query.set('look', '1');
  if (filters.category) query.set('category', filters.category);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Whether one entry is in the view. The collection is the caller's, since entries don't carry it. */
export function matches(entry, filters) {
  if (filters.category && (entry.category || ':none') !== filters.category) return false;
  if (filters.status && entryStatus(entry) !== filters.status) return false;
  if (filters.look && !entry.notes?.length) return false;
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    if (!`${entry.title ?? ''}\n${entry.route ?? ''}`.toLowerCase().includes(needle)) return false;
  }
  return true;
}

/** Each collection's entries in the view, keyed like the report: {blog: [...], changelog: [...]}. */
export function filterLibrary(content, filters) {
  return Object.fromEntries(Object.keys(COLLECTION_LABELS).map((collection) => [
    collection,
    filters.collection && filters.collection !== collection ? [] : (content?.[collection] ?? []).filter((entry) => matches(entry, filters))
  ]));
}
