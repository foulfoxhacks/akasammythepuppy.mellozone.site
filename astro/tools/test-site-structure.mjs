// Redirects from the console and maintenance mode, against the site's Worker imported in Node.
//
// D1 is Node's built-in SQLite loaded with the real schema (tools/site-db.sql), so the SQL itself
// runs. The asset layer is a stand-in that answers like the real one: built pages with an ETag and
// a 304 for a matching If-None-Match, a 307 to add a missing slash, the 404 page for anything else,
// and robots.txt, the sitemap and a packaged feed straight from public/. HTMLRewriter exists only
// in workerd, so a small stand-in applies the one rewrite these tests make (the admin's strip at the
// top of #main-content); tools/test-feed-pages.mjs tests real rewriting in Miniflare.
//
// Every page check covers a fresh GET, a HEAD and a conditional GET (AGENTS.md rule 14), so neither
// a redirect nor maintenance can leave a cached page with the wrong robots directive.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/worker.js';
import { DEFAULTS, FLAGS, exposedFlags, flagOn, readFlag, readSettings, saveSetting, settingsPagePlan } from '../worker/src/site-settings.js';
import { CACHE_SECONDS, LIMITS, checkRedirect, deleteRedirect, forgetRedirects, listRedirects, lookupKey, normalisePath, probePath, readTarget, reservedReason, saveRedirect, setRedirectEnabled } from '../worker/src/redirects.js';
import { CLEAR_SITE_PASS, DEFAULT_RETRY_SECONDS, PASS_COOKIE, easternToIso, isMaintainedPath, isoToEastern, maintenanceActive, maintenancePage, readMaintenance, retryAfterSeconds, sitePassValue, withSitePass } from '../worker/src/maintenance.js';
import { INDEXABLE_PATHS, MOVED_PATHS, WORKER_SKIPS, skipsWorker } from '../worker/src/site-paths.js';
import { CONSOLE_PATHS } from '../worker/src/admin-console.js';

const root = path.resolve(import.meta.dirname, '..');
const SITE = 'https://akasammythepuppy.me';
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const robots = await fs.readFile(path.join(root, 'public/robots.txt'));
const sitemap = await fs.readFile(path.join(root, 'public/sitemap.xml'));
const community = await fs.readFile(path.join(root, 'public/assets/data/mellozone-blog.json'));

// ---------------------------------------------------------------------------- stand-ins

/** D1's prepare/bind/all/first/run over node:sqlite, counting the statements it runs. */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const statements = [];
  return {
    raw: db,
    statements,
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => { statements.push(sql); return {results: statement.all(...args)}; },
        first: async () => { statements.push(sql); return statement.get(...args) ?? null; },
        run: async () => { statements.push(sql); return {meta: {changes: Number(statement.run(...args).changes)}}; }
      };
      return api;
    }
  };
}

const page = (pathname, title = pathname) => `<!doctype html><html lang="en"><head><title>${title}</title><link rel="canonical" href="${SITE}${pathname}"></head><body><main id="main-content"><h1>${title}</h1></main></body></html>`;
const BUILT = new Map(['/', '/about/', '/es/', '/new-page/', '/blog/a-post/', '/guestbook/'].map((pathname) => [pathname, page(pathname)]));
const FILES = new Map([
  ['/robots.txt', [robots, 'text/plain; charset=utf-8']],
  ['/sitemap.xml', [sitemap, 'application/xml']],
  ['/assets/data/mellozone-blog.json', [community, 'application/json']],
  ['/assets/css/site.css', ['body{}', 'text/css']],
  ['/Gensw_dec2066405ad477.html', ['verification', 'text/html']]
]);
const etagOf = (body) => `"built-${createHash('sha1').update(body).digest('hex').slice(0, 12)}"`;

// The asset layer, answering the way Workers static assets does with html_handling
// force-trailing-slash and not_found_handling 404-page.
const assetCalls = [];
async function assets(request) {
  const {pathname} = new URL(request.url);
  assetCalls.push({pathname, method: request.method, conditional: request.headers.has('if-none-match')});
  const html = BUILT.get(pathname);
  const file = FILES.get(pathname);
  if (html || file) {
    const [body, type] = html ? [html, 'text/html; charset=utf-8'] : file;
    const etag = etagOf(body);
    const headers = {'content-type': type, etag};
    if (request.headers.get('if-none-match') === etag) return new Response(null, {status: 304, headers});
    return new Response(request.method === 'HEAD' ? null : body, {status: 200, headers});
  }
  if (!pathname.endsWith('/') && BUILT.has(`${pathname}/`)) return new Response(null, {status: 307, headers: {location: `${pathname}/`}});
  return new Response(request.method === 'HEAD' ? null : page(pathname, 'Not found'), {status: 404, headers: {'content-type': 'text/html; charset=utf-8'}});
}

// Just enough of HTMLRewriter for the strip prepended to #main-content.
globalThis.HTMLRewriter ??= class {
  #handlers = [];
  on(selector, handlers) { this.#handlers.push([selector, handlers]); return this; }
  transform(response) {
    const handlers = this.#handlers;
    const body = new ReadableStream({
      async start(controller) {
        let html = await response.text();
        for (const [selector, {element}] of handlers) {
          if (selector !== '#main-content') throw new Error(`the stand-in can't rewrite ${selector}`);
          element({prepend: (content) => { html = html.replace(/(<main id="main-content">)/, `$1${content}`); }});
        }
        controller.enqueue(new TextEncoder().encode(html));
        controller.close();
      }
    });
    return new Response(body, response);
  }
};

const SESSION_KEY = 's'.repeat(48);
function kv() {
  const store = new Map();
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
}
function consoleBinding() {
  const received = [];
  return {received, fetch: async (request) => { received.push(request.url); return new Response('console page', {headers: {'content-type': 'text/html'}}); }};
}
const environment = () => ({
  ASSETS: {fetch: assets},
  SITE_DB: d1(),
  ADMIN: consoleBinding(),
  ADMIN_GRANTS: kv(),
  ADMIN_SESSION_KEY: SESSION_KEY,
  ADMIN_GRANT_KEY: 'a1'.repeat(32),
  ADMIN_GITHUB_CLIENT_ID: 'gh-client',
  ADMIN_GITHUB_CLIENT_SECRET: 'gh-secret'
});

const fetchAs = (env, pathname, {method = 'GET', headers = {}} = {}) => worker.fetch(new Request(`${SITE}${pathname}`, {method, headers, redirect: 'manual'}), env);
const etag = (pathname) => etagOf(BUILT.get(pathname));

// A console session as the site Worker issues it: a row in admin_sessions and a signed cookie.
async function signedIn(env, {sid = 'sid-test-0123456789abcdef', exp = Math.floor(Date.now() / 1000) + 3600} = {}) {
  const now = new Date().toISOString();
  env.SITE_DB.raw.prepare(`INSERT OR REPLACE INTO admin_sessions (sid, login, via, created_at, last_seen_at, expires_at) VALUES (?, 'foulfoxhacks', 'github', ?, ?, ?)`)
    .run(sid, now, now, new Date(exp * 1000).toISOString());
  const session = {login: 'foulfoxhacks', via: 'github', sid, authAt: Math.floor(Date.now() / 1000), exp, csrf: 'c'.repeat(24)};
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return {session, cookie: `admin_session=${payload}.${createHmac('sha256', SESSION_KEY).update(payload).digest('base64url')}`};
}
const passCookie = async (env, session) => `${PASS_COOKIE}=${await sitePassValue(env, session)}`;

/** The cookie a response sets, by name: its value and attributes. */
const setCookie = (response, name) => response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`)) ?? null;

async function addRedirect(env, fields) {
  const result = checkRedirect(fields, {existing: await listRedirects(env.SITE_DB)});
  assert.ok(result.value, result.error);
  const id = await saveRedirect(env.SITE_DB, result.value);
  forgetRedirects(env);
  return id;
}

// ---------------------------------------------------------------------------- shared checks

test('paths are stored and looked up in one form, so a link written either way matches', () => {
  assert.equal(lookupKey('/old-page'), '/old-page/');
  assert.equal(lookupKey('/old-page/'), '/old-page/');
  assert.equal(lookupKey('/old-page/index.html'), '/old-page/');
  assert.equal(lookupKey('/feed.php'), '/feed.php', 'a file keeps its name');
  assert.equal(lookupKey('/caf%c3%a9/'), '/caf%C3%A9/');
  assert.deepEqual(normalisePath('  /Old-Page  '), {path: '/Old-Page/'}, 'case is kept: the site’s paths are case-sensitive');
  assert.deepEqual(normalisePath('https://akasammythepuppy.me/gone'), {path: '/gone/'});
  assert.deepEqual(normalisePath('/café'), {path: '/caf%C3%A9/'});
  for (const [bad, reason] of [
    ['', /Enter the old address/], ['old', /single \//], ['//evil.example/x', /single \//], ['/a?b=1', /Leave out the \? or #/],
    ['/a/../admin/', /\. or \.\./], ['/a/%2e%2e/b', /\. or \.\./], ['/a b/', /spaces/], ['/a"b/', /quotes/], ['/a//b/', /\/\//],
    ['https://example.com/x', /Only addresses on this site/], [`/${'x'.repeat(LIMITS.path)}`, /characters/]
  ]) assert.match(normalisePath(bad).error, reason, JSON.stringify(bad));
});

test('an entry’s dated address goes to its page, and only when there is one', async () => {
  const env = environment();
  const conditional = {headers: {'if-none-match': '"old"'}};
  for (const form of ['/blog/2026-01-02-a-post/', '/blog/2026-01-02-a-post', '/blog/2026-01-02-a-post/index.html']) {
    for (const options of [{}, {method: 'HEAD'}, conditional]) {
      const response = await fetchAs(env, form, options);
      assert.equal(response.status, 301, `${form} ${JSON.stringify(options)}`);
      assert.equal(response.headers.get('location'), `${SITE}/blog/a-post/`);
    }
  }
  assert.equal((await fetchAs(env, '/blog/2026-01-02-a-post/?utm_source=x')).headers.get('location'), `${SITE}/blog/a-post/?utm_source=x`);
  for (const missing of ['/blog/2026-01-02-no-such-post/', '/changelog/2026-01-02-a-post/', '/about/2026-01-02-a-post/', '/blog/2026-01-02-a-post/more/']) {
    for (const options of [{}, {method: 'HEAD'}, conditional]) {
      const response = await fetchAs(env, missing, options);
      assert.equal(response.status, 404, missing);
      assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
    }
  }
  assert.equal((await fetchAs(env, '/blog/a-post/')).status, 200, 'the page itself is untouched');
  await addRedirect(env, {from: '/blog/2026-01-02-a-post/', to: '/new-page/', status: 301});
  assert.equal((await fetchAs(env, '/blog/2026-01-02-a-post/')).headers.get('location'), `${SITE}/new-page/`, 'a redirect saved in the console wins');
});

test('a redirect may never take a canonical page, robots.txt, the sitemap, the console, the API or a built file', () => {
  for (const route of INDEXABLE_PATHS) assert.match(reservedReason(route), /one of the site’s own pages/, route);
  for (const route of ['/es/', '/es/about/', '/zh-cn/live/']) assert.match(reservedReason(route), /site’s own pages/, route);
  const cases = [
    ['/robots.txt', /crawler policy/], ['/sitemap.xml', /sitemap/], ['/es/sitemap.xml', /sitemap/], ['/video-sitemap.xml', /sitemap/],
    ['/admin/', /admin console’s address/], ['/admin/redirects', /admin console/], ['/_admin/x.js', /console’s files/],
    ['/api/', /forms and feeds/], ['/api/guestbook', /forms and feeds/], ['/assets/css/site.css', /straight from the build/],
    ['/logo.png', /straight from the build/], ['/llms.txt', /straight from the build/], ['/cdn-cgi/trace', /Cloudflare/],
    ['/.well-known/security.txt', /security\.txt/], ['/projects/pearconnect/', /MOVED_PATHS/]
  ];
  for (const [route, reason] of cases) assert.match(reservedReason(route), reason, route);
  for (const free of ['/old-page/', '/blog/a-deleted-post/', '/es/blog/', '/feed.php']) assert.equal(reservedReason(free), null, free);
  // Through the whole check: /admin without its slash is the console too.
  assert.match(checkRedirect({from: '/admin', to: '/'}).error, /admin console/);
  assert.match(checkRedirect({from: '/index.html', to: '/about/'}).error, /site’s own pages/);
});

test('the files the Worker never sees are exactly the ones wrangler.jsonc keeps from it', async () => {
  const config = await fs.readFile(path.join(root, 'wrangler.jsonc'), 'utf8');
  const skipped = JSON.parse(config.match(/"run_worker_first": (\[[^\]]*\])/)[1]).filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1));
  const expected = [...WORKER_SKIPS.prefixes.map((prefix) => `${prefix}*`), ...WORKER_SKIPS.extensions.map((extension) => `/*${extension}`)];
  assert.deepEqual([...skipped].sort(), [...expected].sort());
  assert.equal(skipsWorker('/robots.txt'), true);
  assert.equal(skipsWorker('/old-page/'), false);
});

test('a target is a path on the site or an https address, nothing else', () => {
  assert.deepEqual(readTarget('/new-page'), {target: '/new-page/', path: '/new-page/'});
  assert.deepEqual(readTarget('/new-page/?from=old#top'), {target: '/new-page/?from=old#top', path: '/new-page/'});
  assert.deepEqual(readTarget('https://akasammythepuppy.me/new-page/'), {target: '/new-page/', path: '/new-page/'}, 'an address on this site is stored as its path');
  assert.deepEqual(readTarget('https://foulfoxhacks.dev/tools/x/'), {target: 'https://foulfoxhacks.dev/tools/x/', path: null});
  for (const bad of ['javascript:alert(1)', '//evil.example/', 'http://example.com/', 'data:text/html,hi', 'https://user:pw@example.com/', '/a" onmouseover="x', 'new-page', '']) {
    assert.ok(readTarget(bad).error, bad);
  }
});

test('loops and chains are refused on save, in both directions and through the code’s own redirects', () => {
  const existing = [
    {id: 1, from_path: '/a/', to_target: '/b/'},
    {id: 2, from_path: '/c/', to_target: 'https://foulfoxhacks.dev/'}
  ];
  const check = (fields, options = {}) => checkRedirect({status: '301', ...fields}, {existing, ...options});
  assert.match(check({from: '/x/', to: '/x'}).error, /its own address/);
  assert.match(check({from: '/x/', to: '/a/'}).error, /\/a\/ already redirects to \/b\/\. Point this one straight there/);
  assert.match(check({from: '/b/', to: '/d/'}).error, /\/a\/ redirects to \/b\/, so this would make a chain/);
  assert.match(check({from: '/a', to: '/d/'}).error, /already has a redirect/);
  assert.match(check({from: '/x/', to: '/projects/tikcord/'}).error, /redirected in the site’s code/);
  assert.match(check({from: '/blog/life-update-after-streaming/', to: '/d/'}).error, /The site’s code redirects \/blog\/2026-10-24-life-update-after-moving\/ to \/blog\/life-update-after-streaming\/, so this would make a chain/);
  assert.match(check({from: '/x/', to: '/d/', status: '303'}).error, /four kinds/);
  assert.match(check({from: '/x/', to: '/d/', note: 'n'.repeat(LIMITS.note + 1)}).error, /note/);
  // Editing a redirect may keep its own address; another one's is still taken.
  assert.ok(check({from: '/a/', to: '/e/'}, {id: 1}).value);
  assert.equal(check({from: '/a/', to: '/e/'}, {id: 1}).value.from, '/a/');
  const ok = check({from: '/old', to: 'https://akasammythepuppy.me/new-page', note: '  moved   in November '});
  assert.deepEqual(ok.value, {from: '/old/', to: '/new-page/', status: 301, note: 'moved in November', enabled: true});
  assert.match(ok.warning, /couldn’t be checked/, 'without the built site’s answers, it says so');
});

test('what the built site answers decides the rest: no redirect over a page, to a redirect, or to nothing', () => {
  const check = (probes) => checkRedirect({from: '/old/', to: '/new-page/', status: '301'}, {probes});
  const built = {status: 200, location: null};
  const missing = {status: 404, location: null};
  assert.match(check({from: built, to: built}).error, /A page is built at \/old\//);
  assert.match(check({from: {status: 301, location: '/about/'}, to: built}).error, /already redirects \/old\/ \(301 to \/about\/\)/);
  assert.match(check({from: missing, to: {status: 307, location: '/new-page/x/'}}).error, /redirects \(307 to \/new-page\/x\/\)\. Point this one at the final address/);
  assert.match(check({from: missing, to: missing}).error, /Nothing is served at \/new-page\//);
  const fine = check({from: missing, to: built});
  assert.equal(fine.error, undefined);
  assert.equal(fine.warning, null);
  assert.equal(checkRedirect({from: '/old/', to: 'https://foulfoxhacks.dev/'}, {probes: {from: missing, to: null}}).warning, null, 'an address elsewhere isn’t probed');
});

test('redirects are saved, listed, switched and deleted in D1, and an address is held only once', async () => {
  const env = environment();
  const id = await addRedirect(env, {from: '/one/', to: '/new-page/', status: '308', note: 'first'});
  assert.equal(typeof id, 'number');
  const [row] = await listRedirects(env.SITE_DB);
  assert.equal(row.from_path, '/one/');
  assert.equal(row.status, 308);
  assert.equal(row.enabled, 1);
  assert.equal(row.hits, 0);
  assert.equal(await setRedirectEnabled(env.SITE_DB, id, false), true);
  assert.equal((await listRedirects(env.SITE_DB))[0].enabled, 0);
  await assert.rejects(saveRedirect(env.SITE_DB, {from: '/one/', to: '/about/', status: 301, note: '', enabled: true}), /UNIQUE/);
  assert.throws(() => env.SITE_DB.raw.prepare(`INSERT INTO redirects (from_path, to_target, status, created_at, updated_at) VALUES ('/x/', '/', 303, 'now', 'now')`).run(), /CHECK/);
  assert.equal(await deleteRedirect(env.SITE_DB, id), true);
  assert.equal((await listRedirects(env.SITE_DB)).length, 0);
});

// ---------------------------------------------------------------------------- redirects in the Worker

test('a saved redirect answers an address the site has nothing at: GET, HEAD and conditional GET', async () => {
  const env = environment();
  await addRedirect(env, {from: '/old-page', to: '/new-page/', status: '301'});
  for (const [method, headers] of [['GET', {}], ['HEAD', {}], ['GET', {'if-none-match': etag('/new-page/')}]]) {
    const response = await fetchAs(env, '/old-page/?ref=mail', {method, headers});
    assert.equal(response.status, 301, `${method} ${JSON.stringify(headers)}`);
    assert.equal(response.headers.get('location'), `${SITE}/new-page/?ref=mail`, 'the visitor’s query string comes along');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=3600', 'a browser holds it an hour, not for good');
  }
  assert.equal((await fetchAs(env, '/old-page')).headers.get('location'), `${SITE}/new-page/`, 'without its slash too');
  assert.equal((await fetchAs(env, '/old-page/index.html')).status, 301, 'and as its index.html');
  assert.equal((await fetchAs(env, '/old-page/', {method: 'POST'})).status, 404, 'a form post is never redirected');
});

test('a redirect never hides a page, even one forced into the database, and the page keeps its robots header', async () => {
  const env = environment();
  const now = new Date().toISOString();
  env.SITE_DB.raw.prepare(`INSERT INTO redirects (from_path, to_target, status, created_at, updated_at) VALUES ('/about/', '/new-page/', 301, ?, ?)`).run(now, now);
  forgetRedirects(env);
  const fresh = await fetchAs(env, '/about/');
  assert.equal(fresh.status, 200);
  assert.equal(fresh.headers.get('x-robots-tag'), INDEX);
  assert.match(await fresh.text(), /<link rel="canonical" href="https:\/\/akasammythepuppy\.me\/about\/">/);
  const head = await fetchAs(env, '/about/', {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('x-robots-tag'), INDEX);
  const revalidated = await fetchAs(env, '/about/', {headers: {'if-none-match': etag('/about/')}});
  assert.equal(revalidated.status, 304);
  assert.equal(revalidated.headers.get('x-robots-tag'), INDEX, 'a 304 keeps the index directive');
  assert.ok(!env.SITE_DB.statements.some((sql) => /FROM redirects/.test(sql)), 'a page that answers never looks for a redirect');
});

test('temporary, external, switched-off and tampered redirects', async () => {
  const env = environment();
  await addRedirect(env, {from: '/detour/', to: '/new-page/?from=detour', status: '307'});
  const away = await addRedirect(env, {from: '/elsewhere/', to: 'https://foulfoxhacks.dev/tools/', status: '302'});
  const detour = await fetchAs(env, '/detour/?ref=x');
  assert.equal(detour.status, 307);
  assert.equal(detour.headers.get('location'), `${SITE}/new-page/?from=detour`, 'a target’s own query string wins');
  assert.equal(detour.headers.get('cache-control'), 'no-store');
  assert.equal((await fetchAs(env, '/elsewhere/')).headers.get('location'), 'https://foulfoxhacks.dev/tools/');
  await setRedirectEnabled(env.SITE_DB, away, false);
  forgetRedirects(env);
  const off = await fetchAs(env, '/elsewhere/');
  assert.equal(off.status, 404);
  assert.equal(off.headers.get('x-robots-tag'), 'noindex, follow');
  const now = new Date().toISOString();
  env.SITE_DB.raw.prepare(`INSERT INTO redirects (from_path, to_target, status, created_at, updated_at) VALUES ('/evil/', 'javascript:alert(1)', 301, ?, ?)`).run(now, now);
  forgetRedirects(env);
  assert.equal((await fetchAs(env, '/evil/')).status, 404, 'a target the console would never save is ignored');
});

test('hits are counted without a write per request, and the list is read at most once per cache window', async () => {
  const env = environment();
  const id = await addRedirect(env, {from: '/counted/', to: '/new-page/'});
  for (let index = 0; index < 5; index += 1) await fetchAs(env, '/counted/');
  const writes = env.SITE_DB.statements.filter((sql) => /UPDATE redirects SET hits/.test(sql)).length;
  const reads = env.SITE_DB.statements.filter((sql) => /FROM redirects WHERE enabled/.test(sql)).length;
  assert.equal(writes, 1, 'the first hit is written, the rest wait for the next minute');
  assert.equal(reads, 1, `one read serves ${CACHE_SECONDS} seconds of requests`);
  const row = (await listRedirects(env.SITE_DB)).find((item) => item.id === id);
  assert.equal(row.hits, 1);
  assert.ok(row.last_hit_at);
});

test('settings are read once per cache window through the real Worker, though Sentry wraps env for each request', async () => {
  const env = environment();
  for (const pathname of ['/', '/about/', '/es/', '/about/']) assert.equal((await fetchAs(env, pathname)).status, 200);
  const reads = env.SITE_DB.statements.filter((sql) => /FROM settings/.test(sql)).length;
  assert.equal(reads, 1, 'four pages, one read');
});

test('without a database the site serves as before, and a missing page is still a 404', async () => {
  const response = await worker.fetch(new Request(`${SITE}/nothing-here/`), {ASSETS: {fetch: assets}});
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
});

test('the console’s probe answers what the built site has at a path, for a signed-in admin only', async () => {
  const env = environment();
  const {cookie} = await signedIn(env);
  const probe = (target, headers = {cookie}) => worker.fetch(new Request(`https://admin-backend.internal/structure/probe?path=${encodeURIComponent(target)}`, {headers}), env);
  assert.deepEqual(await (await probe('/old-page/')).json(), {path: '/old-page/', status: 404, location: null});
  assert.deepEqual(await (await probe('/about/')).json(), {path: '/about/', status: 200, location: null});
  assert.deepEqual(await (await probe('/about')).json(), {path: '/about', status: 307, location: '/about/'});
  assert.equal((await probe('//evil.example/')).status, 400);
  assert.equal((await probe('/about/', {})).status, 401);
  assert.deepEqual(await probePath({}, '/x/'), {error: 'no_assets'});
});

// ---------------------------------------------------------------------------- maintenance mode

test('the maintenance setting is checked: a message, an end time in New York, within a week', () => {
  const form = (fields) => { const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.set(key, value); return data; };
  const NOW = Date.parse('2026-11-12T17:00:00Z');
  assert.equal(easternToIso('2026-11-12T22:00'), '2026-11-13T03:00:00.000Z', 'EST is UTC−5');
  assert.equal(easternToIso('2026-07-04T12:00'), '2026-07-04T16:00:00.000Z', 'EDT is UTC−4');
  assert.equal(easternToIso('2026-02-30T12:00'), null, 'a day that doesn’t exist');
  assert.equal(easternToIso('2026-03-08T02:30'), null, 'the hour skipped when clocks go forward');
  assert.equal(isoToEastern('2026-11-13T03:00:00.000Z'), '2026-11-12T22:00');
  const on = readMaintenance(form({on: '1', message: '  Moving   house ', until: '2026-11-12T22:00'}), {}, NOW);
  assert.deepEqual(on.value, {on: true, message: 'Moving house', until: '2026-11-13T03:00:00.000Z', since: new Date(NOW).toISOString()});
  const again = readMaintenance(form({on: '1', message: 'Still moving'}), on.value, NOW + 60000);
  assert.equal(again.value.since, on.value.since, 'staying on keeps when it started');
  assert.equal(readMaintenance(form({on: '0'}), on.value, NOW).value.since, '');
  assert.match(readMaintenance(form({on: '1', until: '2026-11-12T11:00'}), {}, NOW).error, /already passed/);
  assert.match(readMaintenance(form({on: '1', until: '2026-11-25T11:00'}), {}, NOW).error, /within 7 days/);
  assert.match(readMaintenance(form({on: '1', until: 'tomorrow'}), {}, NOW).error, /couldn’t be read/);
  assert.match(readMaintenance(form({on: '1', message: 'x'.repeat(301)}), {}, NOW).error, /300 characters/);
  assert.equal(maintenanceActive({on: true, until: ''}, NOW), true);
  assert.equal(maintenanceActive({on: true, until: '2026-11-12T16:59:00Z'}, NOW), false, 'it ends on its own');
  assert.equal(maintenanceActive({on: false}, NOW), false);
  assert.equal(retryAfterSeconds({on: true, until: ''}, NOW), DEFAULT_RETRY_SECONDS);
  assert.equal(retryAfterSeconds({on: true, until: '2026-11-12T17:30:00Z'}, NOW), 1800);
  assert.equal(retryAfterSeconds({on: true, until: '2026-11-12T17:00:10Z'}, NOW), 60, 'never sooner than a minute');
});

test('pages are what maintenance replaces; files keep being served', () => {
  for (const pathname of ['/', '/about/', '/about', '/es/', '/blog/a-post/', '/nothing-here']) assert.equal(isMaintainedPath(pathname), true, pathname);
  for (const pathname of ['/robots.txt', '/sitemap.xml', '/assets/css/site.css', '/api/feeds/social', '/admin/', '/admin', '/_admin/x.js', '/favicon.ico', '/Gensw_dec2066405ad477.html', '/.well-known/security.txt']) {
    assert.equal(isMaintainedPath(pathname), false, pathname);
  }
});

test('the maintenance page is plain, escaped and in the site’s colours, with no robots directive or canonical', async () => {
  const html = maintenancePage({on: true, message: '<script>alert(1)</script> & co', until: '2026-11-13T03:00:00.000Z'});
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  assert.match(html, /<h1>Down for maintenance<\/h1>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; co/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /rel="canonical"|name="robots"/);
  assert.match(html, /<time datetime="2026-11-13T03:00:00\.000Z">Nov 12, 2026, 10:00 PM EST<\/time>/);
  assert.match(html, /--surface:#120c08/);
  await fs.access(path.join(root, 'public/assets/images/site-logo-96.webp'));
  assert.match(html, /src="\/assets\/images\/site-logo-96\.webp"/);
  assert.match(maintenancePage({on: true}), /will be back soon/);
});

test('while maintenance is on, every page answers 503 with Retry-After: GET, HEAD and conditional GET', async () => {
  const env = environment();
  await saveSetting(env, 'maintenance', {on: true, message: 'Back tonight.', until: '', since: new Date().toISOString()});
  for (const pathname of ['/', '/about/', '/es/', '/blog/a-post/', '/about', '/nothing-here/']) {
    for (const [method, headers] of [['GET', {}], ['HEAD', {}], ['GET', {'if-none-match': etag('/about/')}]]) {
      const response = await fetchAs(env, pathname, {method, headers});
      const label = `${method} ${pathname} ${JSON.stringify(headers)}`;
      assert.equal(response.status, 503, label);
      assert.equal(response.headers.get('retry-after'), String(DEFAULT_RETRY_SECONDS), label);
      assert.equal(response.headers.get('cache-control'), 'no-store', `${label}: never cached, so nothing outlives maintenance`);
      assert.equal(response.headers.get('x-robots-tag'), null, `${label}: no robots directive that could stick`);
      assert.equal(response.headers.get('etag'), null, label);
      assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
      const body = await response.text();
      if (method === 'HEAD') assert.equal(body, '', label);
      else assert.match(body, /<h1>Down for maintenance<\/h1>[\s\S]*Back tonight\./, label);
    }
  }
});

test('robots.txt, the sitemap, feeds, files and the console keep working during maintenance', async () => {
  const env = environment();
  await saveSetting(env, 'maintenance', {on: true, message: '', until: '', since: new Date().toISOString()});
  const robotsResponse = await fetchAs(env, '/robots.txt');
  assert.equal(robotsResponse.status, 200);
  assert.deepEqual(Buffer.from(await robotsResponse.arrayBuffer()), robots, 'robots.txt is served byte for byte (AGENTS.md rule 6)');
  assert.equal((await fetchAs(env, '/robots.txt', {headers: {'if-none-match': etagOf(robots)}})).status, 304);
  assert.equal((await fetchAs(env, '/sitemap.xml')).status, 200);
  assert.equal((await fetchAs(env, '/assets/css/site.css')).status, 200);
  assert.equal((await fetchAs(env, '/Gensw_dec2066405ad477.html')).status, 200, 'a verification file still answers');
  const feed = await fetchAs(env, '/api/feeds/community');
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type'), /json/);
  const signIn = await fetchAs(env, '/admin/');
  assert.equal(signIn.status, 200);
  assert.doesNotMatch(await signIn.text(), /Down for maintenance/);
  assert.equal((await fetchAs(env, '/_admin/Palette.js')).status, 200);
  const {cookie} = await signedIn(env);
  assert.equal(await (await fetchAs(env, '/admin/maintenance', {headers: {cookie}})).text(), 'console page');
  // Redirects in the code come first and still answer.
  assert.equal((await fetchAs(env, '/projects/tikcord/')).status, 301);
});

test('an end time is told to crawlers, and when it passes the site comes back with its directives', async () => {
  const env = environment();
  const until = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  await saveSetting(env, 'maintenance', {on: true, message: '', until, since: new Date().toISOString()});
  const down = await fetchAs(env, '/about/');
  const retry = Number(down.headers.get('retry-after'));
  assert.ok(retry > 1700 && retry <= 1800, `Retry-After ${retry}`);
  assert.match(await down.text(), /Expected back by <time datetime=/);
  await saveSetting(env, 'maintenance', {on: true, message: '', until: new Date(Date.now() - 1000).toISOString(), since: new Date().toISOString()});
  const back = await fetchAs(env, '/about/');
  assert.equal(back.status, 200);
  assert.equal(back.headers.get('x-robots-tag'), INDEX);
  assert.equal(back.headers.get('cache-control'), 'public, no-cache, max-age=0, must-revalidate');
  assert.match(await back.text(), /rel="canonical" href="https:\/\/akasammythepuppy\.me\/about\/"/);
  const head = await fetchAs(env, '/about/', {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('x-robots-tag'), INDEX);
  const revalidated = await fetchAs(env, '/about/', {headers: {'if-none-match': etag('/about/')}});
  assert.equal(revalidated.status, 304, 'a browser’s copy from before maintenance is still good');
  assert.equal(revalidated.headers.get('x-robots-tag'), INDEX);
});

test('turning it off serves every page exactly as built again', async () => {
  const env = environment();
  await saveSetting(env, 'maintenance', {on: true, message: '', until: '', since: new Date().toISOString()});
  assert.equal((await fetchAs(env, '/')).status, 503);
  await saveSetting(env, 'maintenance', {on: false, message: '', until: '', since: ''});
  for (const [method, headers, status] of [['GET', {}, 200], ['HEAD', {}, 200], ['GET', {'if-none-match': etag('/')}, 304]]) {
    const response = await fetchAs(env, '/', {method, headers});
    assert.equal(response.status, status);
    assert.equal(response.headers.get('x-robots-tag'), INDEX);
    assert.equal(response.headers.get('retry-after'), null);
    if (status === 200) assert.equal(response.headers.get('etag'), etag('/'), 'the built ETag, with nothing added');
  }
  assert.equal((await readSettings(env)).maintenance.on, false);
});

test('a signed-in admin gets a pass with each console page and sees the real site, marked, and private', async () => {
  const env = environment();
  await saveSetting(env, 'maintenance', {on: true, message: '', until: '', since: new Date().toISOString()});
  const {cookie, session} = await signedIn(env);
  const consolePage = await fetchAs(env, '/admin/redirects', {headers: {cookie}});
  assert.equal(await consolePage.text(), 'console page');
  const issued = setCookie(consolePage, PASS_COOKIE);
  assert.ok(issued, 'the console page hands over the pass');
  assert.match(issued, /; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=\d+$/);
  const pass = issued.split(';')[0];
  assert.equal(setCookie(await fetchAs(env, '/admin/redirects', {headers: {cookie: `${cookie}; ${pass}`}}), PASS_COOKIE), null, 'not again while the browser holds it');
  assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test('/admin/maintenance')));

  const real = await fetchAs(env, '/about/', {headers: {cookie: pass}});
  assert.equal(real.status, 200);
  assert.equal(real.headers.get('cache-control'), 'private, no-cache, max-age=0, must-revalidate', 'no shared cache keeps the real page');
  assert.equal(real.headers.get('x-robots-tag'), INDEX);
  assert.notEqual(real.headers.get('etag'), etag('/about/'), 'its ETag differs from the visitors’ page');
  const html = await real.text();
  assert.match(html, /<main id="main-content"><div class="site-maintenance-notice" role="status"[^>]*>Maintenance mode is on\./);
  assert.match(html, /<h1>\/about\/<\/h1>/);
  const head = await fetchAs(env, '/about/', {method: 'HEAD', headers: {cookie: pass}});
  assert.equal(head.status, 200);
  const again = await fetchAs(env, '/about/', {headers: {cookie: pass, 'if-none-match': real.headers.get('etag')}});
  assert.equal(again.status, 304);
  assert.equal(again.headers.get('x-robots-tag'), INDEX);
  assert.equal((await fetchAs(env, '/about/', {headers: {cookie}})).status, 503, 'the session cookie alone is scoped to /admin and opens nothing');
  void session;
});

test('a forged, foreign, expired or revoked pass opens nothing', async () => {
  const env = environment();
  await saveSetting(env, 'maintenance', {on: true, message: '', until: '', since: new Date().toISOString()});
  const {session, cookie} = await signedIn(env);
  const good = await passCookie(env, session);
  assert.equal((await fetchAs(env, '/', {headers: {cookie: good}})).status, 200);
  const [payload] = good.slice(PASS_COOKIE.length + 1).split('.');
  // Signed without the pass's own context, the way a session cookie is: refused.
  const unscoped = `${PASS_COOKIE}=${payload}.${createHmac('sha256', SESSION_KEY).update(payload).digest('base64url')}`;
  const forged = `${PASS_COOKIE}=${payload}.${createHmac('sha256', 'not-the-key').update(`site-pass.${payload}`).digest('base64url')}`;
  const sessionAsPass = `${PASS_COOKIE}=${cookie.slice('admin_session='.length)}`;
  for (const [label, value] of [['unscoped', unscoped], ['forged', forged], ['a session cookie', sessionAsPass], ['garbage', `${PASS_COOKIE}=%%%.***`]]) {
    assert.equal((await fetchAs(env, '/', {headers: {cookie: value}})).status, 503, label);
  }
  const expired = await signedIn(env, {sid: 'sid-expired-0123456789ab', exp: Math.floor(Date.now() / 1000) - 5});
  assert.equal((await fetchAs(env, '/', {headers: {cookie: await passCookie(env, expired.session)}})).status, 503, 'expired');
  env.SITE_DB.raw.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE sid = ?').run(new Date().toISOString(), session.sid);
  assert.equal((await fetchAs(env, '/', {headers: {cookie: good}})).status, 503, 'revoking the session from the console ends its pass');
});

test('signing out clears the pass, and the pass is added to a console response only for a session', async () => {
  const env = environment();
  const {cookie, session} = await signedIn(env);
  const out = await fetchAs(env, '/admin/logout', {method: 'POST', headers: {cookie}});
  assert.equal(out.status, 303);
  assert.equal(setCookie(out, PASS_COOKIE), CLEAR_SITE_PASS);
  const response = new Response('x');
  assert.equal(await withSitePass(new Request(SITE), env, null, response), response);
  assert.equal(await withSitePass(new Request(SITE), {}, session, response), response, 'no key, no pass');
});

// ---------------------------------------------------------------------------- feature flags

const flagForm = (fields) => { const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.set(key, value); return data; };
const TRIAL = [
  {key: 'new-thing', label: 'New thing', description: 'A test flag.', default: false, exposed: true},
  {key: 'quiet-thing', label: 'Quiet thing', description: 'Read by the Worker only.', default: true, exposed: false}
];

test('a flag is its saved value, or its default, and an unknown flag is off', () => {
  assert.ok(FLAGS.every((flag) => /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(flag.key) && flag.label && flag.description), 'each shipped flag is named and described');
  assert.equal(flagOn(DEFAULTS, 'example'), false);
  assert.equal(flagOn({flags: {example: true}}, 'example'), true);
  assert.equal(flagOn({flags: {'made-up': true}}, 'made-up'), false, 'a flag that isn’t defined is never on');
  assert.equal(flagOn({flags: {}}, 'quiet-thing', TRIAL), true, 'a default of on holds until saved off');
  assert.equal(flagOn({flags: {'quiet-thing': 'yes'}}, 'quiet-thing', TRIAL), true, 'only a true or false counts as saved');
});

test('switching one flag keeps the others and drops saved values for flags that are gone', () => {
  const result = readFlag(flagForm({flag: 'new-thing', on: '1'}), {'quiet-thing': false, 'removed-flag': true}, TRIAL);
  assert.deepEqual(result.value, {'new-thing': true, 'quiet-thing': false});
  assert.equal(result.flag.key, 'new-thing');
  assert.match(readFlag(flagForm({flag: 'removed-flag', on: '1'}), {}, TRIAL).error, /wasn’t recognised/);
});

test('the shipped flags change no page, and an exposed flag that is on is written to <html> with its own ETag tag', async () => {
  assert.equal(await settingsPagePlan(DEFAULTS, '/about/'), null);
  assert.equal(await settingsPagePlan({...DEFAULTS, flags: {example: true}}, '/about/'), null, 'the example is not exposed, so switching it changes nothing public');
  assert.deepEqual(exposedFlags({flags: {'new-thing': true}}, TRIAL), ['new-thing'], 'only exposed flags that are on');
  const plan = await settingsPagePlan({...DEFAULTS, flags: {'new-thing': true}}, '/about/', {flags: TRIAL});
  assert.deepEqual(plan.rewrites, [['html', {attrs: {'data-flags': 'new-thing'}}]]);
  assert.match(plan.tag, /^s[0-9a-f]{12}$/);
  assert.equal(await settingsPagePlan({...DEFAULTS, flags: {'new-thing': false}}, '/about/', {flags: TRIAL}), null);
});

test('a saved flag is read back through the settings table', async () => {
  const env = environment();
  await saveSetting(env, 'flags', {example: true});
  assert.equal(flagOn(await readSettings(env), 'example'), true);
  assert.deepEqual((await readSettings(env)).maintenance, DEFAULTS.maintenance, 'maintenance defaults to off');
});

test('upgrading a populated creator database twice preserves labels and the existing site data', async () => {
  const db = new DatabaseSync(':memory:');
  const reference = new DatabaseSync(':memory:');
  try {
    db.exec(await fs.readFile(path.join(root, 'migrations/0001_creator_site_baseline.sql'), 'utf8'));
    db.exec("UPDATE counters SET value=12 WHERE name='boops'");
    const upgrade = await fs.readFile(path.join(root, 'migrations/0002_connection_instances.sql'), 'utf8');
    db.exec(upgrade);
    db.prepare('INSERT INTO connection_instances VALUES (?,?,?,?)').run('fixture', 'twitch', 'Channel', '2026-12-02T00:00:00Z');
    db.exec(upgrade);
    assert.equal(db.prepare("SELECT value FROM counters WHERE name='boops'").get().value, 12);
    assert.equal(db.prepare("SELECT label FROM connection_instances WHERE id='fixture'").get().label, 'Channel');
    assert.throws(() => db.prepare('INSERT INTO connection_instances VALUES (?,?,?,?)').run('another','twitch','channel','2026-12-03'), /UNIQUE/);
    reference.exec(schema);
    const definition = "SELECT sql FROM sqlite_schema WHERE name='connection_instances'";
    assert.equal(db.prepare(definition).get().sql.replace(/\r\n/g,'\n'), reference.prepare(definition).get().sql.replace(/\r\n/g,'\n'));
  } finally {
    db.close();
    reference.close();
  }
});
