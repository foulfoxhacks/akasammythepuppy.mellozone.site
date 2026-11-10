// Go-live alerts: push addresses, VAPID signing, sending, and Twitch's go-live events.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { alertsRequest, allowedEndpoint, sendAlert, vapidAuthorization, vapidKeys } from '../worker/src/live-alerts.js';
import { appSecretSource, eventsubRequest, saveAppSecret, subscribe } from '../worker/src/twitch-eventsub.js';
import { fromBase64url, seal } from '../worker/src/sealed.js';

const SITE = 'https://akasammythepuppy.me';
const FCM = 'https://fcm.googleapis.com/fcm/send/';

function kv() {
  const store = new Map();
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
}

// The statements live-alerts.js runs, against a Map of id to endpoint.
function pushDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      let bound = [];
      const statement = {
        bind: (...values) => { bound = values; return statement; },
        first: async () => ({total: rows.size}),
        all: async () => {
          const [limit, offset] = bound;
          return {results: [...rows].sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + limit).map(([id, endpoint]) => ({id, endpoint}))};
        },
        run: async () => {
          if (/INSERT OR IGNORE/.test(sql)) { if (!rows.has(bound[0])) rows.set(bound[0], bound[1]); }
          else if (/DELETE/.test(sql)) rows.delete(bound[0]);
          else throw new Error(`unexpected: ${sql}`);
          return {success: true};
        }
      };
      return statement;
    }
  };
}

const env = (extra = {}) => ({ADMIN_GRANTS: kv(), ADMIN_GRANT_KEY: 'a1'.repeat(32), ADMIN_SESSION_KEY: 's'.repeat(48), SITE_DB: pushDb(), SITE_ORIGIN: SITE, ...extra});
const api = (path, init = {}) => new Request(`${SITE}${path}`, {...init, headers: {origin: SITE, 'content-type': 'application/json', ...(init.headers ?? {})}});

function stubFetch(answer) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const call = {url: String(input), method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body ?? null};
    calls.push(call);
    return answer(call);
  };
  return {calls, restore: () => { globalThis.fetch = previous; }};
}

test('only addresses at the real push services are accepted', () => {
  for (const good of [`${FCM}abc`, 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://web.push.apple.com/QOabc', 'https://wns2-db5p.notify.windows.com/w/?token=abc']) {
    assert.ok(allowedEndpoint(good), good);
  }
  for (const bad of ['http://fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com', 'https://user:pw@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'javascript:alert(1)', '', `${FCM}${'x'.repeat(1000)}`]) {
    assert.equal(allowedEndpoint(bad), null, bad);
  }
});

test('the Worker makes its own push keys once, keeps them sealed, and signs tokens a push service can check', async () => {
  const e = env();
  assert.equal(await vapidKeys(e), null, 'none until asked to make them');
  const keys = await vapidKeys(e, {create: true});
  assert.match(keys.publicKey, /^[A-Za-z0-9_-]{87}$/, 'an uncompressed P-256 point, base64url');
  assert.doesNotMatch(e.ADMIN_GRANTS.store.get('alerts:vapid'), /"d":|privateJwk/, 'the private key is never stored readable');
  assert.equal((await vapidKeys(e, {create: true})).publicKey, keys.publicKey, 'made once, then reused');

  const now = Date.parse('2026-11-10T20:00:00Z');
  const header = await vapidAuthorization(keys, `${FCM}abc`, now);
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, keys.publicKey);
  const [head, claims, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), {typ: 'JWT', alg: 'ES256'});
  const payload = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(payload.aud, 'https://fcm.googleapis.com');
  assert.equal(payload.sub, 'mailto:contact@akasammythepuppy.me');
  assert.ok(payload.exp > now / 1000 && payload.exp <= now / 1000 + 24 * 3600, 'expires within a day, as push services require');
  const publicKey = await crypto.subtle.importKey('raw', fromBase64url(keys.publicKey), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
  assert.ok(await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, publicKey, fromBase64url(signature), new TextEncoder().encode(`${head}.${claims}`)), 'the signature verifies with the public key');
});

test('turning alerts on stores only the push address, and turning them off removes it', async () => {
  const e = env();
  assert.equal((await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}a`})}), e)).status, 503, 'not before the keys exist');
  await vapidKeys(e, {create: true});
  assert.equal((await alertsRequest(new Request(`${SITE}/api/alerts`, {method: 'POST', headers: {origin: 'https://evil.example'}, body: JSON.stringify({endpoint: `${FCM}a`})}), e)).status, 403);
  assert.equal((await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: 'https://evil.example/x'})}), e)).status, 400);
  assert.equal((await alertsRequest(api('/api/alerts', {method: 'POST', body: 'x'.repeat(5000)}), e)).status, 400);
  assert.equal((await alertsRequest(api('/api/alerts', {method: 'GET'}), e)).status, 405);

  const on = await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}a`, keys: {p256dh: 'ignored', auth: 'ignored'}})}), e);
  assert.equal(on.status, 200);
  await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}a`})}), e);
  assert.deepEqual([...e.SITE_DB.rows.values()], [`${FCM}a`], 'one row per browser, and only the address');
  assert.match([...e.SITE_DB.rows.keys()][0], /^[0-9a-f]{32}$/);

  const key = await (await alertsRequest(api('/api/alerts/key'), e)).json();
  assert.equal(key.publicKey, (await vapidKeys(e)).publicKey);

  await alertsRequest(api('/api/alerts', {method: 'DELETE', body: JSON.stringify({endpoint: `${FCM}a`})}), e);
  assert.equal(e.SITE_DB.rows.size, 0);
});

test('an alert is an empty, signed push to each address, and addresses that are gone are removed', async () => {
  const e = env();
  await vapidKeys(e, {create: true});
  for (const id of ['a', 'b', 'c']) await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}${id}`})}), e);
  const before = await (await alertsRequest(api('/api/alerts/latest'), e)).json();
  assert.equal(before.title, 'Sammy is live!', 'something sensible before the first alert');

  const upstream = stubFetch((call) => new Response(null, {status: call.url.endsWith('/b') ? 410 : call.url.endsWith('/c') ? 500 : 201}));
  try {
    const result = await sendAlert(e, {title: 'Sammy is live!', body: 'Testing alerts', url: `${SITE}/live/`}, {now: new Date('2026-11-10T20:00:00Z')});
    assert.deepEqual([result.sent, result.removed, result.failed, result.total], [1, 1, 1, 3]);
    for (const call of upstream.calls) {
      assert.equal(call.method, 'POST');
      assert.equal(call.body, null, 'no payload, so nothing about the alert goes through the push service');
      assert.match(call.headers.get('authorization'), /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
      assert.equal(call.headers.get('ttl'), '3600');
      assert.equal(call.headers.get('urgency'), 'high');
    }
  } finally { upstream.restore(); }
  assert.deepEqual([...e.SITE_DB.rows.values()].sort(), [`${FCM}a`, `${FCM}c`], 'the gone address was removed, the failed one kept');
  const latest = await (await alertsRequest(api('/api/alerts/latest'), e)).json();
  assert.deepEqual(latest, {title: 'Sammy is live!', body: 'Testing alerts', url: `${SITE}/live/`, sentAt: '2026-11-10T20:00:00.000Z'});
});

test('a large send is split across fresh invocations, and only the Worker itself can ask for one', async () => {
  const e = env();
  await vapidKeys(e, {create: true});
  for (let index = 0; index < 95; index += 1) await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}${String(index).padStart(3, '0')}`})}), e);
  const slices = [];
  e.SELF = {fetch: async (request) => { slices.push(await request.clone().json()); return alertsRequest(request, e); }};
  const upstream = stubFetch(() => new Response(null, {status: 201}));
  try {
    const result = await sendAlert(e, {title: 'Sammy is live!', body: 'Big send', url: `${SITE}/live/`});
    assert.equal(result.sent, 95);
    assert.deepEqual(slices, [{offset: 40, limit: 40}, {offset: 80, limit: 40}]);
    assert.equal(upstream.calls.length, 95, 'every address got exactly one push');
  } finally { upstream.restore(); }
  const forged = await alertsRequest(new Request(`${SITE}/api/alerts/fanout`, {method: 'POST', headers: {authorization: 'Bearer forged'}, body: '{}'}), e);
  assert.equal(forged.status, 401);
});

// A Twitch EventSub message, signed the way Twitch signs it.
async function twitchMessage(e, {type = 'notification', body, id = crypto.randomUUID(), timestamp = new Date().toISOString(), secret} = {}) {
  const key = secret ?? (await import('../worker/src/sealed.js')).unseal(e, e.ADMIN_GRANTS.store.get('alerts:eventsub-secret')).then((value) => value.secret);
  const text = JSON.stringify(body);
  const signature = `sha256=${createHmac('sha256', await key).update(`${id}${timestamp}${text}`).digest('hex')}`;
  return new Request(`${SITE}/api/twitch/eventsub`, {method: 'POST', headers: {'twitch-eventsub-message-id': id, 'twitch-eventsub-message-timestamp': timestamp, 'twitch-eventsub-message-type': type, 'twitch-eventsub-message-signature': signature, 'content-type': 'application/json'}, body: text});
}

const ONLINE = {subscription: {type: 'stream.online'}, event: {type: 'live', broadcaster_user_id: '123', broadcaster_user_login: 'akasammythepuppy'}};

async function readyEnv() {
  const e = env({TWITCH_CLIENT_ID: 'client-id', TWITCH_CLIENT_SECRET: 'x'.repeat(30)});
  await vapidKeys(e, {create: true});
  e.ADMIN_GRANTS.store.set('alerts:eventsub-secret', await seal(e, {secret: 'f'.repeat(64)}));
  await alertsRequest(api('/api/alerts', {method: 'POST', body: JSON.stringify({endpoint: `${FCM}a`})}), e);
  return e;
}

const twitchAndPush = () => stubFetch((call) => {
  if (call.url.startsWith('https://id.twitch.tv/oauth2/token')) return Response.json({access_token: 'app-token', expires_in: 3600});
  if (call.url.startsWith('https://api.twitch.tv/helix/streams')) return Response.json({data: [{title: 'Building a VRChat world   live'}]});
  return new Response(null, {status: 201});
});

test('Twitch’s callback check is answered, and only correctly signed, fresh, new messages are acted on', async () => {
  const e = await readyEnv();
  const challenge = await eventsubRequest(await twitchMessage(e, {type: 'webhook_callback_verification', body: {challenge: 'pogchamp-kappa'}}), e);
  assert.equal(challenge.status, 200);
  assert.equal(await challenge.text(), 'pogchamp-kappa');

  assert.equal((await eventsubRequest(await twitchMessage(e, {body: ONLINE, secret: 'wrong-secret'}), e)).status, 403, 'a bad signature is refused');
  assert.equal((await eventsubRequest(await twitchMessage(e, {body: ONLINE, timestamp: new Date(Date.now() - 11 * 60000).toISOString()}), e)).status, 403, 'a stale message is refused');
  assert.equal((await eventsubRequest(new Request(`${SITE}/api/twitch/eventsub`), e)).status, 405);
  assert.equal((await eventsubRequest(await twitchMessage(e, {body: ONLINE}), env())).status, 403, 'nothing is accepted before setup');
});

test('going live sends one alert with the stream’s title, and a restart within half an hour sends none', async () => {
  const e = await readyEnv();
  const upstream = twitchAndPush();
  try {
    const id = crypto.randomUUID();
    const first = await eventsubRequest(await twitchMessage(e, {body: ONLINE, id}), e);
    assert.equal(first.status, 204);
    const pushes = () => upstream.calls.filter((call) => call.url.startsWith(FCM)).length;
    assert.equal(pushes(), 1);
    const latest = await (await alertsRequest(api('/api/alerts/latest'), e)).json();
    assert.equal(latest.body, 'Building a VRChat world live', 'the stream’s title, tidied');

    assert.equal((await eventsubRequest(await twitchMessage(e, {body: ONLINE, id}), e)).status, 204, 'Twitch’s retry is acknowledged');
    assert.equal(pushes(), 1, '… and ignored');
    await eventsubRequest(await twitchMessage(e, {body: ONLINE}), e);
    assert.equal(pushes(), 1, 'a second go-live within the cooldown sends nothing');

    e.ADMIN_GRANTS.store.set('alerts:last-live', String(Date.now() - 31 * 60000));
    await eventsubRequest(await twitchMessage(e, {body: ONLINE}), e);
    assert.equal(pushes(), 2, 'after half an hour it alerts again');

    const offline = {subscription: {type: 'stream.offline'}, event: {}};
    await eventsubRequest(await twitchMessage(e, {body: offline}), e);
    assert.equal(pushes(), 2, 'other events send nothing');
  } finally { upstream.restore(); }
});

test('setup asks Twitch for stream.online events at the public site, with a fresh secret', async () => {
  const e = env({TWITCH_CLIENT_ID: 'client-id'});
  assert.equal(await appSecretSource(e), null);
  assert.match((await saveAppSecret(e, 'not valid!')).error, /20 to 64 letters and numbers/);
  assert.deepEqual(await saveAppSecret(e, 'a'.repeat(30)), {ok: true});
  assert.equal(await appSecretSource(e), 'panel');
  assert.doesNotMatch(e.ADMIN_GRANTS.store.get('platform:twitch:client-secret'), /aaaaaaaaaa/, 'saved sealed');

  const created = [];
  const upstream = stubFetch((call) => {
    if (call.url.startsWith('https://id.twitch.tv/oauth2/token')) {
      assert.match(String(call.body), /client_secret=a{30}/, 'the saved secret is used');
      return Response.json({access_token: 'app-token', expires_in: 3600});
    }
    if (call.url.includes('/eventsub/subscriptions?type=stream.online')) return Response.json({data: []});
    if (call.url.includes('/users?login=akasammythepuppy')) return Response.json({data: [{id: '123'}]});
    if (call.url.endsWith('/eventsub/subscriptions') && call.method === 'POST') { created.push(JSON.parse(call.body)); return Response.json({data: [{status: 'webhook_callback_verification_pending'}]}, {status: 202}); }
    throw new Error(`unexpected ${call.method} ${call.url}`);
  });
  try {
    assert.deepEqual(await subscribe(e, SITE), {ok: true});
  } finally { upstream.restore(); }
  assert.equal(created.length, 1);
  assert.equal(created[0].type, 'stream.online');
  assert.deepEqual(created[0].condition, {broadcaster_user_id: '123'});
  assert.equal(created[0].transport.callback, `${SITE}/api/twitch/eventsub`);
  assert.match(created[0].transport.secret, /^[0-9a-f]{64}$/);
});

test('the Alerts admin page shows the last alert’s time as a date, not as markup', async () => {
  const {alertsPage} = await import('../worker/src/admin-alerts.js');
  const page = alertsPage({keys: true, secretSource: 'worker', subscribers: 3, latest: {sentAt: '2026-11-10T23:02:00.000Z', sent: 3}, events: {list: [{status: 'enabled'}]}});
  assert.match(page, /<strong><time datetime="2026-11-10T23:02:00\.000Z">Nov 10, 6:02 PM<\/time><\/strong>/);
  assert.doesNotMatch(page, /&lt;time/);
});
