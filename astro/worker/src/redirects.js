// Redirects managed from the admin console's Redirects page, kept in D1 (tools/site-db.sql) and
// applied by this Worker.
//
// A redirect only ever answers a request that would otherwise be a 404: the Worker serves the page
// first and looks here only when nothing is built at that address. So a redirect can never hide a
// page, even one built after the redirect was saved. The console also refuses one that would
// (checkRedirect), and refuses chains and loops, so every redirect is one hop to a real page.
//
// The console imports this file at build time, like site-settings.js, so both sides check a
// redirect with the same code. It imports only site-paths.js and site-settings.js.

import { MOVED_PATHS, SITE_ORIGIN, isCanonicalRoute, skipsWorker } from './site-paths.js';
import { cacheKey } from './site-settings.js';

export const STATUSES = [
  {code: 301, label: 'Moved permanently (301)', permanent: true},
  {code: 308, label: 'Moved permanently, same method (308)', permanent: true},
  {code: 302, label: 'Temporary (302)', permanent: false},
  {code: 307, label: 'Temporary, same method (307)', permanent: false}
];
const STATUS_CODES = new Set(STATUSES.map((status) => status.code));

export const LIMITS = {path: 300, target: 500, note: 200, count: 500};

// Each isolate keeps the enabled redirects for this long, like the site settings and keyed the same
// way (cacheKey): a change made in the console reaches every request within it.
export const CACHE_SECONDS = 15;
const cache = new WeakMap();

const SITE_HOSTS = new Set(['akasammythepuppy.me', 'www.akasammythepuppy.me']);
const UNSAFE = /[\s<>"'`\\\u0000-\u001f\u007f]/;

// Addresses that belong to something other than pages, with the reason a redirect can't take them.
const RESERVED = [
  [(path) => path === '/admin/' || path.startsWith('/admin/'), 'is the admin console’s address'],
  [(path) => path.startsWith('/_admin/'), 'holds the admin console’s files'],
  [(path) => path.startsWith('/api/'), 'is where the site’s forms and feeds answer'],
  [(path) => path.startsWith('/media/'), 'is where the media library’s images are served'],
  [(path) => path.startsWith('/cdn-cgi/'), 'belongs to Cloudflare'],
  [(path) => path.startsWith('/.well-known/'), 'holds files other services check, like security.txt'],
  [(path) => path === '/robots.txt', 'is the crawler policy, which is served exactly as it is in the repository'],
  [(path) => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:video-)?sitemap(?:-[\w-]+)?\.xml$/.test(path), 'is a sitemap'],
  [skipsWorker, 'is a file the site serves straight from the build, so a redirect there would never be used'],
  [isCanonicalRoute, 'is one of the site’s own pages'],
  [(path) => MOVED_PATHS.has(path), 'is already redirected in the site’s code (MOVED_PATHS)']
];

/** Why `path` can't be redirected, or null when it can. */
export function reservedReason(path) {
  const hit = RESERVED.find(([test]) => test(path));
  return hit ? `${path} ${hit[1]}.` : null;
}

// Percent-escapes in one case, so /caf%c3%a9/ and /caf%C3%A9/ are the same address.
const upperEscapes = (path) => path.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase());

/**
 * The form a path is stored and looked up in: an index.html dropped, a trailing slash on a path
 * whose last part has no file extension (so /old-page and /old-page/ are one address), escapes in
 * upper case. The same function runs on a request's path, so a link written either way matches.
 */
export function lookupKey(pathname) {
  let path = upperEscapes(pathname).replace(/\/index\.html$/i, '/');
  const last = path.slice(path.lastIndexOf('/') + 1);
  if (last && !last.includes('.')) path += '/';
  return path;
}

/**
 * A path someone typed, as `{path}` in stored form, or `{error}`. A full address on this site is
 * taken as its path. A query string or fragment is refused: a redirect matches the path alone and
 * passes the visitor's query string along.
 */
export function normalisePath(input) {
  let text = String(input ?? '').trim();
  if (!text) return {error: 'Enter the old address, like /old-page/.'};
  if (text.length > LIMITS.path) return {error: `Keep the address to ${LIMITS.path} characters.`};
  if (/^https?:\/\//i.test(text)) {
    let url;
    try { url = new URL(text); } catch { return {error: 'That address couldn’t be read.'}; }
    if (!SITE_HOSTS.has(url.hostname)) return {error: 'Only addresses on this site can be redirected. Enter a path, like /old-page/.'};
    text = url.pathname + url.search + url.hash;
  }
  if (!text.startsWith('/') || text.startsWith('//')) return {error: 'A path starts with a single /, like /old-page/.'};
  if (UNSAFE.test(text)) return {error: 'A path can’t contain spaces, quotes, angle brackets or backslashes.'};
  if (/[?#]/.test(text)) return {error: 'Leave out the ? or # part. A redirect matches the path, and passes the visitor’s query string along.'};
  if (text.includes('//')) return {error: 'A path can’t contain //.'};
  if (text.split('/').some((part) => part === '.' || part === '..' || /^%2e(%2e)?$/i.test(part))) return {error: 'A path can’t contain . or .. parts.'};
  let pathname;
  try { pathname = new URL(text, SITE_ORIGIN).pathname; } catch { return {error: 'That path couldn’t be read.'}; }
  return {path: lookupKey(pathname)};
}

/**
 * A target someone typed: a path on this site (with any query string or fragment) or an https
 * address. Returns {target, path} where path is the stored path when the target is on this site and
 * null when it is elsewhere, or {error}.
 */
export function readTarget(input) {
  const text = String(input ?? '').trim();
  if (!text) return {error: 'Enter where it should go: a path on this site, like /new-page/, or an https address.'};
  if (text.length > LIMITS.target) return {error: `Keep the target to ${LIMITS.target} characters.`};
  if (UNSAFE.test(text)) return {error: 'The target can’t contain spaces, quotes, angle brackets or backslashes.'};
  if (text.startsWith('/') && !text.startsWith('//')) {
    let url;
    try { url = new URL(text, SITE_ORIGIN); } catch { return {error: 'That target couldn’t be read.'}; }
    if (text.split(/[?#]/)[0].split('/').some((part) => part === '.' || part === '..')) return {error: 'A path can’t contain . or .. parts.'};
    const path = lookupKey(url.pathname);
    return {target: path + url.search + url.hash, path};
  }
  let url;
  try { url = new URL(text); } catch { return {error: 'The target must be a path on this site, like /new-page/, or an https address.'}; }
  if (url.protocol !== 'https:') return {error: 'An address elsewhere must start with https://.'};
  if (url.username || url.password) return {error: 'The target can’t carry a user name or password.'};
  if (SITE_HOSTS.has(url.hostname)) {
    const path = lookupKey(url.pathname);
    return {target: path + url.search + url.hash, path};
  }
  return {target: url.href, path: null};
}

/** The path a stored target points at on this site, or null for an address elsewhere. */
export function targetPath(target) {
  const read = readTarget(target);
  return read.error ? null : read.path;
}

const describeStatus = (probe) => (probe.location ? `${probe.status} to ${probe.location}` : String(probe.status));

/**
 * Checks a redirect before it is saved. `fields` is what the form sent; `existing` is every stored
 * redirect ({id, from_path, to_target}); `id` is the one being edited, if any; `probes` is what the
 * built site answers at the old address and at the target ({from, to}: {status, location}, or
 * null when the site Worker couldn't be asked). Returns {value, warning?} or {error, field}.
 */
export function checkRedirect(fields, {existing = [], id = null, probes = null} = {}) {
  const fail = (field, error) => ({error, field});
  const from = normalisePath(fields.from);
  if (from.error) return fail('from', from.error);
  const reserved = reservedReason(from.path);
  if (reserved) return fail('from', `${reserved} A redirect is only for an address nothing answers any more.`);

  const to = readTarget(fields.to);
  if (to.error) return fail('to', to.error);
  const status = Number(fields.status ?? 301);
  if (!STATUS_CODES.has(status)) return fail('status', 'Choose one of the four kinds of redirect.');
  const note = String(fields.note ?? '').replace(/\s+/g, ' ').trim();
  if (note.length > LIMITS.note) return fail('note', `Keep the note to ${LIMITS.note} characters.`);

  // Loops and chains: every redirect is one hop to an address that answers.
  if (to.path === from.path) return fail('to', 'A redirect can’t point at its own address.');
  const others = existing.filter((row) => row.id !== id);
  if (!id && others.length >= LIMITS.count) return fail('from', `There are already ${LIMITS.count} redirects. Delete some you no longer need first.`);
  const same = others.find((row) => row.from_path === from.path);
  if (same) return fail('from', `${from.path} already has a redirect, to ${same.to_target}. Edit that one instead.`);
  if (to.path) {
    const onward = others.find((row) => row.from_path === to.path);
    if (onward) return fail('to', `${to.path} already redirects to ${onward.to_target}. Point this one straight there, so visitors take one hop.`);
    if (MOVED_PATHS.has(to.path)) return fail('to', `${to.path} is redirected in the site’s code to ${MOVED_PATHS.get(to.path)}. Point this one straight there.`);
  }
  const inbound = others.find((row) => targetPath(row.to_target) === from.path);
  if (inbound) return fail('from', `${inbound.from_path} redirects to ${from.path}, so this would make a chain. Point ${inbound.from_path} at the new address first.`);
  const movedHere = [...MOVED_PATHS].find(([, target]) => readTarget(target).path === from.path);
  if (movedHere) return fail('from', `The site’s code redirects ${movedHere[0]} to ${from.path}, so this would make a chain.`);

  // What the built site answers. A page at the old address means the redirect would never be used;
  // a target that redirects or is missing makes a chain or a dead end.
  let warning = null;
  if (probes?.from) {
    const {status: code} = probes.from;
    if (code >= 200 && code < 300) return fail('from', `A page is built at ${from.path}, so a redirect there would never be used.`);
    if (code >= 300 && code < 400) return fail('from', `The site already redirects ${from.path} (${describeStatus(probes.from)}).`);
  }
  if (to.path && probes?.to) {
    const {status: code} = probes.to;
    if (code >= 300 && code < 400) return fail('to', `${to.path} redirects (${describeStatus(probes.to)}). Point this one at the final address, so visitors take one hop.`);
    if (code === 404 || code === 410) return fail('to', `Nothing is served at ${to.path}. Point the redirect at a page that exists.`);
  }
  if (!probes?.from || (to.path && !probes?.to)) warning = 'The built site couldn’t be checked just now. The redirect is used only where the site would otherwise answer “not found”.';

  return {value: {from: from.path, to: to.target, status, note, enabled: fields.enabled !== false}, warning};
}

// ---------------------------------------------------------------------------- the database

const now = () => new Date().toISOString();

/** Every stored redirect, newest change first. */
export async function listRedirects(db) {
  const {results} = await db.prepare(`SELECT id, from_path, to_target, status, enabled, note, hits, last_hit_at, created_at, updated_at
    FROM redirects ORDER BY updated_at DESC, id DESC`).all();
  return results ?? [];
}

export async function getRedirect(db, id) {
  return db.prepare('SELECT id, from_path, to_target, status, enabled, note, hits, last_hit_at, created_at, updated_at FROM redirects WHERE id = ?').bind(id).first();
}

/** Saves a checked redirect (checkRedirect's value): a new row, or the row `id`. Returns its id. */
export async function saveRedirect(db, value, id = null) {
  const at = now();
  if (id) {
    await db.prepare('UPDATE redirects SET from_path = ?, to_target = ?, status = ?, enabled = ?, note = ?, updated_at = ? WHERE id = ?')
      .bind(value.from, value.to, value.status, value.enabled ? 1 : 0, value.note, at, id).run();
    return id;
  }
  const row = await db.prepare(`INSERT INTO redirects (from_path, to_target, status, enabled, note, hits, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?) RETURNING id`)
    .bind(value.from, value.to, value.status, value.enabled ? 1 : 0, value.note, at, at).first();
  return row?.id ?? null;
}

export async function setRedirectEnabled(db, id, enabled) {
  const result = await db.prepare('UPDATE redirects SET enabled = ?, updated_at = ? WHERE id = ?').bind(enabled ? 1 : 0, now(), id).run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function deleteRedirect(db, id) {
  const result = await db.prepare('DELETE FROM redirects WHERE id = ?').bind(id).run();
  return (result.meta?.changes ?? 0) > 0;
}

// ---------------------------------------------------------------------------- the Worker

/** The enabled redirects by stored path, read at most once per CACHE_SECONDS per isolate. */
export async function readRedirects(env) {
  const held = cache.get(cacheKey(env));
  if (held && Date.now() - held.at < CACHE_SECONDS * 1000) return held.map;
  const map = new Map();
  try {
    const {results} = await env.SITE_DB.prepare('SELECT id, from_path, to_target, status FROM redirects WHERE enabled = 1 LIMIT 2000').all();
    for (const row of results ?? []) map.set(row.from_path, row);
  } catch {
    // No database or no table yet: no redirects.
  }
  cache.set(cacheKey(env), {at: Date.now(), map});
  return map;
}

/** Forgets this isolate's copy, so the next request reads the database. For tests and saves. */
export const forgetRedirects = (env) => cache.delete(cacheKey(env));

// Hits are counted in each isolate and written at most once a minute per redirect, so a crawler
// hammering an old address can't run through the database's daily writes. A count held by an
// isolate that is then recycled is lost, so the figure is a floor, not an exact total.
const FLUSH_MS = 60 * 1000;
const pendingHits = new WeakMap();

async function countHit(env, id) {
  const key = cacheKey(env);
  if (!pendingHits.has(key)) pendingHits.set(key, new Map());
  const pending = pendingHits.get(key);
  const entry = pending.get(id) ?? {count: 0, flushedAt: 0};
  entry.count += 1;
  pending.set(id, entry);
  if (Date.now() - entry.flushedAt < FLUSH_MS) return;
  const count = entry.count;
  entry.count = 0;
  entry.flushedAt = Date.now();
  try {
    await env.SITE_DB.prepare('UPDATE redirects SET hits = hits + ?, last_hit_at = ? WHERE id = ?').bind(count, now(), id).run();
  } catch {
    entry.count += count;
  }
}

/** A stored target as a Location for `url`, or null when it isn't one this file would have saved. */
function locationFor(target, url) {
  const read = readTarget(target);
  if (read.error || read.target !== target) return null;
  const location = new URL(target, url);
  if (!location.search) location.search = url.search;
  return location;
}

/**
 * The redirect for a GET or HEAD that the site answered 404, or null. The caller asks only after
 * the page itself came back 404, which is what keeps a redirect from ever hiding a page.
 */
export async function managedRedirect(request, env, ctx) {
  if (!env.SITE_DB || !['GET', 'HEAD'].includes(request.method)) return null;
  const url = new URL(request.url);
  const row = (await readRedirects(env)).get(lookupKey(url.pathname));
  if (!row) return null;
  const location = locationFor(row.to_target, url);
  if (!location || !STATUS_CODES.has(row.status)) return null;
  const counting = countHit(env, row.id);
  if (ctx?.waitUntil) ctx.waitUntil(counting); else await counting;
  const permanent = STATUSES.find((status) => status.code === row.status).permanent;
  return new Response(null, {
    status: row.status,
    headers: {
      location: location.href,
      // A permanent redirect is cached for an hour rather than for good, so one deleted in the
      // console stops applying in browsers too.
      'cache-control': permanent ? 'public, max-age=3600' : 'no-store'
    }
  });
}

/**
 * What the built site answers at `path`, for the console's checks: the asset layer's status and
 * any Location, asked without conditions. {error} for a path that isn't one.
 */
export async function probePath(env, input) {
  const read = String(input ?? '');
  if (!read.startsWith('/') || read.startsWith('//') || read.length > LIMITS.target || UNSAFE.test(read)) return {error: 'bad_path'};
  if (!env.ASSETS) return {error: 'no_assets'};
  const response = await env.ASSETS.fetch(new Request(new URL(read, SITE_ORIGIN), {method: 'HEAD', redirect: 'manual'}));
  return {path: read, status: response.status, location: response.headers.get('location')};
}
