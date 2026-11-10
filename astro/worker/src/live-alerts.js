// Go-live alerts: a browser notification when Sammy starts a Twitch stream.
//
// Visitors opt in on /live/. Their browser's push service (Google, Mozilla, Apple or Microsoft)
// gives an address unique to that browser, and only that address is stored, in D1, with the date.
// No IP address and nothing else about the visitor. When Twitch reports that a stream started
// (twitch-eventsub.js), each address gets an empty push signed with the site's VAPID key, and the
// visitor's service worker (public/alerts-sw.js) asks /api/alerts/latest what to show. An empty
// push needs no encryption, so nothing more about the visitor is ever needed to send one.
//
// The Worker makes the VAPID key pair itself on first use and keeps it sealed in ADMIN_GRANTS, so no
// person ever handles the private key.

import { base64url, encoder, fromBase64url, seal, unseal } from './sealed.js';

const VAPID_KEY = 'alerts:vapid';
const LATEST_KEY = 'alerts:latest';
const SUBJECT = 'mailto:contact@akasammythepuppy.me';
const BATCH = 40;
const MAX_SUBSCRIPTIONS = 5000;
// An alert that can't be delivered within an hour is old news, so push services may drop it.
const TTL_SECONDS = 3600;

// Push services a browser may give an address at. Anything else is refused, so the Worker can
// never be pointed at an arbitrary URL.
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];

export function allowedEndpoint(value) {
  let url;
  try { url = new URL(String(value ?? '')); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) return null;
  if (url.href.length > 1000) return null;
  return url.href;
}

async function subscriptionId(endpoint) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(endpoint));
  return [...new Uint8Array(digest).slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Compares two strings in time that doesn't depend on where they differ.
function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

// ---------------------------------------------------------------------------- VAPID

/** The site's VAPID keys: {publicKey, privateKey}, made and sealed on first use when `create` is set. */
export async function vapidKeys(env, {create = false} = {}) {
  const stored = await unseal(env, await env.ADMIN_GRANTS.get(VAPID_KEY)).catch(() => null);
  let record = stored;
  if (!record) {
    if (!create) return null;
    const pair = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
    record = {
      publicKey: base64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
      privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
      createdAt: new Date().toISOString()
    };
    await env.ADMIN_GRANTS.put(VAPID_KEY, await seal(env, record));
  }
  const privateKey = await crypto.subtle.importKey('jwk', record.privateJwk, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  return {publicKey: record.publicKey, privateKey, createdAt: record.createdAt};
}

/** The Authorization header for one push service (RFC 8292): a short-lived ES256 token. */
export async function vapidAuthorization(keys, endpoint, now = Date.now()) {
  const header = base64url(encoder.encode(JSON.stringify({typ: 'JWT', alg: 'ES256'})));
  const claims = base64url(encoder.encode(JSON.stringify({aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUBJECT})));
  const signature = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keys.privateKey, encoder.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${base64url(signature)}, k=${keys.publicKey}`;
}

// ---------------------------------------------------------------------------- subscriptions

export async function countSubscriptions(env) {
  const row = await env.SITE_DB.prepare('SELECT COUNT(*) AS total FROM push_subscriptions').first();
  return row?.total ?? 0;
}

async function addSubscription(env, endpoint) {
  if (await countSubscriptions(env) >= MAX_SUBSCRIPTIONS) return false;
  await env.SITE_DB.prepare('INSERT OR IGNORE INTO push_subscriptions (id, endpoint, created_at) VALUES (?, ?, ?)')
    .bind(await subscriptionId(endpoint), endpoint, new Date().toISOString()).run();
  return true;
}

async function removeSubscription(env, endpoint) {
  await env.SITE_DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(await subscriptionId(endpoint)).run();
}

// ---------------------------------------------------------------------------- sending

/** Pushes to one slice of the subscriptions. Addresses the push service says are gone are deleted. */
export async function sendBatch(env, keys, {offset = 0, limit = BATCH} = {}) {
  const {results} = await env.SITE_DB.prepare('SELECT id, endpoint FROM push_subscriptions ORDER BY id LIMIT ? OFFSET ?').bind(limit, offset).all();
  const tokens = new Map();
  const outcome = {sent: 0, removed: 0, failed: 0};
  await Promise.all((results ?? []).map(async ({id, endpoint}) => {
    const origin = new URL(endpoint).origin;
    if (!tokens.has(origin)) tokens.set(origin, vapidAuthorization(keys, endpoint));
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {authorization: await tokens.get(origin), ttl: String(TTL_SECONDS), urgency: 'high', topic: 'live', 'content-length': '0'},
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      outcome.failed += 1;
      return;
    }
    if (response.ok) outcome.sent += 1;
    else if (response.status === 404 || response.status === 410) {
      await env.SITE_DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(id).run();
      outcome.removed += 1;
    } else outcome.failed += 1;
  }));
  return outcome;
}

// A shared token lets the Worker hand slices of a large send to fresh invocations of itself, each
// with its own subrequest allowance. Derived from ADMIN_SESSION_KEY, never stored.
async function fanoutToken(env) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.ADMIN_SESSION_KEY), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return base64url(await crypto.subtle.sign('HMAC', key, encoder.encode('alerts-fanout')));
}

/**
 * Sends a go-live alert to every subscribed browser and records what it said, for the service
 * worker to show. Up to one batch is sent here; the rest go to fresh invocations through SELF.
 */
export async function sendAlert(env, alert, {now = new Date()} = {}) {
  const keys = await vapidKeys(env);
  if (!keys) return {error: 'no_keys'};
  const latest = {title: alert.title, body: alert.body, url: alert.url, sentAt: now.toISOString()};
  await env.ADMIN_GRANTS.put(LATEST_KEY, JSON.stringify(latest));
  const total = await countSubscriptions(env);
  const outcome = await sendBatch(env, keys, {offset: 0, limit: BATCH});
  if (total > BATCH && env.SELF) {
    const token = await fanoutToken(env);
    const slices = [];
    for (let offset = BATCH; offset < total; offset += BATCH) slices.push(offset);
    const answers = await Promise.all(slices.map((offset) => env.SELF.fetch(new Request('https://akasammythepuppy.me/api/alerts/fanout', {
      method: 'POST',
      headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
      body: JSON.stringify({offset, limit: BATCH})
    })).then((response) => response.json()).catch(() => ({failed: BATCH}))));
    for (const answer of answers) for (const key of ['sent', 'removed', 'failed']) outcome[key] += answer[key] ?? 0;
  }
  const record = {...latest, ...outcome, total};
  await env.ADMIN_GRANTS.put(LATEST_KEY, JSON.stringify(record));
  console.log(JSON.stringify({type: 'live_alert_sent', ...outcome, total}));
  return record;
}

export async function latestAlert(env) {
  try { return JSON.parse(await env.ADMIN_GRANTS.get(LATEST_KEY)) ?? null; } catch { return null; }
}

// ---------------------------------------------------------------------------- public routes

const DEFAULT_ALERT = {title: 'Sammy is live!', body: 'Streaming now on Twitch. Come hang out.', url: 'https://akasammythepuppy.me/live/'};

function answer(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra}});
}

/** /api/alerts (POST to subscribe, DELETE to unsubscribe), /api/alerts/key, /api/alerts/latest, /api/alerts/fanout. */
export async function alertsRequest(request, env) {
  const path = new URL(request.url).pathname;
  if (!env.SITE_DB || !env.ADMIN_GRANTS || !env.ADMIN_GRANT_KEY) return answer({error: 'unavailable'}, 503);

  if (path === '/api/alerts/key') {
    const keys = await vapidKeys(env).catch(() => null);
    return keys ? answer({publicKey: keys.publicKey}) : answer({error: 'not_ready'}, 503);
  }
  if (path === '/api/alerts/latest') {
    // What the service worker shows. Always something sensible, even before the first alert.
    const latest = await latestAlert(env);
    return answer(latest ? {title: latest.title, body: latest.body, url: latest.url, sentAt: latest.sentAt} : DEFAULT_ALERT);
  }
  if (path === '/api/alerts/fanout') {
    if (request.method !== 'POST') return answer({error: 'method_not_allowed'}, 405);
    const offered = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!env.ADMIN_SESSION_KEY || !sameText(offered, await fanoutToken(env))) return answer({error: 'unauthorized'}, 401);
    const {offset = 0, limit = BATCH} = await request.json().catch(() => ({}));
    const keys = await vapidKeys(env);
    if (!keys) return answer({error: 'no_keys'}, 409);
    return answer(await sendBatch(env, keys, {offset: Math.max(0, Number(offset) || 0), limit: Math.min(BATCH, Math.max(1, Number(limit) || BATCH))}));
  }
  if (path !== '/api/alerts') return answer({error: 'not_found'}, 404);

  if (!['POST', 'DELETE'].includes(request.method)) return answer({error: 'method_not_allowed'}, 405, {allow: 'POST, DELETE'});
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return answer({error: 'wrong_origin'}, 403);
  const raw = await request.text();
  if (raw.length > 4000) return answer({error: 'invalid'}, 400);
  let body;
  try { body = JSON.parse(raw); } catch { return answer({error: 'invalid'}, 400); }
  const endpoint = allowedEndpoint(body?.endpoint);
  if (!endpoint) return answer({error: 'invalid'}, 400);

  if (request.method === 'DELETE') {
    await removeSubscription(env, endpoint);
    return answer({ok: true});
  }
  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const {success} = (await env.ALERTS_LIMIT?.limit({key: (await subscriptionId(`ip:${ip}`)).slice(0, 16)})) ?? {success: true};
  if (!success) return answer({error: 'too_many_requests'}, 429, {'retry-after': '60'});
  if (!await vapidKeys(env)) return answer({error: 'not_ready'}, 503);
  if (!await addSubscription(env, endpoint)) return answer({error: 'full'}, 503);
  return answer({ok: true});
}
