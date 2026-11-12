// The admin surface holds live platform credentials, so every way in that should be closed is
// asserted closed here rather than reasoned about. The Worker is imported directly and driven
// with a stub KV namespace and a stub fetch, so these run offline in milliseconds.

import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/src/worker.js';
import { PLATFORMS } from '../worker/src/admin-connections.js';
import { overviewPage } from '../worker/src/admin-ui.js';

const SITE = 'https://akasammythepuppy.me';
const POLLER_TOKEN = 'p'.repeat(48);

function kv() {
  const store = new Map();
  return {
    store,
    get: async (key) => (store.has(key) ? store.get(key) : null),
    put: async (key, value) => { store.set(key, value); },
    delete: async (key) => { store.delete(key); }
  };
}

function stubEnv(overrides = {}) {
  return {
    ADMIN_GRANTS: kv(),
    ADMIN_SESSION_KEY: 's'.repeat(48),
    ADMIN_GRANT_KEY: 'a1'.repeat(32),
    ADMIN_GITHUB_CLIENT_ID: 'gh-client',
    ADMIN_GITHUB_CLIENT_SECRET: 'gh-secret',
    ADMIN_POLLER_TOKEN: POLLER_TOKEN,
    // The overview asks the live feed, which would otherwise reach tiktok.com from a unit test.
    TIKTOK_LIVE: false,
    TIKTOK_CLIENT_KEY: 'tt-key',
    TIKTOK_CLIENT_SECRET: 'tt-secret',
    TWITCH_CLIENT_ID: 'tw-id',
    TWITCH_CLIENT_SECRET: 'tw-secret',
    KICK_CLIENT_ID: 'kick-id',
    KICK_CLIENT_SECRET: 'kick-secret',
    INSTAGRAM_CLIENT_ID: 'meta-app-id',
    INSTAGRAM_CLIENT_SECRET: 'meta-app-secret',
    INSTAGRAM_LOGIN_CONFIG_ID: '1839787597223215',
    INSTAGRAM_API_VERSION: 'v26.0',
    ASSETS: {fetch: async () => new Response('<!doctype html>', {headers: {'content-type': 'text/html'}})},
    ...overrides,
    ...(overrides.SITE_DB ? {SITE_DB: withConsoleTables(overrides.SITE_DB)} : {})
  };
}

// The session and audit tables (worker/src/admin-console.js) on top of whatever D1 stand-in a test
// supplies, so a test about settings or backups still has working sessions.
function withConsoleTables(db) {
  const sessions = db.sessions ?? new Map();
  const auditRows = db.auditRows ?? [];
  return {
    ...db,
    sessions,
    auditRows,
    prepare(sql) {
      if (!/admin_sessions|audit_log/.test(sql)) return db.prepare(sql);
      let args = [];
      const statement = {
        bind: (...values) => { args = values; return statement; },
        first: async () => (/FROM admin_sessions/.test(sql) ? sessions.get(args[0]) ?? null : null),
        all: async () => ({results: []}),
        run: async () => {
          if (/INSERT INTO admin_sessions/.test(sql)) sessions.set(args[0], {sid: args[0], login: args[1], via: args[2], last_seen_at: args[4], revoked_at: null});
          else if (/SET revoked_at/.test(sql)) { const row = sessions.get(args[2]); if (row && !row.revoked_at) row.revoked_at = args[0]; }
          else if (/SET last_seen_at/.test(sql)) { const row = sessions.get(args[1]); if (row) row.last_seen_at = args[0]; }
          else if (/INSERT INTO audit_log/.test(sql)) auditRows.push({actor: args[1], via: args[2], action: args[3], target: args[4], detail: args[5]});
          return {meta: {changes: 1}};
        }
      };
      return statement;
    }
  };
}

// Every upstream call the module makes, answered from a table. Anything unexpected throws, so a
// test cannot accidentally pass by reaching the real internet.
function stubFetch({githubLogin = 'foulfoxhacks', token = {}, identity, tokenStatus = 200, githubToken, instagramIdentity = 'akasammythepuppy', instagramScopes = ['instagram_basic']} = {}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({url, method: init.method || 'GET', body: init.body ? String(init.body) : null, userAgent: new Headers(init.headers).get('user-agent')});
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
    if (url.startsWith('https://github.com/login/oauth/access_token')) return githubToken ? githubToken() : reply({access_token: 'gh-token'});
    if (url.startsWith('https://api.github.com/user')) return reply({login: githubLogin});
    if (url.startsWith('https://graph.facebook.com/v26.0/oauth/access_token')) {
      return reply({access_token: 'ig-system-access', token_type: 'bearer'});
    }
    if (url.startsWith('https://graph.facebook.com/v26.0/debug_token')) {
      return reply({data: {
        app_id: 'meta-app-id', is_valid: true, type: 'SYSTEM_USER', expires_at: 0,
        scopes: instagramScopes,
        granular_scopes: [{scope: 'instagram_basic', target_ids: ['17800000000000000']}]
      }});
    }
    if (url.startsWith('https://graph.facebook.com/v26.0/17800000000000000')) {
      return reply({id: '17800000000000000', username: instagramIdentity});
    }
    if (url.startsWith('https://open.tiktokapis.com/v2/oauth/token')) {
      return reply(tokenStatus === 200 ? {
        access_token: 'tt-access', refresh_token: 'tt-refresh',
        scope: PLATFORMS.tiktok.scopes.join(','), expires_in: 86400, refresh_expires_in: 365 * 86400,
        ...token
      } : {error: 'invalid_grant', error_description: 'refresh token expired'}, tokenStatus);
    }
    if (url.startsWith('https://open.tiktokapis.com/v2/user/info')) {
      return reply({data: {user: {username: identity ?? 'akasammythepuppy', open_id: 'open'}}});
    }
    if (url.startsWith('https://id.twitch.tv/oauth2/token')) {
      return reply({access_token: 'tw-access', refresh_token: 'tw-refresh', scope: 'moderator:read:followers', expires_in: 14400});
    }
    if (url.startsWith('https://api.twitch.tv/helix/users')) return reply({data: [{login: identity ?? 'akasammythepuppy'}]});
    throw new Error(`unexpected upstream call: ${url}`);
  };
  return {calls, restore: () => { globalThis.fetch = previous; }};
}

const get = (path, {env, cookie, headers = {}} = {}) =>
  worker.fetch(new Request(`${SITE}${path}`, {headers: {...(cookie ? {cookie} : {}), ...headers}}), env);
const post = (path, {env, cookie} = {}) =>
  worker.fetch(new Request(`${SITE}${path}`, {method: 'POST', headers: cookie ? {cookie} : {}}), env);

const cookieValue = (response, name) => (response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''])
  .map((line) => line.split(';')[0])
  .find((pair) => pair.startsWith(`${name}=`))?.slice(name.length + 1);

// Completes the GitHub sign-in and returns the session cookie header.
async function signIn(env, {githubLogin = 'foulfoxhacks'} = {}) {
  const upstream = stubFetch({githubLogin});
  try {
    const start = await get('/admin/login', {env});
    const state = cookieValue(start, 'admin_oauth_state');
    const done = await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
    const session = cookieValue(done, 'admin_session');
    return {status: done.status, session: session ? `admin_session=${session}` : null, state};
  } finally { upstream.restore(); }
}

test('the admin surface is never cached and never indexed', async () => {
  const env = stubEnv();
  for (const path of ['/admin/', '/admin/nope', '/admin/api/grant/tiktok']) {
    const response = await get(path, {env});
    assert.equal(response.headers.get('cache-control'), 'no-store', `${path}: must not be cacheable`);
    assert.match(response.headers.get('x-robots-tag'), /noindex/, `${path}: must not be indexable`);
  }
});

test('an unconfigured deployment switches the admin surface off and says what is missing', async () => {
  const env = stubEnv({ADMIN_GRANTS: undefined, ADMIN_GRANT_KEY: undefined});
  const response = await get('/admin/', {env});
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.match(body, /ADMIN_GRANTS/);
  assert.match(body, /ADMIN_GRANT_KEY/);
  // The point of degrading rather than failing: the existing pipeline is untouched until setup.
  assert.match(body, /keeps using its GitHub Actions secrets/);
});

test('without a session there is a sign-in page and nothing else', async () => {
  const env = stubEnv();
  const landing = await get('/admin/', {env});
  assert.equal(landing.status, 200);
  assert.match(await landing.text(), /Sign in with GitHub/);
  // Every other route bounces rather than acting.
  for (const path of ['/admin/connect/tiktok', '/admin/disconnect/tiktok', '/admin/oauth/tiktok/callback?code=x&state=y']) {
    assert.equal((await post(path, {env})).status, 303, `${path}: must not act without a session`);
  }
  assert.equal(env.ADMIN_GRANTS.store.size, 0, 'nothing may be written without a session');
});

test('sign-in requires the one permitted GitHub account', async () => {
  const refused = await signIn(stubEnv(), {githubLogin: 'someone-else'});
  assert.equal(refused.status, 403);
  assert.equal(refused.session, null, 'no session may be issued for another account');

  const allowed = await signIn(stubEnv());
  assert.equal(allowed.status, 303);
  assert.ok(allowed.session, 'the permitted account gets a session');
});

test('sign-in refuses a mismatched or replayed state', async () => {
  const env = stubEnv();
  const upstream = stubFetch();
  try {
    const start = await get('/admin/login', {env});
    const state = cookieValue(start, 'admin_oauth_state');

    // Cookie and query disagree: a code delivered to a browser that did not start the flow.
    assert.equal((await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: 'admin_oauth_state=other'})).status, 400);
    // No cookie at all.
    assert.equal((await get(`/admin/callback?code=abc&state=${state}`, {env})).status, 400);
    // A state the Worker never issued.
    assert.equal((await get('/admin/callback?code=abc&state=invented', {env, cookie: 'admin_oauth_state=invented'})).status, 400);

    // Consumed once, then gone.
    assert.equal((await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`})).status, 303);
    assert.equal((await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`})).status, 400, 'a state must not be reusable');
  } finally { upstream.restore(); }
});

test('a tampered or expired session is no session', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const [name, value] = session.split('=');
  const [payload, signature] = value.split('.');

  const flip = (text) => text.slice(0, -2) + (text.at(-2) === 'a' ? 'b' : 'a') + text.at(-1);
  for (const [label, cookie] of [
    ['a rewritten payload', `${name}=${flip(payload)}.${signature}`],
    ['a rewritten signature', `${name}=${payload}.${flip(signature)}`],
    ['no signature at all', `${name}=${payload}`],
    ['an unsigned payload', `${name}=${Buffer.from(JSON.stringify({login: 'foulfoxhacks', exp: 9e9})).toString('base64url')}`]
  ]) {
    const response = await get('/admin/', {env, cookie});
    assert.match(await response.text(), /Sign in with GitHub/, `${label}: must not be accepted`);
  }

  // An expired but correctly signed session is also refused.
  const expired = await signIn(stubEnv({ADMIN_SESSION_KEY: env.ADMIN_SESSION_KEY}));
  const stale = `admin_session=${Buffer.from(JSON.stringify({login: 'foulfoxhacks', exp: Math.floor(Date.now() / 1000) - 10})).toString('base64url')}.x`;
  assert.match(await (await get('/admin/', {env, cookie: stale})).text(), /Sign in with GitHub/);
  assert.ok(expired.session);
});

test('connecting is a POST, and it asks for the scopes the platform is missing', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);

  // A GET cannot start a flow, so a link or a prefetch cannot.
  assert.equal((await get('/admin/connect/tiktok', {env, cookie: session})).headers.get('location'), '/admin/connections');

  const start = await post('/admin/connect/tiktok', {env, cookie: session});
  assert.equal(start.status, 303);
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.origin + authorize.pathname, 'https://www.tiktok.com/v2/auth/authorize/');
  assert.equal(authorize.searchParams.get('client_key'), 'tt-key');
  assert.equal(authorize.searchParams.get('scope'), 'user.info.basic,user.info.profile,user.info.stats,video.list');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${SITE}/admin/oauth/tiktok/callback`);
  assert.ok(authorize.searchParams.get('state'));
});

test('a platform whose client credentials are absent says so instead of starting a flow', async () => {
  const env = stubEnv({TIKTOK_CLIENT_SECRET: undefined});
  const {session} = await signIn(env);
  const response = await post('/admin/connect/tiktok', {env, cookie: session});
  assert.match(decodeURIComponent(response.headers.get('location')), /TIKTOK_CLIENT_SECRET is not set/);
});

test('Kick is asked for with PKCE', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const start = await post('/admin/connect/kick', {env, cookie: session});
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.match(authorize.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
});

async function beginConnect(env, session, platform = 'tiktok') {
  const start = await post(`/admin/connect/${platform}`, {env, cookie: session});
  return new URL(start.headers.get('location')).searchParams.get('state');
}


test('Instagram uses Meta Unified Login and stores a verified system-user grant', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);

  const start = await post('/admin/connect/instagram', {env, cookie: session});
  assert.equal(start.status, 303);
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.origin + authorize.pathname, 'https://www.facebook.com/dialog/oauth');
  assert.equal(authorize.searchParams.get('client_id'), 'meta-app-id');
  assert.equal(authorize.searchParams.get('config_id'), '1839787597223215');
  assert.equal(authorize.searchParams.get('response_type'), 'code');
  assert.equal(authorize.searchParams.get('override_default_response_type'), 'true');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${SITE}/admin/oauth/instagram/callback`);
  assert.ok(authorize.searchParams.get('state'));
  assert.equal(authorize.searchParams.has('scope'), false, 'the configuration, not a scope query, controls permissions');

  const upstream = stubFetch();
  try {
    const callback = await get(`/admin/oauth/instagram/callback?code=one-use-code&state=${authorize.searchParams.get('state')}`, {
      env, cookie: `admin_oauth_state=${authorize.searchParams.get('state')}; ${session}`
    });
    assert.equal(callback.headers.get('location'), '/admin/connections?connected=instagram');
    assert.ok(upstream.calls.some(call => call.url.startsWith('https://graph.facebook.com/v26.0/oauth/access_token')));
    assert.ok(upstream.calls.some(call => call.url.startsWith('https://graph.facebook.com/v26.0/debug_token')));
    assert.ok(upstream.calls.some(call => call.url.includes('/17800000000000000?fields=id%2Cusername')));
  } finally { upstream.restore(); }

  const stored = await env.ADMIN_GRANTS.get('grant:instagram');
  assert.doesNotMatch(stored, /ig-system-access|meta-app-secret|akasammythepuppy/);
  const grant = await get('/admin/api/grant/instagram', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}});
  assert.equal(grant.status, 200);
  const body = await grant.json();
  assert.equal(body.accessToken, 'ig-system-access');
  assert.equal(body.identity, 'akasammythepuppy');
  assert.equal(body.accountId, '17800000000000000');
  assert.equal(body.tokenType, 'SYSTEM_USER');
  assert.deepEqual(body.scopes, ['instagram_basic']);
  assert.ok(!('refreshToken' in body));
});

test('Instagram rejects a different account and a token missing instagram_basic', async () => {
  for (const [label, options, expected] of [
    ['wrong Instagram identity', {instagramIdentity: 'not-sammy'}, /expected account @akasammythepuppy/],
    ['missing Instagram permission', {instagramScopes: []}, /missing instagram_basic/]
  ]) {
    const env = stubEnv();
    const {session} = await signIn(env);
    const state = await beginConnect(env, session, 'instagram');
    const upstream = stubFetch(options);
    try {
      const response = await get(`/admin/oauth/instagram/callback?code=c&state=${state}`, {
        env, cookie: `admin_oauth_state=${state}; ${session}`
      });
      assert.match(decodeURIComponent(response.headers.get('location')), expected, label);
    } finally { upstream.restore(); }
    assert.equal(await env.ADMIN_GRANTS.get('grant:instagram'), null, `${label}: nothing may be stored`);
  }
});

test('a grant is stored only when its scopes and its account both check out', async () => {
  for (const [label, options, expected] of [
    ['a consent screen completed on the wrong account', {identity: 'someone-else'}, /completed as "someone-else"/],
    ['a grant missing the scope it was asked for', {token: {scope: 'user.info.basic,video.list'}}, /missing user\.info\.profile, user\.info\.stats/],
    ['a token endpoint that refuses', {tokenStatus: 400}, /refresh token expired/]
  ]) {
    const env = stubEnv();
    const {session} = await signIn(env);
    const state = await beginConnect(env, session);
    const upstream = stubFetch(options);
    try {
      const response = await get(`/admin/oauth/tiktok/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
      assert.match(decodeURIComponent(response.headers.get('location')), expected, label);
    } finally { upstream.restore(); }
    assert.equal(await env.ADMIN_GRANTS.get('grant:tiktok'), null, `${label}: nothing may be stored`);
  }
});

test('a callback with the wrong state stores nothing', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const state = await beginConnect(env, session);
  const upstream = stubFetch();
  try {
    const response = await get(`/admin/oauth/tiktok/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=tampered; ${session}`});
    assert.match(decodeURIComponent(response.headers.get('location')), /state did not match/);
  } finally { upstream.restore(); }
  assert.equal(await env.ADMIN_GRANTS.get('grant:tiktok'), null);
});

test('the platform refusing consent is reported rather than swallowed', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const state = await beginConnect(env, session);
  const response = await get(`/admin/oauth/tiktok/callback?error=access_denied&error_description=User+cancelled&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
  assert.match(decodeURIComponent(response.headers.get('location')), /TikTok: User cancelled/);
});

async function connect(env, session, platform = 'tiktok', options = {}) {
  const state = await beginConnect(env, session, platform);
  const upstream = stubFetch(options);
  try {
    return await get(`/admin/oauth/${platform}/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
  } finally { upstream.restore(); }
}

test('a verified grant is stored encrypted and shows as connected', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const done = await connect(env, session);
  assert.equal(done.headers.get('location'), '/admin/connections?connected=tiktok');

  const stored = await env.ADMIN_GRANTS.get('grant:tiktok');
  assert.doesNotMatch(stored, /tt-access|tt-refresh|akasammythepuppy/, 'a grant must not be readable from the namespace');
  assert.match(stored, /"iv"/, 'and must be sealed rather than merely encoded');

  const dashboard = await get('/admin/connections', {env, cookie: session});
  const body = await dashboard.text();
  assert.match(body, /TikTok <span class="tag connected">/);
  assert.match(body, /user\.info\.stats/);
  assert.doesNotMatch(body, /tt-access|tt-refresh/, 'the page must never print a token');
});

test('the poller route requires its own token and never hands back the refresh token', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  await connect(env, session);

  assert.equal((await get('/admin/api/grant/tiktok', {env})).status, 401);
  assert.equal((await get('/admin/api/grant/tiktok', {env, headers: {authorization: 'Bearer wrong'}})).status, 401);
  assert.equal((await get('/admin/api/grant/tiktok', {env, headers: {authorization: `Bearer ${POLLER_TOKEN.slice(0, -1)}x`}})).status, 401);
  // A browser session is not a machine credential.
  assert.equal((await get('/admin/api/grant/tiktok', {env, cookie: session})).status, 401);

  const response = await get('/admin/api/grant/tiktok', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.accessToken, 'tt-access');
  assert.equal(body.identity, 'akasammythepuppy');
  assert.deepEqual(body.scopes, PLATFORMS.tiktok.scopes);
  assert.ok(!('refreshToken' in body), 'the refresh token must never leave the Worker');
  assert.doesNotMatch(JSON.stringify(body), /tt-refresh/);
});

test('an unconnected or unknown platform is a clear answer, not an empty token', async () => {
  const env = stubEnv();
  const authorization = `Bearer ${POLLER_TOKEN}`;
  const missing = await get('/admin/api/grant/twitch', {env, headers: {authorization}});
  assert.equal(missing.status, 409);
  assert.equal((await missing.json()).error, 'not_connected');
  assert.equal((await get('/admin/api/grant/myspace', {env, headers: {authorization}})).status, 404);
  assert.equal((await get('/admin/api/grant/tiktok', {env: stubEnv({ADMIN_POLLER_TOKEN: 'short'}), headers: {authorization}})).status, 503);
});

// Seals a fixture the way the Worker does, which also pins the stored format: the test would
// fail if the Worker changed how it writes a grant without this being updated deliberately.
async function sealGrant(env, value) {
  const raw = Uint8Array.from(env.ADMIN_GRANT_KEY.match(/../g).map((byte) => Number.parseInt(byte, 16)));
  const key = await crypto.subtle.importKey('raw', raw, {name: 'AES-GCM'}, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(value)));
  const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
  return JSON.stringify({v: 1, iv: b64(iv), data: b64(data)});
}

test('a token near expiry is refreshed once, and a token with hours left is left alone', async () => {
  // This is the case the route exists for: a Twitch user token lasts about four hours, so the
  // credential has to be renewed by something that runs, not by someone pasting a secret.
  const env = stubEnv();
  const authorization = `Bearer ${POLLER_TOKEN}`;
  const base = {
    accessToken: 'tw-old', refreshToken: 'tw-refresh', scopes: ['moderator:read:followers'],
    identity: 'akasammythepuppy', refreshExpiresAt: null, refreshedAt: '2026-10-01T00:00:00.000Z'
  };

  await env.ADMIN_GRANTS.put('grant:twitch', await sealGrant(env, {...base, expiresAt: new Date(Date.now() + 4 * 3600_000).toISOString()}));
  let upstream = stubFetch();
  try {
    const response = await get('/admin/api/grant/twitch', {env, headers: {authorization}});
    assert.equal((await response.json()).accessToken, 'tw-old');
    assert.equal(upstream.calls.length, 0, 'a token with hours left must not be rotated');
  } finally { upstream.restore(); }

  await env.ADMIN_GRANTS.put('grant:twitch', await sealGrant(env, {...base, expiresAt: new Date(Date.now() + 60_000).toISOString()}));
  upstream = stubFetch();
  try {
    const response = await get('/admin/api/grant/twitch', {env, headers: {authorization}});
    const body = await response.json();
    assert.equal(body.accessToken, 'tw-access', 'a token inside the margin is refreshed before it is handed over');
    assert.equal(body.identity, 'akasammythepuppy', 'the verified account survives a refresh');
    assert.ok(!('refreshToken' in body));
    assert.equal(upstream.calls.filter((call) => call.url.startsWith('https://id.twitch.tv/oauth2/token')).length, 1, 'refreshed exactly once');
    assert.match(upstream.calls[0].body, /grant_type=refresh_token/);

    // The refreshed token is persisted, so the next request does not rotate again.
    const second = stubFetch();
    try {
      assert.equal((await (await get('/admin/api/grant/twitch', {env, headers: {authorization}})).json()).accessToken, 'tw-access');
      assert.equal(second.calls.length, 0, 'the refreshed token must have been stored');
    } finally { second.restore(); }
  } finally { upstream.restore(); }
});

test('a grant whose refresh credential has lapsed is reported as expired rather than retried forever', async () => {
  const env = stubEnv();
  await env.ADMIN_GRANTS.put('grant:tiktok', await sealGrant(env, {
    accessToken: 'tt-old', refreshToken: 'tt-refresh', scopes: PLATFORMS.tiktok.scopes, identity: 'akasammythepuppy',
    expiresAt: new Date(Date.now() - 1000).toISOString(), refreshExpiresAt: new Date(Date.now() - 1000).toISOString()
  }));
  const upstream = stubFetch({tokenStatus: 400});
  try {
    const response = await get('/admin/api/grant/tiktok', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}});
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'refresh_failed');
  } finally { upstream.restore(); }

  const {session} = await signIn(env);
  assert.match(await (await get('/admin/connections', {env, cookie: session})).text(), /tag expired|tag expiring/);
});

test('forgetting a grant removes it', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  await connect(env, session);
  assert.ok(await env.ADMIN_GRANTS.get('grant:tiktok'));

  assert.equal((await get('/admin/disconnect/tiktok', {env, cookie: session})).headers.get('location'), '/admin/connections');
  assert.ok(await env.ADMIN_GRANTS.get('grant:tiktok'), 'a GET must not delete anything');

  const response = await post('/admin/disconnect/tiktok', {env, cookie: session});
  assert.match(decodeURIComponent(response.headers.get('location')), /falls back to its Actions secret/);
  assert.equal(await env.ADMIN_GRANTS.get('grant:tiktok'), null);
});

test('a grant sealed with a different key is reported, not treated as connected', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  await connect(env, session);
  const rotated = {...env, ADMIN_GRANT_KEY: 'b2'.repeat(32)};
  assert.match(await (await get('/admin/connections', {env: rotated, cookie: session})).text(), /could not be decrypted/);
  assert.equal((await get('/admin/api/grant/tiktok', {env: rotated, headers: {authorization: `Bearer ${POLLER_TOKEN}`}})).status, 409);
});

test('every platform declares what it needs and whether its endpoints are proven', () => {
  for (const [id, definition] of Object.entries(PLATFORMS)) {
    for (const field of ['label', 'account', 'authorize', 'token', 'clientIdParam', 'clientIdVar', 'clientSecretVar', 'why']) {
      assert.ok(definition[field], `${id} is missing ${field}`);
    }
    assert.ok(definition.scopes.length, `${id} requests no scopes`);
    assert.match(definition.authorize, /^https:\/\//);
    assert.match(definition.token, /^https:\/\//);
    assert.ok(definition.identity?.url && definition.identity?.pick, `${id} has no account check, so a grant for the wrong account could be stored`);
    // An unproven entry has to say so and say how to confirm it, rather than looking settled.
    if (!definition.proven) assert.ok(definition.confirm?.length > 60, `${id}: say what still needs confirming`);
  }
});

test('the admin pages carry a policy a credential page should have', async () => {
  const env = stubEnv();
  const policy = (await get('/admin/', {env})).headers.get('content-security-policy');
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'none'/, 'there is no script on this page and none should be allowed');
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /base-uri 'none'/);
  assert.match(policy, /img-src 'self'(;|$)/, 'images come from this site only');
  // Every Connect button is a form that redirects to a consent screen, and a browser applies
  // form-action to that redirect, so each authorize origin has to be named.
  for (const definition of Object.values(PLATFORMS)) {
    assert.ok(policy.includes(new URL(definition.authorize).origin), `${definition.label}: its consent screen must be a permitted form target`);
  }
  assert.equal((await get('/admin/', {env})).headers.get('x-frame-options'), 'DENY');
});

test('the Sign in with GitHub form may follow its redirect to GitHub', async () => {
  // The sign-in button is a form too. With GitHub missing from form-action, Chrome blocked the
  // redirect and the button silently did nothing. Check against where /admin/login actually sends
  // the browser, so the policy cannot drift from the sign-in code again.
  const env = stubEnv();
  const page = await get('/admin/', {env});
  const policy = page.headers.get('content-security-policy');
  const formAction = policy.split(';').map((part) => part.trim()).find((part) => part.startsWith('form-action ')).split(/\s+/).slice(1);
  assert.match(await page.text(), /<form method="get" action="\/admin\/login">/);
  const login = await get('/admin/login', {env});
  const target = new URL(login.headers.get('location'));
  assert.equal(target.origin, 'https://github.com');
  assert.ok(formAction.includes(target.origin), `form-action ${formAction.join(' ')} must permit ${target.origin}`);
});

// ---------------------------------------------------------------------------- the overview

// A database that answers the overview's two questions, and nothing else.
function siteDb({pending = 0, approved = 0, boops = 0} = {}) {
  return {
    prepare(sql) {
      const statement = {
        bind: () => statement,
        all: async () => {
          if (/GROUP BY status/.test(sql)) return {results: [{status: 'pending', total: pending}, {status: 'approved', total: approved}]};
          throw new Error(`unexpected query: ${sql}`);
        },
        first: async () => {
          if (/FROM counters/.test(sql)) return {value: boops};
          throw new Error(`unexpected query: ${sql}`);
        }
      };
      return statement;
    }
  };
}

const poller = (viewers) => ({
  fetch: async () => new Response(JSON.stringify({metrics: {viewers: {current: true, value: viewers, observedAt: new Date().toISOString()}}}), {headers: {'content-type': 'application/json'}})
});

test('the overview is the landing page once signed in, and marks itself in the tabs', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const response = await get('/admin/', {env, cookie: session});
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /Sammy’s control panel/);
  assert.match(body, /<h1 id="overview-title">(Still up|Good morning|Good afternoon|Good evening), Sammy<\/h1>/);
  assert.match(body, /<a href="\/admin\/" aria-current="page">Overview<\/a>/);
  assert.match(body, /<form method="post" action="\/admin\/logout">/, 'signing out is on every signed-in page');
  assert.doesNotMatch(body, /<script/i, 'the overview runs no scripts');
  for (const [path, label] of [['/admin/connections', 'Connections'], ['/admin/reports', 'Reports']]) {
    const section = await (await get(path, {env: {...env, REPORTS: {list: async () => ({keys: []})}}, cookie: session})).text();
    assert.match(section, new RegExp(`<a href="${path}" aria-current="page">${label}</a>`), `${path} marks its own tab`);
  }
});

test('a missing binding or a failed read is a dash on its own tile, not an error page', async () => {
  const env = stubEnv({SOCIAL_POLLER: {fetch: async () => { throw new Error('down'); }}});
  const {session} = await signIn(env);
  const response = await get('/admin/', {env, cookie: session});
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.equal((body.match(/<strong>–<\/strong>/g) ?? []).length, 4, 'guestbook, reports, boops and Twitch each show a dash');
  assert.match(body, /Couldn’t be read just now/);
  assert.match(body, /No fresh reading from the poller/);
  assert.doesNotMatch(body, /class="count"/, 'no badge is invented when nothing could be counted');
});

test('the overview counts what waits and says so in one sentence', async () => {
  const env = stubEnv({
    SITE_DB: siteDb({pending: 2, approved: 5, boops: 1041}),
    REPORTS: {list: async () => ({keys: [{name: 'report:1'}]})},
    SOCIAL_POLLER: poller(3),
    CF_VERSION_METADATA: {id: 'abcdef1234567890', tag: '', timestamp: '2026-11-09T15:00:00.000Z'}
  });
  const {session} = await signIn(env);
  const body = await (await get('/admin/', {env, cookie: session})).text();
  assert.match(body, /2 guestbook messages are waiting for you, 1 report is stored and 4 platforms need a look under Connections\./);
  assert.match(body, /<span class="tile-label">Guestbook<\/span><strong>2<\/strong><span class="tile-note">messages waiting · 5 public<\/span>/);
  assert.match(body, /<strong>1,041<\/strong>/);
  assert.match(body, /class="tile live"[^>]*><span class="tile-label">Twitch<\/span><strong>Live<\/strong>/);
  assert.match(body, /Guestbook <span class="count">2<span class="sr"> waiting<\/span><\/span>/);
  assert.match(body, /Reports <span class="count">1<span class="sr"> stored<\/span><\/span>/);
  assert.match(body, /<code>abcdef12<\/code>/, 'the deployed version is shown short');
});

test('everything the overview prints from outside is escaped', () => {
  const data = {
    guestbook: {ok: true, value: {pending: 0, approved: 0}},
    reports: {ok: true, value: 0},
    boops: {ok: true, value: 0},
    live: {ok: false},
    connections: {tiktok: {label: '<img src=x onerror=alert(1)>', state: 'missing"><script>'}},
    version: {id: '<script>alert(1)</script>', timestamp: null}
  };
  const body = overviewPage(data);
  assert.doesNotMatch(body, /<script>|<img src=x/);
  assert.match(body, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('the greeting follows the time in Sammy’s time zone', () => {
  const data = {guestbook: {ok: false}, reports: {ok: false}, boops: {ok: false}, live: {ok: false}, connections: {}, version: null};
  const at = (iso) => overviewPage(data, {now: new Date(iso)}).match(/<h1 id="overview-title">([^<]+)</)[1];
  assert.equal(at('2026-11-09T08:00:00Z'), 'Still up, Sammy', '3 a.m. in New York');
  assert.equal(at('2026-11-09T14:00:00Z'), 'Good morning, Sammy');
  assert.equal(at('2026-11-09T19:00:00Z'), 'Good afternoon, Sammy');
  assert.equal(at('2026-11-10T02:00:00Z'), 'Good evening, Sammy');
  assert.match(overviewPage(data, {now: new Date('2026-11-09T14:00:00Z')}), /Nothing is waiting on you\. Go boop something\./);
});

// ---------------------------------------------------------------------------- sign-in failures

// Runs the GitHub callback with a chosen answer from the token endpoint.
async function callbackWith(githubToken) {
  const env = stubEnv();
  const upstream = stubFetch({githubToken});
  try {
    const start = await get('/admin/login', {env});
    const state = cookieValue(start, 'admin_oauth_state');
    const done = await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
    return {status: done.status, body: await done.text(), calls: upstream.calls};
  } finally { upstream.restore(); }
}

test('the token request to GitHub names itself, like the user lookup', async () => {
  const {calls} = await callbackWith();
  for (const prefix of ['https://github.com/login/oauth/access_token', 'https://api.github.com/user']) {
    const call = calls.find((entry) => entry.url.startsWith(prefix));
    assert.ok(call, `${prefix} was called`);
    assert.equal(call.userAgent, 'akasammythepuppy-admin', `${prefix} sends a User-Agent`);
  }
});

test('a failed sign-in says what GitHub answered, and never shows a credential', async () => {
  const cases = [
    [() => new Response('Request forbidden by administrative rules.', {status: 403, headers: {'content-type': 'text/plain'}}), /answered with something other than a token/, /<code>not_json<\/code>, HTTP 403/],
    [() => new Response(JSON.stringify({error: 'incorrect_client_credentials', error_description: 'The client_id and/or client_secret passed are incorrect.'}), {headers: {'content-type': 'application/json'}}), /client ID or secret on the Worker needs checking/, /<code>incorrect_client_credentials<\/code>/],
    [() => new Response(JSON.stringify({error: 'bad_verification_code'}), {headers: {'content-type': 'application/json'}}), /expired or was already used/, /<code>bad_verification_code<\/code>/],
    [() => { throw new TypeError('network down'); }, /couldn’t reach GitHub/, /<code>unreachable<\/code>/],
    [() => { throw Object.assign(new Error('slow'), {name: 'TimeoutError'}); }, /took too long/, /<code>timed_out<\/code>/]
  ];
  for (const [answer, hint, detail] of cases) {
    const {status, body} = await callbackWith(answer);
    assert.equal(status, 400);
    assert.match(body, hint);
    assert.match(body, detail);
    assert.doesNotMatch(body, /gh-secret|admin_session=/, 'the client secret and a session never appear');
  }
});

test('an unexpected error code from GitHub is shown as plain text', async () => {
  const {body} = await callbackWith(() => new Response(JSON.stringify({error: '<script>alert(1)</script>'}), {headers: {'content-type': 'application/json'}}));
  assert.doesNotMatch(body, /<script>/);
  assert.match(body, /<code>scriptalert1script<\/code>/, 'only letters, digits and underscores are kept');
});

// ---------------------------------------------------------------------------- content, SEO and settings

const REPORT = {
  generatedAt: '2026-11-10T12:00:00.000Z',
  build: '2026.11.10-abc1234',
  limits: {title: 60, descriptionMin: 50, descriptionMax: 160},
  sitemap: ['/', '/about/'],
  pages: [
    {path: '/', listed: true, title: 'Sammy The Femboy Puppy', description: 'x'.repeat(120), robots: 'index, follow', h1Count: 1, ogImage: 'card.jpg', schemaTypes: ['Person'], issues: []},
    {path: '/about/', listed: true, title: '<script>alert(1)</script>', description: 'Short.', robots: 'index, follow', h1Count: 2, ogImage: null, schemaTypes: [], issues: ['Description is only 6 characters', '2 main headings']},
    {path: '/es/about/', listed: false, title: 'Acerca de', description: 'y'.repeat(100), robots: 'index, follow', h1Count: 1, ogImage: 'card.jpg', schemaTypes: ['Person'], issues: []}
  ],
  content: {
    blog: [{file: 'astro/src/content/blog/2026-11-04-back-to-streaming.md', route: '/blog/back-to-streaming/', live: true, title: 'I’m Back!', searchTitle: null, summary: 'A summary that is long enough.', description: null, date: '2026-11-04', updated: null, draft: false, keywords: ['streaming'], words: 400, notes: []}],
    changelog: [{file: 'astro/src/content/changelog/2026-11-09-admin-control-panel.md', route: '/changelog/admin-control-panel/', live: true, title: 'A control panel', searchTitle: 'An admin control panel', summary: 's', description: 'd', date: '2026-11-09', updated: '2026-11-10', draft: false, keywords: ['admin'], words: 500, notes: ['Search title is 61 characters']}]
  }
};

const SITEMAP = '<urlset><url><loc>https://akasammythepuppy.me/</loc><lastmod>' + new Date().toISOString().slice(0, 10) + '</lastmod></url></urlset>';

// Assets that answer the panel's report and the sitemap; everything else is a plain page.
const reportAssets = (report = REPORT) => ({
  fetch: async (request) => {
    const {pathname} = new URL(request.url);
    if (pathname === '/admin/report.json') return report ? new Response(JSON.stringify(report), {headers: {'content-type': 'application/json'}}) : new Response('not found', {status: 404});
    if (pathname === '/sitemap.xml') return new Response(SITEMAP, {headers: {'content-type': 'application/xml'}});
    return new Response('<!doctype html>', {headers: {'content-type': 'text/html'}});
  }
});

// The settings statements, against a Map.
function settingsStore() {
  const store = new Map();
  return {
    store,
    prepare(sql) {
      let bound = [];
      const statement = {
        bind: (...values) => { bound = values; return statement; },
        all: async () => /FROM settings/.test(sql) ? {results: [...store].map(([key, value]) => ({key, value}))} : {results: []},
        first: async () => null,
        run: async () => { if (/INSERT INTO settings/.test(sql)) store.set(bound[0], bound[1]); return {success: true}; }
      };
      return statement;
    }
  };
}

const postForm = (path, fields, {env, cookie}) => {
  const body = new URLSearchParams(fields);
  return worker.fetch(new Request(`${SITE}${path}`, {method: 'POST', headers: {cookie, 'content-type': 'application/x-www-form-urlencoded'}, body}), env);
};

test('the build report is only ever served inside a signed-in page, never as a file', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const response = await get('/admin/report.json', {env});
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/admin/');
  assert.doesNotMatch(await response.text(), /generatedAt/);
});

test('the sidebar groups every section, and each section marks itself', async () => {
  const env = stubEnv({ASSETS: reportAssets(), SITE_DB: settingsStore()});
  const {session} = await signIn(env);
  const overview = await (await get('/admin/', {env, cookie: session})).text();
  for (const group of ['Site', 'Community', 'Platforms']) assert.match(overview, new RegExp(`<p class="group" aria-hidden="true">${group}</p>`));
  for (const [path, label] of [['/admin/content', 'Content'], ['/admin/seo', 'SEO'], ['/admin/settings', 'Settings']]) {
    const response = await get(path, {env, cookie: session});
    assert.equal(response.status, 200, path);
    const body = await response.text();
    assert.match(body, new RegExp(`<a href="${path}" aria-current="page">${label}</a>`), `${path} marks its own tab`);
    assert.doesNotMatch(body, /<script/i, `${path} runs no scripts`);
  }
});

test('the SEO section lists every page, flags what needs a look, and escapes what it shows', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  const all = await (await get('/admin/seo', {env, cookie: session})).text();
  assert.match(all, /build <code>2026\.11\.10-abc1234<\/code>/);
  assert.match(all, /<a href="\/admin\/seo\?show=issues">Need a look \(1\)<\/a>/);
  assert.match(all, /<span class="flag">2 main headings<\/span>/);
  assert.doesNotMatch(all, /<script>alert/);
  assert.match(all, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  const issues = await (await get('/admin/seo?show=issues', {env, cookie: session})).text();
  assert.match(issues, /href="https:\/\/akasammythepuppy\.me\/about\/"/);
  assert.doesNotMatch(issues, /href="https:\/\/akasammythepuppy\.me\/es\/about\/"/, 'pages without issues are filtered out');
  const missing = await (await get('/admin/seo', {env: stubEnv({ASSETS: reportAssets(null)}), cookie: session})).text();
  assert.match(missing, /This build has no report yet/);
});

test('IndexNow is sent from the SEO section with a POST, and the answer is reported back', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  assert.equal((await get('/admin/seo/indexnow', {env, cookie: session})).headers.get('location'), '/admin/seo', 'a GET sends nothing');
  const previous = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push({url: String(url), body: JSON.parse(init.body)}); return new Response(null, {status: 200}); };
  try {
    const response = await postForm('/admin/seo/indexnow', {days: '7'}, {env, cookie: session});
    assert.match(decodeURIComponent(response.headers.get('location')), /^\/admin\/seo\?message=Sent 1 page changed in the last 7 days/);
    assert.deepEqual(sent[0].body.urlList, ['https://akasammythepuppy.me/']);
  } finally {
    globalThis.fetch = previous;
  }
});

test('the content library lists posts and changelog entries with their edit links', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  const body = await (await get('/admin/content', {env, cookie: session})).text();
  assert.match(body, /Blog posts \(1\)/);
  assert.match(body, /Changelog \(1\)/);
  assert.match(body, /<a href="\/admin\/content\/edit\?file=blog\/2026-11-04-back-to-streaming\.md">Edit<\/a>/);
  assert.match(body, /href="https:\/\/github\.com\/foulfoxhacks\/akasammythepuppy\.mellozone\.site\/edit\/main\/astro\/src\/content\/blog\/2026-11-04-back-to-streaming\.md">on GitHub<\/a>/);
  assert.match(body, /<a class="button" href="\/admin\/content\/new\?collection=blog">New blog post<\/a>/);
  assert.match(body, /<span class="flag">Search title is 61 characters<\/span>/);
});

test('settings save through the panel, and a mistake keeps what was typed', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  assert.equal((await get('/admin/settings/announcement', {env, cookie: session})).headers.get('location'), '/admin/settings', 'a GET saves nothing');

  const saved = await postForm('/admin/settings/announcement', {on: '1', message: 'Live tonight!', link: '/live/', linkText: 'Watch'}, {env, cookie: session});
  assert.match(decodeURIComponent(saved.headers.get('location')), /message=Saved\. The announcement is showing\./);
  assert.deepEqual(JSON.parse(db.store.get('announcement')), {on: true, message: 'Live tonight!', link: '/live/', linkText: 'Watch'});
  assert.match(await (await get('/admin/settings', {env, cookie: session})).text(), /<p class="preview" aria-label="How it looks">Live tonight! <u>Watch<\/u><\/p>/);

  const refused = await postForm('/admin/settings/announcement', {on: '1', message: 'Keep this text', link: 'javascript:alert(1)', linkText: 'Go'}, {env, cookie: session});
  assert.equal(refused.status, 400);
  const page = await refused.text();
  assert.match(page, /The link must be a path on this site/);
  assert.match(page, /name="message" maxlength="200" value="Keep this text"/, 'what was typed is still there');
  assert.equal(JSON.parse(db.store.get('announcement')).message, 'Live tonight!', 'nothing was saved');

  await postForm('/admin/settings/guestbook', {open: '0'}, {env, cookie: session});
  assert.deepEqual(JSON.parse(db.store.get('guestbook')), {open: false});
  assert.match(await (await get('/admin/settings', {env, cookie: session})).text(), /<button>Open the guestbook<\/button>/);
});

test('settings need a session like everything else', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const response = await postForm('/admin/settings/announcement', {on: '1', message: 'Hijacked'}, {env, cookie: ''});
  assert.equal(response.status, 303);
  assert.equal(db.store.size, 0);
});

// ---------------------------------------------------------------------------- post editor

const CONTENTS = 'https://api.github.com/repositories/1269481614/contents/astro/src/content/';
const POST = `---
title: "I’m Back!"
summary: "A short summary of the post."
date: 2026-11-04
slug: back-to-streaming
image: /assets/images/back.webp
imageAlt: "Sammy waving"
imageWidth: 1200
imageHeight: 630
keywords:
  - streaming
  - furry
  - VRChat
---

## A lot has changed

The post itself.
`;
const b64 = (value) => Buffer.from(value, 'utf8').toString('base64');
const unb64 = (value) => Buffer.from(value, 'base64').toString('utf8');

// GitHub's contents API for one repository, as a Map of path to {sha, text}.
function githubStub(files = {}) {
  const store = new Map(Object.entries(files).map(([path, value]) => [path, {sha: 'sha-1', text: value}]));
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const auth = new Headers(init.headers).get('authorization');
    calls.push({url, method: init.method || 'GET', auth, body: init.body ? JSON.parse(init.body) : null});
    if (!url.startsWith(CONTENTS)) throw new Error(`unexpected upstream call: ${url}`);
    const path = url.slice(CONTENTS.length).split('?')[0];
    if ((init.method || 'GET') === 'GET') {
      if (path === 'blog' || path === 'changelog') return new Response('[]', {headers: {'content-type': 'application/json'}});
      const found = store.get(path);
      return found
        ? new Response(JSON.stringify({sha: found.sha, content: b64(found.text)}), {headers: {'content-type': 'application/json'}})
        : new Response('{"message":"Not Found"}', {status: 404});
    }
    const body = JSON.parse(init.body);
    const existing = store.get(path);
    if (existing && body.sha !== existing.sha) return new Response('{"message":"conflict"}', {status: 409});
    store.set(path, {sha: 'sha-2', text: unb64(body.content)});
    return new Response(JSON.stringify({commit: {sha: 'c0ffee', html_url: 'https://github.com/commit'}}), {status: existing ? 200 : 201, headers: {'content-type': 'application/json'}});
  };
  return {store, calls, restore: () => { globalThis.fetch = previous; }};
}

const editorForm = (fields) => ({
  collection: 'blog', file: 'blog/2026-11-04-back-to-streaming.md', sha: 'sha-1',
  title: 'I’m Back!', summary: 'A short summary of the post.', body: '## A lot has changed\n\nThe post, edited.',
  date: '2026-11-04', updated: '2026-11-10', slug: 'back-to-streaming', keywords: 'streaming\nfurry\nVRChat', ...fields
});

test('sign-in seals the GitHub token into the session, never in readable form', async () => {
  const {session} = await signIn(stubEnv());
  const payload = JSON.parse(Buffer.from(session.split('=')[1].split('.')[0], 'base64url').toString('utf8'));
  assert.ok(payload.gh, 'the session carries a sealed token');
  assert.doesNotMatch(session + payload.gh, /gh-token/, 'the token itself never appears');
});

test('a post opens from GitHub in the editor with every field filled in', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await get('/admin/content/edit?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: session});
    assert.equal(response.status, 200);
    const page = await response.text();
    assert.match(page, /<h1>Edit “I’m Back!”<\/h1>/);
    assert.match(page, /<input id="title" name="title" type="text" maxlength="200" value="I’m Back!" required\/>/);
    assert.match(page, /name="keywords"[^>]*>streaming\nfurry\nVRChat<\/textarea>/);
    assert.match(page, /name="sha" value="sha-1"/);
    assert.match(page, /<a href="https:\/\/akasammythepuppy\.me\/blog\/back-to-streaming\/">View the live page<\/a>/);
    assert.doesNotMatch(page, /<script/i);
    assert.equal(github.calls[0].auth, 'Bearer gh-token', 'GitHub is called with the token from sign-in');
  } finally { github.restore(); }
});

test('publishing commits the edit as Sammy, and keeps the frontmatter the editor doesn’t touch', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await postForm('/admin/content/save', editorForm(), {env, cookie: session});
    assert.equal(response.status, 303);
    assert.match(decodeURIComponent(response.headers.get('location')), /message=Published “I’m Back!”\. The site rebuilds in about two minutes\./);
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.body.message, 'Edit blog post “I’m Back!” from the admin panel');
    assert.equal(put.body.branch, 'main');
    assert.equal(put.body.sha, 'sha-1', 'the commit says which version it replaces');
    const written = github.store.get('blog/2026-11-04-back-to-streaming.md').text;
    assert.match(written, /^---\ntitle: "I’m Back!"\nsummary: "A short summary of the post\."\ndate: 2026-11-04\nupdated: "2026-11-10"\nslug: back-to-streaming\nkeywords:\n  - "streaming"\n  - "furry"\n  - "VRChat"\nimage: \/assets\/images\/back\.webp\nimageAlt: "Sammy waving"\nimageWidth: 1200\nimageHeight: 630\n---\n\n## A lot has changed\n\nThe post, edited\.\n$/);
  } finally { github.restore(); }
});

test('a new post gets a dated file, made from its title, and can’t replace one that exists', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-10-taken.md': POST});
  try {
    const fields = {file: '', sha: '', slug: '', title: 'Streaming schedule: Fall 2026!', date: '2026-11-10', updated: '', draft: '1'};
    const response = await postForm('/admin/content/save', editorForm(fields), {env, cookie: session});
    assert.match(decodeURIComponent(response.headers.get('location')), /Saved “Streaming schedule: Fall 2026!” as a draft/);
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.url, `${CONTENTS}blog/2026-11-10-streaming-schedule-fall-2026.md`);
    assert.equal(put.body.sha, undefined, 'a new file has no previous version');
    assert.equal(put.body.message, 'Add blog post “Streaming schedule: Fall 2026!” (draft) from the admin panel');
    assert.match(github.store.get('blog/2026-11-10-streaming-schedule-fall-2026.md').text, /\ndraft: true\n/);

    const clash = await postForm('/admin/content/save', editorForm({...fields, slug: 'taken'}), {env, cookie: session});
    assert.equal(clash.status, 409);
    assert.match(await clash.text(), /already a post at that date and address/);
  } finally { github.restore(); }
});

test('a post that would break the build or the audit is refused, with what was typed kept', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const cases = [
      [{keywords: 'just\ntwo'}, /Give 3 to 12 keywords/],
      [{body: 'Intro\n\n# A second main heading\n'}, /Line 3 starts with “# ”/],
      [{searchTitle: 'x'.repeat(61)}, /Search titles are cut off after about 60 characters/],
      [{date: '2026-13-40'}, /Pick the date it was published/],
      [{title: ''}, /Give it a title/]
    ];
    for (const [fields, message] of cases) {
      const response = await postForm('/admin/content/save', editorForm({...fields, summary: 'Keep this summary'}), {env, cookie: session});
      assert.equal(response.status, 400, JSON.stringify(fields));
      const page = await response.text();
      assert.match(page, message);
      assert.match(page, /Nothing was published/);
      assert.match(page, />Keep this summary<\/textarea>/, 'what was typed is still there');
    }
    const changelog = await postForm('/admin/content/save', editorForm({collection: 'changelog', file: '', sha: '', title: 'x'.repeat(61)}), {env, cookie: session});
    assert.match(await changelog.text(), /give a search title of 60 or less/, 'changelog entries need a search title when the title is long');
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0, 'nothing was committed');
  } finally { github.restore(); }
});

test('an edit made against an older version is refused instead of overwriting', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await postForm('/admin/content/save', editorForm({sha: 'sha-0'}), {env, cookie: session});
    assert.equal(response.status, 409);
    assert.match(await response.text(), /changed on GitHub since you opened it/);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);
  } finally { github.restore(); }
});

test('the editor reaches only post and changelog files', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub();
  try {
    for (const file of ['../../wrangler.jsonc', 'blog/../../../.github/workflows/x.md', 'blog/notes.md', 'pages/2026-11-04-x.md', 'blog/2026-11-04-x.md.js']) {
      const view = await get(`/admin/content/edit?file=${encodeURIComponent(file)}`, {env, cookie: session});
      assert.equal(view.status, 404, file);
      const save = await postForm('/admin/content/save', editorForm({file}), {env, cookie: session});
      assert.equal(save.status, 303, file);
    }
    assert.equal(github.calls.length, 0, 'GitHub was never asked for anything');
  } finally { github.restore(); }
});

test('a session from before publishing existed is asked to sign in again', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const [name, value] = session.split('=');
  const payload = JSON.parse(Buffer.from(value.split('.')[0], 'base64url').toString('utf8'));
  delete payload.gh;
  // Re-sign the trimmed payload the way the Worker does.
  const {createHmac} = await import('node:crypto');
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', env.ADMIN_SESSION_KEY).update(encoded).digest('base64url');
  const old = `${name}=${encoded}.${signature}`;
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const view = await get('/admin/content/edit?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: old});
    assert.equal(view.status, 403);
    assert.match(await view.text(), /Sign out and sign in again/);
    const save = await postForm('/admin/content/save', editorForm(), {env, cookie: old});
    assert.equal(save.status, 403);
    assert.equal(github.calls.length, 0);
  } finally { github.restore(); }
});

// ---------------------------------------------------------------------------- verification and import

test('verification codes save from Settings, and a bad one keeps what was typed', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  const page = await (await get('/admin/settings', {env, cookie: session})).text();
  assert.match(page, /<h2 id="verification-title">Search engine verification<\/h2>/);
  const saved = await postForm('/admin/settings/verification', {google: '<meta name="google-site-verification" content="abc123">', bing: ''}, {env, cookie: session});
  assert.match(decodeURIComponent(saved.headers.get('location')), /Saved 1 verification code/);
  assert.deepEqual(JSON.parse(db.store.get('verification')), {google: 'abc123'});
  const refused = await postForm('/admin/settings/verification', {google: 'abc123', yandex: 'bad"code'}, {env, cookie: session});
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /Yandex Webmaster: a verification code is letters/);
  assert.match(again, /name="yandex" maxlength="400" value="bad&quot;code"/);
  assert.deepEqual(JSON.parse(db.store.get('verification')), {google: 'abc123'}, 'nothing was saved');
});

test('ads save from Settings with a pasted ad code, and a bad unit keeps what was typed', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  const page = await (await get('/admin/settings', {env, cookie: session})).text();
  assert.match(page, /<h2 id="ads-title">Ads<\/h2>/);
  assert.match(page, /Ads are <strong>off<\/strong>/);
  assert.match(page, /name="client" maxlength="40" value="ca-pub-4474538763713855"/, 'the publisher ID from ads.txt is filled in');
  const code = '<ins class="adsbygoogle" data-ad-client="ca-pub-4474538763713855" data-ad-slot="1234567890"></ins>';
  const saved = await postForm('/admin/settings/ads', {on: '1', client: 'ca-pub-4474538763713855', article: code, list: ''}, {env, cookie: session});
  assert.match(decodeURIComponent(saved.headers.get('location')), /Ads show to visitors who allow marketing/);
  assert.deepEqual(JSON.parse(db.store.get('ads')), {on: true, client: 'ca-pub-4474538763713855', article: '1234567890', list: ''});
  const refused = await postForm('/admin/settings/ads', {on: '1', client: 'ca-pub-4474538763713855', article: '12"x', list: ''}, {env, cookie: session});
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /After a blog post or changelog entry: an ad unit is its number/);
  assert.match(again, /name="article" maxlength="2000" value="12&quot;x"/);
  assert.equal(JSON.parse(db.store.get('ads')).article, '1234567890', 'nothing was saved');
});

const FEED = `<rss version="2.0"><channel><title>Sammy elsewhere</title>
<item><title>Old post</title><link>https://blog.example/old</link><pubDate>Mon, 03 Nov 2026 18:30:00 GMT</pubDate>
<category>streaming</category><category>VRChat</category><category>furry</category>
<description>A post from my old blog.</description></item></channel></rss>`;

// The feed, then GitHub, answered from one stub.
function importStub(files = {}) {
  const github = githubStub(files);
  const githubFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => String(input).startsWith('https://blog.example/')
    ? new Response(FEED, {headers: {'content-type': 'application/rss+xml'}})
    : githubFetch(input, init);
  return github;
}

test('a feed is read, remembered, and a post opens in the editor with where it came from', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  const github = importStub();
  try {
    assert.match(await (await get('/admin/content/import', {env, cookie: session})).text(), /No saved feeds yet/);
    const read = await postForm('/admin/content/import', {url: 'https://blog.example/feed.xml', remember: '1'}, {env, cookie: session});
    const list = await read.text();
    assert.match(list, /Sammy elsewhere: 1 post \(RSS\)/);
    assert.match(list, /Feed saved\./);
    assert.equal(JSON.parse(db.store.get('feeds')).list[0].url, 'https://blog.example/feed.xml');

    const opened = await postForm('/admin/content/import/item', {url: 'https://blog.example/feed.xml', index: '0', link: 'https://blog.example/old'}, {env, cookie: session});
    const editor = await opened.text();
    assert.match(editor, /<h1>New blog post<\/h1>/);
    assert.match(editor, /name="title" type="text" maxlength="200" value="Old post"/);
    assert.match(editor, /name="date" type="date" value="2026-11-03"/);
    assert.match(editor, /<input type="hidden" name="source" value="https:\/\/blog\.example\/old"\/>/);
    assert.match(editor, /I wrote this, or have permission to republish it in full/);
    assert.match(editor, /\*Originally published at \[blog\.example\]\(https:\/\/blog\.example\/old\) on November 3, 2026\.\*/);
  } finally { github.restore(); }
});

test('an imported post publishes only once permission is confirmed, and says where it came from', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = importStub();
  const fields = {collection: 'blog', file: '', sha: '', title: 'Old post', summary: 'A post from my old blog.', body: 'Body.\n', date: '2026-11-03', keywords: 'streaming\nVRChat\nfurry', source: 'https://blog.example/old'};
  try {
    const refused = await postForm('/admin/content/save', fields, {env, cookie: session});
    assert.equal(refused.status, 400);
    assert.match(await refused.text(), /Confirm you wrote this post, or have permission to republish it in full/);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);

    const published = await postForm('/admin/content/save', {...fields, permission: '1'}, {env, cookie: session});
    assert.equal(published.status, 303);
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.body.message, 'Import blog post “Old post” from blog.example via the admin panel');
    assert.equal(put.url, 'https://api.github.com/repositories/1269481614/contents/astro/src/content/blog/2026-11-03-old-post.md');
  } finally { github.restore(); }
});

test('a feed that can’t be read is reported, and saved feeds can be forgotten', async () => {
  const db = settingsStore();
  db.store.set('feeds', JSON.stringify({list: [{url: 'https://blog.example/feed.xml', title: 'Sammy elsewhere'}]}));
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  const insecure = await postForm('/admin/content/import', {url: 'http://blog.example/feed.xml'}, {env, cookie: session});
  assert.equal(insecure.status, 400);
  assert.match(await insecure.text(), /Only https feeds can be imported/);
  await postForm('/admin/content/import/forget', {url: 'https://blog.example/feed.xml'}, {env, cookie: session});
  assert.deepEqual(JSON.parse(db.store.get('feeds')).list, []);
});

// ---------------------------------------------------------------------------- live alerts

// The push table, for the Alerts section's count.
const pushStore = () => {
  const rows = new Map();
  return {rows, prepare: () => {
    const statement = {bind: () => statement, first: async () => ({total: rows.size}), all: async () => ({results: []}), run: async () => ({success: true})};
    return statement;
  }};
};

test('the Alerts section shows what’s set up, and asks for the Twitch secret before it can be', async () => {
  const env = stubEnv({SITE_DB: pushStore(), TWITCH_CLIENT_ID: 'tw-id'});
  delete env.TWITCH_CLIENT_SECRET;
  const {session} = await signIn(env);
  const page = await (await get('/admin/alerts', {env, cookie: session})).text();
  assert.match(page, /<a href="\/admin\/alerts" aria-current="page">Alerts<\/a>/);
  assert.match(page, /<span class="tile-label">Push keys<\/span><strong>Not made<\/strong>/);
  assert.match(page, /<span class="tile-label">Go-live events<\/span><strong>Unknown<\/strong>/);
  assert.match(page, /<p>Not saved yet\.<\/p>/);
  assert.match(page, /<button disabled>Set up go-live alerts<\/button>/, 'setup waits for the secret');
  assert.match(page, /<input type="password" name="secret"/);
  assert.doesNotMatch(page, /<script/i);
});

test('the Twitch secret is saved sealed and never shown again', async () => {
  const env = stubEnv({TWITCH_CLIENT_ID: 'tw-id'});
  delete env.TWITCH_CLIENT_SECRET;
  const {session} = await signIn(env);
  const refused = await postForm('/admin/alerts/secret', {secret: 'nope'}, {env, cookie: session});
  assert.match(decodeURIComponent(refused.headers.get('location')), /error=A Twitch client secret is 20 to 64/);
  const saved = await postForm('/admin/alerts/secret', {secret: 'q'.repeat(30)}, {env, cookie: session});
  assert.match(decodeURIComponent(saved.headers.get('location')), /message=Twitch app secret saved/);
  assert.doesNotMatch(env.ADMIN_GRANTS.store.get('platform:twitch:client-secret'), /qqqqqqqqqq/);
  const previous = globalThis.fetch;
  globalThis.fetch = async () => Response.json({data: []});
  try {
    const page = await (await get('/admin/alerts', {env, cookie: session})).text();
    assert.match(page, /Saved here, sealed\. It’s never shown again\./);
    assert.doesNotMatch(page, /qqqqqqqqqq/);
  } finally { globalThis.fetch = previous; }
});

test('a manual alert needs the confirmation tick and push keys', async () => {
  const env = stubEnv({SITE_DB: pushStore()});
  const {session} = await signIn(env);
  const unticked = await postForm('/admin/alerts/send', {body: 'Hi'}, {env, cookie: session});
  assert.match(decodeURIComponent(unticked.headers.get('location')), /Tick “Send to every device now”/);
  const noKeys = await postForm('/admin/alerts/send', {body: 'Hi', confirm: '1'}, {env, cookie: session});
  assert.match(decodeURIComponent(noKeys.headers.get('location')), /push keys haven’t been made yet/);
  assert.equal((await get('/admin/alerts/send', {env, cookie: session})).headers.get('location'), '/admin/alerts', 'a GET sends nothing');
});

// ---------------------------------------------------------------------------- remembered failures

test('a failed connection is remembered with its step and reason, and shown on Connections', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const state = await beginConnect(env, session, 'instagram');
  const previous = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).startsWith('https://graph.facebook.com/v26.0/oauth/access_token')) {
      return new Response(JSON.stringify({error: {message: 'Error validating client secret.', type: 'OAuthException', code: 1}}), {status: 400, headers: {'content-type': 'application/json'}});
    }
    throw new Error(`unexpected upstream call: ${input}`);
  };
  try {
    const done = await get(`/admin/oauth/instagram/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
    assert.match(decodeURIComponent(done.headers.get('location')), /error=Instagram code exchange: Error validating client secret\./);
  } finally { globalThis.fetch = previous; }

  const stored = JSON.parse(env.ADMIN_GRANTS.store.get('diag:instagram:last-failure'));
  assert.equal(stored.step, 'verify');
  assert.equal(stored.message, 'Instagram code exchange: Error validating client secret.');
  assert.match(stored.at, /^\d{4}-\d\d-\d\dT/);
  const page = await (await get('/admin/connections', {env, cookie: session})).text();
  assert.match(page, /<p class="error">Last attempt failed <time datetime="[^"]+">[^<]+<\/time>, at the checking step: Instagram code exchange: Error validating client secret\.<\/p>/);
});

test('a cancelled consent and a lost state are remembered too, and anything token-like is blanked', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const state = await beginConnect(env, session, 'tiktok');
  await get(`/admin/oauth/tiktok/callback?error=access_denied&error_description=User+cancelled+EAAB${'x'.repeat(60)}&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
  const denied = JSON.parse(env.ADMIN_GRANTS.store.get('diag:tiktok:last-failure'));
  assert.equal(denied.step, 'consent');
  assert.equal(denied.message, 'TikTok: User cancelled [hidden]', 'a long token-like value never gets stored');

  await get('/admin/oauth/kick/callback?code=c&state=forged', {env, cookie: `admin_oauth_state=other; ${session}`});
  assert.equal(JSON.parse(env.ADMIN_GRANTS.store.get('diag:kick:last-failure')).step, 'state');
});

test('a successful connection clears the remembered failure', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  env.ADMIN_GRANTS.store.set('diag:tiktok:last-failure', JSON.stringify({at: new Date().toISOString(), step: 'verify', message: 'Old problem'}));
  assert.match(await (await get('/admin/connections', {env, cookie: session})).text(), /Old problem/);
  const done = await connect(env, session);
  assert.equal(done.headers.get('location'), '/admin/connections?connected=tiktok');
  assert.equal(env.ADMIN_GRANTS.store.has('diag:tiktok:last-failure'), false);
  assert.doesNotMatch(await (await get('/admin/connections', {env, cookie: session})).text(), /Old problem/);
});

// ---------------------------------------------------------------------------- keys and other sign-ins

const DISCORD_KEYS = {DISCORD_CLIENT_ID: '123456789012345678', DISCORD_CLIENT_SECRET: 'discord-secret-abcdefghijkl', DISCORD_ADMIN_ID: '223456789012345678'};

// Discord and Google's token and identity endpoints, answered from a table.
function signInStub({discordId = '223456789012345678', googleEmail = 'sammy@example.com', verified = true} = {}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({url, body: init.body ? String(init.body) : null});
    const reply = (body) => new Response(JSON.stringify(body), {headers: {'content-type': 'application/json'}});
    if (url === 'https://discord.com/api/oauth2/token' || url === 'https://oauth2.googleapis.com/token') return reply({access_token: 'provider-token', token_type: 'Bearer'});
    if (url === 'https://discord.com/api/users/@me') return reply({id: discordId, username: 'someone'});
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return reply({sub: '1', email: googleEmail, email_verified: verified});
    throw new Error(`unexpected upstream call: ${url}`);
  };
  return {calls, restore: () => { globalThis.fetch = previous; }};
}

async function providerSignIn(env, provider, stubOptions) {
  const start = await get(`/admin/login?provider=${provider}`, {env});
  const state = cookieValue(start, 'admin_oauth_state');
  const upstream = signInStub(stubOptions);
  try {
    const done = await get(`/admin/callback/${provider}?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
    return {start, done, calls: upstream.calls, session: cookieValue(done, 'admin_session')};
  } finally { upstream.restore(); }
}

test('Keys saves sign-in keys sealed, never shows a saved secret, and refuses what doesn’t fit', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const page = await (await get('/admin/keys', {env, cookie: session})).text();
  assert.match(page, /<h2 id="keys-discord">Discord sign-in <span class="tag missing">off<\/span><\/h2>/);
  assert.match(page, /https:\/\/akasammythepuppy\.me\/admin\/callback\/discord/, 'the redirect to register is shown');
  assert.match(page, /<a href="\/admin\/keys" aria-current="page">Keys<\/a>/);
  const saved = await postForm('/admin/keys/discord', DISCORD_KEYS, {env, cookie: session});
  assert.match(decodeURIComponent(saved.headers.get('location')), /Discord sign-in: saved/);
  const stored = env.ADMIN_GRANTS.store.get('config:DISCORD_CLIENT_SECRET');
  assert.ok(stored && !stored.includes('discord-secret'), 'the secret is sealed');
  const after = await (await get('/admin/keys', {env, cookie: session})).text();
  assert.doesNotMatch(after, /discord-secret-abcdefghijkl/, 'a saved secret is never shown');
  assert.match(after, /ending in <code>ijkl<\/code>/);
  assert.match(after, /<span class="tag ok">on<\/span>/);
  // An empty secret keeps the saved one; a bad ID is refused.
  await postForm('/admin/keys/discord', {...DISCORD_KEYS, DISCORD_CLIENT_SECRET: ''}, {env, cookie: session});
  assert.ok(env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_SECRET'));
  const refused = await postForm('/admin/keys/discord', {...DISCORD_KEYS, DISCORD_ADMIN_ID: 'me"<b>'}, {env, cookie: session});
  assert.match(decodeURIComponent(refused.headers.get('location')), /error=Discord sign-in: that doesn’t look like a your discord user id/i);
  const cleared = await postForm('/admin/keys/discord/clear', {}, {env, cookie: session});
  assert.match(decodeURIComponent(cleared.headers.get('location')), /cleared/);
  assert.ok(!env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_ID'));
  // Without a session, Keys is out of reach.
  assert.equal((await get('/admin/keys', {env})).status, 303);
});

test('Discord sign-in is offered once set up, and lets in only Sammy’s account', async () => {
  const env = stubEnv(DISCORD_KEYS);
  const gate = await (await get('/admin/', {env})).text();
  assert.match(gate, /<button class="ghost" name="provider" value="discord">Sign in with Discord<\/button>/);
  assert.doesNotMatch(gate, /value="google"/, 'Google is not offered until it is set up');
  const {start, done, calls, session} = await providerSignIn(env, 'discord');
  const target = new URL(start.headers.get('location'));
  assert.equal(target.origin + target.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(target.searchParams.get('client_id'), DISCORD_KEYS.DISCORD_CLIENT_ID);
  assert.equal(target.searchParams.get('scope'), 'identify');
  assert.equal(target.searchParams.get('redirect_uri'), `${SITE}/admin/callback/discord`);
  assert.equal(done.status, 303);
  assert.ok(session, 'Sammy’s Discord account gets a session');
  assert.match(calls[0].body, /client_secret=discord-secret-abcdefghijkl/);
  const overview = await get('/admin/', {env, cookie: `admin_session=${session}`});
  assert.equal(overview.status, 200);
  const editor = await (await get('/admin/content/new', {env, cookie: `admin_session=${session}`})).text();
  assert.match(editor, /You signed in with Discord\. Posts are read and published through GitHub/);
  const stranger = await providerSignIn(env, 'discord', {discordId: '999999999999999999'});
  assert.equal(stranger.done.status, 403);
  assert.equal(stranger.session, undefined);
  const keysPolicy = (await get('/admin/keys', {env, cookie: `admin_session=${session}`})).headers.get('content-security-policy');
  assert.match(keysPolicy, /form-action[^;]*https:\/\/discord\.com[^;]*https:\/\/accounts\.google\.com|form-action[^;]*https:\/\/accounts\.google\.com[^;]*https:\/\/discord\.com/, 'the sign-in buttons may lead to Discord and Google');
});

test('Google sign-in needs Sammy’s verified address, and a reused state is refused', async () => {
  const env = stubEnv({GOOGLE_CLIENT_ID: '1234-abc.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'GOCSPX-abcdefghijklmnop', GOOGLE_ADMIN_EMAIL: 'Sammy@Example.com'});
  const ok = await providerSignIn(env, 'google');
  assert.ok(ok.session, 'the address matches, whatever its case');
  assert.equal(new URL(ok.start.headers.get('location')).searchParams.get('scope'), 'openid email');
  const unverified = await providerSignIn(env, 'google', {verified: false});
  assert.equal(unverified.done.status, 403);
  const state = cookieValue(ok.start, 'admin_oauth_state');
  const replay = await get(`/admin/callback/google?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
  assert.equal(replay.status, 400, 'a state works once');
  const cancelled = await get('/admin/callback/google?error=access_denied', {env});
  assert.match(await cancelled.text(), /Google sign-in was cancelled/);
});


test('a CSV cell a spreadsheet would run as a formula is exported as text', async () => {
  const {guestbookCsv, reportsCsv} = await import('../worker/src/admin-backup.js');
  const rows = guestbookCsv([
    {id: 'a', date: '2026-11-11', name: '=HYPERLINK("https://evil.example","click")', message: '+1 great stream', status: 'approved'},
    {id: 'b', date: '2026-11-11', name: '@SUM(A1)', message: '-2+3', status: 'pending'},
    {id: 'c', date: '2026-11-11', name: 'Sammy', message: 'a = b, fine', status: 'approved'}
  ]).split('\r\n');
  assert.equal(rows[1], `a,2026-11-11,"'=HYPERLINK(""https://evil.example"",""click"")",'+1 great stream,approved`);
  assert.equal(rows[2], "b,2026-11-11,'@SUM(A1),'-2+3,pending");
  assert.equal(rows[3], 'c,2026-11-11,Sammy,"a = b, fine",approved', 'a formula sign later in the cell is left alone');
  assert.match(reportsCsv([{handle: 'h', details: '\tcmd'}]), /,'\tcmd/);
});

test('the backup page exports settings, guestbook and reports as files', async () => {
  const env = stubEnv({
    SITE_DB: {
      prepare(sql) {
        return {
          all: async () => sql.includes('COUNT(*)')
            ? {results: [{status: 'approved', total: 1}]}
            : sql.includes('FROM settings')
              ? {results: [{key: 'announcement', value: JSON.stringify({on: true, message: 'Hello'})}]}
              : {results: [{id: 'entry-1', name: 'Ada, "A"', message: 'Line one\nLine two', date: '2026-11-01T00:00:00Z', status: 'approved'}]}
        };
      }
    },
    REPORTS: {
      list: async () => ({keys: [{name: 'report:0000000000001:abc'}]}),
      get: async () => 'not a sealed report'
    }
  });
  const {session} = await signIn(env);
  const page = await get('/admin/backup', {env, cookie: session});
  assert.equal(page.status, 200);
  const markup = await page.text();
  assert.match(markup, /Backup and export/);
  assert.match(markup, /Download guestbook\.csv/);
  assert.match(markup, /keep this file private/);

  const settings = await get('/admin/backup/settings.json', {env, cookie: session});
  assert.equal(settings.status, 200);
  assert.equal(settings.headers.get('content-disposition'), 'attachment; filename="settings.json"');
  assert.equal((await settings.json()).announcement.message, 'Hello');

  const guestbook = await get('/admin/backup/guestbook.csv', {env, cookie: session});
  const csv = await guestbook.text();
  assert.match(csv, /^id,date,name,message,status\r\n/);
  assert.match(csv, /"Ada, ""A"""/);
  assert.match(csv, /"Line one\nLine two"/);

  const reports = await get('/admin/backup/reports.csv', {env, cookie: session});
  assert.match(await reports.text(), /^handle,receivedAt,topic,place,when,link,email,details,unreadable\r\n0000000000001:abc,,,,,,,,yes\r\n$/);

  const all = await get('/admin/backup/all.json', {env, cookie: session});
  const body = await all.json();
  assert.equal(body.site, SITE);
  assert.equal(body.guestbook.length, 1);
  assert.equal(body.reports[0].unreadable, true);
  assert.equal(all.headers.get('cache-control'), 'no-store');
  assert.match(all.headers.get('x-robots-tag'), /noindex/);

  const refused = await post('/admin/backup', {env, cookie: session});
  assert.equal(refused.status, 303);
  assert.equal(refused.headers.get('location'), '/admin/backup');
});

test('a backup holds every message and every report, past the admin page limits', async () => {
  const statements = [];
  const listed = [];
  const env = stubEnv({
    SITE_DB: {
      prepare(statement) {
        statements.push(statement);
        return {
          all: async () => {
            if (statement.includes('COUNT(*)')) {
              return {results: [{status: 'approved', total: 240}, {status: 'pending', total: 3}]};
            }
            if (statement.includes('FROM settings')) return {results: []};
            return {results: Array.from({length: 201}, (_, index) => ({
              id: `entry-${index}`, name: 'Sammy', message: 'Hi', date: '2026-11-01T00:00:00Z', status: 'approved'
            }))};
          }
        };
      }
    },
    REPORTS: {
      list: async (options) => {
        listed.push(options);
        return options.cursor
          ? {keys: [{name: 'report:0000000000002:def'}], list_complete: true}
          : {keys: [{name: 'report:0000000000001:abc'}], list_complete: false, cursor: 'next-page'};
      },
      get: async () => 'not a sealed report'
    }
  });
  const {session} = await signIn(env);

  const markup = await (await get('/admin/backup', {env, cookie: session})).text();
  assert.match(markup, /243 messages/);
  assert.match(markup, /2 reports/);

  const guestbook = await (await get('/admin/backup/guestbook.csv', {env, cookie: session})).text();
  assert.equal(guestbook.trimEnd().split('\r\n').length, 202);
  const exportQuery = statements.find((statement) => statement.includes('FROM guestbook') && !statement.includes('COUNT(*)'));
  assert.doesNotMatch(exportQuery, /LIMIT/, 'the guestbook export is not capped');

  const reports = await (await get('/admin/backup/reports.csv', {env, cookie: session})).text();
  assert.match(reports, /0000000000001:abc/);
  assert.match(reports, /0000000000002:def/);
  assert.deepEqual(listed.at(-1), {prefix: 'report:', cursor: 'next-page'});

  const all = await (await get('/admin/backup/all.json', {env, cookie: session})).json();
  assert.equal(all.guestbook.length, 201);
  assert.equal(all.reports.length, 2);
});

// ---------------------------------------------------------------------------- the admin console (../admin)

// The console's Worker, as a binding that records what it was sent.
function consoleBinding() {
  const received = [];
  return {
    received,
    fetch: async (request) => {
      received.push({url: request.url, method: request.method, headers: Object.fromEntries(request.headers)});
      return new Response('console page', {headers: {'content-type': 'text/html'}});
    }
  };
}
const identityOf = (header) => JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));

test('a session is recorded at sign-in, and one signed out from the console stops working', async () => {
  const db = settingsStore();
  const env = stubEnv({SITE_DB: db});
  const {session} = await signIn(env);
  const [record] = [...env.SITE_DB.sessions.values()];
  assert.ok(record, 'sign-in writes a session row');
  assert.equal(record.login, 'foulfoxhacks');
  assert.ok(env.SITE_DB.auditRows.some((row) => row.action === 'sign-in' && row.via === 'github'));
  assert.equal((await get('/admin/settings', {env, cookie: session})).status, 200);
  record.revoked_at = new Date().toISOString();
  const after = await get('/admin/settings', {env, cookie: session});
  assert.equal(after.status, 303, 'a revoked session is sent back to sign in');
});

test('a session from before sessions were recorded is refused once they are', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  assert.equal((await get('/admin/settings', {env: {...env, SITE_DB: withConsoleTables(settingsStore())}, cookie: session})).status, 303);
});

test('signing out ends the session record and is logged', async () => {
  const env = stubEnv({SITE_DB: settingsStore()});
  const {session} = await signIn(env);
  const out = await post('/admin/logout', {env, cookie: session});
  assert.equal(out.status, 303);
  const [record] = [...env.SITE_DB.sessions.values()];
  assert.ok(record.revoked_at);
  assert.ok(env.SITE_DB.auditRows.some((row) => row.action === 'sign-out'));
  assert.equal((await get('/admin/settings', {env, cookie: session})).status, 303, 'the old cookie no longer works');
});

test('every write in the pages served here is logged by path and result', async () => {
  const env = stubEnv({SITE_DB: settingsStore()});
  const {session} = await signIn(env);
  await postForm('/admin/settings/guestbook', {open: '0'}, {env, cookie: session});
  const row = env.SITE_DB.auditRows.find((entry) => entry.action === 'admin.write');
  assert.equal(row.target, '/admin/settings/guestbook');
  assert.equal(row.actor, 'foulfoxhacks');
  assert.deepEqual(JSON.parse(row.detail), {status: 303});
});

test('console pages go to the console Worker with the verified identity, and a forged one is dropped', async () => {
  const admin = consoleBinding();
  const env = stubEnv({SITE_DB: settingsStore(), ADMIN: admin});
  const {session} = await signIn(env);
  const response = await get('/admin/activity', {env, cookie: session, headers: {'x-admin-identity': 'forged', 'x-admin-client-ip': '1.2.3.4', 'cf-connecting-ip': '203.0.113.9'}});
  assert.equal(await response.text(), 'console page');
  const [sent] = admin.received;
  const identity = identityOf(sent.headers['x-admin-identity']);
  assert.equal(identity.login, 'foulfoxhacks');
  assert.equal(identity.via, 'github');
  assert.ok(identity.sid && identity.csrf && identity.authAt && identity.exp);
  assert.equal(sent.headers['x-admin-client-ip'], '203.0.113.9', 'the browser x-admin-* headers are replaced');
  assert.equal(identity.sid, [...env.SITE_DB.sessions.keys()][0], 'the identity is the recorded session');
  for (const path of ['/admin/sessions', '/admin/system', '/admin/api/console/preferences']) {
    await get(path, {env, cookie: session});
  }
  assert.deepEqual(admin.received.map((entry) => new URL(entry.url).pathname), ['/admin/activity', '/admin/sessions', '/admin/system', '/admin/api/console/preferences']);
  const signedOut = await get('/admin/activity', {env});
  assert.equal(signedOut.status, 303, 'without a session the console is never reached');
  assert.equal(admin.received.length, 4);
});

test('the scheduler tick reaches the console without a session, and only it does', async () => {
  const admin = consoleBinding();
  const env = stubEnv({ADMIN: admin});
  const tick = await worker.fetch(new Request(`${SITE}/admin/api/cron/tick`, {method: 'POST', headers: {authorization: 'Bearer token', 'x-admin-identity': 'forged'}}), env);
  assert.equal(tick.status, 200);
  assert.equal(admin.received[0].headers.authorization, 'Bearer token');
  assert.equal(admin.received[0].headers['x-admin-identity'], undefined, 'no identity, and no forged one');
  const noConsole = await worker.fetch(new Request(`${SITE}/admin/api/cron/tick`, {method: 'POST'}), stubEnv());
  assert.equal(noConsole.status, 503);
});

test('the console scripts and styles are served from /_admin/ through its Worker', async () => {
  const admin = consoleBinding();
  const response = await worker.fetch(new Request(`${SITE}/_admin/Palette.abc.js`, {headers: {cookie: 'admin_session=x'}}), stubEnv({ADMIN: admin}));
  assert.equal(response.status, 200);
  assert.equal(admin.received[0].headers.cookie, undefined, 'no cookie is passed along for a static file');
  assert.equal((await worker.fetch(new Request(`${SITE}/_admin/x.js`), stubEnv())).status, 404);
});

test('changing a key needs a sign-in from the last 15 minutes, and sign-in returns to it', async () => {
  const env = stubEnv({SITE_DB: settingsStore()});
  const {session} = await signIn(env);
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  try {
    const stale = await postForm('/admin/keys/discord', {DISCORD_CLIENT_ID: '123456789012345678'}, {env, cookie: session});
    assert.equal(stale.status, 303);
    assert.equal(stale.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Fkeys');
    assert.equal(env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_ID'), false, 'nothing was saved');
  } finally {
    Date.now = realNow;
  }
  const fresh = await postForm('/admin/keys/discord', {DISCORD_CLIENT_ID: '123456789012345678'}, {env, cookie: session});
  assert.match(decodeURIComponent(fresh.headers.get('location')), /Discord sign-in: saved/);

  const reauth = await (await get('/admin/reauth?next=/admin/keys', {env})).text();
  assert.match(reauth, /This change needs a sign-in from the last 15 minutes/);
  assert.match(reauth, /<input type="hidden" name="next" value="\/admin\/keys"\/>/);
  const upstream = stubFetch();
  try {
    const start = await get('/admin/login?next=/admin/keys', {env});
    const state = cookieValue(start, 'admin_oauth_state');
    const done = await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
    assert.equal(done.headers.get('location'), '/admin/keys', 'back where the change was made');
    const evil = await get('/admin/login?next=https://evil.example/', {env});
    const evilState = cookieValue(evil, 'admin_oauth_state');
    const evilDone = await get(`/admin/callback?code=abc&state=${evilState}`, {env, cookie: `admin_oauth_state=${evilState}`});
    assert.equal(evilDone.headers.get('location'), '/admin/', 'a return path outside /admin is ignored');
  } finally { upstream.restore(); }
});
