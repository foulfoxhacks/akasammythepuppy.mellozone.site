// The built console Worker (dist/server), run in Miniflare with real D1 and KV and the site's schema,
// requested the way the creator site's Worker forwards to it: with the verified identity in
// x-admin-identity. Checks the middleware chain end to end: refusals, CSRF, permissions, audit,
// headers and the script policy, and each Phase 1 page and endpoint. Run `npm run build` first.

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { encodeIdentity } from '../src/lib/identity.js';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = createRequire(require.resolve('wrangler'))('miniflare');
const SITE = 'https://akasammythepuppy.me';
const config = JSON.parse(await fs.readFile(path.join(root, 'dist/server/wrangler.json'), 'utf8'));
const schema = await fs.readFile(path.join(root, '../astro/tools/site-db.sql'), 'utf8');
const entry = path.join(root, 'dist/server/entry.mjs');
const serverModules = (await fs.readdir(path.join(root, 'dist/server'), { recursive: true }))
  .filter((file) => file.endsWith('.mjs'))
  .map((file) => path.join(root, 'dist/server', file));

const { Response: WorkerResponse } = createRequire(require.resolve('wrangler'))('miniflare');
async function assets(request) {
  const { pathname } = new URL(request.url);
  const file = path.join(root, 'dist/client', ...pathname.split('/').filter(Boolean));
  if (!file.startsWith(path.join(root, 'dist/client'))) return new WorkerResponse('not found', { status: 404 });
  try {
    const body = await fs.readFile(file);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
    return new WorkerResponse(body, { headers: { 'content-type': type } });
  } catch {
    return new WorkerResponse('not found', { status: 404 });
  }
}

let mf;
let db;
let grants;
const now = () => Math.floor(Date.now() / 1000);
const ME = () => ({ login: 'foulfoxhacks', via: 'github', sid: 'sid-current-0123456789ab', csrf: 'csrf-token-0123456789ab', authAt: now() - 60, exp: now() + 3600 });
const as = (identity, init = {}) => ({ ...init, headers: { ...(init.headers ?? {}), ...(identity ? { 'x-admin-identity': encodeIdentity(identity) } : {}) } });
const get = (pathname, identity = ME(), init = {}) => mf.dispatchFetch(`${SITE}${pathname}`, { redirect: 'manual', ...as(identity, init) });
const post = (pathname, fields, identity = ME(), headers = {}) => mf.dispatchFetch(`${SITE}${pathname}`, {
  method: 'POST',
  redirect: 'manual',
  ...as(identity, { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE, ...headers } }),
  body: new URLSearchParams(fields).toString()
});

before(async () => {
  const options = convertV4MiniflareOptions({
    // Every module the build wrote, entry first: workerd loads none it isn't given.
    modules: [entry, ...serverModules.filter((file) => file !== entry)].map((file) => ({ type: 'ESModule', path: file })),
    modulesRoot: path.join(root, 'dist/server'),
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    d1Databases: ['SITE_DB'],
    kvNamespaces: ['ADMIN_GRANTS'],
    // The console's static files, as the ASSETS binding would serve them in production.
    serviceBindings: { ASSETS: assets },
    bindings: { SITE_ORIGIN: SITE, ADMIN_ENVIRONMENT: 'test' }
  });
  mf = new Miniflare({ ...options, logRequests: false });
  db = await mf.getD1Database('SITE_DB');
  grants = await mf.getKVNamespace('ADMIN_GRANTS');
  for (const statement of schema.replace(/--[^\n]*/g, '').split(';').map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
  const add = (sid, minutesAgo, extra = '') => db.prepare(`INSERT INTO admin_sessions (sid, login, via, created_at, last_seen_at, expires_at, user_agent)
    VALUES (?, 'foulfoxhacks', 'github', ?, ?, ?, ?)`).bind(sid, new Date(Date.now() - minutesAgo * 60000).toISOString(), new Date().toISOString(), new Date(Date.now() + 3600000).toISOString(), `Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 ${extra}`).run();
  await add('sid-current-0123456789ab', 5);
  await add('sid-laptop-0123456789abc', 60);
  await add('sid-phone-0123456789abcd', 120);
});
after(() => mf?.dispose());

test('without the forwarded identity, nothing is served', async () => {
  const page = await get('/admin/activity', null);
  assert.equal(page.status, 401);
  const api = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' }, body: '{}' });
  assert.equal(api.status, 401);
  assert.deepEqual((await api.json()).error, 'signed_out');
  const forged = await get('/admin/activity', null, { headers: { 'x-admin-identity': 'eyJsb2dpbiI6Im1lIn0' } });
  assert.equal(forged.status, 401, 'an identity missing its session fields is refused');
});

test('unlisted paths and methods are refused, and every response carries the console headers', async () => {
  const missing = await get('/admin/keys-but-not-really');
  assert.equal(missing.status, 404);
  const wrongMethod = await post('/admin/activity', { _csrf: ME().csrf });
  assert.equal(wrongMethod.status, 405);
  for (const response of [missing, wrongMethod, await get('/admin/activity')]) {
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'.*base-uri 'none'.*object-src 'none'/);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.ok(response.headers.get('x-request-id'));
  }
});

test('the shell renders the spec\'s groups, the theme on the server, and a hashed script policy', async () => {
  await db.prepare(`INSERT INTO user_preferences (login, value, updated_at) VALUES ('foulfoxhacks', '{"theme":"light"}', '2026-11-12')`).run();
  const response = await get('/admin/activity');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<html lang="en" data-theme="light">/);
  for (const group of ['Overview', 'Content', 'Engagement', 'Site', 'People', 'System']) assert.ok(html.includes(`>${group}</p>`), group);
  assert.match(html, /<a href="\/admin\/activity" aria-current="page">Activity<\/a>/);
  const policies = response.headers.get('content-security-policy');
  const policy = policies.split(', ').find((part) => part.includes('script-src'));
  assert.ok(policy, 'Astro sends the script and style policy');
  assert.match(policies, /frame-ancestors 'none'/, 'and the console policy is added beside it');
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self' 'sha256-/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.match(html, /<span class="env" data-env="test">test<\/span>/);
  assert.match(html, /\/_admin\/[^"]+\.css/, 'the console\'s styles come from /_admin/, apart from the site\'s /_astro/');
  await db.prepare(`DELETE FROM user_preferences`).run();
});

test('Activity shows the log, newest first, with a filter and an empty state', async () => {
  const empty = await (await get('/admin/activity')).text();
  assert.match(empty, /Nothing recorded yet/);
  await db.prepare(`INSERT INTO audit_log (at, actor, via, action, target, ip_prefix, user_agent) VALUES
    ('2026-11-12T10:00:00Z', 'foulfoxhacks', 'github', 'settings.update', '/admin/settings/ads', '203.0.113.0/24', 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0'),
    ('2026-11-12T11:00:00Z', 'foulfoxhacks', 'discord', 'sign-in', 'discord', '203.0.113.0/24', 'Mozilla/5.0 (Macintosh; Mac OS X 14) Safari/605')`).run();
  const html = await (await get('/admin/activity')).text();
  const table = html.slice(html.indexOf('<tbody>'));
  assert.ok(table.indexOf('sign-in') < table.indexOf('settings.update'), 'newest first');
  assert.match(html, /via Discord/);
  assert.match(html, /Safari on macOS/);
  const filtered = await (await get('/admin/activity?action=settings')).text();
  assert.doesNotMatch(filtered, /<code>sign-in<\/code>/);
  const none = await (await get('/admin/activity?action=nothing-here')).text();
  assert.match(none, /No “nothing-here” entries/);
});

test('a write without the session\'s CSRF token is refused and changes nothing', async () => {
  const response = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc' });
  assert.equal(response.status, 403);
  const wrong = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: 'stolen' });
  assert.equal(wrong.status, 403);
  const row = await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-laptop-0123456789abc'`).first();
  assert.equal(row.revoked_at, null);
  const crossSite = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: ME().csrf }, ME(), { origin: 'https://evil.example' });
  assert.equal(crossSite.status, 403, 'Astro\'s origin check refuses a cross-site form post');
});

test('Sessions signs one device out, then all the others, and each is audited', async () => {
  const listed = await (await get('/admin/sessions')).text();
  assert.match(listed, /This device/);
  assert.match(listed, /Sign out 2 other sessions/);
  const one = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: ME().csrf });
  assert.equal(one.status, 200);
  assert.match(await one.text(), /That session is signed out/);
  assert.ok((await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-laptop-0123456789abc'`).first()).revoked_at);
  const rest = await post('/admin/sessions', { scope: 'others', _csrf: ME().csrf });
  assert.match(await rest.text(), /Signed out 1 other session/);
  assert.equal((await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-current-0123456789ab'`).first()).revoked_at, null, 'this device stays signed in');
  const audit = (await db.prepare(`SELECT action, actor, request_id FROM audit_log WHERE action LIKE 'session.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['session.revoke', 'session.revoke-others']);
  assert.ok(audit.every((row) => row.actor === 'foulfoxhacks' && row.request_id));
});

test('the theme is saved through the JSON endpoint with the CSRF header', async () => {
  const refused = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', ...as(ME(), { headers: { 'content-type': 'application/json' } }), body: '{"theme":"dark"}' });
  assert.equal(refused.status, 403);
  const saved = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', ...as(ME(), { headers: { 'content-type': 'application/json', 'x-csrf-token': ME().csrf } }), body: '{"theme":"dark"}' });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).preferences, { theme: 'dark' });
  assert.match(await (await get('/admin/system')).text(), /data-theme="dark"/);
});

test('System inspects the environment and needs a fresh sign-in to create a scheduler token', async () => {
  const html = await (await get('/admin/system')).text();
  assert.match(html, /<code>SITE_DB<\/code>[\s\S]*?Present/);
  assert.match(html, /Not set up/, 'no tick yet');
  const stale = { ...ME(), authAt: now() - 3600 };
  const refused = await post('/admin/system', { do: 'scheduler-token', _csrf: stale.csrf }, stale);
  assert.match(await refused.text(), /needs a fresh sign-in/);
  assert.equal(await grants.get('cron:token-sha256'), null);
  const created = await post('/admin/system', { do: 'scheduler-token', _csrf: ME().csrf });
  const token = (await created.text()).match(/<code class="secret"[^>]*>(mzt_[A-Za-z0-9_-]+)<\/code>/)?.[1];
  assert.ok(token, 'the token is shown once');
  assert.doesNotMatch(await (await get('/admin/system')).text(), new RegExp(token), 'and never again');
  const audit = await db.prepare(`SELECT detail FROM audit_log WHERE action = 'cron.token-create'`).first();
  assert.ok(audit && !audit.detail.includes(token), 'the log records the token was made, not the token');

  const noToken = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST' });
  assert.equal(noToken.status, 401);
  const tick = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  assert.equal(tick.status, 200);
  const result = await tick.json();
  assert.ok(result.polledAt);
  assert.equal(result.ran.length, 2);
  assert.match(await (await get('/admin/system')).text(), /Running/);
});
