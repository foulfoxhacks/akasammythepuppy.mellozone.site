// The console's libraries, without a build: identity, permissions, the audit log, sessions, the
// scheduler, preferences and environment inspection. D1 is played by Node's built-in SQLite with the
// site's real schema (../astro/tools/site-db.sql), so the SQL itself is tested, not a mock of it.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { encodeIdentity, freshlySignedIn, readIdentity } from '../src/lib/identity.js';
import { ROUTES, allows, can, requirementFor } from '../src/lib/permissions.js';
import { ipPrefix, listAudit, purgeOldAudit, writeAudit } from '../src/lib/audit.js';
import { describeDevice, listSessions, purgeOldSessions, revokeOthers, revokeSession } from '../src/lib/sessions.js';
import { JOBS, createSchedulerToken, jobStates, jobHealth, lastTick, tick, validSchedulerToken } from '../src/lib/jobs.js';
import { readPreferences, savePreferences } from '../src/lib/preferences.js';
import { inspectEnvironment } from '../src/lib/environment.js';
import { GROUPS, paletteEntries, visibleGroups } from '../src/lib/navigation.js';
import { day, greeting, shortWhen, todo } from '../src/lib/format.js';
import { diffLines, diffRows, diffStats, splitLines } from '../src/lib/diff.js';
import { entryStatus, filterLibrary, filterQuery, filtering, readFilters } from '../src/lib/library.js';
import { CONSOLE_PATHS } from '../../astro/worker/src/admin-console.js';
import { KEY_GROUPS } from '../../astro/worker/src/admin-keys.js';
import { KEY_GROUP_NAME } from '../src/lib/keys.js';
import { SOCIAL_ITEM_KEY } from '../src/lib/social.js';
import { findingSeverity, severityCounts } from '../src/lib/security.js';
import { ITEM_KEY } from '../../astro/worker/src/social-feed-key.js';

const schema = await fs.readFile(new URL('../../astro/tools/site-db.sql', import.meta.url), 'utf8');

/** D1's prepare/bind/all/first/run over node:sqlite. */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
      };
      return api;
    }
  };
}

function kv() {
  const store = new Map();
  return { store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); } };
}

const NOW = Date.parse('2026-11-12T12:00:00Z');
const identityRequest = (identity) => new Request('https://akasammythepuppy.me/admin/activity', { headers: { 'x-admin-identity': encodeIdentity(identity) } });
const ME = { login: 'foulfoxhacks', via: 'discord', sid: 's'.repeat(24), csrf: 'c'.repeat(24), authAt: NOW / 1000 - 60, exp: NOW / 1000 + 3600 };

test('the forwarded identity is read, and anything short of a valid one is refused', () => {
  const identity = readIdentity(identityRequest(ME), NOW);
  assert.deepEqual(identity, { ...ME, role: 'owner' });
  assert.equal(readIdentity(new Request('https://x/admin/'), NOW), null, 'no header');
  assert.equal(readIdentity(identityRequest({ ...ME, exp: NOW / 1000 - 1 }), NOW), null, 'expired');
  assert.equal(readIdentity(identityRequest({ ...ME, csrf: '' }), NOW), null, 'no CSRF token');
  assert.equal(readIdentity(new Request('https://x/', { headers: { 'x-admin-identity': 'not-json' } }), NOW), null, 'garbage');
  assert.equal(readIdentity(identityRequest({ ...ME, login: { evil: true } }), NOW), null, 'wrong type');
});

test('a sensitive action needs a sign-in from the last 15 minutes', () => {
  assert.equal(freshlySignedIn({ authAt: NOW / 1000 - 14 * 60 }, NOW), true);
  assert.equal(freshlySignedIn({ authAt: NOW / 1000 - 16 * 60 }, NOW), false);
  assert.equal(freshlySignedIn({ authAt: 0 }, NOW), false, 'a session from before authAt existed');
});

test('permissions follow resource:action:scope, with absence as denial', () => {
  assert.equal(allows(['*:*:*'], 'settings:manage:all'), true);
  assert.equal(allows(['content:*:blog'], 'content:publish:blog'), true);
  assert.equal(allows(['content:*:blog'], 'content:publish:changelog'), false);
  assert.equal(allows(['content:update:all'], 'content:update:blog'), true, 'all covers a collection');
  assert.equal(allows(['content:read:all'], 'content:update:all'), false);
  assert.equal(allows([], 'audit:read:all'), false);
  assert.equal(can(null, 'audit:read:all'), false, 'no identity, no access');
  assert.equal(can({ role: 'owner' }, 'users:manage:all'), true);
  assert.equal(can({ role: 'stranger' }, 'audit:read:all'), false, 'an unknown role holds nothing');
});

test('every console route is mapped, and anything else is refused', () => {
  assert.equal(requirementFor('/admin/activity', 'GET'), 'audit:read:all');
  assert.equal(requirementFor('/admin/events', 'GET'), 'settings:read:all');
  assert.equal(requirementFor('/admin/events', 'POST'), null, 'internal event history is read only');
  assert.equal(requirementFor('/admin/activity', 'HEAD'), 'audit:read:all');
  assert.equal(requirementFor('/admin/activity', 'POST'), 'users:manage:all', 'only a security manager can review access history');
  assert.equal(requirementFor('/admin/sessions', 'POST'), 'users:manage:all');
  assert.equal(requirementFor('/admin/api/cron/tick', 'POST'), 'token');
  assert.equal(requirementFor('/admin/api/cron/tick', 'GET'), null);
  assert.equal(requirementFor('/admin/nope', 'GET'), null);
  assert.equal(requirementFor('/admin/activity/../keys', 'GET'), null);
  assert.equal(requirementFor('/admin/content/history', 'GET'), 'content:read:all');
  assert.equal(requirementFor('/admin/content/diff', 'GET'), 'content:read:all');
  assert.equal(requirementFor('/admin/content/diff', 'POST'), null, 'history and comparisons only read');
  for (const route of ROUTES) assert.ok(route.GET || route.POST, `${route.pattern} needs at least one method`);
});

test('every console page is one the site Worker forwards, and the other way round', () => {
  // The site Worker sends a signed-in request here only when CONSOLE_PATHS matches it; a console page
  // it doesn't forward would be unreachable, and a forwarded path the console doesn't map is a 404.
  const pages = ['/admin', '/admin/', '/admin/autopost', '/admin/autopost/2027-01-04', '/admin/autopost/feeder', '/admin/restricted', '/admin/seo/crawlers', '/admin/guestbook', '/admin/settings', '/admin/seo', '/admin/backup', '/admin/backup/all.json',
    '/admin/backup/reports.csv', '/admin/activity', '/admin/events', '/admin/sessions', '/admin/system', '/admin/api/console/preferences',
    '/admin/reports', '/admin/connections', '/admin/keys', '/admin/alerts', '/admin/social', '/admin/security',
    '/admin/content', '/admin/content/new', '/admin/content/edit', '/admin/content/save', '/admin/content/import',
    '/admin/redirects', '/admin/maintenance', '/admin/flags',
    '/admin/content/history', '/admin/content/diff',
    '/admin/inbox', '/admin/inbox/settings', '/admin/forms', '/admin/forms/new', '/admin/forms/contact', '/admin/forms/blocklists'];
  for (const path of pages) {
    assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test(path)), `the site Worker forwards ${path}`);
    assert.ok(ROUTES.some((route) => route.pattern.test(path)), `the console maps ${path}`);
  }
  // Connecting is a browser round trip through the platform, so it starts and finishes there.
  for (const path of ['/admin/connect/tiktok', '/admin/oauth/twitch/callback', '/admin/login', '/admin/logout', '/admin/reauth', '/admin/callback/discord', '/admin/api/grant/twitch']) {
    assert.ok(!CONSOLE_PATHS.some((pattern) => pattern.test(path)), `${path} is still the site Worker's`);
  }
});

test('the dashboard greets by the time in Sammy’s time zone and sums up what is waiting', () => {
  assert.equal(greeting(new Date('2026-11-09T08:00:00Z')), 'Still up', '3 a.m. in New York');
  assert.equal(greeting(new Date('2026-11-09T14:00:00Z')), 'Good morning');
  assert.equal(greeting(new Date('2026-11-09T19:00:00Z')), 'Good afternoon');
  assert.equal(greeting(new Date('2026-11-10T02:00:00Z')), 'Good evening');
  assert.equal(shortWhen('2026-11-10T23:02:00.000Z'), 'Nov 10, 6:02 PM', 'the last alert’s time, in New York, without the year');
  assert.equal(shortWhen(null), '—');
  const nothing = { guestbook: { ok: true, value: { pending: 0, approved: 4 } }, reports: { ok: true, value: 0 }, connections: { github: { label: 'GitHub', state: 'connected' } } };
  assert.equal(todo(nothing), 'Nothing is waiting on you. Go boop something.');
  assert.equal(todo({ ...nothing, guestbook: { ok: true, value: { pending: 1, approved: 0 } } }), '1 guestbook message is waiting for you.');
  const busy = {
    guestbook: { ok: true, value: { pending: 2, approved: 5 } }, reports: { ok: true, value: 1 },
    connections: { a: { label: 'TikTok', state: 'expired' }, b: { label: 'Twitch', state: 'missing' }, c: { label: 'Kick', state: 'missing' } }
  };
  assert.equal(todo(busy), '2 guestbook messages are waiting for you, 1 report is stored and 3 platforms need a look under Connections.');
  assert.equal(todo({ guestbook: { ok: false }, reports: { ok: false }, connections: {} }), 'Nothing is waiting on you. Go boop something.', 'a part that failed adds nothing it doesn’t know');
});

test('the sidebar has the spec\'s groups, and each page is a mapped console route or a page the site Worker still serves', () => {
  assert.deepEqual(GROUPS.map((group) => group.label), ['Overview', 'Content', 'Engagement', 'Status and alerts', 'Site', 'People', 'System']);
  const owner = { role: 'owner' };
  assert.equal(visibleGroups(owner).length, GROUPS.length);
  assert.equal(visibleGroups({ role: 'nobody' }).length, 0, 'a group with nothing visible is left out');
  const entries = paletteEntries(owner);
  assert.ok(entries.some((entry) => entry.href === '/admin/system'));
  assert.ok(entries.some((entry) => entry.href === '/admin/events'));
  assert.ok(entries.some((entry) => entry.theme === 'dark'));
  assert.ok(entries.some((entry) => entry.signOut));
});

test('the site structure pages are mapped for reading and switching, and sit under Site and System', () => {
  for (const path of ['/admin/redirects', '/admin/maintenance', '/admin/flags']) {
    assert.equal(requirementFor(path, 'GET'), 'settings:read:all', path);
    assert.equal(requirementFor(path, 'POST'), 'settings:manage:all', path);
    assert.equal(requirementFor(`${path}/`, 'GET'), 'settings:read:all', `${path}/`);
    assert.equal(requirementFor(`${path}/x`, 'GET'), null, `${path}/x is not a page`);
    assert.equal(requirementFor(path, 'DELETE'), null);
  }
  const hrefs = (label) => GROUPS.find((group) => group.label === label).items.map((item) => item.href);
  assert.ok(hrefs('Site').includes('/admin/redirects'));
  assert.ok(hrefs('System').includes('/admin/maintenance'));
  assert.ok(hrefs('System').includes('/admin/flags'));
  assert.ok(!CONSOLE_PATHS.some((pattern) => pattern.test('/admin/redirects/x')), 'the site Worker forwards the pages and nothing under them');
});

test('the console saves a checked redirect with the site Worker\'s own code, against the real schema', async () => {
  const { checkRedirect, listRedirects, saveRedirect, setRedirectEnabled } = await import('../../astro/worker/src/redirects.js');
  const db = d1();
  const first = checkRedirect({ from: '/gone', to: '/about/', status: '308', note: 'x' });
  await saveRedirect(db, first.value);
  const [row] = await listRedirects(db);
  assert.deepEqual({ from: row.from_path, to: row.to_target, status: row.status, enabled: row.enabled }, { from: '/gone/', to: '/about/', status: 308, enabled: 1 });
  assert.match(checkRedirect({ from: '/other/', to: '/gone/' }, { existing: await listRedirects(db) }).error, /already redirects/);
  assert.equal(await setRedirectEnabled(db, row.id, false), true);
  assert.equal((await listRedirects(db))[0].enabled, 0);
});

test('the audit log records who, what and where, and pages by id', async () => {
  const db = d1();
  const request = new Request('https://x/', { headers: { 'cf-connecting-ip': '203.0.113.77', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0' } });
  for (let index = 0; index < 55; index += 1) {
    await writeAudit(db, { actor: 'foulfoxhacks', via: 'github', action: index % 2 ? 'settings.update' : 'session.revoke', target: `t${index}`, detail: { index }, requestId: `r${index}`, request });
  }
  const first = await listAudit(db);
  assert.equal(first.rows.length, 50);
  assert.equal(first.rows[0].target, 't54', 'newest first');
  assert.equal(first.rows[0].ip_prefix, '203.0.113.0/24', 'only the /24 is kept');
  assert.equal(first.rows[0].detail, '{"index":54}');
  const second = await listAudit(db, { before: first.next });
  assert.equal(second.rows.length, 5);
  assert.equal(second.next, null);
  const filtered = await listAudit(db, { action: 'settings' });
  assert.ok(filtered.rows.every((row) => row.action === 'settings.update'));
  assert.equal((await listAudit(db, { action: '%' })).rows.length, 50, 'a wildcard in the filter matches nothing special');
  assert.equal(ipPrefix('2001:db8:85a3:1:2::1'), '2001:db8:85a3::/48');
  db.raw.prepare("UPDATE audit_log SET at = '2025-01-01T00:00:00.000Z' WHERE id <= 5").run();
  assert.equal(await purgeOldAudit(db, NOW), 5, 'entries older than 400 days are removed');
});

test('sessions list, revoke one, revoke the rest, and are tidied after 30 days', async () => {
  const db = d1();
  const add = (sid, created, extra = {}) => db.raw.prepare(`INSERT INTO admin_sessions (sid, login, via, created_at, last_seen_at, expires_at, user_agent, revoked_at)
    VALUES (?, 'foulfoxhacks', 'github', ?, ?, ?, ?, ?)`).run(sid, created, created, extra.expires ?? '2026-11-12T20:00:00Z', 'Mozilla/5.0 (Macintosh; Mac OS X 14) Safari/605', extra.revoked ?? null);
  add('a'.repeat(24), '2026-11-12T10:00:00Z');
  add('b'.repeat(24), '2026-11-12T11:00:00Z');
  add('c'.repeat(24), '2026-11-12T09:00:00Z');
  add('d'.repeat(24), '2026-09-01T00:00:00Z', { expires: '2026-09-01T08:00:00Z' });
  let sessions = await listSessions(db, NOW);
  assert.equal(sessions.filter((session) => session.active).length, 3);
  assert.equal(await revokeSession(db, 'a'.repeat(24), 'foulfoxhacks'), true);
  assert.equal(await revokeSession(db, 'a'.repeat(24), 'foulfoxhacks'), false, 'revoking twice changes nothing');
  assert.equal(await revokeOthers(db, 'b'.repeat(24), 'foulfoxhacks'), 2, 'every other unrevoked session, expired or not');
  sessions = await listSessions(db, NOW);
  assert.deepEqual(sessions.filter((session) => session.active).map((session) => session.sid), ['b'.repeat(24)]);
  assert.equal(await purgeOldSessions(db, NOW), 1, 'the session that ended in September goes');
  assert.equal(describeDevice('Mozilla/5.0 (Macintosh; Mac OS X 14) Safari/605'), 'Safari on macOS');
  assert.equal(describeDevice('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Edg/130.0'), 'Edge on Windows');
});

test('the scheduler token is shown once, kept only as a hash, and checked', async () => {
  const store = kv();
  const token = await createSchedulerToken(store);
  assert.match(token, /^mzt_[A-Za-z0-9_-]{40,}$/);
  assert.ok(![...store.store.values()].some((value) => value.includes(token)), 'the token itself is never stored');
  assert.equal(await validSchedulerToken(store, `Bearer ${token}`), true);
  assert.equal(await validSchedulerToken(store, `Bearer ${token}x`), false);
  assert.equal(await validSchedulerToken(store, null), false);
  assert.equal(await validSchedulerToken(kv(), `Bearer ${token}`), false, 'no token set, nothing passes');
  const next = await createSchedulerToken(store);
  assert.equal(await validSchedulerToken(store, `Bearer ${token}`), false, 'a new token replaces the old one');
  assert.equal(await validSchedulerToken(store, `Bearer ${next}`), true);
});

test('a tick runs what is due once, records itself, and a second tick runs nothing', async () => {
  const db = d1();
  const env = { SITE_DB: db };
  const now = new Date(NOW);
  const first = await tick(env, { now });
  assert.deepEqual(first.ran.map((job) => job.name).sort(), JOBS.filter((job) => !job.site).map((job) => job.name).sort(), 'the site Worker’s own jobs are listed but not run here');
  assert.ok(first.ran.every((job) => job.status === 'ok'));
  assert.equal((await lastTick(db)).polled_at, now.toISOString());
  const again = await tick(env, { now: new Date(NOW + 60000) });
  assert.deepEqual(again.ran, [], 'nothing is due a minute later');
  assert.equal((await lastTick(db)).polled_at, new Date(NOW + 60000).toISOString(), 'the tick is still recorded');
  const tomorrow = await tick(env, { now: new Date(NOW + 24 * 3600000 + 1000) });
  assert.equal(tomorrow.ran.length, JOBS.filter((job) => !job.site).length, 'daily jobs run again a day later');
});

test('a failing job is recorded as failed and the others still run', async () => {
  const db = d1();
  const broken = { SITE_DB: { ...db, prepare: (sql) => (sql.startsWith('DELETE FROM audit_log') ? { bind: () => ({ run: async () => { throw new Error('disk full'); } }) } : db.prepare(sql)) } };
  const result = await tick(broken, { now: new Date(NOW) });
  assert.equal(result.ran.find((job) => job.name === 'audit-retention').status, 'failed');
  assert.equal(result.ran.find((job) => job.name === 'session-retention').status, 'ok');
});

test('preferences keep only known values', async () => {
  const db = d1();
  assert.deepEqual(await readPreferences(db, 'foulfoxhacks'), { theme: 'system' });
  assert.deepEqual(await savePreferences(db, 'foulfoxhacks', { theme: 'light', evil: '<script>' }), { theme: 'light' });
  assert.deepEqual(await savePreferences(db, 'foulfoxhacks', { theme: 'neon' }), { theme: 'light' }, 'an unknown theme is ignored');
  assert.deepEqual(await readPreferences(db, 'foulfoxhacks'), { theme: 'light' });
});

test('environment inspection says what is present, never a value', () => {
  const report = inspectEnvironment({ SITE_DB: d1(), SITE_ORIGIN: 'https://akasammythepuppy.me', ADMIN_GRANTS: undefined });
  const byName = Object.fromEntries(report.map((item) => [item.name, item]));
  assert.equal(byName.SITE_DB.present, true);
  assert.equal(byName.SITE_DB.matches, true);
  assert.equal(byName.ADMIN_GRANTS.present, false);
  assert.equal(byName.ADMIN_GRANTS.required, true);
  assert.ok(!JSON.stringify(report).includes('akasammythepuppy.me'), 'a variable\'s value is never in the report');
});

// ---------------------------------------------------------------------------- content library and history

const ENTRIES = {
  blog: [
    { title: 'I’m Back!', route: '/blog/back-to-streaming/', live: true, draft: false, publishAt: null, notes: [] },
    { title: 'Fall schedule', route: '/blog/fall-schedule/', live: false, draft: true, publishAt: '2030-11-20T09:00:00-05:00', notes: [] },
    { title: 'Half written', route: '/blog/half-written/', live: false, draft: true, publishAt: null, notes: ['Search title is 70 characters'] }
  ],
  changelog: [
    { title: 'Streaming setup', route: '/changelog/streaming-setup/', live: false, draft: false, notes: [] }
  ]
};
const titles = (view) => Object.values(view).flat().map((entry) => entry.title);

test('each entry has one status, and scheduled is a draft with a time', () => {
  assert.deepEqual([...ENTRIES.blog, ...ENTRIES.changelog].map(entryStatus), ['published', 'scheduled', 'draft', 'unbuilt']);
});

test('library filters come from the query string, and anything that isn’t a choice is ignored', () => {
  const filters = readFilters(new URLSearchParams('q=%20Fall%20%20schedule%20&collection=blog&status=scheduled&look=1'));
  assert.deepEqual(filters, { q: 'Fall schedule', collection: 'blog', status: 'scheduled', look: true });
  assert.deepEqual(readFilters(new URLSearchParams('collection=pages&status=__proto__&look=yes')), { q: '', collection: '', status: '', look: false });
  assert.equal(readFilters(new URLSearchParams(`q=${'x'.repeat(500)}`)).q.length, 100);
  assert.equal(filtering(readFilters(new URLSearchParams(''))), false);
  assert.equal(filterQuery(filters), '?q=Fall+schedule&collection=blog&status=scheduled&look=1', 'a view can be bookmarked');
  assert.equal(filterQuery(readFilters(new URLSearchParams('q='))), '');
});

test('library filters narrow by collection, status, needing a look, and words in the title or address', () => {
  const view = (query) => titles(filterLibrary(ENTRIES, readFilters(new URLSearchParams(query))));
  assert.deepEqual(view(''), ['I’m Back!', 'Fall schedule', 'Half written', 'Streaming setup']);
  assert.deepEqual(view('collection=changelog'), ['Streaming setup']);
  assert.deepEqual(view('status=scheduled'), ['Fall schedule']);
  assert.deepEqual(view('status=draft'), ['Half written'], 'a scheduled post isn’t a plain draft');
  assert.deepEqual(view('look=1'), ['Half written']);
  assert.deepEqual(view('q=STREAM'), ['I’m Back!', 'Streaming setup'], 'the address counts, and case doesn’t');
  assert.deepEqual(view('q=stream&collection=blog'), ['I’m Back!']);
  assert.deepEqual(view('q=nothing-like-this'), []);
  assert.deepEqual(filterLibrary(null, readFilters(new URLSearchParams(''))), { blog: [], changelog: [] });
});

test('a poller’s UTC day is shown as that day wherever the console runs', () => {
  assert.equal(day('2026-11-12'), 'Nov 12, 2026');
  assert.equal(day(null), '—');
  assert.equal(day('2026-11-12T10:00:00Z'), '—');
});

test('a comparison marks each line kept, added or removed, with both line numbers', () => {
  const before = 'title\nintro\nold line\nmiddle\nend\n';
  const after = 'title\nintro\nnew line\nmiddle\nend\nextra\n';
  const ops = diffLines(before, after);
  assert.deepEqual(ops.map((op) => `${op.kind}:${op.old ?? '-'}:${op.new ?? '-'}:${op.text}`), [
    'same:1:1:title', 'same:2:2:intro', 'remove:3:-:old line', 'add:-:3:new line', 'same:4:4:middle', 'same:5:5:end', 'add:-:6:extra'
  ]);
  assert.deepEqual(diffStats(ops), { added: 2, removed: 1 });
  assert.deepEqual(diffStats(diffLines(before, before)), { added: 0, removed: 0 });
  assert.deepEqual(diffLines(null, 'a\nb').map((op) => op.kind), ['add', 'add'], 'no file then is all added');
  assert.deepEqual(diffLines('a\r\nb\r\n', 'a\nb\n').map((op) => op.kind), ['same', 'same'], 'line endings don’t count as changes');
  assert.deepEqual(splitLines('a\n'), ['a']);
  assert.deepEqual(splitLines(''), []);
});

test('a comparison is the smallest set of changes, and still correct past its limit', () => {
  const a = ['a', 'b', 'c', 'a', 'b', 'b', 'a'].join('\n');
  const b = ['c', 'b', 'a', 'b', 'a', 'c'].join('\n');
  const ops = diffLines(a, b);
  assert.equal(diffStats(ops).added + diffStats(ops).removed, 5, 'the classic example takes five edits');
  const rebuilt = (kind) => ops.filter((op) => op.kind === 'same' || op.kind === kind).map((op) => op.text).join('\n');
  assert.equal(rebuilt('remove'), a);
  assert.equal(rebuilt('add'), b);
  const capped = diffLines(a, b, { maxEdits: 1 });
  assert.equal(capped.filter((op) => op.kind !== 'add').map((op) => op.text).join('\n'), a);
  assert.equal(capped.filter((op) => op.kind !== 'remove').map((op) => op.text).join('\n'), b);
});

test('a long post with one change is compared quickly and folded to the change', () => {
  const lines = Array.from({ length: 4000 }, (_, index) => `Line ${index}`);
  const edited = [...lines];
  edited[2000] = 'Line 2000, edited';
  const started = performance.now();
  const ops = diffLines(lines.join('\n'), edited.join('\n'));
  assert.ok(performance.now() - started < 200, 'a one-line edit costs about one line');
  const rows = diffRows(ops);
  assert.deepEqual(rows.map((row) => row.kind === 'gap' ? `gap ${row.count}` : row.kind), [
    'gap 1997', 'same', 'same', 'same', 'remove', 'add', 'same', 'same', 'same', 'gap 1996'
  ]);
  const rewritten = diffLines(lines.join('\n'), lines.map((line) => `${line}!`).join('\n'));
  assert.deepEqual(diffStats(rewritten), { added: 4000, removed: 4000 }, 'a full rewrite falls back to removed then added');
});

test('the Keys page accepts the name of every group of keys the site Worker has', () => {
  assert.ok(KEY_GROUPS.length >= 3);
  for (const group of KEY_GROUPS) assert.match(group.id, KEY_GROUP_NAME, `${group.id} could never be saved or cleared`);
  assert.match('github-app', KEY_GROUP_NAME);
  for (const odd of ['', 'GitHub', '../keys', '-app', 'a'.repeat(40)]) assert.doesNotMatch(odd, KEY_GROUP_NAME);
});

test('the Social feed page and the site Worker agree on what a post key looks like', () => {
  assert.equal(SOCIAL_ITEM_KEY, ITEM_KEY);
  assert.match('bluesky:at://did:plc:abc/app.bsky.feed.post/3k', SOCIAL_ITEM_KEY);
  assert.match('tiktok:7708908369247046942', SOCIAL_ITEM_KEY);
  for (const odd of ['x:1', 'tiktok:', 'tiktok:<script>', `tiktok:${'a'.repeat(300)}`]) assert.doesNotMatch(odd, SOCIAL_ITEM_KEY);
  assert.equal(requirementFor('/admin/social', 'GET'), 'settings:read:all');
  assert.equal(requirementFor('/admin/social', 'POST'), 'settings:manage:all', 'refreshing and hiding need settings:manage');
});

test('the Security page rates a finding by NVD first, then the advisory, and counts every one', () => {
  assert.equal(findingSeverity({nvd: {severity: 'CRITICAL'}, severity: 'LOW'}), 'critical');
  assert.equal(findingSeverity({severity: 'MODERATE'}), 'medium');
  assert.equal(findingSeverity({severity: '<b>'}), 'unrated');
  assert.equal(findingSeverity({}), 'unrated');
  const counts = severityCounts([{severity: 'HIGH'}, {nvd: {severity: 'HIGH'}}, {}]);
  assert.deepEqual(counts, {critical: 0, high: 2, medium: 0, low: 0, unrated: 1});
  assert.equal(requirementFor('/admin/security', 'POST'), 'settings:manage:all');
});

test('system inventory includes all current creator jobs and discovers unlisted records without executing them', async () => {
  const names = ['social-feed','social-metrics','social-poller-fast','social-poller-history','stratus-handoff-retention','admin-search','security-watch','seo-links'];
  for (const name of names) assert.equal(JOBS.find(job => job.name === name)?.site, true);
  const rows = [{name:'future-job', every_minutes:20, last_status:'ok'}];
  const states = await jobStates({prepare: () => ({all: async () => ({results:rows})})});
  assert.equal(states.filter(job => job.registered).length, JOBS.length, 'every listed job is registered');
  assert.equal(JOBS.find(job => job.name === 'google-reporting')?.site, true);
  assert.equal(JOBS.find(job => job.name === 'google-index-coverage')?.everyMinutes, 1440);
  assert.equal(states.find(job => job.name === 'future-job').registered, false);
  assert.equal(jobHealth(states.find(job => job.name === 'future-job')), 'unlisted');
  assert.equal(jobHealth(states.find(job => job.name === 'social-poller-fast')), 'waiting');
});
test('system health distinguishes recorded outcomes and overdue schedules', () => {
  const now = Date.parse('2026-12-07T20:00:00Z');
  const state = {last_run_at:'2026-12-07T19:55:00Z', next_run_at:'2026-12-07T20:05:00Z', last_status:'ok'};
  const job = {registered:true,state};
  assert.equal(jobHealth(job,now),'ok');
  assert.equal(jobHealth({...job,state:{...state,last_status:'failed'}},now),'failed');
  assert.equal(jobHealth(job,now+8*60000),'overdue');
  assert.equal(jobHealth({...job,state:{...state,last_detail:'Waiting for migration'}},now),'attention');
});

test('library filters read review states and tags from D1, by the entry’s editor path', () => {
  const entries = {
    blog: [
      { file: 'astro/src/content/blog/2026-12-01-half.md', title: 'Half', draft: true, publishAt: null, notes: [] },
      { file: 'astro/src/content/blog/2026-12-02-ready.md', title: 'Ready', draft: true, publishAt: null, notes: [] },
      { file: 'astro/src/content/blog/2026-12-03-live.md', title: 'Live', draft: false, live: true, notes: [] }
    ],
    changelog: []
  };
  const reviews = new Map([['blog/2026-12-02-ready.md', { state: 'approved' }], ['blog/2026-12-03-live.md', { state: 'in_review' }]]);
  const tags = new Map([['blog/2026-12-01-half.md', ['worlds']]]);
  const view = (query) => titles(filterLibrary(entries, readFilters(new URLSearchParams(query)), { reviews, tags }));
  assert.deepEqual(view('status=approved'), ['Ready']);
  assert.deepEqual(view('status=in_review'), [], 'a published entry has no review state, whatever is stored');
  assert.deepEqual(view('status=draft'), ['Half']);
  assert.deepEqual(view('tag=worlds'), ['Half']);
  assert.deepEqual(readFilters(new URLSearchParams('tag=Not%20A%20Slug')).tag, undefined);
  assert.equal(filterQuery(readFilters(new URLSearchParams('status=in_review&tag=worlds'))), '?status=in_review&tag=worlds');
  assert.equal(entryStatus(entries.blog[1], reviews.get('blog/2026-12-02-ready.md')), 'approved');
});

test('the content workflow, menu builder and analytics pages are mapped with the permission each write needs', () => {
  assert.equal(requirementFor('/admin/content/review', 'POST'), 'content:update:all');
  assert.equal(requirementFor('/admin/content/review', 'GET'), null);
  assert.equal(requirementFor('/admin/content/bulk', 'POST'), 'content:publish:all');
  assert.equal(requirementFor('/admin/content/views', 'POST'), 'api:update:own');
  assert.equal(requirementFor('/admin/content/preview', 'POST'), 'content:update:all');
  assert.equal(requirementFor('/admin/content/tags', 'POST'), 'content:manage:all');
  assert.equal(requirementFor('/admin/content/taxonomy', 'POST'), 'content:manage:all');
  assert.equal(requirementFor('/admin/menu', 'POST'), 'settings:manage:all');
  assert.equal(requirementFor('/admin/analytics', 'GET'), 'settings:read:all');
  assert.equal(requirementFor('/admin/analytics', 'POST'), null, 'analytics only reads');
  const hrefs = GROUPS.flatMap((group) => group.items.map((item) => item.href));
  for (const href of ['/admin/content/tags', '/admin/menu', '/admin/analytics']) assert.ok(hrefs.includes(href), href);
});

test('failureText shows only the site Worker’s own sentence, never a code, a status or a thrown error', async () => {
  const { BackendError, failureText } = await import('../src/lib/backend.js');
  const fallback = 'Try again.';
  assert.equal(failureText(new BackendError('That isn’t a post from the feed.', 400), fallback), 'That isn’t a post from the feed.');
  assert.equal(failureText(new BackendError('Already running.', 409), fallback), 'Already running.');
  assert.equal(failureText(new BackendError('signed_out', 401), fallback), fallback);
  assert.equal(failureText(new BackendError('stale_sign_in', 403), fallback), fallback);
  assert.equal(failureText(new BackendError('unknown_platform', 400), fallback), fallback, 'a bare code is not a reason');
  assert.equal(failureText(new BackendError('The site Worker answered 400.', 400), fallback), fallback);
  assert.equal(failureText(new BackendError('Internal detail', 500), fallback), fallback);
  assert.equal(failureText(new TypeError('Network connection lost'), fallback), fallback);
  assert.equal(failureText(null, fallback), fallback);
});
