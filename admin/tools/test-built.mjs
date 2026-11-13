// The built console Worker (dist/server), run in Miniflare with real D1 and KV and the site's schema,
// requested the way the creator site's Worker forwards to it: with the verified identity in
// x-admin-identity. Checks the middleware chain end to end: refusals, CSRF, permissions, audit,
// headers and the script policy, and each page and endpoint. The site Worker behind the SITE binding
// is a stand-in (site, below) that answers the backend's paths from fixed data and records each call,
// so the tests can check what the console asked for. Run `npm run build` first.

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

// The site Worker's backend (astro/worker/src/admin-connections.js, backendRequest), as the console
// sees it through the SITE binding.
const GB = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const fixtures = () => ({
  entries: [
    { id: GB[0], date: '2026-11-11T15:00:00Z', name: 'Fennec', message: 'Hi Sammy, love the streams!', status: 'pending' },
    { id: GB[1], date: '2026-11-10T15:00:00Z', name: 'Pup <b>bold</b>', message: `<script>alert(1)</script><img src=x onerror=alert(2)>"'`, status: 'pending' },
    { id: GB[2], date: '2026-11-01T15:00:00Z', name: 'Wolf', message: 'Already up', status: 'approved' }
  ],
  report: {
    generatedAt: '2026-11-12T09:00:00Z', build: 'abc1234', limits: { title: 60, descriptionMin: 70, descriptionMax: 160 }, sitemap: [],
    pages: [
      { path: '/', listed: true, title: 'Sammy The Femboy Puppy', description: 'd'.repeat(120), robots: 'index, follow', issues: [] },
      { path: '/about/', listed: true, title: 'About', description: 'Too short', robots: 'index, follow', issues: ['Description is 9 characters'] },
      { path: '/es/', listed: false, title: 'Inicio', description: 'e'.repeat(100), robots: 'index, follow', issues: [] }
    ],
    content: { blog: [{ title: 'A post', draft: false }], changelog: [{ title: 'An entry', draft: false }, { title: 'Unfinished', draft: true }] }
  }
});
const REPORT = ['9999998233000:aaaaaaaa-1111-4111-8111-111111111111', '9999998234000:bbbbbbbb-2222-4222-8222-222222222222', '9999998235000:cccccccc-3333-4333-8333-333333333333'];
const reportFixtures = () => [
  { handle: REPORT[0], receivedAt: '2026-11-12T15:00:00Z', topic: 'harassment', place: 'twitch', when: 'last night', link: 'https://example.com/<clip>', details: 'They kept <script>alert(1)</script> posting in chat.', email: 'visitor@example.com' },
  { handle: REPORT[1], receivedAt: '2026-11-11T15:00:00Z', topic: 'other', place: 'website', when: '', link: '', details: 'Plain one.', email: '' },
  { handle: REPORT[2], unreadable: true }
];
const platformFixtures = () => [
  { id: 'tiktok', label: 'TikTok', scopes: ['user.info.basic', 'video.list'], why: 'Needs <stats>.', proven: true, confirm: null, authorizeOrigin: 'https://www.tiktok.com', state: 'expired', detail: 'The refresh credential has lapsed. Reconnect.', failure: { at: '2026-11-12T10:00:00Z', step: 'verify', message: 'TikTok said <no>.' } },
  { id: 'twitch', label: 'Twitch', scopes: ['moderator:read:followers'], why: 'Short-lived.', proven: true, confirm: null, authorizeOrigin: 'https://id.twitch.tv', state: 'connected', detail: 'Account akasammythepuppy.', failure: null },
  { id: 'kick', label: 'Kick', scopes: ['user:read'], why: 'Viewers only.', proven: false, confirm: 'Check the authorize URL.', authorizeOrigin: 'javascript:alert(1)', state: 'missing', detail: 'Never connected here.', failure: null }
];
let reports = reportFixtures();
let platforms = platformFixtures();
let data = fixtures();
let siteDown = false;
const calls = [];
const answer = (body, status = 200) => new WorkerResponse(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function site(request) {
  const url = new URL(request.url);
  const body = request.method === 'POST' ? await request.json() : null;
  calls.push({ method: request.method, host: url.hostname, path: url.pathname, cookie: request.headers.get('cookie'), body });
  if (siteDown) return new WorkerResponse('down', { status: 500 });
  if (!/admin_session=/.test(request.headers.get('cookie') ?? '')) return answer({ error: 'signed_out' }, 401);
  const pending = data.entries.filter((entry) => entry.status === 'pending').length;
  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /counts') return answer({ guestbook: pending, reports: 3 });
  if (route === 'GET /overview') {
    return answer({
      guestbook: { ok: true, value: { pending, approved: data.entries.length - pending } }, reports: { ok: true, value: 3 }, boops: { ok: false },
      live: { ok: true, value: { twitch: { live: true, polledAt: '2026-11-12T16:00:00Z' } } },
      connections: { github: { label: 'GitHub', state: 'connected' }, twitch: { label: 'Twitch', state: 'expired' }, odd: { label: '<img src=x onerror=alert(1)>', state: 'connected' } },
      version: { id: '0123456789abcdef', timestamp: '2026-11-12T08:00:00Z' }
    });
  }
  if (route === 'GET /report') return answer({ report: data.report });
  if (route === 'GET /guestbook') return answer({ entries: data.entries });
  if (route === 'POST /guestbook/approve' || route === 'POST /guestbook/delete') {
    const index = data.entries.findIndex((entry) => entry.id === body.id);
    if (index === -1) return answer({ ok: false });
    if (url.pathname.endsWith('approve')) data.entries[index].status = 'approved';
    else data.entries.splice(index, 1);
    return answer({ ok: true });
  }
  if (route === 'POST /indexnow') return answer({ ok: true, text: `Sent 2 pages changed in the last ${body.days} days to IndexNow, which answered HTTP 200.` });
  if (route === 'GET /backup/counts') return answer({ guestbook: data.entries.length, reports: 3 });
  if (route === 'GET /reports') return answer({ reports, topics: { harassment: 'Harassment or hate', other: 'Something else' }, places: { twitch: 'Twitch', website: 'This website' } });
  if (route === 'POST /reports/delete') {
    const index = reports.findIndex((report) => report.handle === body.handle);
    if (index !== -1) reports.splice(index, 1);
    return answer({ ok: index !== -1 });
  }
  if (route === 'POST /reports/test') return answer({ ok: true, emailed: false });
  if (route === 'GET /connections') return answer({ platforms });
  if (route === 'POST /connections/forget') {
    const platform = platforms.find((item) => item.id === body.platform);
    if (!platform) return answer({ error: 'unknown_platform' }, 404);
    platform.state = 'missing';
    return answer({ ok: true, label: platform.label });
  }
  if (route === 'GET /backup/reports.csv') {
    return new WorkerResponse('handle,receivedAt\r\nr1,2026-11-12\r\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="reports.csv"', 'x-internal': 'leak' } });
  }
  return answer({ error: 'not_found' }, 404);
}

let mf;
let db;
let grants;
const now = () => Math.floor(Date.now() / 1000);
const ME = () => ({ login: 'foulfoxhacks', via: 'github', sid: 'sid-current-0123456789ab', csrf: 'csrf-token-0123456789ab', authAt: now() - 60, exp: now() + 3600 });
// The browser's own session cookie travels with every forwarded request, as it does in production.
const as = (identity, init = {}) => ({ ...init, headers: { cookie: 'admin_session=browser-cookie', ...(init.headers ?? {}), ...(identity ? { 'x-admin-identity': encodeIdentity(identity) } : {}) } });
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
    serviceBindings: { ASSETS: assets, SITE: site },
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

test('the dashboard reads the site Worker\'s overview and report, with the cookie, and shows what needs Sammy', async () => {
  data = fixtures();
  calls.length = 0;
  const response = await get('/admin');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1 id="dash-title">(Good (morning|afternoon|evening)|Still up), Sammy<\/h1>/);
  assert.match(html, /2 guestbook messages are waiting for you, 3 reports are stored and Twitch needs a look under Connections\./);
  assert.match(html, /<span class="tile-label">Boops<\/span><strong class="stat">–<\/strong>/, 'a part that failed shows a dash');
  assert.match(html, /<strong class="stat tone-ok">Live<\/strong>/);
  assert.match(html, /<span>Drafts<\/span><span>1 draft<\/span>/);
  assert.match(html, /<code>01234567<\/code>/);
  assert.match(html, /Guestbook<span class="count">2<span class="sr-only"> waiting<\/span><\/span>/, 'the sidebar counts what is waiting');
  assert.doesNotMatch(html, /<img src=x/, 'what the site Worker sends is escaped');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const backend = calls.filter((call) => call.host === 'admin-backend.internal');
  assert.deepEqual(backend.map((call) => call.path).sort(), ['/counts', '/overview', '/report']);
  assert.ok(backend.every((call) => call.cookie === 'admin_session=browser-cookie'), 'the browser\'s session goes with every backend call');
});

test('when the site Worker can\'t answer, the dashboard still loads and says so', async () => {
  siteDown = true;
  try {
    const response = await get('/admin/');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /Some of the site couldn’t be read just now/);
    assert.doesNotMatch(html, /class="count"/);
    assert.match(await (await get('/admin/guestbook')).text(), /The guestbook couldn’t be read/);
  } finally {
    siteDown = false;
  }
});

test('Guestbook lists waiting messages first, escapes them, and approves and deletes with an audit entry', async () => {
  data = fixtures();
  const html = await (await get('/admin/guestbook')).text();
  assert.ok(html.indexOf('Waiting for approval') < html.indexOf('>Public <'), 'waiting first');
  assert.match(html, /Pup &lt;b&gt;bold&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>bold<\/b>|<script>alert|<img src=x/, 'a message can\'t run as HTML');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  const approved = await post('/admin/guestbook', { do: 'approve', id: GB[0], _csrf: ME().csrf });
  assert.equal(approved.status, 200);
  assert.match(await approved.text(), /Approved\. It’s on the public guestbook now\./);
  assert.equal(data.entries[0].status, 'approved');
  const deleted = await post('/admin/guestbook', { do: 'delete', id: GB[1], _csrf: ME().csrf });
  assert.match(await deleted.text(), /Deleted\./);
  assert.equal(data.entries.length, 2);
  const again = await post('/admin/guestbook', { do: 'delete', id: GB[1], _csrf: ME().csrf });
  assert.match(await again.text(), /already been dealt with/);
  const odd = await post('/admin/guestbook', { do: 'delete', id: '../../settings', _csrf: ME().csrf });
  assert.match(await odd.text(), /wasn’t recognised/);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'guestbook.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit, [{ action: 'guestbook.approve', target: 'message 11111111' }, { action: 'guestbook.delete', target: 'message 22222222' }], 'only the writes that happened');
});

test('Settings saves through the site\'s own checks, keeps what was typed on an error, and audits only saves', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /The guestbook is <strong>open<\/strong>/);
  const bad = await post('/admin/settings', { section: 'announcement', on: '1', message: 'Live now', link: 'javascript:alert(1)', linkText: 'Watch', _csrf: ME().csrf });
  assert.equal(bad.status, 400);
  const badHtml = await bad.text();
  assert.match(badHtml, /The link must be a path on this site/);
  assert.match(badHtml, /name="message" maxlength="200" value="Live now"/, 'what was typed stays in the form');
  assert.equal(await db.prepare(`SELECT value FROM settings WHERE key = 'announcement'`).first(), null);
  const good = await post('/admin/settings', { section: 'announcement', on: '1', message: 'Live now', link: '/live/', linkText: 'Watch', _csrf: ME().csrf });
  assert.equal(good.status, 200);
  const goodHtml = await good.text();
  assert.match(goodHtml, /Saved\. The announcement is showing\./);
  assert.match(goodHtml, /<p class="preview" aria-label="How it looks">Live now <u>Watch<\/u><\/p>/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'announcement'`).first()).value), { on: true, message: 'Live now', link: '/live/', linkText: 'Watch' });
  const closed = await post('/admin/settings', { section: 'guestbook', open: '0', _csrf: ME().csrf });
  assert.match(await closed.text(), /The guestbook is <strong>closed<\/strong>/);
  const ads = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', _csrf: ME().csrf });
  assert.match(await ads.text(), /Add at least one ad unit/);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action IN ('settings.announcement', 'settings.verification', 'settings.ads', 'settings.guestbook') ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['settings.announcement', 'settings.guestbook']);
});

test('SEO shows the build\'s report with filters and sends IndexNow through the site Worker', async () => {
  const html = await (await get('/admin/seo')).text();
  assert.match(html, /measured from build <code>abc1234<\/code>/);
  assert.match(html, /Need a look \(1\)/);
  assert.match(html, /<a href="https:\/\/akasammythepuppy\.me\/about\/">\/about\/<\/a>/);
  const issues = await (await get('/admin/seo?show=issues')).text();
  assert.match(issues, /class="filter" href="\/admin\/seo\?show=issues" aria-current="page"/);
  assert.doesNotMatch(issues, />\/es\/</);
  calls.length = 0;
  const sent = await post('/admin/seo', { days: '30', _csrf: ME().csrf });
  assert.match(await sent.text(), /Sent 2 pages changed in the last 30 days/);
  assert.deepEqual(calls.find((call) => call.path === '/indexnow').body, { days: 30 });
  await post('/admin/seo', { days: '9999', _csrf: ME().csrf });
  assert.deepEqual(calls.filter((call) => call.path === '/indexnow').at(-1).body, { days: 7 }, 'an odd span falls back to a week');
  const audit = await db.prepare(`SELECT target FROM audit_log WHERE action = 'seo.indexnow' ORDER BY id LIMIT 1`).first();
  assert.equal(audit.target, 'pages changed in 30 days');
});

test('Backup counts what is stored, and each download passes through as an attachment and is audited', async () => {
  const html = await (await get('/admin/backup')).text();
  assert.match(html, /2 messages, including the ones waiting/);
  assert.match(html, /3 reports\. Reports can contain/);
  const file = await get('/admin/backup/reports.csv');
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-disposition'), 'attachment; filename="reports.csv"');
  assert.equal(file.headers.get('cache-control'), 'private, no-store');
  assert.equal(file.headers.get('x-internal'), null, 'only the file\'s own headers come through');
  assert.match(await file.text(), /^handle,receivedAt/);
  assert.equal((await db.prepare(`SELECT target FROM audit_log WHERE action = 'backup.export'`).first()).target, 'reports.csv');
  assert.equal((await get('/admin/backup/secrets.txt')).status, 404);
  const missing = await get('/admin/backup/guestbook.csv');
  assert.equal(missing.status, 502, 'a file the site Worker couldn\'t make is an error, not an empty download');
});

test('verification codes save from a pasted meta tag, and a bad one keeps what was typed', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /<h2 id="verification-title">Search engine verification<\/h2>/);
  const saved = await post('/admin/settings', { section: 'verification', google: '<meta name="google-site-verification" content="abc123">', bing: '', _csrf: ME().csrf });
  assert.match(await saved.text(), /Saved 1 verification code\./);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'verification'`).first()).value), { google: 'abc123' });
  const refused = await post('/admin/settings', { section: 'verification', google: 'abc123', yandex: 'bad"code', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /Yandex Webmaster: a verification code is letters/);
  assert.match(again, /name="yandex" maxlength="400" value="bad&quot;code"/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'verification'`).first()).value), { google: 'abc123' }, 'nothing was saved');
});

test('ads save from a pasted ad code, and a bad unit keeps what was typed', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /Ads are <strong>off<\/strong>/);
  assert.match(page, /name="client" maxlength="40" value="ca-pub-4474538763713855"/, 'the publisher ID from ads.txt is filled in');
  const code = '<ins class="adsbygoogle" data-ad-client="ca-pub-4474538763713855" data-ad-slot="1234567890"></ins>';
  const saved = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', article: code, list: '', _csrf: ME().csrf });
  assert.match(await saved.text(), /Ads show to visitors who allow marketing/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'ads'`).first()).value), { on: true, client: 'ca-pub-4474538763713855', article: '1234567890', list: '' });
  const refused = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', article: '12"x', list: '', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /After a blog post or changelog entry: an ad unit is its number/);
  assert.match(again, /name="article" maxlength="2000" value="12&quot;x"/);
  assert.equal(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'ads'`).first()).value).article, '1234567890', 'nothing was saved');
});

test('Reports shows each report with the form\'s labels, escaped, and deletes one with an audit entry that holds no text', async () => {
  reports = reportFixtures();
  const html = await (await get('/admin/reports')).text();
  assert.match(html, /<h2>Harassment or hate <span class="tag">Twitch<\/span><\/h2>/);
  assert.match(html, /Unreadable report/);
  assert.match(html, /They kept &lt;script&gt;alert\(1\)&lt;\/script&gt; posting/);
  assert.doesNotMatch(html, /<script>alert|<clip>/, 'a visitor\'s text can\'t run as HTML');
  assert.match(html, /Reply to: visitor@example\.com/);
  assert.match(html, /Reply to: none given/);
  calls.length = 0;
  const deleted = await post('/admin/reports', { do: 'delete', handle: REPORT[0], _csrf: ME().csrf });
  assert.match(await deleted.text(), /Deleted\./);
  assert.deepEqual(calls.find((call) => call.path === '/reports/delete').body, { handle: REPORT[0] });
  const odd = await post('/admin/reports', { do: 'delete', handle: '../keys', _csrf: ME().csrf });
  assert.match(await odd.text(), /wasn’t recognised/);
  assert.equal(calls.filter((call) => call.path === '/reports/delete').length, 1, 'a handle that isn\'t one is never sent');
  const audit = (await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action LIKE 'reports.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => [row.action, row.target]), [['reports.delete', 'report aaaaaaaa']]);
  assert.ok(audit.every((row) => !String(row.detail ?? '').includes('visitor@example.com')));
  const sent = await post('/admin/reports', { do: 'test', _csrf: ME().csrf });
  assert.match(await sent.text(), /Test report saved, but the email failed\./);
});

test('Reports says so when there are none, and when they can\'t be read', async () => {
  reports = [];
  assert.match(await (await get('/admin/reports')).text(), /No reports/);
  siteDown = true;
  try {
    assert.match(await (await get('/admin/reports')).text(), /The reports couldn’t be read/);
  } finally {
    siteDown = false;
    reports = reportFixtures();
  }
});

test('Connections shows each grant\'s state and last failure, escaped, and Connect posts to the site Worker', async () => {
  platforms = platformFixtures();
  const response = await get('/admin/connections');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /TikTok <span class="tag bad">expired<\/span>/);
  assert.match(html, /Twitch <span class="tag ok">connected<\/span>/);
  assert.match(html, /Last attempt failed [^<]+, at the checking step: TikTok said &lt;no&gt;\./);
  assert.match(html, /Endpoints not yet confirmed: Check the authorize URL\./);
  assert.match(html, /<form method="post" action="\/admin\/connect\/tiktok">\s*<button type="submit">Reconnect TikTok<\/button>/);
  assert.match(html, /<button type="submit">Connect Kick<\/button>/);
  assert.equal((html.match(/value="forget"/g) ?? []).length, 2, 'nothing to forget for a platform never connected');
  const policy = response.headers.get('content-security-policy').split(', ').find((part) => part.includes('form-action'));
  assert.match(policy, /form-action 'self' https:\/\/id\.twitch\.tv https:\/\/www\.tiktok\.com(;|$)/, 'the Connect redirects may leave for those platforms');
  assert.doesNotMatch(policy, /javascript/, 'anything but an https origin is left out');
  const other = (await get('/admin/activity')).headers.get('content-security-policy');
  assert.match(other, /form-action 'self'(;|$)/, 'other pages keep form-action to the console itself');
});

test('Connections reports the connect flow\'s result and forgets a grant with an audit entry', async () => {
  platforms = platformFixtures();
  assert.match(await (await get('/admin/connections?connected=twitch')).text(), /Twitch connected\./);
  assert.doesNotMatch(await (await get('/admin/connections?connected=nope')).text(), /connected\.<\/p>/);
  const returned = await (await get(`/admin/connections?error=${encodeURIComponent('<img src=x> state expired')}`)).text();
  assert.match(returned, /&lt;img src=x&gt; state expired/);
  assert.doesNotMatch(returned, /<img src=x>/);
  const forgot = await post('/admin/connections', { do: 'forget', platform: 'twitch', _csrf: ME().csrf });
  assert.match(await forgot.text(), /Twitch grant forgotten\. The pipeline falls back to its Actions secret until you reconnect\./);
  assert.equal(platforms.find((item) => item.id === 'twitch').state, 'missing');
  const unknown = await post('/admin/connections', { do: 'forget', platform: 'myspace', _csrf: ME().csrf });
  assert.match(await unknown.text(), /That platform wasn’t recognised\./);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'connections.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit, [{ action: 'connections.forget', target: 'twitch' }]);
});
