// The content library's filters (admin/README.md, phase 3): collection, workflow state, category,
// tag, "needs a look" and a search on title and address, all in the query string so a view can be
// bookmarked or saved by name. The entries come from the build's report
// (astro/tools/admin-report.mjs); review states and tags from D1 (content-workflow.js).

import { WORKFLOW_STATES, entryPath, workflowState } from '../../../astro/worker/src/content-workflow.js';

export const COLLECTION_LABELS = {blog: 'Blog posts', changelog: 'Changelog'};
export const STATUSES = {published: 'Published', scheduled: 'Scheduled', approved: 'Approved', in_review: 'In review', draft: 'Draft', unbuilt: 'Not built'};
const QUERY_MAX = 100;
const TAG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Where an entry stands: published, scheduled (a draft with a time to go live), or a draft's review
 * state. `review` is its stored review row, if any.
 */
export function entryStatus(entry, review = null) {
  const state = workflowState(entry, review);
  return Object.hasOwn(WORKFLOW_STATES, state) ? state : 'draft';
}

/** The filters in a URL's query string. Anything that isn't one of the choices is ignored. */
export function readFilters(params) {
  const pick = (name, allowed) => (Object.hasOwn(allowed, params.get(name) ?? '') ? params.get(name) : '');
  return {
    ...(params.get('category') ? {category: params.get('category').slice(0, 60)} : {}),
    q: (params.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX),
    collection: pick('collection', COLLECTION_LABELS),
    status: pick('status', STATUSES),
    ...(TAG.test(params.get('tag') ?? '') && params.get('tag').length <= 60 ? {tag: params.get('tag')} : {}),
    look: params.get('look') === '1'
  };
}

export const filtering = (filters) => Boolean(filters.category || filters.tag || filters.q || filters.collection || filters.status || filters.look);

/** The query string for a set of filters, leaving out the empty ones: "?status=scheduled". */
export function filterQuery(filters) {
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.collection) query.set('collection', filters.collection);
  if (filters.status) query.set('status', filters.status);
  if (filters.look) query.set('look', '1');
  if (filters.category) query.set('category', filters.category);
  if (filters.tag) query.set('tag', filters.tag);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/**
 * Whether one entry is in the view. The collection is the caller's, since entries don't carry it.
 * `reviews` and `tags` are Maps by editor path (blog/2026-...md), from D1; without them every draft
 * is a plain draft and nothing has a tag.
 */
export function matches(entry, filters, {reviews, tags} = {}) {
  const path = entryPath(entry.file);
  if (filters.category && (entry.category || ':none') !== filters.category) return false;
  if (filters.status && entryStatus(entry, reviews?.get(path)) !== filters.status) return false;
  if (filters.tag && !(tags?.get(path) ?? []).includes(filters.tag)) return false;
  if (filters.look && !entry.notes?.length) return false;
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    if (!`${entry.title ?? ''}\n${entry.route ?? ''}`.toLowerCase().includes(needle)) return false;
  }
  return true;
}

/** Each collection's entries in the view, keyed like the report: {blog: [...], changelog: [...]}. */
export function filterLibrary(content, filters, context = {}) {
  return Object.fromEntries(Object.keys(COLLECTION_LABELS).map((collection) => [
    collection,
    filters.collection && filters.collection !== collection ? [] : (content?.[collection] ?? []).filter((entry) => matches(entry, filters, context))
  ]));
}
