// The Keys and Live alerts pages of the built console Worker (dist/server), run in Miniflare with real
// D1 and KV and the site's schema, requested the way the creator site's Worker forwards to it: with
// the verified identity in x-admin-identity. The same harness as test-built.mjs, with a stand-in for
// the site Worker's /keys and /alerts operations (astro/worker/src/admin-connections.js,
// backendRequest) that records each call, so the tests can check what the console asked for and that
// no secret ever comes back out. Run `npm run build` first.

import test, { after, before, beforeEach } from 'node:test';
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

// What the site Worker holds behind /keys and /alerts. A secret is only ever sent as its ending.
const SNOWFLAKE = /^\d{15,22}$/;
const SECRET = /^[A-Za-z0-9_.~-]{16,200}$/;
const fixtures = () => ({
  groups: [
    {
      id: 'discord', title: 'Discord sign-in',
      intro: 'Lets you sign in to this panel with your Discord account. <script>alert(1)</script>',
      redirect: `${SITE}/admin/callback/discord`, console: 'https://discord.com/developers/applications', ready: false,
      fields: [
        { name: 'DISCORD_CLIENT_ID', label: 'Client ID', hint: 'A long number, on the OAuth2 page.', secret: false, worker: false, value: '123456789012345678', ending: null, savedAt: null, pattern: SNOWFLAKE },
        { name: 'DISCORD_CLIENT_SECRET', label: 'Client secret', hint: 'From Reset Secret on the OAuth2 page.', secret: true, worker: false, value: '', ending: 'wxyz', savedAt: '2026-11-10T15:00:00Z', pattern: SECRET },
        { name: 'DISCORD_ADMIN_ID', label: 'Your Discord user ID', hint: 'Only this account can sign in.', secret: false, worker: false, value: '', ending: null, savedAt: null, pattern: SNOWFLAKE }
      ]
    },
    {
      id: 'google', title: 'Google sign-in', intro: 'Lets you sign in to this panel with your Google account.',
      redirect: `${SITE}/admin/callback/google`, console: 'javascript:alert(2)', ready: true,
      fields: [
        { name: 'GOOGLE_CLIENT_ID', label: 'Client ID', hint: 'Ends in .apps.googleusercontent.com.', secret: false, worker: true, value: '', ending: null, savedAt: null, pattern: /./ },
        { name: 'GOOGLE_CLIENT_SECRET', label: 'Client secret', hint: 'Usually starting GOCSPX-.', secret: true, worker: false, value: '', ending: null, savedAt: null, pattern: SECRET },
        { name: 'GOOGLE_ADMIN_EMAIL', label: 'Your Google email', hint: 'Only this address can sign in.', secret: false, worker: false, value: 'sammy@example.com', ending: null, savedAt: null, pattern: /@/ }
      ]
    }
  ],
  alerts: {
    keys: true,
    secretSource: 'panel',
    subscribers: 1234,
    latest: { sentAt: '2026-11-11T20:00:00Z', sent: 10, removed: 2, failed: 0 },
    events: { list: [{ id: 'e1', status: '<script>alert(3)</script>', createdAt: '2026-11-01T12:00:00Z' }] }
  }
});
let data = fixtures();
let siteDown = false;
let staleBackend = false;
const calls = [];
const answer = (body, status = 200) => new WorkerResponse(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const publicGroup = ({ fields, ...group }) => ({ ...group, fields: fields.map(({ pattern, ...field }) => field) });

async function site(request) {
  const url = new URL(request.url);
  // A POST without a body (setup, stop) reads as {}, as backendRequest reads it.
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : null;
  calls.push({ method: request.method, host: url.hostname, path: url.pathname, cookie: request.headers.get('cookie'), body });
  if (siteDown) return new WorkerResponse('down', { status: 500 });
  if (!/admin_session=/.test(request.headers.get('cookie') ?? '')) return answer({ error: 'signed_out' }, 401);
  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /counts') return answer({ guestbook: 0, reports: 0 });

  if (route === 'GET /keys') return answer({ groups: data.groups.map(publicGroup) });
  if (route === 'POST /keys/save' || route === 'POST /keys/clear') {
    if (staleBackend) return answer({ error: 'stale_sign_in' }, 403);
    const group = data.groups.find((item) => item.id === body.group);
    if (!group) return answer({ error: 'unknown_group' }, 404);
    if (url.pathname.endsWith('/clear')) {
      for (const field of group.fields) Object.assign(field, { value: '', ending: null, savedAt: null });
      group.ready = false;
      return answer({ message: `${group.title}: cleared. It’s off until it’s set up again.` });
    }
    const changes = [];
    for (const field of group.fields) {
      const typed = String(body.values?.[field.name] ?? '').trim();
      if (!typed && field.secret) continue;
      if (typed && !field.pattern.test(typed)) return answer({ error: `${group.title}: that doesn’t look like a ${field.label.toLowerCase()}. ${field.hint}` }, 400);
      changes.push([field, typed]);
    }
    for (const [field, typed] of changes) {
      if (field.secret) Object.assign(field, { ending: typed.slice(-4), savedAt: '2026-11-12T16:00:00Z' });
      else field.value = typed;
    }
    return answer({ message: `${group.title}: saved.` });
  }

  if (route === 'GET /alerts') return answer(data.alerts);
  if (route === 'POST /alerts/secret') {
    if (staleBackend) return answer({ error: 'stale_sign_in' }, 403);
    // A bad value is still HTTP 200, as twitch-eventsub.js answers it.
    if (!/^[A-Za-z0-9]{20,64}$/.test(String(body.secret ?? ''))) return answer({ error: 'A Twitch client secret is 20 to 64 letters and numbers.' });
    data.alerts.secretSource = 'panel';
    return answer({ ok: true });
  }
  if (route === 'POST /alerts/setup') {
    if (data.alerts.events?.list?.some((item) => item.status === 'enabled')) return answer({ ok: true, already: true });
    data.alerts.keys = true;
    data.alerts.events = { list: [{ id: 'e2', status: 'webhook_callback_verification_pending', createdAt: '2026-11-12T16:00:00Z' }] };
    return answer({ ok: true, already: false });
  }
  if (route === 'POST /alerts/stop') {
    const removed = data.alerts.events?.list?.length ?? 0;
    data.alerts.events = { list: [] };
    return answer({ ok: true, removed });
  }
  if (route === 'POST /alerts/send') {
    if (!data.alerts.keys) return answer({ error: 'no_keys' });
    return answer({ sent: 10, removed: 2, failed: 1 });
  }
  return answer({ error: 'not_found' }, 404);
}

let mf;
let db;
const now = () => Math.floor(Date.now() / 1000);
const ME = () => ({ login: 'foulfoxhacks', via: 'github', sid: 'sid-current-0123456789ab', csrf: 'csrf-token-0123456789ab', authAt: now() - 60, exp: now() + 3600 });
// Signed in more than 15 minutes ago: still signed in, but not fresh enough to change a key.
const STALE = () => ({ ...ME(), authAt: now() - 16 * 60 });
const as = (identity, init = {}) => ({ ...init, headers: { cookie: 'admin_session=browser-cookie', ...(init.headers ?? {}), ...(identity ? { 'x-admin-identity': encodeIdentity(identity) } : {}) } });
const get = (pathname, identity = ME(), init = {}) => mf.dispatchFetch(`${SITE}${pathname}`, { redirect: 'manual', ...as(identity, init) });
const post = (pathname, fields, identity = ME(), headers = {}) => mf.dispatchFetch(`${SITE}${pathname}`, {
  method: 'POST',
  redirect: 'manual',
  ...as(identity, { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE, ...headers } }),
  body: new URLSearchParams(fields).toString()
});
const h1s = (html) => (html.match(/<h1[\s>]/g) ?? []).length;
const writes = (prefix) => calls.filter((call) => call.method === 'POST' && call.path.startsWith(prefix));
const auditRows = async (prefix) => (await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action LIKE ? ORDER BY id`).bind(`${prefix}%`).all()).results;

before(async () => {
  const options = convertV4MiniflareOptions({
    modules: [entry, ...serverModules.filter((file) => file !== entry)].map((file) => ({ type: 'ESModule', path: file })),
    modulesRoot: path.join(root, 'dist/server'),
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    d1Databases: ['SITE_DB'],
    kvNamespaces: ['ADMIN_GRANTS'],
    serviceBindings: { ASSETS: assets, SITE: site },
    bindings: { SITE_ORIGIN: SITE, ADMIN_ENVIRONMENT: 'test' }
  });
  mf = new Miniflare({ ...options, logRequests: false });
  db = await mf.getD1Database('SITE_DB');
  for (const statement of schema.replace(/--[^\n]*/g, '').split(';').map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
});
after(() => mf?.dispose());
beforeEach(async () => {
  data = fixtures();
  siteDown = false;
  staleBackend = false;
  calls.length = 0;
  await db.prepare('DELETE FROM audit_log').run();
});

// ---------------------------------------------------------------------------- Keys

test('Keys renders each group with one h1, escapes what the site Worker sends, and never prefills a secret', async () => {
  const response = await get('/admin/keys');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(h1s(html), 1);
  assert.match(html, /<h1>Keys<\/h1>/);
  assert.match(html, /<a href="\/admin\/keys" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Keys<\/a>/);
  assert.doesNotMatch(html, /<script>alert/, 'an intro can\'t run as HTML');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /href="javascript:/, 'a console link that isn\'t https is left out');
  assert.match(html, /<a href="https:\/\/discord\.com\/developers\/applications">Open the console<\/a>/);
  assert.match(html, /Redirect to add: <code>https:\/\/akasammythepuppy\.me\/admin\/callback\/discord<\/code>/);
  assert.match(html, /Discord sign-in <span class="tag">off<\/span>/);
  assert.match(html, /Google sign-in <span class="tag ok">on<\/span>/);
  assert.match(html, /name="DISCORD_CLIENT_ID"[^>]*value="123456789012345678"/);
  assert.match(html, /ending in <code>wxyz<\/code>\. Leave empty to keep it\./);
  assert.match(html, /Saved Nov 10, 2026/);
  assert.match(html, /Not saved yet\./, 'the Google secret');
  for (const input of html.match(/<input[^>]*type="password"[^>]*>/g)) {
    assert.doesNotMatch(input, /value=/, 'a secret input is never prefilled');
    assert.match(input, /autocomplete="off"/);
    assert.match(input, /spellcheck="false"/);
  }
  assert.match(html, /Set on the Worker, which takes priority over this page\./);
  assert.doesNotMatch(html, /name="GOOGLE_CLIENT_ID"/, 'a Worker-set field has no input');
  assert.equal((html.match(/name="do" value="save"/g) ?? []).length, 2);
  assert.equal((html.match(/name="do" value="clear"/g) ?? []).length, 2);
  assert.equal((html.match(/name="_csrf" value="csrf-token-0123456789ab"/g) ?? []).length, 4, 'every form carries the CSRF token');
  assert.doesNotMatch(html, /needs a sign-in from the last 15 minutes/, 'a fresh sign-in sees no warning');
});

test('Keys warns a stale sign-in that saving will ask to sign in again', async () => {
  const html = await (await get('/admin/keys', STALE())).text();
  assert.match(html, /Changing keys needs a sign-in from the last 15 minutes/);
  assert.match(html, /<a href="\/admin\/reauth\?next=%2Fadmin%2Fkeys">Sign in again<\/a>/);
});

test('saving keys sends the group\'s values and audits the field names, never a value', async () => {
  const secret = 'discord-secret-value-ABCDEFG1234';
  const response = await post('/admin/keys', { _csrf: ME().csrf, do: 'save', group: 'discord', DISCORD_CLIENT_ID: '876543210987654321', DISCORD_CLIENT_SECRET: secret, DISCORD_ADMIN_ID: '' });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(h1s(html), 1);
  assert.match(html, /<p class="notice" role="status">Discord sign-in: saved\.<\/p>/);
  assert.doesNotMatch(html, new RegExp(secret), 'the secret isn\'t shown back');
  assert.match(html, /ending in <code>1234<\/code>/);
  assert.match(html, /name="DISCORD_CLIENT_ID"[^>]*value="876543210987654321"/);
  const sent = writes('/keys/');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, '/keys/save');
  assert.equal(sent[0].cookie, 'admin_session=browser-cookie');
  assert.deepEqual(sent[0].body, { group: 'discord', values: { DISCORD_CLIENT_ID: '876543210987654321', DISCORD_CLIENT_SECRET: secret, DISCORD_ADMIN_ID: '' } });
  const audit = await auditRows('keys.');
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'keys.save');
  assert.equal(audit[0].target, 'discord');
  assert.deepEqual(JSON.parse(audit[0].detail), { fields: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'] });
  assert.ok(!audit[0].detail.includes(secret) && !audit[0].detail.includes('876543210987654321'), 'no typed value is logged');
});

test('clearing keys sends only the group and is audited', async () => {
  const response = await post('/admin/keys', { _csrf: ME().csrf, do: 'clear', group: 'google' });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Google sign-in: cleared\. It’s off until it’s set up again\./);
  assert.deepEqual(writes('/keys/').map((call) => [call.path, call.body]), [['/keys/clear', { group: 'google' }]]);
  assert.deepEqual(await auditRows('keys.'), [{ action: 'keys.clear', target: 'google', detail: null }]);
});

test('a stale sign-in is sent to sign in again before anything reaches the site Worker', async () => {
  for (const fields of [
    { do: 'save', group: 'discord', DISCORD_CLIENT_ID: '876543210987654321', DISCORD_CLIENT_SECRET: 'stale-secret-value-0000000000' },
    { do: 'clear', group: 'discord' }
  ]) {
    const response = await post('/admin/keys', { _csrf: STALE().csrf, ...fields }, STALE());
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Fkeys');
  }
  assert.equal(writes('/keys/').length, 0, 'no backend call');
  assert.deepEqual(await auditRows('keys.'), [], 'and nothing logged');
});

test('when the site Worker still finds the sign-in stale, Keys sends the browser to sign in again', async () => {
  staleBackend = true;
  const response = await post('/admin/keys', { _csrf: ME().csrf, do: 'clear', group: 'discord' });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Fkeys');
  assert.equal(writes('/keys/').length, 1);
  assert.deepEqual(await auditRows('keys.'), []);
});

test('a refused save shows the site Worker\'s error and keeps what was typed, except secrets', async () => {
  const secret = 'typed-secret-should-vanish-9876';
  const response = await post('/admin/keys', { _csrf: ME().csrf, do: 'save', group: 'discord', DISCORD_CLIENT_ID: 'not-a-number"<b>', DISCORD_CLIENT_SECRET: secret, DISCORD_ADMIN_ID: '111111111111111111' });
  assert.equal(response.status, 400);
  const html = await response.text();
  assert.match(html, /<p class="notice bad" role="alert">Discord sign-in: that doesn’t look like a client id\. A long number, on the OAuth2 page\.<\/p>/);
  // Astro escapes & and " in an attribute, which is all a quoted attribute needs.
  assert.match(html, /name="DISCORD_CLIENT_ID"[^>]*value="not-a-number&quot;<b>"/, 'the typed ID stays, and can\'t leave its attribute');
  assert.match(html, /name="DISCORD_ADMIN_ID"[^>]*value="111111111111111111"/);
  assert.doesNotMatch(html, new RegExp(secret), 'the typed secret is not echoed');
  assert.match(html, /ending in <code>wxyz<\/code>/, 'the saved secret is unchanged');
  assert.match(html, /name="GOOGLE_ADMIN_EMAIL"[^>]*value="sammy@example\.com"/, 'other groups show what is saved');
  assert.deepEqual(await auditRows('keys.'), [], 'nothing is logged');
});

test('an unknown group or action is refused without a log entry', async () => {
  const unknown = await post('/admin/keys', { _csrf: ME().csrf, do: 'clear', group: 'twitter' });
  assert.equal(unknown.status, 400);
  assert.match(await unknown.text(), /That group of keys wasn’t recognised\./);
  const odd = await post('/admin/keys', { _csrf: ME().csrf, do: 'explode', group: 'discord' });
  assert.equal(odd.status, 400);
  assert.match(await odd.text(), /That change wasn’t recognised\./);
  const traversal = await post('/admin/keys', { _csrf: ME().csrf, do: 'save', group: '../alerts' });
  assert.equal(traversal.status, 400);
  assert.deepEqual(writes('/keys/').map((call) => call.body.group), ['twitter'], 'only a well-formed group is asked about');
  assert.deepEqual(await auditRows('keys.'), []);
});

// ---------------------------------------------------------------------------- Live alerts

test('Live alerts renders the tiles and panels with one h1, and escapes Twitch\'s status', async () => {
  const response = await get('/admin/alerts');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(h1s(html), 1);
  assert.match(html, /<h1>Live alerts<\/h1>/);
  assert.match(html, /<a href="\/admin\/alerts" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Live alerts<\/a>/);
  assert.match(html, /<span class="tile-label">Devices<\/span><strong class="stat">1,234<\/strong><span class="sub">with alerts turned on<\/span>/);
  assert.match(html, /<span class="tile-label">Go-live events<\/span><strong class="stat tone-warn">&lt;script&gt;alert\(3\)&lt;\/script&gt;<\/strong><span class="sub">See Twitch<\/span>/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /<span class="tile-label">Push keys<\/span><strong class="stat">Ready<\/strong><span class="sub">made and kept by the Worker<\/span>/);
  assert.match(html, /<span class="tile-label">Last alert<\/span><strong class="stat">Nov 11, 3:00 PM<\/strong><span class="sub">10 sent, 2 gone<\/span>/);
  assert.match(html, /<h2 id="setup-title">Set up go-live alerts<\/h2>/);
  assert.match(html, /Saved here, sealed\. It’s never shown again\./);
  assert.match(html, /<input id="twitch-secret" type="password" name="secret" autocomplete="off" spellcheck="false" maxlength="64" required>/);
  assert.doesNotMatch(html, /Turn off go-live events/, 'no stop button for an unknown state');
  assert.match(html, /<input type="checkbox" name="confirm" value="1" required>/);
  assert.doesNotMatch(html, /<button[^>]*disabled/, 'setup and send are both available');
  assert.doesNotMatch(html, /needs a sign-in from the last 15 minutes/);
});

test('Live alerts shows what is missing, and disables what can\'t work yet', async () => {
  data.alerts = { keys: false, secretSource: null, subscribers: null, latest: null, events: null };
  const html = await (await get('/admin/alerts', STALE())).text();
  assert.match(html, /<strong class="stat">–<\/strong><span class="sub">Couldn’t be counted<\/span>/);
  assert.match(html, /<strong class="stat tone-warn">Unknown<\/strong><span class="sub">Save the Twitch app secret to check<\/span>/);
  assert.match(html, /<strong class="stat tone-warn">Not made<\/strong><span class="sub">made when you set up alerts<\/span>/);
  assert.match(html, /<strong class="stat">Never<\/strong><span class="sub">nothing sent yet<\/span>/);
  assert.match(html, /<button type="submit" disabled>Set up go-live alerts<\/button>/);
  assert.match(html, /<button type="submit" disabled>Send alert<\/button>/);
  assert.match(html, /<p>Not saved yet\.<\/p>/);
  assert.match(html, /Saving the secret needs a sign-in from the last 15 minutes[^<]*<a href="\/admin\/reauth\?next=%2Fadmin%2Falerts">Sign in again<\/a>/);
});

test('when go-live events are on, the page says so and offers to turn them off', async () => {
  data.alerts.events = { list: [{ id: 'old', status: 'authorization_revoked', createdAt: '2026-10-01T00:00:00Z' }, { id: 'e1', status: 'enabled', createdAt: '2026-11-01T00:00:00Z' }] };
  const html = await (await get('/admin/alerts')).text();
  assert.match(html, /<strong class="stat tone-ok">On<\/strong><span class="sub">Twitch tells the site the moment you go live<\/span>/);
  assert.match(html, /<h2 id="setup-title">Alerts are on<\/h2>/);
  assert.match(html, />Check setup again<\/button>/);
  assert.match(html, /<button class="ghost" type="submit">Turn off go-live events<\/button>/);
  const errored = { ...fixtures().alerts, events: { error: 'Twitch couldn’t be reached. <i>Try again</i>' } };
  data.alerts = errored;
  const unknown = await (await get('/admin/alerts')).text();
  assert.match(unknown, /<strong class="stat tone-warn">Unknown<\/strong><span class="sub">Twitch couldn’t be reached\. &lt;i&gt;Try again&lt;\/i&gt;<\/span>/);
});

test('the Twitch secret is saved with a fresh sign-in, never shown back, and logged without it', async () => {
  const secret = 'abcdefghijklmnopqrst0123456789';
  const response = await post('/admin/alerts', { _csrf: ME().csrf, do: 'secret', secret });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<p class="notice" role="status">Twitch app secret saved\.<\/p>/);
  assert.ok(!html.includes(secret), 'the secret is in no response');
  assert.deepEqual(writes('/alerts/').map((call) => [call.path, call.body]), [['/alerts/secret', { secret }]]);
  const audit = await auditRows('alerts.');
  assert.deepEqual(audit, [{ action: 'alerts.secret', target: 'twitch app secret', detail: null }]);
  assert.ok(!JSON.stringify(audit).includes(secret));

  const bad = 'not-a-valid-twitch-secret!';
  const refused = await post('/admin/alerts', { _csrf: ME().csrf, do: 'secret', secret: bad });
  assert.equal(refused.status, 400);
  const refusedHtml = await refused.text();
  assert.match(refusedHtml, /<p class="notice bad" role="alert">A Twitch client secret is 20 to 64 letters and numbers\.<\/p>/);
  assert.ok(!refusedHtml.includes(bad), 'a refused secret isn\'t echoed either');
  assert.equal((await auditRows('alerts.')).length, 1, 'a refused secret is not logged');
});

test('saving the Twitch secret with a stale sign-in goes to sign in again, here or at the site Worker', async () => {
  const secret = 'staleSecretValue0123456789';
  const response = await post('/admin/alerts', { _csrf: STALE().csrf, do: 'secret', secret }, STALE());
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Falerts');
  assert.equal(writes('/alerts/').length, 0, 'no backend call');
  assert.ok(!(await response.text()).includes(secret));
  staleBackend = true;
  const backendStale = await post('/admin/alerts', { _csrf: ME().csrf, do: 'secret', secret });
  assert.equal(backendStale.status, 303);
  assert.equal(backendStale.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Falerts');
  assert.deepEqual(await auditRows('alerts.'), []);
});

test('an alert is only sent with the confirmation ticked, here as well as in the browser', async () => {
  const unticked = await post('/admin/alerts', { _csrf: ME().csrf, do: 'send', body: '  Live   on   YouTube  ' });
  assert.equal(unticked.status, 400);
  const html = await unticked.text();
  assert.match(html, /<p class="notice bad" role="alert">Tick “Send to every device now” to send an alert\.<\/p>/);
  assert.match(html, /name="body" maxlength="120" placeholder="Streaming now on Twitch\. Come hang out\." value="Live on YouTube"/, 'the message is kept');
  assert.equal(writes('/alerts/').length, 0, 'no backend call');

  const sent = await post('/admin/alerts', { _csrf: ME().csrf, do: 'send', body: `  Live   on   YouTube ${'x'.repeat(200)}`, confirm: '1' });
  assert.equal(sent.status, 200);
  assert.match(await sent.text(), /<p class="notice" role="status">Alert sent to 10 devices\. 2 turned alerts off and were removed\. 1 couldn’t be reached\.<\/p>/);
  const call = writes('/alerts/send')[0];
  assert.equal(call.body.body.length, 120);
  assert.match(call.body.body, /^Live on YouTube x+$/);
  assert.deepEqual(await auditRows('alerts.'), [{ action: 'alerts.send', target: 'every device', detail: JSON.stringify({ sent: 10, removed: 2, failed: 1 }) }]);

  data.alerts.keys = false;
  const noKeys = await post('/admin/alerts', { _csrf: ME().csrf, do: 'send', body: '', confirm: '1' });
  assert.match(await noKeys.text(), /The push keys haven’t been made yet\. Set up go-live alerts first\./);
  assert.equal((await auditRows('alerts.')).length, 1, 'a failed send is not logged');
});

test('setting up and turning off go-live events report what happened and are audited', async () => {
  const setup = await post('/admin/alerts', { _csrf: ME().csrf, do: 'setup' });
  assert.equal(setup.status, 200);
  const setupHtml = await setup.text();
  assert.match(setupHtml, /Set up\. Twitch is checking the site now, which takes a few seconds\./);
  assert.match(setupHtml, /<strong class="stat tone-warn">Waiting<\/strong>/);
  assert.match(setupHtml, />Turn off go-live events<\/button>/, 'waiting can be turned off');
  data.alerts.events = { list: [{ id: 'e1', status: 'enabled', createdAt: '2026-11-12T16:00:00Z' }] };
  assert.match(await (await post('/admin/alerts', { _csrf: ME().csrf, do: 'setup' })).text(), /Alerts were already set up\. Everything checks out\./);
  const stop = await post('/admin/alerts', { _csrf: ME().csrf, do: 'stop' });
  assert.match(await stop.text(), /Go-live events are off\. Nobody will get an alert until you set them up again\./);
  const odd = await post('/admin/alerts', { _csrf: ME().csrf, do: 'boop' });
  assert.equal(odd.status, 400);
  assert.match(await odd.text(), /That action wasn’t recognised\./);
  assert.deepEqual((await auditRows('alerts.')).map((row) => [row.action, row.target, JSON.parse(row.detail)]), [
    ['alerts.setup', 'go-live events', { already: false }],
    ['alerts.setup', 'go-live events', { already: true }],
    ['alerts.stop', 'go-live events', { removed: 1 }]
  ]);
});

// ---------------------------------------------------------------------------- both

test('a write without the session\'s CSRF token is refused on both pages and reaches nothing', async () => {
  for (const [page, fields] of [
    ['/admin/keys', { do: 'clear', group: 'discord' }],
    ['/admin/alerts', { do: 'send', body: 'hi', confirm: '1' }],
    ['/admin/alerts', { do: 'secret', secret: 'abcdefghijklmnopqrst0123456789' }]
  ]) {
    assert.equal((await post(page, fields)).status, 403, `${page} without a token`);
    assert.equal((await post(page, { ...fields, _csrf: 'stolen' })).status, 403, `${page} with the wrong token`);
  }
  assert.equal(calls.filter((call) => call.method === 'POST').length, 0);
  assert.deepEqual(await auditRows(''), []);
});

test('when the site Worker can\'t answer, both pages load and say so', async () => {
  siteDown = true;
  const keys = await get('/admin/keys');
  assert.equal(keys.status, 200);
  const keysHtml = await keys.text();
  assert.equal(h1s(keysHtml), 1);
  assert.match(keysHtml, /<div class="state" role="alert">\s*<h2>The keys couldn’t be read<\/h2>/);
  assert.match(keysHtml, /Request <code>[^<]+<\/code>/);
  const alerts = await get('/admin/alerts');
  assert.equal(alerts.status, 200);
  const alertsHtml = await alerts.text();
  assert.equal(h1s(alertsHtml), 1);
  assert.match(alertsHtml, /The live alerts couldn’t be read/);
  assert.doesNotMatch(alertsHtml, /class="tiles"/);
  const failedSave = await post('/admin/keys', { _csrf: ME().csrf, do: 'clear', group: 'discord' });
  assert.equal(failedSave.status, 502);
  assert.match(await failedSave.text(), /The keys couldn’t be changed just now\./);
  const failedSend = await post('/admin/alerts', { _csrf: ME().csrf, do: 'send', confirm: '1' });
  assert.equal(failedSend.status, 502);
  assert.match(await failedSend.text(), /The site Worker couldn’t be reached\./);
  assert.deepEqual(await auditRows(''), []);
});
