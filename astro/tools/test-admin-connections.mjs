// The admin surface holds live platform credentials, so every way in that should be closed is
// asserted closed here rather than reasoned about. The Worker is imported directly and driven
// with a stub KV namespace and a stub fetch, so these run offline in milliseconds.

import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/src/worker.js';
import { PLATFORMS, githubToken, TOKEN_RETRY_MAX_MS } from '../worker/src/admin-connections.js';
import { seal } from '../worker/src/sealed.js';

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
    TIKTOK_POST_CLIENT_KEY: 'ttp-key',
    TIKTOK_POST_CLIENT_SECRET: 'ttp-secret',
    TWITCH_CLIENT_ID: 'tw-id',
    TWITCH_CLIENT_SECRET: 'tw-secret',
    KICK_CLIENT_ID: 'kick-id',
    KICK_CLIENT_SECRET: 'kick-secret',
    INSTAGRAM_LOGIN_CLIENT_ID: 'ig-app-id',
    INSTAGRAM_LOGIN_CLIENT_SECRET: 'ig-app-secret',
    INSTAGRAM_CONFIG_ID: '2395947477837989',
    FACEBOOK_CLIENT_ID: 'fb-app-id',
    FACEBOOK_CLIENT_SECRET: 'fb-app-secret',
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

// The Pages the Instagram login grants: one linked to another Instagram account, and Sammy's Page,
// linked to @akasammythepuppy.
const SAMMY_PAGES = [
  {id: '111', name: 'Someone Else', access_token: 'other-page-token', instagram_business_account: {id: '17800000000000001', username: 'someoneelse'}},
  {id: '222', name: 'AKASammyThePuppy', access_token: 'sammy-page-token', instagram_business_account: {id: '17800000000000000', username: 'akasammythepuppy'}}
];

// Every upstream call the module makes, answered from a table. Anything unexpected throws, so a
// test cannot accidentally pass by reaching the real internet.
function stubFetch({githubLogin = 'foulfoxhacks', token = {}, identity, tokenStatus = 200, githubToken, instagramScopes = ['instagram_basic', 'pages_show_list', 'pages_read_engagement'], facebookScopes = ['public_profile'], instagramPages = SAMMY_PAGES} = {}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({url, method: init.method || 'GET', body: init.body ? String(init.body) : null, userAgent: new Headers(init.headers).get('user-agent')});
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
    if (url.startsWith('https://github.com/login/oauth/access_token')) return githubToken ? githubToken() : reply({access_token: 'gh-token'});
    if (url.startsWith('https://api.github.com/user')) return reply({login: githubLogin});
    if (url.startsWith('https://graph.facebook.com/v26.0/oauth/access_token')) {
      const query = new URL(url).searchParams;
      const app = query.get('client_id') === 'ig-app-id' ? 'ig' : 'fb';
      return reply(query.get('grant_type') === 'fb_exchange_token'
        ? {access_token: `${app}-long-user`, token_type: 'bearer', expires_in: 60 * 86400}
        : {access_token: `${app}-short-user`, token_type: 'bearer', expires_in: 3600});
    }
    if (url.startsWith('https://graph.facebook.com/v26.0/debug_token')) {
      const query = new URL(url).searchParams;
      const input = query.get('input_token');
      const app = query.get('access_token').split('|')[0];
      if (input === 'fb-long-user') return reply({data: {app_id: app, is_valid: true, type: 'USER', expires_at: Math.floor(Date.now() / 1000) + 60 * 86400, scopes: facebookScopes}});
      if (input === 'ig-long-user') return reply({data: {app_id: app, is_valid: true, type: 'USER', expires_at: Math.floor(Date.now() / 1000) + 60 * 86400, scopes: instagramScopes}});
      return reply({data: {app_id: app, is_valid: true, type: 'PAGE', expires_at: 0, scopes: instagramScopes}});
    }
    if (url.startsWith('https://graph.facebook.com/v26.0/me/accounts')) return reply({data: instagramPages});
    if (url.startsWith('https://graph.facebook.com/v26.0/me?')) return reply({id: '5550001', name: 'Sammy J'});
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
// Meta's Connect answers with a page that refreshes into Meta rather than a 303: a signed-in browser
// is sent on from www.facebook.com to business.facebook.com, which the Connections page's form-action
// would block mid-chain. Returns the authorize URL after checking the page and its state cookie.
async function metaHandOff(response) {
  assert.equal(response.status, 200, 'a page, not a redirect the form-action policy would govern');
  assert.match(response.headers.get('set-cookie') ?? '', /admin_oauth_state=/, 'the state cookie is still set');
  const body = await response.text();
  const refresh = body.match(/<meta http-equiv="refresh" content="0; url=([^"]+)">/);
  const link = body.match(/<a id="continue" href="([^"]+)">/);
  assert.ok(refresh && link, 'it refreshes into Meta and offers a link if the refresh is blocked');
  const decode = (value) => value.replaceAll('&amp;', '&');
  assert.equal(decode(refresh[1]), decode(link[1]));
  return new URL(decode(refresh[1]));
}

const post = (path, {env, cookie} = {}) =>
  worker.fetch(new Request(`${SITE}${path}`, {method: 'POST', headers: cookie ? {cookie} : {}}), env);

// The console's calls into this Worker (backendRequest), as its SITE binding makes them: at a
// hostname only a service binding reaches, carrying the browser's own session cookie.
const BACKEND = 'https://admin-backend.internal';
const backendGet = (path, {env, cookie} = {}) =>
  worker.fetch(new Request(`${BACKEND}${path}`, {headers: {accept: 'application/json', ...(cookie ? {cookie} : {})}}), env);
const backendPost = (path, body, {env, cookie} = {}) =>
  worker.fetch(new Request(`${BACKEND}${path}`, {method: 'POST', headers: {'content-type': 'application/json', ...(cookie ? {cookie} : {})}, body: JSON.stringify(body)}), env);
// One platform as the console's Connections page receives it.
const platformOf = async (env, cookie, id) => (await (await backendGet('/connections', {env, cookie})).json()).platforms.find((item) => item.id === id);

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
  const authorize = start.status === 200 ? await metaHandOff(start) : new URL(start.headers.get('location'));
  return authorize.searchParams.get('state');
}


test('Instagram uses Facebook Login for Business on its own app and keeps the linked Page’s token', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);

  const authorize = await metaHandOff(await post('/admin/connect/instagram', {env, cookie: session}));
  assert.equal(authorize.origin + authorize.pathname, 'https://www.facebook.com/v26.0/dialog/oauth');
  assert.equal(authorize.searchParams.get('client_id'), 'ig-app-id');
  assert.equal(authorize.searchParams.get('config_id'), '2395947477837989');
  assert.equal(authorize.searchParams.has('scope'), false, 'the configuration, not a scope query, sets the permissions');
  assert.equal(authorize.searchParams.get('response_type'), 'code');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${SITE}/admin/oauth/instagram/callback`);
  assert.ok(authorize.searchParams.get('state'));

  const upstream = stubFetch();
  try {
    const state = authorize.searchParams.get('state');
    const callback = await get(`/admin/oauth/instagram/callback?code=one-use-code&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
    assert.equal(callback.headers.get('location'), '/admin/connections?connected=instagram');
    assert.ok(upstream.calls.some(call => call.url.includes('grant_type=fb_exchange_token') && call.url.includes('client_id=ig-app-id')), 'the user token is made long-lived with the Instagram app');
    assert.ok(upstream.calls.some(call => call.url.includes('instagram_business_account')));
    assert.ok(upstream.calls.every(call => !/instagram\.com/.test(new URL(call.url).hostname)), 'nothing calls Instagram Login');
  } finally { upstream.restore(); }

  const stored = await env.ADMIN_GRANTS.get('grant:instagram');
  assert.doesNotMatch(stored, /sammy-page-token|ig-long-user|ig-app-secret|akasammythepuppy/, 'sealed');
  const body = await (await get('/admin/api/grant/instagram', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}})).json();
  assert.equal(body.accessToken, 'sammy-page-token', 'the Page token, not the login token');
  assert.equal(body.identity, 'akasammythepuppy');
  assert.equal(body.accountId, '17800000000000000', 'the linked Instagram account, not the Page');
  assert.equal(body.tokenType, 'PAGE');
  assert.equal(body.expiresAt, null, 'a Page token from a long-lived user token does not expire');
  assert.deepEqual(body.scopes, ['instagram_basic', 'pages_show_list', 'pages_read_engagement']);
  assert.ok(!('refreshToken' in body));
});

test('Instagram refuses Pages without @akasammythepuppy and a token missing a permission', async () => {
  for (const [label, options, expected] of [
    ['only another account linked', {instagramPages: [SAMMY_PAGES[0]]}, /linked to a different Instagram account/],
    ['no Instagram account linked', {instagramPages: [{id: '333', name: 'Plain Page', access_token: 'plain'}]}, /No Instagram professional account is linked/],
    ['no Page granted at all', {instagramPages: []}, /Meta granted no Facebook Pages\. Switch Facebook back to your personal profile/],
    ['missing pages_read_engagement', {instagramScopes: ['instagram_basic', 'pages_show_list']}, /missing pages_read_engagement/]
  ]) {
    const env = stubEnv();
    const {session} = await signIn(env);
    const state = await beginConnect(env, session, 'instagram');
    const upstream = stubFetch(options);
    try {
      const response = await get(`/admin/oauth/instagram/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
      assert.match(decodeURIComponent(response.headers.get('location')), expected, label);
    } finally { upstream.restore(); }
    assert.equal(await env.ADMIN_GRANTS.get('grant:instagram'), null, `${label}: nothing may be stored`);
  }
});

test('Facebook uses classic Facebook Login on its own app, with public_profile and no business configuration', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const authorize = await metaHandOff(await post('/admin/connect/facebook', {env, cookie: session}));
  assert.equal(authorize.origin + authorize.pathname, 'https://www.facebook.com/v26.0/dialog/oauth');
  assert.equal(authorize.searchParams.get('client_id'), 'fb-app-id');
  assert.equal(authorize.searchParams.has('config_id'), false, 'no Facebook Login for Business configuration');
  assert.equal(authorize.searchParams.get('scope'), 'public_profile', 'a Consumer app asks for no Page permission');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${SITE}/admin/oauth/facebook/callback`);

  const upstream = stubFetch();
  try {
    const state = authorize.searchParams.get('state');
    const callback = await get(`/admin/oauth/facebook/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`});
    assert.equal(callback.headers.get('location'), '/admin/connections?connected=facebook');
    assert.ok(upstream.calls.some(call => call.url.includes('grant_type=fb_exchange_token') && call.url.includes('client_id=fb-app-id')));
  } finally { upstream.restore(); }
  const body = await (await get('/admin/api/grant/facebook', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}})).json();
  assert.equal(body.accessToken, 'fb-long-user');
  assert.equal(body.identity, 'Sammy J');
  assert.equal(body.accountId, '5550001');
  assert.equal(body.tokenType, 'USER');
  assert.deepEqual(body.scopes, ['public_profile']);
});

test('TikTok posting is matched to the TikTok connection’s account by union_id, since it may not read the username', async () => {
  // Each app's token answers user/info with what that app may see: the posting app no username.
  const tiktokFetch = ({postingUnion = 'union-sammy'} = {}) => {
    const calls = [];
    const previous = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      calls.push(url);
      const reply = (body) => new Response(JSON.stringify(body), {headers: {'content-type': 'application/json'}});
      if (url.startsWith('https://open.tiktokapis.com/v2/oauth/token')) {
        const posting = String(init.body).includes('client_key=ttp-key');
        return reply(posting
          ? {access_token: 'ttp-access', refresh_token: 'ttp-refresh', scope: 'user.info.basic,video.publish', expires_in: 86400, refresh_expires_in: 365 * 86400}
          : {access_token: 'tt-access', refresh_token: 'tt-refresh', scope: PLATFORMS.tiktok.scopes.join(','), expires_in: 86400, refresh_expires_in: 365 * 86400});
      }
      if (url.startsWith('https://open.tiktokapis.com/v2/user/info')) {
        const token = new Headers(init.headers).get('authorization');
        if (token === 'Bearer ttp-access') {
          assert.doesNotMatch(url, /username/, 'the posting app must not ask for the username');
          return reply({data: {user: {open_id: 'open-post', union_id: postingUnion, display_name: 'Sammy'}}});
        }
        return reply({data: {user: {open_id: 'open-stats', union_id: 'union-sammy', username: 'akasammythepuppy'}}});
      }
      throw new Error(`unexpected upstream call: ${url}`);
    };
    return {calls, restore: () => { globalThis.fetch = previous; }};
  };
  const connect = async (env, session, platform, stub) => {
    const state = await beginConnect(env, session, platform);
    try {
      return decodeURIComponent((await get(`/admin/oauth/${platform}/callback?code=c&state=${state}`, {env, cookie: `admin_oauth_state=${state}; ${session}`})).headers.get('location'));
    } finally { stub.restore(); }
  };

  const env = stubEnv();
  const {session} = await signIn(env);
  assert.match(await connect(env, session, 'tiktokpost', tiktokFetch()), /Connect TikTok first/, 'without the TikTok connection there is nothing to match');
  assert.equal(await connect(env, session, 'tiktok', tiktokFetch()), '/admin/connections?connected=tiktok');
  assert.match(await connect(env, session, 'tiktokpost', tiktokFetch({postingUnion: 'union-someone-else'})), /different TikTok account/);
  assert.equal(await env.ADMIN_GRANTS.get('grant:tiktokpost'), null, 'a different account stores nothing');
  assert.equal(await connect(env, session, 'tiktokpost', tiktokFetch()), '/admin/connections?connected=tiktokpost');
  const body = await (await get('/admin/api/grant/tiktokpost', {env, headers: {authorization: `Bearer ${POLLER_TOKEN}`}})).json();
  assert.equal(body.identity, 'akasammythepuppy');
  assert.equal(body.accessToken, 'ttp-access');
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

  const listed = await (await backendGet('/connections', {env, cookie: session})).text();
  assert.doesNotMatch(listed, /tt-access|tt-refresh/, 'the console is never sent a token');
  const tiktok = JSON.parse(listed).platforms.find((item) => item.id === 'tiktok');
  assert.equal(tiktok.state, 'connected');
  assert.ok(tiktok.scopes.includes('user.info.stats'));
  assert.equal(tiktok.credentialsConfigured, true);
  assert.deepEqual(tiktok.recordedScopes, PLATFORMS.tiktok.scopes);
  const twitch = JSON.parse(listed).platforms.find((item) => item.id === 'twitch');
  assert.equal(twitch.credentialsConfigured, true);
  assert.equal(twitch.recordedScopes, null);
  assert.doesNotMatch(listed, /tt-secret|tw-secret|tt-key|tw-id/);
  assert.equal(tiktok.authorizeOrigin, 'https://www.tiktok.com', 'the console names it in form-action');
});

test('connection readiness is a boolean and recorded scopes are filtered to the declared provider scopes', async () => {
  const env = stubEnv({TWITCH_CLIENT_SECRET: ''});
  const {session} = await signIn(env);
  const twitch = await platformOf(env, session, 'twitch');
  assert.equal(twitch.credentialsConfigured, false);
  assert.equal(twitch.recordedScopes, null);
  await env.ADMIN_GRANTS.put('grant:twitch', await seal(env, {accessToken:'synthetic-secret-token', identity:'akasammythepuppy', scopes:['moderator:read:followers','synthetic-secret-token']}));
  const response = await backendGet('/connections', {env, cookie:session});
  const text = await response.text();
  assert.doesNotMatch(text, /synthetic-secret-token/);
  const connected = JSON.parse(text).platforms.find((item) => item.id === 'twitch');
  assert.deepEqual(connected.recordedScopes, ['moderator:read:followers']);
  assert.match(connected.detail, /moderator:read:followers/);
  assert.equal((await backendGet('/connections', {env})).status, 401);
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
  assert.match((await platformOf(env, session, 'tiktok')).state, /^(expired|expiring)$/);
});

test('forgetting a grant removes it, through the backend and only with a POST', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  await connect(env, session);
  assert.ok(await env.ADMIN_GRANTS.get('grant:tiktok'));

  assert.equal((await backendGet('/connections/forget', {env, cookie: session})).status, 404);
  assert.ok(await env.ADMIN_GRANTS.get('grant:tiktok'), 'a GET must not delete anything');
  assert.equal((await backendPost('/connections/forget', {platform: 'tiktok'}, {env})).status, 401, 'nor anything without a session');

  assert.deepEqual(await (await backendPost('/connections/forget', {platform: 'tiktok'}, {env, cookie: session})).json(), {ok: true, label: 'TikTok'});
  assert.equal(await env.ADMIN_GRANTS.get('grant:tiktok'), null);
  assert.equal((await backendPost('/connections/forget', {platform: 'myspace'}, {env, cookie: session})).status, 404);
  assert.equal((await post('/admin/disconnect/tiktok', {env, cookie: session})).status, 404, 'the old address is gone');
});

test('a grant sealed with a different key is reported, not treated as connected', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  await connect(env, session);
  const rotated = {...env, ADMIN_GRANT_KEY: 'b2'.repeat(32)};
  const tiktok = await platformOf(rotated, session, 'tiktok');
  assert.equal(tiktok.state, 'unreadable');
  assert.match(tiktok.detail, /could not be decrypted/);
  assert.equal((await get('/admin/api/grant/tiktok', {env: rotated, headers: {authorization: `Bearer ${POLLER_TOKEN}`}})).status, 409);
});

test('every platform declares what it needs and whether its endpoints are proven', () => {
  for (const [id, definition] of Object.entries(PLATFORMS)) {
    for (const field of ['label', 'authorize', 'token', 'clientIdParam', 'clientIdVar', 'clientSecretVar', 'why']) {
      assert.ok(definition[field], `${id} is missing ${field}`);
    }
    // Only Facebook's personal sign-in has no fixed account; every other grant is checked by name.
    if (id !== 'facebook') assert.ok(definition.account, `${id} is missing account`);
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

// Stands in for DecAPI's Twitch counters (public-counters.js).
const counters = (viewers) => async () => new Response(String(viewers), {headers: {'content-type': 'text/plain'}});

test('every signed-in page is the console’s now, the content pages included', async () => {
  const admin = consoleBinding();
  const env = stubEnv({ADMIN: admin});
  const {session} = await signIn(env);
  assert.equal(await (await get('/admin/', {env, cookie: session})).text(), 'console page');
  for (const path of ['/admin/content', '/admin/content/new?collection=blog', '/admin/content/edit?file=blog/2026-11-04-back-to-streaming.md', '/admin/content/import']) {
    assert.equal(await (await get(path, {env, cookie: session})).text(), 'console page', path);
  }
  await postForm('/admin/content/save', {collection: 'blog', title: 'x'}, {env, cookie: session});
  assert.deepEqual(admin.received.map((sent) => new URL(sent.url).pathname), ['/admin/', '/admin/content', '/admin/content/new', '/admin/content/edit', '/admin/content/import', '/admin/content/save']);
});

test('the backend’s overview reports each part on its own, so one failed read is only that part', async () => {
  const env = stubEnv({COUNTER_FETCH: async () => { throw new Error('down'); }});
  const {session} = await signIn(env);
  const response = await backendGet('/overview', {env, cookie: session});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  for (const part of ['guestbook', 'reports', 'boops', 'live']) assert.equal(body[part].ok, false, `${part} couldn’t be read`);
  assert.equal(Object.keys(body.connections).length, Object.keys(PLATFORMS).length, 'the connections are still listed');
  const unread = await (await backendGet('/counts', {env, cookie: session})).json();
  assert.deepEqual({guestbook: unread.guestbook, reports: unread.reports}, {guestbook: 0, reports: 0}, 'no count is invented');
  assert.equal(typeof unread.notifications, 'number', 'and the notification badge is always a number');
});

test('the backend’s overview and counts carry what waits, the live reading and the deployed version', async () => {
  const env = stubEnv({
    SITE_DB: siteDb({pending: 2, approved: 5, boops: 1041}),
    REPORTS: {list: async () => ({keys: [{name: 'report:1'}]})},
    COUNTER_FETCH: counters(3),
    CF_VERSION_METADATA: {id: 'abcdef1234567890', tag: '', timestamp: '2026-11-09T15:00:00.000Z'}
  });
  const {session} = await signIn(env);
  const body = await (await backendGet('/overview', {env, cookie: session})).json();
  assert.deepEqual(body.guestbook, {ok: true, value: {pending: 2, approved: 5}});
  assert.deepEqual(body.reports, {ok: true, value: 1});
  assert.deepEqual(body.boops, {ok: true, value: 1041});
  assert.equal(body.live.ok, true);
  assert.equal(body.live.value.twitch.live, true);
  assert.equal(Object.values(body.connections).filter((connection) => connection.state !== 'connected').length, 6);
  assert.equal(body.version.id, 'abcdef1234567890');
  const counted = await (await backendGet('/counts', {env, cookie: session})).json();
  assert.deepEqual({guestbook: counted.guestbook, reports: counted.reports}, {guestbook: 2, reports: 1});
  assert.ok(counted.notifications >= 0);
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

test('the pages this Worker still draws stand alone, with no admin navigation', async () => {
  const env = stubEnv();
  const gate = await (await get('/admin/', {env})).text();
  assert.doesNotMatch(gate, /Admin sections|aria-current/, 'the sign-in page has no sidebar');
  assert.doesNotMatch(gate, /action="\/admin\/logout"/, 'nor a sign-out button before anyone is signed in');
});

test('the backend serves the build’s report to the console, and only with a session', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  const {report} = await (await backendGet('/report', {env, cookie: session})).json();
  assert.equal(report.build, '2026.11.10-abc1234');
  assert.ok(report.pages.some((item) => item.path === '/about/' && item.issues.includes('2 main headings')));
  assert.equal((await backendGet('/report', {env})).status, 401, 'without the session cookie it answers nothing');
  assert.deepEqual(await (await backendGet('/report', {env: stubEnv({ASSETS: reportAssets(null)}), cookie: session})).json(), {report: null});
});

test('IndexNow is sent through the backend with a POST, and the answer is reported back', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  assert.equal((await backendGet('/indexnow', {env, cookie: session})).status, 404, 'a GET sends nothing');
  const previous = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push({url: String(url), body: JSON.parse(init.body)}); return new Response(null, {status: 200}); };
  try {
    const result = await (await backendPost('/indexnow', {days: 7}, {env, cookie: session})).json();
    assert.equal(result.ok, true);
    assert.match(result.text, /^Sent 1 page changed in the last 7 days/);
    assert.deepEqual(sent[0].body.urlList, ['https://akasammythepuppy.me/']);
    await backendPost('/indexnow', {days: 9999}, {env, cookie: session});
    assert.equal(sent.length, 2, 'an odd span still sends, over the default week');
  } finally {
    globalThis.fetch = previous;
  }
});

test('the build’s report carries each post’s file, which the console’s library links to the editor', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  const {report} = await (await backendGet('/report', {env, cookie: session})).json();
  assert.equal(report.content.blog.length, 1);
  assert.equal(report.content.changelog.length, 1);
  assert.equal(report.content.blog[0].file, 'astro/src/content/blog/2026-11-04-back-to-streaming.md');
  assert.ok(report.content.changelog[0].notes.includes('Search title is 61 characters'));
});

test('settings are the console’s now: every settings address goes there and nothing is saved here', async () => {
  const db = settingsStore();
  const admin = consoleBinding();
  const env = stubEnv({SITE_DB: db, ADMIN: admin});
  const {session} = await signIn(env);
  assert.equal(await (await get('/admin/settings', {env, cookie: session})).text(), 'console page');
  await postForm('/admin/settings/announcement', {on: '1', message: 'Live tonight!'}, {env, cookie: session});
  assert.deepEqual(admin.received.map((sent) => `${sent.method} ${new URL(sent.url).pathname}`), ['GET /admin/settings', 'POST /admin/settings/announcement']);
  assert.equal(db.store.size, 0);
});

test('Reports, Keys, Connections and Alerts are the console’s now, old addresses included, and change nothing here', async () => {
  const admin = consoleBinding();
  const env = stubEnv({ADMIN: admin, REPORTS: {list: async () => ({keys: []}), delete: async () => { throw new Error('nothing may be deleted here'); }}});
  const {session} = await signIn(env);
  for (const path of ['/admin/reports', '/admin/keys', '/admin/connections', '/admin/alerts']) {
    assert.equal(await (await get(path, {env, cookie: session})).text(), 'console page', path);
  }
  await postForm('/admin/keys/discord', DISCORD_KEYS, {env, cookie: session});
  await postForm('/admin/reports/delete/x', {}, {env, cookie: session});
  await postForm('/admin/alerts/send', {body: 'Hi', confirm: '1'}, {env, cookie: session});
  assert.deepEqual(admin.received.slice(-3).map((sent) => new URL(sent.url).pathname), ['/admin/keys/discord', '/admin/reports/delete/x', '/admin/alerts/send']);
  assert.equal(env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_ID'), false, 'the old Keys form saves nothing here');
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

// A request body as text, whatever form the caller sent it in (ametherian-http sends bytes).
const bodyText = (body) => (body == null ? null : typeof body === 'string' ? body : body instanceof URLSearchParams ? body.toString() : new TextDecoder().decode(body));

// GitHub's contents API for one repository, as a Map of path to {sha, text}.
function githubStub(files = {}) {
  const store = new Map(Object.entries(files).map(([path, value]) => [path, {sha: 'sha-1', text: value}]));
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const auth = new Headers(init.headers).get('authorization');
    calls.push({url, method: init.method || 'GET', auth, body: init.body ? JSON.parse(bodyText(init.body)) : null});
    if (!url.startsWith(CONTENTS)) throw new Error(`unexpected upstream call: ${url}`);
    const path = url.slice(CONTENTS.length).split('?')[0];
    if ((init.method || 'GET') === 'GET') {
      if (path === 'blog' || path === 'changelog') return new Response('[]', {headers: {'content-type': 'application/json'}});
      const found = store.get(path);
      return found
        ? new Response(JSON.stringify({sha: found.sha, content: b64(found.text)}), {headers: {'content-type': 'application/json'}})
        : new Response('{"message":"Not Found"}', {status: 404});
    }
    const body = JSON.parse(bodyText(init.body));
    const existing = store.get(path);
    if (existing && body.sha !== existing.sha) return new Response('{"message":"conflict"}', {status: 409});
    store.set(path, {sha: 'sha-2', text: unb64(body.content)});
    return new Response(JSON.stringify({commit: {sha: 'c0ffee', html_url: 'https://github.com/commit'}}), {status: existing ? 200 : 201, headers: {'content-type': 'application/json'}});
  };
  return {store, calls, restore: () => { globalThis.fetch = previous; }};
}

// The editor's form as the console sends it to /content/save: the file it edits and its fields.
const saveEntry = (form, options) => {
  const {collection, file, sha, ...fields} = form;
  return backendPost('/content/save', {collection, file, sha, fields}, options);
};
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

test('a post opens from GitHub for the editor with every field filled in', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await backendGet('/content/entry?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: session});
    assert.equal(response.status, 200);
    const opened = await response.json();
    assert.equal(opened.collection, 'blog');
    assert.equal(opened.sha, 'sha-1');
    assert.equal(opened.entry.title, 'I’m Back!');
    assert.equal(opened.entry.keywords, 'streaming\nfurry\nVRChat');
    assert.equal(opened.live, '/blog/back-to-streaming/');
    assert.equal(github.calls[0].auth, 'Bearer gh-token', 'GitHub is called with the token from sign-in');
    assert.equal((await backendGet('/content/entry?file=blog/2026-11-04-back-to-streaming.md', {env})).status, 401, 'and only for a session');
  } finally { github.restore(); }
});

test('publishing commits the edit as Sammy, and keeps the frontmatter the editor doesn’t touch', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await saveEntry(editorForm(), {env, cookie: session});
    assert.equal(response.status, 200);
    const saved = await response.json();
    assert.equal(saved.message, 'Published “I’m Back!”. The site rebuilds in about two minutes.');
    assert.equal(saved.file, 'blog/2026-11-04-back-to-streaming.md');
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
    const response = await saveEntry(editorForm(fields), {env, cookie: session});
    assert.match((await response.json()).message, /^Saved “Streaming schedule: Fall 2026!” as a draft/);
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.url, `${CONTENTS}blog/2026-11-10-streaming-schedule-fall-2026.md`);
    assert.equal(put.body.sha, undefined, 'a new file has no previous version');
    assert.equal(put.body.message, 'Add blog post “Streaming schedule: Fall 2026!” (draft) from the admin panel');
    assert.match(github.store.get('blog/2026-11-10-streaming-schedule-fall-2026.md').text, /\ndraft: true\n/);

    const clash = await saveEntry(editorForm({...fields, slug: 'taken'}), {env, cookie: session});
    assert.equal(clash.status, 409);
    assert.match((await clash.json()).errors.slug, /already a post at that date and address/);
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
      const response = await saveEntry(editorForm({...fields, summary: 'Keep this summary'}), {env, cookie: session});
      assert.equal(response.status, 400, JSON.stringify(fields));
      const refused = await response.json();
      assert.match(Object.values(refused.errors).join(' '), message);
      assert.equal(refused.entry.summary, 'Keep this summary', 'what was typed comes back for the editor');
    }
    const changelog = await saveEntry(editorForm({collection: 'changelog', file: '', sha: '', title: 'x'.repeat(61)}), {env, cookie: session});
    assert.match((await changelog.json()).errors.searchTitle, /give a search title of 60 or less/, 'changelog entries need a search title when the title is long');
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0, 'nothing was committed');
  } finally { github.restore(); }
});

test('an edit made against an older version is refused instead of overwriting', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const response = await saveEntry(editorForm({sha: 'sha-0'}), {env, cookie: session});
    assert.equal(response.status, 409);
    assert.match((await response.json()).text, /changed on GitHub since you opened it/);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);
  } finally { github.restore(); }
});

test('the editor reaches only post and changelog files', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub();
  try {
    for (const file of ['../../wrangler.jsonc', 'blog/../../../.github/workflows/x.md', 'blog/notes.md', 'pages/2026-11-04-x.md', 'blog/2026-11-04-x.md.js']) {
      const view = await backendGet(`/content/entry?file=${encodeURIComponent(file)}`, {env, cookie: session});
      assert.equal(view.status, 404, file);
      const save = await saveEntry(editorForm({file}), {env, cookie: session});
      assert.equal(save.status, 400, file);
      assert.equal((await save.json()).error, 'bad_file');
    }
    assert.equal((await saveEntry(editorForm({collection: 'pages'}), {env, cookie: session})).status, 400, 'only blog posts and changelog entries');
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
    const view = await backendGet('/content/entry?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: old});
    assert.equal(view.status, 403);
    assert.match((await view.json()).text, /Sign out and sign in again/);
    assert.equal((await (await backendGet('/content/access', {env, cookie: old})).json()).canPublish, false);
    const save = await saveEntry(editorForm(), {env, cookie: old});
    assert.equal(save.status, 403);
    const history = await backendGet('/content/history?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: old});
    assert.equal(history.status, 403);
    assert.equal((await history.json()).title, 'Sign in again to see its history');
    assert.equal(github.calls.length, 0);
  } finally { github.restore(); }
});

// ---------------------------------------------------------------------------- scheduled posts

// Far enough ahead that it is always in the future when the tests run. November, so New York is on
// standard time (-05:00).
const LATER = '2030-11-20T09:00';
const LATER_STAMP = '2030-11-20T09:00:00-05:00';

test('scheduling keeps a post a draft with its time, dated and named for the day it goes live', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub();
  try {
    const fields = {file: '', sha: '', slug: '', title: 'Fall schedule', date: '2026-11-12', updated: '', publishAt: LATER};
    const response = await saveEntry(editorForm(fields), {env, cookie: session});
    assert.equal(response.status, 200);
    const saved = await response.json();
    assert.equal(saved.message, 'Scheduled “Fall schedule” for Nov 20, 2030, 9:00 AM New York time. It stays a draft until then.');
    assert.equal(saved.scheduled, LATER_STAMP);
    assert.equal(saved.draft, true, 'a scheduled post is a draft until then, ticked or not');
    assert.equal(saved.file, 'blog/2030-11-20-fall-schedule.md', 'the file is named for the day it goes live');
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.body.message, 'Add blog post “Fall schedule” (scheduled for Nov 20, 2030, 9:00 AM New York time) from the admin panel');
    const written = github.store.get('blog/2030-11-20-fall-schedule.md').text;
    assert.match(written, /\ndate: 2030-11-20\n/, 'the published date is the day it goes live');
    assert.match(written, /\ndraft: true\npublishAt: "2030-11-20T09:00:00-05:00"\nkeywords:/);

    const opened = await (await backendGet('/content/entry?file=blog/2030-11-20-fall-schedule.md', {env, cookie: session})).json();
    assert.equal(opened.entry.publishAt, LATER, 'the editor gets the time back in New York time');
    assert.equal(opened.entry.draft, true);
    assert.equal(opened.live, null);
  } finally { github.restore(); }
});

test('a schedule is cleared by emptying the time, and a time that has passed or isn’t real is refused', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const file = 'blog/2030-11-20-fall-schedule.md';
  const scheduled = POST.replace('slug: back-to-streaming\n', `slug: back-to-streaming\ndraft: true\npublishAt: "${LATER_STAMP}"\n`);
  const github = githubStub({[file]: scheduled});
  try {
    for (const [publishAt, message] of [['2020-01-01T09:00', /Pick a time in the future/], ['2030-02-30T09:00', /Pick a date and time/], ['soon', /Pick a date and time/]]) {
      const refused = await saveEntry(editorForm({file, publishAt, draft: '1'}), {env, cookie: session});
      assert.equal(refused.status, 400, publishAt);
      const answer = await refused.json();
      assert.match(answer.errors.publishAt, message);
      assert.equal(answer.entry.publishAt, publishAt, 'the time comes back as typed');
    }
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);

    const kept = await saveEntry(editorForm({file, publishAt: '', draft: '1'}), {env, cookie: session});
    assert.equal((await kept.json()).message, 'Saved “I’m Back!” as a draft. It isn’t on the site.');
    const draft = github.store.get(file).text;
    assert.match(draft, /\ndraft: true\n/);
    assert.doesNotMatch(draft, /publishAt/, 'an emptied time leaves no schedule behind');
  } finally { github.restore(); }
});

test('a published post is taken off the site by a schedule only when the draft box is ticked too', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = githubStub({'blog/2026-11-04-back-to-streaming.md': POST});
  try {
    const refused = await saveEntry(editorForm({publishAt: LATER, updated: ''}), {env, cookie: session});
    assert.equal(refused.status, 400);
    const answer = await refused.json();
    assert.match(answer.errors.publishAt, /This post is on the site\. Scheduling it takes it off the site until then/);
    assert.equal(answer.entry.draft, false, 'the tick comes back as it was, so it has to be ticked on purpose');
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);

    const taken = await saveEntry(editorForm({publishAt: LATER, draft: '1', updated: ''}), {env, cookie: session});
    assert.equal(taken.status, 200);
    assert.match(github.store.get('blog/2026-11-04-back-to-streaming.md').text, /\ndraft: true\npublishAt: "2030-11-20T09:00:00-05:00"\n/);
  } finally { github.restore(); }
});

// GitHub's history of one file, for the console's history page: commits newest first, each with the
// file's text at that commit (null where that commit removed it), and the file on main now.
const REPOSITORY_API = 'https://api.github.com/repositories/1269481614/';
const SHA = (digit) => digit.repeat(40);
function historyStub({file, versions, current}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({url, auth: new Headers(init.headers).get('authorization')});
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
    if (!url.startsWith(REPOSITORY_API)) throw new Error(`unexpected upstream call: ${url}`);
    const rest = url.slice(REPOSITORY_API.length);
    const person = (version) => ({name: version.author, email: 'x@example.com', date: version.date});
    if (rest.startsWith('commits?')) {
      const query = new URL(url).searchParams;
      assert.equal(query.get('path'), `astro/src/content/${file}`);
      assert.equal(query.get('sha'), 'main');
      return reply(versions.map((version) => ({sha: version.sha, commit: {message: version.message, author: person(version), committer: person(version)}, author: version.login === undefined ? null : {login: version.login}})));
    }
    const commit = rest.match(/^git\/commits\/(.+)$/);
    if (commit) {
      const version = versions.find((candidate) => candidate.sha === commit[1]);
      return version ? reply({sha: version.sha, message: version.message, author: person(version), committer: person(version)}) : reply({message: 'Not Found'}, 404);
    }
    const contents = rest.match(/^contents\/astro\/src\/content\/([^?]+)\?ref=(.+)$/);
    if (contents) {
      const [, path, ref] = contents;
      if (path === 'blog' || path === 'changelog') return reply([]);
      const text = ref === 'main' ? current : versions.find((version) => version.sha === ref)?.text;
      return typeof text === 'string' ? reply({sha: `blob-${ref.slice(0, 6)}`, content: b64(text)}) : reply({message: 'Not Found'}, 404);
    }
    throw new Error(`unexpected upstream call: ${url}`);
  };
  return {calls, restore: () => { globalThis.fetch = previous; }};
}
const HISTORY_FILE = 'blog/2026-11-04-back-to-streaming.md';
const EDITED_POST = POST.replace('The post itself.', 'The post, edited.');
const VERSIONS = [
  {sha: SHA('b'), message: 'Edit blog post “I’m Back!” from the admin panel\n\nMore detail on a second line.', author: 'Sammy', login: 'foulfoxhacks', date: '2026-11-10T15:00:00Z', text: EDITED_POST},
  {sha: SHA('a'), message: 'Add <b>the</b> post', author: '<script>alert(1)</script>', login: '<img src=x>', date: '2026-11-04T12:00:00Z', text: POST}
];

test('a post’s history comes from GitHub, newest first, with its title now and nothing but each commit’s summary', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = historyStub({file: HISTORY_FILE, versions: VERSIONS, current: EDITED_POST});
  try {
    const response = await backendGet(`/content/history?file=${encodeURIComponent(HISTORY_FILE)}`, {env, cookie: session});
    assert.equal(response.status, 200);
    const history = await response.json();
    assert.equal(history.title, 'I’m Back!');
    assert.equal(history.exists, true);
    assert.equal(history.more, false);
    assert.deepEqual(history.commits[0], {sha: SHA('b'), date: '2026-11-10T15:00:00Z', message: 'Edit blog post “I’m Back!” from the admin panel', author: 'Sammy', login: 'foulfoxhacks'});
    assert.equal(history.commits[1].login, null, 'a login that isn’t one is dropped');
    assert.equal(history.commits[1].author, '<script>alert(1)</script>', 'other text is passed on for the console to escape');
    assert.ok(github.calls.every((call) => call.auth === 'Bearer gh-token'), 'GitHub is asked with the session’s own key');
    assert.equal((await backendGet(`/content/history?file=${encodeURIComponent(HISTORY_FILE)}`, {env})).status, 401, 'and only for a session');
  } finally { github.restore(); }
});

test('a version comes back with the file as it is now, and only for a full commit id', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = historyStub({file: HISTORY_FILE, versions: [...VERSIONS, {sha: SHA('c'), message: 'Before the post', author: 'Sammy', date: '2026-11-01T12:00:00Z', text: null}], current: EDITED_POST});
  try {
    const response = await backendGet(`/content/version?file=${encodeURIComponent(HISTORY_FILE)}&sha=${SHA('a')}`, {env, cookie: session});
    assert.equal(response.status, 200);
    const version = await response.json();
    assert.equal(version.collection, 'blog');
    assert.equal(version.title, 'I’m Back!');
    assert.equal(version.version.message, 'Add <b>the</b> post');
    assert.equal(version.version.date, '2026-11-04T12:00:00Z');
    assert.equal(version.then, POST);
    assert.equal(version.now, EDITED_POST);
    assert.ok(github.calls.some((call) => call.url.endsWith(`?ref=${SHA('a')}`)), 'the old text is read at that commit');

    const before = await (await backendGet(`/content/version?file=${encodeURIComponent(HISTORY_FILE)}&sha=${SHA('c')}`, {env, cookie: session})).json();
    assert.equal(before.then, null, 'a version without the file has no text');

    const unknown = await backendGet(`/content/version?file=${encodeURIComponent(HISTORY_FILE)}&sha=${SHA('d')}`, {env, cookie: session});
    assert.equal(unknown.status, 404);
    assert.equal((await unknown.json()).text, 'That version isn’t on GitHub.');

    github.calls.length = 0;
    for (const sha of ['main', 'aaaaaaa', `${SHA('a')}/../keys`, SHA('A'), '']) {
      const refused = await backendGet(`/content/version?file=${encodeURIComponent(HISTORY_FILE)}&sha=${encodeURIComponent(sha)}`, {env, cookie: session});
      assert.equal(refused.status, 404, sha);
      assert.equal((await refused.json()).error, 'bad_version');
    }
    assert.equal(github.calls.length, 0, 'GitHub is never asked for a branch, a short id or a path');
  } finally { github.restore(); }
});

test('history and comparisons reach only post and changelog files', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = historyStub({file: HISTORY_FILE, versions: VERSIONS, current: POST});
  try {
    for (const file of ['../../wrangler.jsonc', 'blog/../../../.github/workflows/x.md', 'blog/notes.md', 'pages/2026-11-04-x.md', 'blog/2026-11-04-x.md.js', '']) {
      assert.equal((await backendGet(`/content/history?file=${encodeURIComponent(file)}`, {env, cookie: session})).status, 404, file);
      assert.equal((await backendGet(`/content/version?file=${encodeURIComponent(file)}&sha=${SHA('a')}`, {env, cookie: session})).status, 404, file);
    }
    assert.equal(github.calls.length, 0, 'GitHub was never asked for anything');
  } finally { github.restore(); }
});

// ---------------------------------------------------------------------------- verification and import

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
    assert.deepEqual(await (await backendGet('/import/feeds', {env, cookie: session})).json(), {feeds: []});
    const read = await (await backendPost('/import/read', {url: 'https://blog.example/feed.xml', remember: true}, {env, cookie: session})).json();
    assert.equal(read.feed.title, 'Sammy elsewhere');
    assert.equal(read.feed.format, 'RSS');
    assert.equal(read.feed.items.length, 1);
    assert.equal(read.message, 'Feed saved.');
    assert.equal(read.saved, true);
    assert.equal(JSON.parse(db.store.get('feeds')).list[0].url, 'https://blog.example/feed.xml');

    const {entry} = await (await backendPost('/import/item', {url: 'https://blog.example/feed.xml', index: 0, link: 'https://blog.example/old'}, {env, cookie: session})).json();
    assert.equal(entry.title, 'Old post');
    assert.equal(entry.date, '2026-11-03');
    assert.equal(entry.source, 'https://blog.example/old');
    assert.match(entry.body, /\*Originally published at \[blog\.example\]\(https:\/\/blog\.example\/old\) on November 3, 2026\.\*/);
  } finally { github.restore(); }
});

test('an imported post publishes only once permission is confirmed, and says where it came from', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = importStub();
  const fields = {collection: 'blog', file: '', sha: '', title: 'Old post', summary: 'A post from my old blog.', body: 'Body.\n', date: '2026-11-03', keywords: 'streaming\nVRChat\nfurry', source: 'https://blog.example/old'};
  try {
    const refused = await saveEntry(fields, {env, cookie: session});
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).errors.permission, /Confirm you wrote this post, or have permission to republish it in full/);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);

    const published = await saveEntry({...fields, permission: '1'}, {env, cookie: session});
    assert.equal(published.status, 200);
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
  const insecure = await backendPost('/import/read', {url: 'http://blog.example/feed.xml'}, {env, cookie: session});
  assert.equal(insecure.status, 400);
  assert.match((await insecure.json()).error, /Only https feeds can be imported/);
  assert.deepEqual(await (await backendPost('/import/forget', {url: 'https://blog.example/feed.xml'}, {env, cookie: session})).json(), {feeds: []});
  assert.deepEqual(JSON.parse(db.store.get('feeds')).list, []);
  assert.equal((await backendPost('/import/forget', {url: 'x'}, {env})).status, 401, 'and only with a session');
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

test('the backend’s alert status says what’s set up, and Twitch isn’t asked without its secret', async () => {
  const env = stubEnv({SITE_DB: pushStore(), TWITCH_CLIENT_ID: 'tw-id'});
  delete env.TWITCH_CLIENT_SECRET;
  const {session} = await signIn(env);
  const status = await (await backendGet('/alerts', {env, cookie: session})).json();
  assert.equal(status.keys, false, 'no push keys yet');
  assert.equal(status.secretSource, null);
  assert.equal(status.events, null, 'without the secret there is nothing to ask Twitch with');
  assert.equal(status.subscribers, 0);
  assert.equal((await backendGet('/alerts', {env})).status, 401);
});


test('Generative AI CSV import status is private and imports require a fresh admin sign-in', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const status = await (await backendGet('/google-reporting/generative-ai', {env, cookie: session})).json();
  assert.equal(status.configured,false);
  assert.equal((await backendGet('/google-reporting/generative-ai', {env})).status,401);
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  try {
    const stale = await backendPost('/google-reporting/generative-ai/import', {}, {env, cookie: session});
    assert.equal(stale.status,403);
    assert.deepEqual(await stale.json(), {error:'stale_sign_in'});
    assert.equal(env.ADMIN_GRANTS.store.has('google-generative-ai:imports:v1'),false);
  } finally {
    Date.now = realNow;
  }
  const unconfigured = await backendPost('/google-reporting/generative-ai/import', {
    csv:'Date,Clicks,Impressions,CTR\n2026-12-01,1,2,50%',
    dimension:'dates',searchMode:'text',startDate:'2026-12-01',endDate:'2026-12-01'
  }, {env, cookie: session});
  assert.equal(unconfigured.status,400);
  assert.match((await unconfigured.json()).error,/Configure Google reporting credentials/);
  assert.equal(env.ADMIN_GRANTS.store.has('google-generative-ai:imports:v1'),false);
});

test('the Twitch secret is saved sealed, never sent back, and needs a recent sign-in', async () => {
  const env = stubEnv({TWITCH_CLIENT_ID: 'tw-id'});
  delete env.TWITCH_CLIENT_SECRET;
  const {session} = await signIn(env);
  const refused = await (await backendPost('/alerts/secret', {secret: 'nope'}, {env, cookie: session})).json();
  assert.match(refused.error, /A Twitch client secret is 20 to 64/);
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  try {
    const stale = await backendPost('/alerts/secret', {secret: 'q'.repeat(30)}, {env, cookie: session});
    assert.equal(stale.status, 403);
    assert.deepEqual(await stale.json(), {error: 'stale_sign_in'});
    assert.equal(env.ADMIN_GRANTS.store.has('platform:twitch:client-secret'), false);
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(await (await backendPost('/alerts/secret', {secret: 'q'.repeat(30)}, {env, cookie: session})).json(), {ok: true});
  assert.doesNotMatch(env.ADMIN_GRANTS.store.get('platform:twitch:client-secret'), /qqqqqqqqqq/);
  const previous = globalThis.fetch;
  globalThis.fetch = async () => Response.json({data: []});
  try {
    const status = await (await backendGet('/alerts', {env, cookie: session})).text();
    assert.equal(JSON.parse(status).secretSource, 'panel');
    assert.doesNotMatch(status, /qqqqqqqqqq/);
  } finally { globalThis.fetch = previous; }
});

test('a manual alert needs push keys, and only a POST sends one', async () => {
  const env = stubEnv({SITE_DB: pushStore()});
  const {session} = await signIn(env);
  assert.deepEqual(await (await backendPost('/alerts/send', {body: 'Hi'}, {env, cookie: session})).json(), {error: 'no_keys'});
  assert.equal((await backendGet('/alerts/send', {env, cookie: session})).status, 404, 'a GET sends nothing');
  // The confirmation tick is the console's (admin/src/pages/admin/alerts.astro).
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
  const {failure} = await platformOf(env, session, 'instagram');
  assert.equal(failure.step, 'verify');
  assert.equal(failure.message, 'Instagram code exchange: Error validating client secret.');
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
  assert.equal((await platformOf(env, session, 'tiktok')).failure.message, 'Old problem');
  const done = await connect(env, session);
  assert.equal(done.headers.get('location'), '/admin/connections?connected=tiktok');
  assert.equal(env.ADMIN_GRANTS.store.has('diag:tiktok:last-failure'), false);
  assert.equal((await platformOf(env, session, 'tiktok')).failure, null);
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

test('Keys saves sign-in keys sealed, never sends a saved secret back, and refuses what doesn’t fit', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const discord = async () => (await (await backendGet('/keys', {env, cookie: session})).json()).groups.find((group) => group.id === 'discord');
  const before = await discord();
  assert.equal(before.ready, false);
  assert.equal(before.redirect, 'https://akasammythepuppy.me/admin/callback/discord', 'the redirect to register');
  const saved = await backendPost('/keys/save', {group: 'discord', values: DISCORD_KEYS}, {env, cookie: session});
  assert.deepEqual(await saved.json(), {message: 'Discord sign-in: saved.'});
  const stored = env.ADMIN_GRANTS.store.get('config:DISCORD_CLIENT_SECRET');
  assert.ok(stored && !stored.includes('discord-secret'), 'the secret is sealed');
  const listed = await (await backendGet('/keys', {env, cookie: session})).text();
  assert.doesNotMatch(listed, /discord-secret-abcdefghijkl/, 'a saved secret is never sent');
  const after = JSON.parse(listed).groups.find((group) => group.id === 'discord');
  const field = (name) => after.fields.find((item) => item.name === name);
  assert.equal(after.ready, true);
  assert.equal(field('DISCORD_CLIENT_SECRET').ending, 'ijkl');
  assert.equal(field('DISCORD_CLIENT_SECRET').value, '');
  assert.equal(field('DISCORD_CLIENT_ID').value, DISCORD_KEYS.DISCORD_CLIENT_ID);
  // An empty secret keeps the saved one; a bad ID is refused.
  await backendPost('/keys/save', {group: 'discord', values: {...DISCORD_KEYS, DISCORD_CLIENT_SECRET: ''}}, {env, cookie: session});
  assert.ok(env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_SECRET'));
  const refused = await backendPost('/keys/save', {group: 'discord', values: {...DISCORD_KEYS, DISCORD_ADMIN_ID: 'me"<b>'}}, {env, cookie: session});
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /Discord sign-in: that doesn’t look like a your discord user id/i);
  assert.equal((await backendPost('/keys/save', {group: 'myspace', values: {}}, {env, cookie: session})).status, 404);
  assert.match((await (await backendPost('/keys/clear', {group: 'discord'}, {env, cookie: session})).json()).message, /cleared/);
  assert.ok(!env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_ID'));
  // Without a session, Keys is out of reach.
  assert.equal((await backendGet('/keys', {env})).status, 401);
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
  const discordCookie = `admin_session=${session}`;
  assert.equal((await backendGet('/counts', {env, cookie: discordCookie})).status, 200, 'the Discord session is a session');
  const access = await (await backendGet('/content/access', {env, cookie: discordCookie})).json();
  assert.equal(access.canPublish, false);
  assert.equal(access.signedInWith, 'Discord');
  const opened = await backendGet('/content/entry?file=blog/2026-11-04-back-to-streaming.md', {env, cookie: discordCookie});
  assert.equal(opened.status, 403);
  assert.match((await opened.json()).text, /You signed in with Discord\. Posts are read and published through GitHub/);
  const stranger = await providerSignIn(env, 'discord', {discordId: '999999999999999999'});
  assert.equal(stranger.done.status, 403);
  assert.equal(stranger.session, undefined);
  const gatePolicy = (await get('/admin/', {env})).headers.get('content-security-policy');
  assert.match(gatePolicy, /form-action[^;]*https:\/\/discord\.com[^;]*https:\/\/accounts\.google\.com|form-action[^;]*https:\/\/accounts\.google\.com[^;]*https:\/\/discord\.com/, 'the sign-in buttons may lead to Discord and Google');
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

test('the backend makes the backup files: settings, guestbook and reports', async () => {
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
  assert.deepEqual(await (await backendGet('/backup/counts', {env, cookie: session})).json(), {guestbook: 1, reports: 1});

  const settings = await backendGet('/backup/settings.json', {env, cookie: session});
  assert.equal(settings.status, 200);
  assert.equal(settings.headers.get('content-disposition'), 'attachment; filename="settings.json"');
  assert.equal((await settings.json()).announcement.message, 'Hello');

  const guestbook = await backendGet('/backup/guestbook.csv', {env, cookie: session});
  const csv = await guestbook.text();
  assert.match(csv, /^id,date,name,message,status\r\n/);
  assert.match(csv, /"Ada, ""A"""/);
  assert.match(csv, /"Line one\nLine two"/);

  const reports = await backendGet('/backup/reports.csv', {env, cookie: session});
  assert.match(await reports.text(), /^handle,receivedAt,topic,place,when,link,email,details,unreadable\r\n0000000000001:abc,,,,,,,,yes\r\n$/);

  const all = await backendGet('/backup/all.json', {env, cookie: session});
  const body = await all.json();
  assert.equal(body.site, SITE);
  assert.equal(body.guestbook.length, 1);
  assert.equal(body.reports[0].unreadable, true);
  assert.equal(all.headers.get('cache-control'), 'no-store');
  assert.match(all.headers.get('x-robots-tag'), /noindex/);

  assert.equal((await backendPost('/backup/all.json', {}, {env, cookie: session})).status, 404, 'a backup is only ever read');
  assert.equal((await backendGet('/backup/keys.json', {env, cookie: session})).status, 404, 'only the four backup files');
  assert.equal((await backendGet('/backup/all.json', {env})).status, 401, 'and only with a session');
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

  const counts = await (await backendGet('/backup/counts', {env, cookie: session})).json();
  assert.deepEqual(counts, {guestbook: 243, reports: 2});

  const guestbook = await (await backendGet('/backup/guestbook.csv', {env, cookie: session})).text();
  assert.equal(guestbook.trimEnd().split('\r\n').length, 202);
  const exportQuery = statements.find((statement) => statement.includes('FROM guestbook') && !statement.includes('COUNT(*)'));
  assert.doesNotMatch(exportQuery, /LIMIT/, 'the guestbook export is not capped');

  const reports = await (await backendGet('/backup/reports.csv', {env, cookie: session})).text();
  assert.match(reports, /0000000000001:abc/);
  assert.match(reports, /0000000000002:def/);
  assert.deepEqual(listed.at(-1), {prefix: 'report:', cursor: 'next-page'});

  const all = await (await backendGet('/backup/all.json', {env, cookie: session})).json();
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
  const env = stubEnv({SITE_DB: db, ADMIN: consoleBinding()});
  const {session} = await signIn(env);
  const [record] = [...env.SITE_DB.sessions.values()];
  assert.ok(record, 'sign-in writes a session row');
  assert.equal(record.login, 'foulfoxhacks');
  assert.ok(env.SITE_DB.auditRows.some((row) => row.action === 'sign-in' && row.via === 'github'));
  assert.equal((await get('/admin/content', {env, cookie: session})).status, 200);
  assert.equal((await backendGet('/counts', {env, cookie: session})).status, 200);
  record.revoked_at = new Date().toISOString();
  assert.equal((await backendGet('/counts', {env, cookie: session})).status, 401, 'the backend refuses a revoked session too');
  const after = await get('/admin/content', {env, cookie: session});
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
  await postForm('/admin/connect/tiktok', {}, {env, cookie: session});
  const row = env.SITE_DB.auditRows.find((entry) => entry.action === 'admin.write');
  assert.equal(row.target, '/admin/connect/tiktok');
  assert.equal(row.actor, 'foulfoxhacks');
  assert.deepEqual(JSON.parse(row.detail), {status: 303});
});

test('the backend answers only at its own hostname, and the public site never reaches it', async () => {
  const env = stubEnv({ASSETS: reportAssets()});
  const {session} = await signIn(env);
  assert.equal((await backendGet('/overview', {env})).status, 401);
  assert.deepEqual(await (await backendGet('/nothing-here', {env, cookie: session})).json(), {error: 'not_found'});
  // The same paths on the site's own origin are ordinary pages, never the backend.
  const site = await get('/report', {env, cookie: session});
  assert.doesNotMatch(await site.text(), /"generatedAt"/);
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
    // The console sends a stale session to /admin/reauth itself; the backend refuses it too.
    const stale = await backendPost('/keys/save', {group: 'discord', values: {DISCORD_CLIENT_ID: '123456789012345678'}}, {env, cookie: session});
    assert.equal(stale.status, 403);
    assert.deepEqual(await stale.json(), {error: 'stale_sign_in'});
    assert.equal((await backendPost('/keys/clear', {group: 'discord'}, {env, cookie: session})).status, 403);
    assert.equal(env.ADMIN_GRANTS.store.has('config:DISCORD_CLIENT_ID'), false, 'nothing was saved');
  } finally {
    Date.now = realNow;
  }
  const fresh = await backendPost('/keys/save', {group: 'discord', values: {DISCORD_CLIENT_ID: '123456789012345678'}}, {env, cookie: session});
  assert.equal((await fresh.json()).message, 'Discord sign-in: saved.');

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

test('the social feed backend answers only a session, and keeps the hide list to post keys', async () => {
  const env = {...stubEnv(), FEEDS: kv()};
  for (const [path, call] of [['/social', () => backendGet('/social', {env})], ['/social/hide', () => backendPost('/social/hide', {key: 'tiktok:1'}, {env})], ['/social/refresh', () => backendPost('/social/refresh', {}, {env})]]) {
    assert.equal((await call()).status, 401, `${path} needs a session`);
  }
  const {session} = await signIn(env);
  const bad = await backendPost('/social/hide', {key: '../etc'}, {env, cookie: session});
  assert.equal(bad.status, 400);
  const good = await backendPost('/social/hide', {key: 'bluesky:at://did:plc:x/app.bsky.feed.post/1', hidden: true}, {env, cookie: session});
  assert.equal(good.status, 200);
  assert.deepEqual(JSON.parse(await env.FEEDS.get('social:hidden')), ['bluesky:at://did:plc:x/app.bsky.feed.post/1']);
});

test('the Keys test answers only a session, and only for the GitHub App', async () => {
  const env = stubEnv();
  assert.equal((await backendPost('/keys/test', {group: 'github-app'}, {env})).status, 401);
  const {session} = await signIn(env);
  const other = await backendPost('/keys/test', {group: 'google'}, {env, cookie: session});
  assert.equal(other.status, 400);
  const unset = await backendPost('/keys/test', {group: 'github-app'}, {env, cookie: session});
  assert.equal(unset.status, 400);
  assert.match((await unset.json()).error, /isn’t set up yet/);
});

test('the security backend answers only a session, and shows no report before the first run', async () => {
  const env = {...stubEnv(), FEEDS: kv()};
  assert.equal((await backendGet('/security', {env})).status, 401);
  assert.equal((await backendPost('/security/run', {}, {env})).status, 401);
  const {session} = await signIn(env);
  const response = await backendGet('/security', {env, cookie: session});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {report: null});
});

// ---------------------------------------------------------------------------- core records

const DATA = 'https://api.github.com/repositories/1269481614/contents/astro/src/data/';
// GitHub for the record files: their contents by name, and an empty commit history.
function recordsStub(files) {
  const store = new Map(Object.entries(files).map(([name, text]) => [name, {sha: 'sha-1', text}]));
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({url, method: init.method || 'GET', auth: new Headers(init.headers).get('authorization'), body: init.body ? JSON.parse(bodyText(init.body)) : null});
    if (url.includes('/commits?')) return Response.json([]);
    if (!url.startsWith(DATA)) throw new Error(`unexpected upstream call: ${url}`);
    const name = url.slice(DATA.length).split('?')[0];
    const found = store.get(name);
    if ((init.method || 'GET') === 'GET') return found ? Response.json({sha: found.sha, content: b64(found.text)}) : new Response('{}', {status: 404});
    const body = JSON.parse(bodyText(init.body));
    if (body.sha !== found.sha) return new Response('{"message":"conflict"}', {status: 409});
    store.set(name, {sha: 'sha-2', text: unb64(body.content)});
    return Response.json({commit: {sha: 'c0ffee', html_url: 'https://github.com/commit'}});
  };
  return {store, calls, restore: () => { globalThis.fetch = previous; }};
}
const RECORD_FIXTURES = {
  'milestones.json': '[]\n',
  'projects.json': '[\n  {\n    "slug": "tikcord",\n    "name": "TikCord Presence",\n    "repository": "https://github.com/foulfoxhacks/TikCord-Presence",\n    "languages": ["JavaScript"],\n    "releases": []\n  }\n]\n'
};

test('records open from GitHub with the session’s key, and only for a session', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = recordsStub(RECORD_FIXTURES);
  try {
    const response = await backendGet('/records/open?kind=milestones', {env, cookie: session});
    assert.equal(response.status, 200);
    const opened = await response.json();
    assert.deepEqual(opened.data, []);
    assert.equal(opened.sha, 'sha-1');
    assert.deepEqual(opened.projects, [{slug: 'tikcord', name: 'TikCord Presence', repository: 'https://github.com/foulfoxhacks/TikCord-Presence'}]);
    assert.ok(github.calls.every((call) => call.auth === 'Bearer gh-token'));
    assert.equal((await backendGet('/records/open?kind=milestones', {env})).status, 401);
    assert.equal((await backendGet('/records/open?kind=secrets', {env, cookie: session})).status, 404);
  } finally { github.restore(); }
});

test('a milestone is checked and committed; a stale version or a bad field commits nothing', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = recordsStub(RECORD_FIXTURES);
  try {
    const fields = {date: '2026-11', precision: 'month', title: 'A <b>launch</b>', description: 'It launched.', category: 'launch', evidence: '/changelog/', project: 'tikcord', visibility: 'public'};
    const bad = await backendPost('/records/save', {kind: 'milestones', action: 'save', sha: 'sha-1', fields: {...fields, precision: 'day'}}, {env, cookie: session});
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).errors.date, /YYYY-MM-DD/);
    const saved = await backendPost('/records/save', {kind: 'milestones', action: 'save', sha: 'sha-1', fields}, {env, cookie: session});
    assert.equal(saved.status, 200);
    const answer = await saved.json();
    assert.equal(answer.id, '2026-11-a-b-launch-b');
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.equal(put.url, `${DATA}milestones.json`);
    assert.equal(put.body.message, 'Add milestone “A <b>launch</b>” from the admin panel');
    assert.equal(put.body.sha, 'sha-1');
    assert.equal(JSON.parse(github.store.get('milestones.json').text)[0].project, 'tikcord');
    const stale = await backendPost('/records/save', {kind: 'milestones', action: 'save', sha: 'sha-1', fields}, {env, cookie: session});
    assert.equal(stale.status, 409, 'the file changed since it was read');
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 1);
  } finally { github.restore(); }
});

test('a release is added to its project in projects.json and nothing else in the file moves', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = recordsStub(RECORD_FIXTURES);
  try {
    const fields = {project: 'tikcord', version: 'v1.0.2', channel: 'stable', date: '2026-11-20', url: 'https://github.com/foulfoxhacks/TikCord-Presence/releases/tag/v1.0.2', notes: ''};
    const saved = await backendPost('/records/save', {kind: 'releases', action: 'save', sha: 'sha-1', fields}, {env, cookie: session});
    assert.equal(saved.status, 200);
    const text = github.store.get('projects.json').text;
    assert.match(text, /"languages": \["JavaScript"\],\n {4}"releases": \[\n {6}\{\n {8}"version": "v1.0.2",/);
    const removed = await backendPost('/records/save', {kind: 'releases', action: 'delete', id: 'tikcord@v1.0.2', sha: 'sha-2', fields: {}}, {env, cookie: session});
    assert.equal(removed.status, 200);
    assert.equal(github.store.get('projects.json').text, RECORD_FIXTURES['projects.json']);
  } finally { github.restore(); }
});

test('a project edit uses the shared file version and cannot change its route or source', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const fixture = JSON.parse(RECORD_FIXTURES['projects.json']);
  const github = recordsStub({'projects.json': JSON.stringify(fixture)});
  const send = (body, cookie = session) => backendPost('/records/save', {kind: 'projects', sha: 'sha-1', action: 'save', id: 'tikcord', ...body}, {env, cookie});
  try {
    const fields = {summary: 'A reviewed summary with enough text for the developer page metadata.', status: 'Paused', statusDetail: 'Maintenance is paused.', lifecycle: 'paused', slug: 'renamed', repository: 'https://example.com'};
    assert.equal((await send({fields}, '')).status, 401);
    assert.equal((await send({fields, id: ''})).status, 400);
    assert.equal((await send({action: 'delete'})).status, 400);
    assert.equal((await send({fields, sha: 'stale'})).status, 409);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0);

    const opened = await backendGet('/records/open?kind=projects', {env, cookie: session});
    assert.deepEqual((await opened.json()).data, fixture);
    const saved = await send({fields});
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).isNew, false);
    const {summary, status, statusDetail, lifecycle} = fields;
    assert.deepEqual(JSON.parse(github.store.get('projects.json').text), [{...fixture[0], summary, status, statusDetail, lifecycle}]);
  } finally { github.restore(); }
});

test('taxonomy mutations use the reviewed Git file and preserve IDs on rename', async () => {
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = recordsStub({'taxonomy.json':'[]'});
  const change = (fields, extra = {}) => backendPost('/records/save', {
    kind:'taxonomy', action:'save', sha:'sha-1', fields, ...extra
  }, {env,cookie:session});
  try {
    assert.equal((await change({collection:'blog',label:'New'})).status,400);
    assert.equal((await change({collection:'blog',label:'Stories'})).status,200);
    assert.equal((await change({label:'Renamed'},{id:'stories'})).status,409);
    assert.equal((await change({label:'New stories'},{id:'stories',sha:'sha-2'})).status,200);
    assert.deepEqual(JSON.parse(github.store.get('taxonomy.json').text),[{id:'stories',collection:'blog',label:'New stories'}]);
    assert.equal((await change({},{id:'stories',sha:'sha-2',action:'delete'})).status,409);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length,2);
  } finally { github.restore(); }
});

test('a 429 from GitHub\'s token endpoint is tried once more after a short wait, then explained', async () => {
  const env = {ADMIN_GITHUB_CLIENT_ID: 'id', ADMIN_GITHUB_CLIENT_SECRET: 'gh-secret'};
  const limited = () => new Response('{}', {status: 429, headers: {'content-type': 'application/json', 'retry-after': '60'}});
  const waits = [];
  const sleep = async (ms) => { waits.push(ms); };

  let calls = 0;
  const recovered = await githubToken(env, 'abc', 'https://example.test/admin/callback', {sleep, fetchImpl: async () => (++calls === 1 ? limited() : new Response(JSON.stringify({access_token: 'gh-token'}), {headers: {'content-type': 'application/json'}}))});
  assert.equal(recovered.access_token, 'gh-token');
  assert.equal(calls, 2);
  assert.deepEqual(waits, [TOKEN_RETRY_MAX_MS], 'a long Retry-After is capped so the callback stays quick');

  calls = 0;
  const stillLimited = await githubToken(env, 'abc', 'https://example.test/admin/callback', {sleep, fetchImpl: async () => { calls += 1; return limited(); }});
  assert.equal(calls, 2, 'only one retry');
  assert.equal(stillLimited.error, 'rate_limited');

  const {status, body} = await callbackWith(limited);
  assert.equal(status, 400);
  assert.match(body, /limiting sign-ins/);
  assert.match(body, /<code>rate_limited<\/code>, HTTP 429/);
});

// The second sign-in step (worker/src/admin-mfa.js): nothing changes until a factor is added; then
// every provider sign-in stops at /admin/verify until a code, a passkey or a backup code passes.
test('the second sign-in step: enrol through the backend, then a code or a backup code is needed to get a session', async () => {
  const {hotp} = await import('../worker/src/admin-mfa.js');
  const env = stubEnv();
  const first = await signIn(env);
  assert.ok(first.session, 'with no factor, signing in works as before');
  const summary = await (await backendGet('/mfa', {env, cookie: first.session})).json();
  assert.equal(summary.required, false);

  const started = await (await backendPost('/mfa/totp/start', {}, {env, cookie: first.session})).json();
  assert.match(started.secret, /^[A-Z2-7]{32}$/);
  assert.equal((await backendPost('/mfa/totp/confirm', {code: '000000'}, {env, cookie: first.session})).status, 400);
  const step = Math.floor(Date.now() / 30000);
  const confirmed = await (await backendPost('/mfa/totp/confirm', {code: await hotp(started.secret, step)}, {env, cookie: first.session})).json();
  assert.equal(confirmed.codes.length, 10, 'the first factor comes with backup codes');
  const after = await (await backendGet('/mfa', {env, cookie: first.session})).json();
  assert.equal(after.required, true);
  assert.equal(after.backupLeft, 10);
  assert.doesNotMatch(JSON.stringify(after), new RegExp(started.secret), 'the summary never carries the key');

  // Signing in now stops at the second step: no session yet, a short-lived pending cookie.
  const upstream = stubFetch();
  let pending;
  try {
    const start = await get('/admin/login', {env});
    const state = cookieValue(start, 'admin_oauth_state');
    const done = await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`});
    assert.equal(done.status, 303);
    assert.equal(done.headers.get('location'), '/admin/verify');
    assert.equal(cookieValue(done, 'admin_session'), undefined, 'no session before the second step');
    pending = `admin_mfa=${cookieValue(done, 'admin_mfa')}`;
  } finally { upstream.restore(); }
  const page = await get('/admin/verify', {env, cookie: pending});
  assert.equal(page.status, 200);
  const body = await page.text();
  assert.match(body, /One more step/);
  assert.match(body, /autocomplete="one-time-code"/);
  assert.match(body, /Use a backup code instead/);
  assert.doesNotMatch(body, /admin-verify\.js/, 'no passkey script without a passkey');
  assert.equal((await post('/admin/verify/passkey/options', {env, cookie: pending})).status, 400);

  const form = (fields) => worker.fetch(new Request(`${SITE}/admin/verify`, {method: 'POST', headers: {cookie: pending, 'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(fields)}), env);
  const wrong = await form({code: '000000'});
  assert.equal(wrong.status, 400);
  assert.match(await wrong.text(), /didn’t match/);
  assert.equal((await form({code: await hotp(started.secret, step)})).status, 400, 'the code used to enrol can’t be used again');
  const passed = await form({code: await hotp(started.secret, step + 1)});
  assert.equal(passed.status, 303);
  assert.equal(passed.headers.get('location'), '/admin/');
  const session = cookieValue(passed, 'admin_session');
  assert.ok(session, 'the code gives a session');
  assert.equal(cookieValue(passed, 'admin_mfa'), '', 'and clears the pending cookie');
  assert.equal((await backendGet('/mfa', {env, cookie: `admin_session=${session}`})).status, 200);

  // A backup code works once; five wrong tries end the pending sign-in.
  const second = await (async () => {
    const again = stubFetch();
    try {
      const start = await get('/admin/login', {env});
      const state = cookieValue(start, 'admin_oauth_state');
      return `admin_mfa=${cookieValue(await get(`/admin/callback?code=abc&state=${state}`, {env, cookie: `admin_oauth_state=${state}`}), 'admin_mfa')}`;
    } finally { again.restore(); }
  })();
  pending = second;
  const backup = await form({backup: confirmed.codes[0].toUpperCase()});
  assert.equal(backup.status, 303);
  assert.ok(cookieValue(backup, 'admin_session'));
  assert.equal((await (await backendGet('/mfa', {env, cookie: `admin_session=${cookieValue(backup, 'admin_session')}`})).json()).backupLeft, 9);
  const reused = await form({backup: confirmed.codes[0]});
  assert.equal(reused.status, 400, 'a backup code works once');
  for (let tries = 2; tries < 5; tries += 1) assert.equal((await form({code: '111111'})).status, 400);
  assert.equal((await form({code: '111111'})).status, 401, 'the fifth wrong try ends it');
  assert.equal((await form({code: await hotp(started.secret, step + 1)})).status, 401, 'even a right code after that');

  // The dashboard switch is the way back in; a forged pending cookie gets nothing.
  assert.ok((await signIn({...env, ADMIN_MFA_OFF: 'true'})).session);
  assert.equal((await get('/admin/verify', {env, cookie: 'admin_mfa=forged.cookie'})).status, 303);
});

// Theme Studio (worker/src/theme-studio.js): read and committed with the session's GitHub key, and
// checked for contrast here as well as in the console.
test('Theme Studio colours are checked again here before anything is committed', async () => {
  const {serializeTheme} = await import('../worker/src/theme-studio.js');
  const env = stubEnv();
  const {session} = await signIn(env);
  const github = recordsStub({'theme-tokens.json': serializeTheme({})});
  try {
    const opened = await (await backendGet('/theme', {env, cookie: session})).json();
    assert.deepEqual(opened.overrides, {dark: {}, light: {}, contrast: {}});
    assert.ok(opened.manifest.themes.dark['--text']);
    assert.deepEqual(opened.errors, []);

    const failing = await backendPost('/theme/save', {overrides: {dark: {'--text': '#111111'}}}, {env, cookie: session});
    assert.equal(failing.status, 400);
    assert.match((await failing.json()).text, /Body text on the page would be/);
    const odd = await backendPost('/theme/save', {overrides: {dark: {'--text': 'expression(alert(1))'}}}, {env, cookie: session});
    assert.equal(odd.status, 400);
    assert.equal(github.calls.filter((call) => call.method === 'PUT').length, 0, 'nothing failing reaches GitHub');

    const saved = await backendPost('/theme/save', {overrides: {dark: {'--text': '#FFFFFF'}}}, {env, cookie: session});
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).count, 1);
    const put = github.calls.find((call) => call.method === 'PUT');
    assert.match(put.url, /contents\/astro\/src\/data\/theme-tokens\.json$/);
    assert.match(put.body.message, /1 colour differs from the design; every contrast pair passes/);
    assert.equal(github.store.get('theme-tokens.json').text, serializeTheme({dark: {'--text': '#ffffff'}}));
    assert.equal((await (await backendPost('/theme/save', {overrides: {dark: {'--text': '#ffffff'}}}, {env, cookie: session})).json()).unchanged, true);
    assert.equal((await backendPost('/theme/save', {overrides: {}}, {env})).status, 401);
  } finally { github.restore(); }
});

// Page Studio (worker/src/page-blocks.js): a page source read and committed with the session's
// GitHub key, refused if main moved on or the page fails the checks.
test('Page Studio pages are checked against main again before anything is committed', async () => {
  const PAGES_URL = 'https://api.github.com/repositories/1269481614/contents/astro/src/page-source/';
  const source = '<!DOCTYPE html><html><head></head><body>\n<main id="main-content">\n<header><h1>Trust</h1></header>\n<section aria-labelledby="a"><h2 id="a">Alpha</h2><p>One.</p></section>\n<section aria-labelledby="b"><h2 id="b">Beta</h2><p>Two.</p></section>\n</main></body></html>';
  let stored = {sha: 'sha-1', text: source};
  const puts = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (!url.startsWith(PAGES_URL)) return previous(input, init);
    assert.equal(url.slice(PAGES_URL.length).split('?')[0], 'trust.html');
    if ((init.method || 'GET') === 'GET') return Response.json({sha: stored.sha, content: b64(stored.text)});
    const body = JSON.parse(bodyText(init.body));
    puts.push(body);
    stored = {sha: 'sha-2', text: unb64(body.content)};
    return Response.json({commit: {sha: 'c0ffee', html_url: 'https://github.com/commit'}});
  };
  const env = stubEnv();
  try {
    const {session} = await signIn(env);
    const opened = await (await backendGet('/pages/open?page=trust', {env, cookie: session})).json();
    assert.equal(opened.sha, 'sha-1');
    assert.equal(opened.text, source);
    assert.equal((await backendGet('/pages/open?page=privacy', {env, cookie: session})).status, 404, 'legal pages aren’t offered');

    const swapped = source.replace(/(<section aria-labelledby="a">.*?<\/section>)\n(<section aria-labelledby="b">.*?<\/section>)/, '$2\n$1');
    assert.equal((await backendPost('/pages/save', {page: 'trust', html: swapped, sha: 'old'}, {env, cookie: session})).status, 409, 'main moved on');
    const outside = await backendPost('/pages/save', {page: 'trust', html: swapped.replace('<h1>Trust</h1>', '<h1>Hacked</h1>'), sha: 'sha-1'}, {env, cookie: session});
    assert.equal(outside.status, 400);
    assert.match((await outside.json()).text, /outside the sections changed/);
    const script = await backendPost('/pages/save', {page: 'trust', html: swapped.replace('<p>One.</p>', '<p>One.</p><script>alert(1)</script>'), sha: 'sha-1'}, {env, cookie: session});
    assert.equal(script.status, 400);
    assert.equal(puts.length, 0, 'nothing failing reaches GitHub');

    const saved = await backendPost('/pages/save', {page: 'trust', html: swapped, sha: 'sha-1'}, {env, cookie: session});
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).changes, ['Reordered sections']);
    assert.match(puts[0].message, /^Edit the Trust page from Page Studio\n\n- Reordered sections$/);
    assert.equal(stored.text, swapped);
    assert.equal((await backendPost('/pages/save', {page: 'trust', html: swapped}, {env})).status, 401);
  } finally { globalThis.fetch = previous; }
});
