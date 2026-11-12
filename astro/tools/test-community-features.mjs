// The boop counter, the guestbook and the admin security check, through the Worker's real routes.
//
// The guestbook is the only place a stranger's words become public, so most of this is about what
// must not happen: a message showing before it is approved, one running as HTML in the admin page,
// or a token from another form being accepted. The security check must not be skippable.

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/worker.js';
import { readEntry } from '../worker/src/guestbook.js';

const SITE = 'https://akasammythepuppy.me';
const context = { waitUntil() {}, passThroughOnException() {} };

// Just enough of D1 for the statements these routes use.
function database() {
  const state = { boops: 0, entries: [] };
  const prepare = (sql) => {
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      async first() {
        if (sql.startsWith('UPDATE counters')) state.boops += 1;
        return { value: state.boops };
      },
      async all() {
        if (sql.includes("status = 'approved'")) {
          return { results: state.entries.filter((entry) => entry.status === 'approved').map(({ name, message, created_at: date }) => ({ name, message, date })) };
        }
        return { results: state.entries.map(({ created_at: date, ...entry }) => ({ ...entry, date })) };
      },
      async run() {
        if (sql.startsWith('INSERT')) {
          const [id, name, message, created_at] = args;
          state.entries.push({ id, name, message, created_at, status: 'pending' });
        }
        if (sql.startsWith('UPDATE guestbook')) state.entries.find((entry) => entry.id === args[0]).status = 'approved';
        if (sql.startsWith('DELETE')) state.entries = state.entries.filter((entry) => entry.id !== args[0]);
      }
    };
    return statement;
  };
  return { state, prepare };
}

function setup(extra = {}) {
  const sent = [];
  return {
    sent,
    SITE_ORIGIN: SITE,
    TURNSTILE_SECRET_KEY: 'secret',
    REPORT_TO: 'owner@example.com',
    SITE_DB: database(),
    REPORT_EMAIL: { send: async (message) => { sent.push(message); return { messageId: 'id' }; } },
    ...extra
  };
}

function turnstile({ success = true, action = 'guestbook', hostname = 'akasammythepuppy.me', status = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: init?.body });
    return Response.json({ success, hostname, action }, { status });
  };
  return calls;
}

const call = (env, path, init = {}) => worker.fetch(new Request(`${SITE}${path}`, {
  ...init,
  headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', ...init.headers }
}), env, context);
const sign = (env, body) => call(env, '/api/guestbook', { method: 'POST', body: JSON.stringify(body) });
const entry = (extra = {}) => ({ name: 'Rusty', message: 'Lovely site, thanks for making it!', ageConfirmed: true, token: 'browser-token', ...extra });

test('boops count up, and only from this site', async () => {
  const env = setup();
  assert.deepEqual(await (await call(env, '/api/boop', { method: 'POST' })).json(), { boops: 1 });
  assert.deepEqual(await (await call(env, '/api/boop', { method: 'POST' })).json(), { boops: 2 });
  const stranger = await call(env, '/api/boop', { method: 'POST', headers: { origin: 'https://example.com' } });
  assert.equal(stranger.status, 403);
  assert.equal(env.SITE_DB.state.boops, 2);
});

test('reading the total is cached and changes nothing', async () => {
  const env = setup();
  const response = await call(env, '/api/boop');
  assert.deepEqual(await response.json(), { boops: 0 });
  assert.match(response.headers.get('cache-control'), /max-age=30/);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
});

test('too many boops are refused, and nobody is identified', async () => {
  let key;
  const env = setup({ BOOP_LIMIT: { limit: async (input) => { key = input.key; return { success: false }; } } });
  const response = await call(env, '/api/boop', { method: 'POST' });
  assert.equal(response.status, 429);
  assert.match(key, /^[0-9a-f]{32}$/, 'the limiter gets a hash, not the address');
  assert.equal(env.SITE_DB.state.boops, 0);
});

test('a new message waits, and tells Sammy', async () => {
  turnstile();
  const env = setup();
  const response = await sign(env, entry());
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(env.SITE_DB.state.entries[0].status, 'pending');
  assert.deepEqual(await (await call(env, '/api/guestbook')).json(), { entries: [] }, 'nothing public until approved');
  assert.match(env.sent[0].text, /Lovely site/);
  assert.equal(env.sent[0].from.email, 'noreply-form@foulfoxhacks.dev');
});

test('an approved message is public, with no id or status', async () => {
  turnstile();
  const env = setup();
  await sign(env, entry());
  env.SITE_DB.state.entries[0].status = 'approved';
  const { entries } = await (await call(env, '/api/guestbook')).json();
  assert.deepEqual(Object.keys(entries[0]).sort(), ['date', 'message', 'name']);
});

test('no IP address is stored with a message', async () => {
  turnstile();
  const env = setup();
  await sign(env, entry());
  assert.doesNotMatch(JSON.stringify(env.SITE_DB.state.entries), /203\.0\.113\.9/);
});

const refused = {
  'a failed challenge': [{ success: false }, 403],
  'a token from the report form': [{ action: 'report' }, 403],
  'a token from another site': [{ hostname: 'example.com' }, 403],
  'Turnstile being down': [{ status: 500 }, 503]
};
for (const [name, [answer, status]] of Object.entries(refused)) {
  test(`${name} stores nothing`, async () => {
    turnstile(answer);
    const env = setup();
    assert.equal((await sign(env, entry())).status, status);
    assert.equal(env.SITE_DB.state.entries.length, 0);
    assert.equal(env.sent.length, 0);
  });
}

test('each field is checked before Turnstile is asked', async () => {
  const calls = turnstile();
  const response = await sign(setup(), entry({ message: 'x' }));
  assert.deepEqual(await response.json(), { error: 'invalid', fields: ['message'] });
  assert.equal(calls.length, 0);
  const invalid = (extra) => readEntry(entry(extra)).invalid ?? [];
  assert.deepEqual(invalid({}), []);
  assert.deepEqual(invalid({ name: '   ' }), ['name']);
  assert.deepEqual(invalid({ name: 'x'.repeat(41) }), ['name']);
  assert.deepEqual(invalid({ message: 'x'.repeat(501) }), ['message']);
  assert.deepEqual(invalid({ ageConfirmed: false }), ['ageConfirmed']);
});

test('only this site can sign, and too many are refused', async () => {
  turnstile();
  assert.equal((await call(setup(), '/api/guestbook', { method: 'POST', body: '{}', headers: { origin: 'https://example.com' } })).status, 403);
  const limited = setup({ GUESTBOOK_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal((await sign(limited, entry())).status, 429);
});

test('a database failure is a clean 503, never a crash', async () => {
  turnstile();
  const broken = setup({ SITE_DB: { prepare() { throw Error('no such table'); } } });
  for (const [path, init] of [['/api/boop', {}], ['/api/boop', { method: 'POST' }], ['/api/guestbook', {}]]) {
    const response = await call(broken, path, init);
    assert.equal(response.status, 503, path);
    assert.deepEqual(await response.json(), { error: 'unavailable' });
  }
  assert.equal((await sign(broken, entry())).status, 503);
  assert.equal(broken.sent.length, 0, 'nothing is emailed for a message that was not saved');
});

const adminEnv = (extra = {}) => ({
  ...setup(),
  ADMIN_GRANTS: { get: async () => '1', put: async () => {}, delete: async () => {} },
  ADMIN_SESSION_KEY: 'k'.repeat(48),
  ADMIN_GRANT_KEY: 'ab'.repeat(32),
  ADMIN_GITHUB_CLIENT_ID: 'client',
  ADMIN_GITHUB_CLIENT_SECRET: 'secret',
  ADMIN_POLLER_TOKEN: 'p'.repeat(48),
  ...extra
});
const admin = (env, path, init = {}) => worker.fetch(new Request(`${SITE}${path}`, init), env, context);
const form = (token) => {
  const body = new FormData();
  if (token) body.set('cf-turnstile-response', token);
  return { method: 'POST', body };
};

test('signing in starts at the security check, with the real Ray ID', async () => {
  const response = await admin(adminEnv(), '/admin/', { headers: { 'cf-ray': 'abc123-CLE' } });
  const html = await response.text();
  assert.match(html, /<h1>Security check<\/h1>/);
  assert.match(html, /data-action="admin"/);
  assert.match(html, /abc123-CLE/);
  assert.match(html, /Protected by Cloudflare Turnstile/);
  const policy = response.headers.get('content-security-policy');
  assert.match(policy, /script-src https:\/\/challenges\.cloudflare\.com/);
  assert.doesNotMatch(policy, /unsafe-eval|script-src 'unsafe-inline'/);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
});

test('the security check cannot be skipped', async () => {
  turnstile({ action: 'admin' });
  const env = adminEnv();
  const direct = await admin(env, '/admin/login');
  assert.equal(direct.status, 303);
  assert.equal(direct.headers.get('location'), '/admin/', 'a plain visit goes back to the check');

  const noToken = await admin(env, '/admin/login', form());
  assert.equal(noToken.status, 403);
  assert.match(await noToken.text(), /didn’t finish/);
});

test('a token from another form does not open the admin area', async () => {
  turnstile({ action: 'report' });
  const response = await admin(adminEnv(), '/admin/login', form('token'));
  assert.equal(response.status, 403);
  assert.doesNotMatch(response.headers.get('location') ?? '', /github\.com/);
});

test('passing the check goes on to GitHub', async () => {
  turnstile({ action: 'admin' });
  const response = await admin(adminEnv(), '/admin/login', form('token'));
  assert.equal(response.status, 303);
  assert.match(response.headers.get('location'), /^https:\/\/github\.com\/login\/oauth\/authorize/);
});

test('Turnstile being down keeps the door shut, and says so', async () => {
  turnstile({ status: 500 });
  const response = await admin(adminEnv(), '/admin/login', form('token'));
  assert.equal(response.status, 503);
  assert.match(await response.text(), /could not be reached/);
});

test('the guestbook admin pages need a session', async () => {
  const env = adminEnv();
  for (const [path, method] of [['/admin/guestbook', 'GET'], ['/admin/guestbook/approve/x', 'POST'], ['/admin/guestbook/delete/x', 'POST']]) {
    const response = await admin(env, path, { method });
    assert.equal(response.status, 303, path);
    assert.equal(response.headers.get('location'), '/admin/');
  }
  // The console moderates through the site Worker's backend (admin-connections.js, backendRequest),
  // which answers nothing without a session either. How a message is shown, escaped, is the
  // console's, and is tested in admin/tools/test-built.mjs.
  for (const [path, method] of [['/guestbook', 'GET'], ['/guestbook/approve', 'POST'], ['/guestbook/delete', 'POST']]) {
    const response = await worker.fetch(new Request(`https://admin-backend.internal${path}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '{"id":"x"}' : undefined }), env, context);
    assert.equal(response.status, 401, path);
  }
});
