// The link checker (the seo-links site job, site-jobs.js): every ten minutes it reads a few built
// pages from the Worker's own assets, records the links on them, and checks a few of the links it
// hasn't checked for this build. Results are kept in D1 (migration 0013_seo_entries_links.sql) for
// the console's Link checker page (admin/src/pages/admin/seo/links.astro).
//
// Budgets, so one alarm never does much (the clock runs every job in one invocation):
// - PAGES_PER_RUN pages are read per run, in the build report's order, so a full pass over the
//   site takes a few hours, and starts again when a new build is deployed or a week after the last.
// - Internal links are checked against the build report's own page list first, which costs
//   nothing; only links to other files (images, feeds, moved pages) are asked of the assets, at
//   most INTERNAL_PER_RUN per run. The site Worker's own paths (/api/, /admin/) are left alone.
// - At most EXTERNAL_PER_RUN outside addresses per run, never two on one host, each with a HEAD
//   (a GET only when HEAD isn't allowed), a timeout, and no recheck for a week. Hosts that refuse
//   automated requests are skipped without asking, and a 401, 403 or 429 is recorded as "blocked",
//   not broken.
//
// Writes go in as a few set-based statements (json_each), so a run stays well inside the Workers
// Free limit on D1 queries per invocation whatever the number of links: about fifteen in all.
//
// Each run records polled_at in seo_link_state, and the jobs table records the run, so the page can
// say when it last ran (AGENTS.md rule 13). It stores addresses and status codes, never page text.

import { readReport } from './seo-history.js';
import { pageLinks, workerPath } from './seo-checks.js';

export const LINK_JOB = {
  everyMinutes: 10,
  pagesPerRun: 2,
  internalPerRun: 10,
  externalPerRun: 2,
  externalRecheckDays: 7,
  passEveryDays: 7,
  timeoutMs: 8000
};
export const LINK_MIGRATION = '0013_seo_entries_links.sql';
const SITE = 'https://akasammythepuppy.me';
const SITEMAP_SOURCE = '/sitemap.xml';

// Hosts known to refuse or challenge automated requests, so asking them proves nothing and only
// adds load. Links to them are listed as skipped.
export const BOT_WALLED_HOSTS = [
  'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'fb.com', 'threads.net', 'threads.com', 'tiktok.com',
  'linkedin.com', 'reddit.com', 'kick.com', 'discord.com', 'discord.gg', 'patreon.com', 'throne.com', 'snapchat.com'
];
export const botWalled = (host) => BOT_WALLED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
// No private, reserved or internal names: the link came from our own pages, but a checker should
// never be pointed inward.
export const publicHost = (host) => Boolean(host) && host.includes('.') && !/^(localhost|.*\.(local|internal|localhost|test|invalid|example))$/i.test(host)
  && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.includes(':') && !host.startsWith('[');

const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));
const iso = (ms) => new Date(ms).toISOString();

async function fetchAsset(env, path, method = 'HEAD') {
  const response = await env.ASSETS.fetch(new Request(`${SITE}${path}`, {method, redirect: 'manual'}));
  if (method === 'GET') return response;
  response.body?.cancel?.();
  return response;
}

/** Statements replacing what one source links to: its rows in seo_link_sources, and any new links. */
function recordLinks(db, source, links) {
  const rows = JSON.stringify(links.map((link) => [link.target, link.kind, link.label || null]));
  return [
    db.prepare('DELETE FROM seo_link_sources WHERE source = ?').bind(source),
    db.prepare("INSERT OR IGNORE INTO seo_links (target, kind) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)").bind(rows),
    db.prepare("INSERT OR IGNORE INTO seo_link_sources (source, target, label) SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[2]') FROM json_each(?)").bind(source, rows)
  ];
}

/** What an answer means for a link: {state, status, location, note}. */
export function classify(status, {location = null, internal = false} = {}) {
  if (status >= 200 && status < 300) return {state: 'ok', status, location: null, note: null};
  if (status >= 300 && status < 400) return {state: 'redirect', status, location, note: location ? `Moves to ${location}` : 'Redirects'};
  if (status === 404 || status === 410) return {state: 'broken', status, location: null, note: status === 404 ? 'Not found' : 'Gone'};
  if (!internal && [401, 403, 429, 999].includes(status)) return {state: 'blocked', status, location: null, note: 'The site refused an automated check; open it by hand'};
  return {state: 'error', status, location: null, note: `Answered HTTP ${status}`};
}

async function checkExternal(address, fetcher, timeoutMs) {
  const ask = (method) => fetcher(new Request(address, {
    method,
    redirect: 'follow',
    headers: {'user-agent': 'Mozilla/5.0 (compatible; site-link-checker/1.0)', accept: 'text/html,*/*;q=0.5'},
    signal: AbortSignal.timeout(timeoutMs)
  }));
  try {
    let response = await ask('HEAD');
    if (response.status === 405 || response.status === 501) {
      response = await ask('GET');
      response.body?.cancel?.();
    }
    return classify(response.status);
  } catch (error) {
    const timeout = /abort|timeout/i.test(String(error?.name ?? '') + String(error?.message ?? ''));
    return {state: 'error', status: null, location: null, note: timeout ? `No answer within ${timeoutMs / 1000} seconds` : 'Couldn’t connect'};
  }
}

/** One run of the link checker. Returns a short line for the System page. */
export async function runLinkCheck(env, now = Date.now(), {fetcher = (request) => fetch(request), limits = LINK_JOB} = {}) {
  const db = env.SITE_DB;
  if (!db || !env.ASSETS) return 'Waiting for the site database and assets.';
  let state;
  try {
    state = await db.prepare('SELECT * FROM seo_link_state WHERE id = 1').first();
  } catch (error) {
    if (missingTable(error)) return `Waiting for migration ${LINK_MIGRATION}.`;
    throw error;
  }
  const report = await readReport(env);
  if (!report) return 'No build report to read.';
  const pages = [...new Set(report.pages.map((page) => page.path))];
  const builtPages = new Set(pages);
  const build = String(report.build ?? report.generatedAt ?? '').slice(0, 80);
  const at = iso(now);
  const stale = state?.pass_completed_at && Date.parse(state.pass_completed_at) < now - limits.passEveryDays * 86400000;
  if (!state || state.build !== build || stale) {
    // A new pass: the sitemap's addresses are links too, so a listed page that doesn't answer is found.
    const listed = (report.sitemapEntries?.map((entry) => entry.path) ?? report.sitemap ?? []).filter((path) => typeof path === 'string');
    await db.batch([
      db.prepare(`INSERT INTO seo_link_state (id, build, cursor, pages, pass_started_at, pass_completed_at, polled_at) VALUES (1, ?, 0, ?, ?, NULL, ?)
        ON CONFLICT(id) DO UPDATE SET build = excluded.build, cursor = 0, pages = excluded.pages, pass_started_at = excluded.pass_started_at, pass_completed_at = NULL, polled_at = excluded.polled_at`)
        .bind(build, pages.length, at, at),
      ...recordLinks(db, SITEMAP_SOURCE, listed.map((path) => ({target: path, kind: 'internal', label: 'Listed in the sitemap'})))
    ]);
    state = {build, cursor: 0, pages: pages.length, pass_started_at: at, pass_completed_at: null};
  }

  // 1. Read the next few pages and record their links.
  const cursor = Math.min(Number(state.cursor) || 0, pages.length);
  const batch = pages.slice(cursor, cursor + limits.pagesPerRun);
  let recorded = 0;
  for (const path of batch) {
    const response = await fetchAsset(env, path, 'GET').catch(() => null);
    const html = response?.ok ? await response.text() : '';
    const {internal, external} = pageLinks(html, `${SITE}${path}`);
    const links = [
      ...internal.map((link) => ({target: link.path, kind: 'internal', label: link.text})),
      ...external.map((link) => ({target: link.url, kind: 'external', label: link.text}))
    ].filter((link) => link.target.length <= 500).slice(0, 300);
    recorded += links.length;
    await db.batch(recordLinks(db, path, links));
  }
  const nextCursor = cursor + batch.length;
  const finished = nextCursor >= pages.length && !state.pass_completed_at;
  if (finished) {
    // The pass is complete: forget pages that are gone and links nothing points to any more.
    await db.batch([
      db.prepare('DELETE FROM seo_link_sources WHERE source <> ? AND source NOT IN (SELECT value FROM json_each(?))').bind(SITEMAP_SOURCE, JSON.stringify(pages)),
      db.prepare('DELETE FROM seo_links WHERE target NOT IN (SELECT target FROM seo_link_sources)')
    ]);
  }

  // 2. Internal links not yet checked against this build.
  const {results: internalDue = []} = await db.prepare(`SELECT target FROM seo_links WHERE kind = 'internal' AND (checked_build IS NULL OR checked_build <> ?)
    ORDER BY target LIMIT ?`).bind(build, 200).all();
  const checked = [];
  let asked = 0;
  for (const {target} of internalDue) {
    let result;
    if (builtPages.has(target)) result = {state: 'ok', status: 200, location: null, note: null};
    else if (workerPath(target)) result = {state: 'skipped', status: null, location: null, note: 'Answered by the site Worker, not a built file'};
    else {
      if (asked >= limits.internalPerRun) continue;
      asked += 1;
      const response = await fetchAsset(env, target).catch(() => null);
      result = response ? classify(response.status, {location: response.headers.get('location'), internal: true}) : {state: 'error', status: null, location: null, note: 'The assets couldn’t be read'};
    }
    checked.push({target, kind: 'internal', ...result});
  }

  // 3. A few outside addresses, one per host, none checked in the last week.
  const cutoff = iso(now - limits.externalRecheckDays * 86400000);
  const {results: externalDue = []} = await db.prepare(`SELECT target FROM seo_links WHERE kind = 'external' AND (checked_at IS NULL OR checked_at < ?)
    ORDER BY checked_at IS NOT NULL, checked_at, target LIMIT 100`).bind(cutoff).all();
  const hosts = new Set();
  let outside = 0;
  for (const {target} of externalDue) {
    let host = '';
    try { host = new URL(target).hostname.toLowerCase(); } catch {}
    let result;
    if (!publicHost(host)) result = {state: 'skipped', status: null, location: null, note: 'Not a public address'};
    else if (botWalled(host)) result = {state: 'skipped', status: null, location: null, note: `${host} refuses automated checks; open it by hand`};
    else {
      if (outside >= limits.externalPerRun || hosts.has(host)) continue;
      hosts.add(host);
      outside += 1;
      result = await checkExternal(target, fetcher, limits.timeoutMs);
    }
    checked.push({target, kind: 'external', ...result});
  }

  const statements = [];
  if (checked.length) {
    statements.push(db.prepare(`INSERT INTO seo_links (target, kind, state, status, location, note, checked_at, checked_build)
      SELECT json_extract(value, '$.target'), json_extract(value, '$.kind'), json_extract(value, '$.state'), json_extract(value, '$.status'),
        json_extract(value, '$.location'), json_extract(value, '$.note'), ?, ? FROM json_each(?) WHERE true
      ON CONFLICT(target) DO UPDATE SET state = excluded.state, status = excluded.status, location = excluded.location, note = excluded.note,
        checked_at = excluded.checked_at, checked_build = excluded.checked_build`).bind(at, build, JSON.stringify(checked)));
  }
  statements.push(db.prepare(`UPDATE seo_link_state SET cursor = ?, polled_at = ?${finished ? ', pass_completed_at = ?' : ''} WHERE id = 1`)
    .bind(...(finished ? [nextCursor, at, at] : [nextCursor, at])));
  await db.batch(statements);
  const broken = checked.filter((item) => item.state === 'broken').length;
  const progress = finished ? `Finished a pass over ${pages.length} pages` : batch.length ? `Read ${batch.length} ${batch.length === 1 ? 'page' : 'pages'} (${Math.min(nextCursor, pages.length)} of ${pages.length})` : `Pass complete (${pages.length} pages)`;
  return `${progress}, ${recorded} links found; checked ${checked.length}${outside ? ` (${outside} outside)` : ''}, ${broken} broken.`;
}

// ---------------------------------------------------------------------------- the console's view

/** Everything the Link checker page shows. {ready: false} until the migration is applied. */
export async function linkReport(db, {limit = 200} = {}) {
  try {
    const state = await db.prepare('SELECT * FROM seo_link_state WHERE id = 1').first();
    const {results: counts = []} = await db.prepare('SELECT kind, state, COUNT(*) AS total FROM seo_links GROUP BY kind, state').all();
    const {results: problems = []} = await db.prepare(`SELECT l.target, l.kind, l.state, l.status, l.location, l.note, l.checked_at,
        (SELECT json_group_array(json_object('source', s.source, 'label', s.label)) FROM (SELECT source, label FROM seo_link_sources WHERE target = l.target ORDER BY source LIMIT 12) AS s) AS sources,
        (SELECT COUNT(*) FROM seo_link_sources WHERE target = l.target) AS appearances
      FROM seo_links AS l WHERE l.state IN ('broken', 'error', 'redirect', 'blocked')
      ORDER BY CASE l.state WHEN 'broken' THEN 0 WHEN 'error' THEN 1 WHEN 'redirect' THEN 2 ELSE 3 END, l.kind, l.target LIMIT ?`).bind(limit).all();
    return {
      ready: true,
      state: state ?? null,
      counts,
      problems: problems.map((row) => ({...row, sources: (() => { try { return JSON.parse(row.sources ?? '[]'); } catch { return []; } })()}))
    };
  } catch (error) {
    if (missingTable(error)) return {ready: false, state: null, counts: [], problems: []};
    throw error;
  }
}

/** The checker's latest answer for each of these paths: Map(path → {state, status, note}). */
export async function linkStates(db, paths) {
  const found = new Map();
  if (!paths.length) return found;
  try {
    const {results = []} = await db.prepare('SELECT target, state, status, note, checked_at FROM seo_links WHERE target IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(paths)).all();
    for (const row of results) found.set(row.target, row);
  } catch {}
  return found;
}

/** Start a new pass on the next run. */
export async function restartLinkPass(db) {
  return (await db.prepare("UPDATE seo_link_state SET build = '' WHERE id = 1").run()).meta?.changes ?? 0;
}

/** Check the links that failed again on the next runs. */
export async function recheckProblems(db) {
  return (await db.prepare("UPDATE seo_links SET checked_at = NULL, checked_build = NULL WHERE state IN ('broken', 'error', 'blocked')").run()).meta?.changes ?? 0;
}
