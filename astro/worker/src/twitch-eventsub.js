// Twitch EventSub: Twitch calls /api/twitch/eventsub the moment Sammy's stream goes live, and that
// starts the go-live alerts in live-alerts.js. Nothing polls, so no scheduled job is needed: the
// account's cron slots are all in use.
//
// Every message is signed by Twitch with a secret only this Worker and Twitch know (made here and
// kept sealed in ADMIN_GRANTS), and is refused if the signature is wrong, if it's more than ten
// minutes old, or if it's been seen before. Setting up the subscription needs the Twitch app's
// client secret, either the TWITCH_CLIENT_SECRET Worker secret or one saved from the admin panel.

import { encoder, seal, unseal } from './sealed.js';
import { sendAlert } from './live-alerts.js';

export const CHANNEL = 'akasammythepuppy';
const CALLBACK_PATH = '/api/twitch/eventsub';
const SECRET_KEY = 'alerts:eventsub-secret';
const APP_SECRET_KEY = 'platform:twitch:client-secret';
const TOKEN_KEY = 'platform:twitch:app-token';
const COOLDOWN_KEY = 'alerts:last-live';
const COOLDOWN_MS = 30 * 60 * 1000;
const MAX_AGE_MS = 10 * 60 * 1000;

const hex = (bytes) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------------------- the app's credentials

/** Where the Twitch app's client secret comes from: 'worker', 'panel', or null when there's none. */
export async function appSecretSource(env) {
  if (env.TWITCH_CLIENT_SECRET) return 'worker';
  return (await env.ADMIN_GRANTS.get(APP_SECRET_KEY)) ? 'panel' : null;
}

async function appSecret(env) {
  if (env.TWITCH_CLIENT_SECRET) return env.TWITCH_CLIENT_SECRET;
  return (await unseal(env, await env.ADMIN_GRANTS.get(APP_SECRET_KEY)).catch(() => null))?.secret ?? null;
}

/** Saves the client secret from the admin panel, sealed. It's never shown again. */
export async function saveAppSecret(env, secret) {
  const value = String(secret ?? '').trim();
  if (!/^[A-Za-z0-9]{20,64}$/.test(value)) return {error: 'A Twitch client secret is 20 to 64 letters and numbers.'};
  await env.ADMIN_GRANTS.put(APP_SECRET_KEY, await seal(env, {secret: value, savedAt: new Date().toISOString()}));
  await env.ADMIN_GRANTS.delete(TOKEN_KEY);
  return {ok: true};
}

/** An app access token from Twitch's client-credentials flow, kept sealed until it nearly expires. */
async function appToken(env) {
  const cached = await unseal(env, await env.ADMIN_GRANTS.get(TOKEN_KEY)).catch(() => null);
  if (cached?.token && cached.expiresAt > Date.now() + 60_000) return {token: cached.token};
  const secret = await appSecret(env);
  if (!env.TWITCH_CLIENT_ID || !secret) return {error: 'The Twitch app’s client ID or secret is missing.'};
  const response = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({client_id: env.TWITCH_CLIENT_ID, client_secret: secret, grant_type: 'client_credentials'}),
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  const data = await response?.json().catch(() => ({})) ?? {};
  if (!response?.ok || !data.access_token) return {error: `Twitch didn’t accept the app’s credentials (${response?.status ?? 'no answer'}). Check the client secret.`};
  await env.ADMIN_GRANTS.put(TOKEN_KEY, await seal(env, {token: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000}));
  return {token: data.access_token};
}

async function helix(env, path, init = {}) {
  const {token, error} = await appToken(env);
  if (error) return {error};
  const response = await fetch(`https://api.twitch.tv/helix/${path}`, {
    ...init,
    headers: {authorization: `Bearer ${token}`, 'client-id': env.TWITCH_CLIENT_ID, 'content-type': 'application/json', ...(init.headers ?? {})},
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!response) return {error: 'Twitch couldn’t be reached. Try again in a minute.'};
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) return {error: `Twitch answered HTTP ${response.status}${data.message ? `: ${String(data.message).slice(0, 160)}` : ''}.`};
  return {data};
}

// ---------------------------------------------------------------------------- the subscription

async function webhookSecret(env, {create = false} = {}) {
  const stored = await unseal(env, await env.ADMIN_GRANTS.get(SECRET_KEY)).catch(() => null);
  if (stored?.secret || !create) return stored?.secret ?? null;
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.ADMIN_GRANTS.put(SECRET_KEY, await seal(env, {secret}));
  return secret;
}

/** This site's stream.online subscriptions on Twitch: {list} or {error}. */
export async function subscriptionStatus(env, origin) {
  const {data, error} = await helix(env, 'eventsub/subscriptions?type=stream.online');
  if (error) return {error};
  const callback = `${origin}${CALLBACK_PATH}`;
  return {list: (data.data ?? []).filter((item) => item.transport?.callback === callback).map((item) => ({id: item.id, status: item.status, createdAt: item.created_at}))};
}

/** Asks Twitch to call this site when the stream goes live. Twitch then checks the callback. */
export async function subscribe(env, origin) {
  const existing = await subscriptionStatus(env, origin);
  if (existing.error) return existing;
  if (existing.list.some((item) => item.status === 'enabled' || item.status === 'webhook_callback_verification_pending')) return {ok: true, already: true};
  const user = await helix(env, `users?login=${CHANNEL}`);
  if (user.error) return user;
  const broadcaster = user.data.data?.[0]?.id;
  if (!broadcaster) return {error: `Twitch has no account called ${CHANNEL}.`};
  const created = await helix(env, 'eventsub/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      type: 'stream.online',
      version: '1',
      condition: {broadcaster_user_id: broadcaster},
      transport: {method: 'webhook', callback: `${origin}${CALLBACK_PATH}`, secret: await webhookSecret(env, {create: true})}
    })
  });
  return created.error ? created : {ok: true};
}

export async function unsubscribe(env, origin) {
  const existing = await subscriptionStatus(env, origin);
  if (existing.error) return existing;
  for (const item of existing.list) {
    const removed = await helix(env, `eventsub/subscriptions?id=${encodeURIComponent(item.id)}`, {method: 'DELETE'});
    if (removed.error) return removed;
  }
  return {ok: true, removed: existing.list.length};
}

// ---------------------------------------------------------------------------- the callback

async function signatureMatches(secret, id, timestamp, body, offered) {
  const expected = /^sha256=([0-9a-f]{64})$/.exec(offered ?? '')?.[1];
  if (!expected) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
  const bytes = Uint8Array.from(expected.match(/../g), (pair) => Number.parseInt(pair, 16));
  // verify compares in constant time.
  return crypto.subtle.verify('HMAC', key, bytes, encoder.encode(`${id}${timestamp}${body}`));
}

/** The stream's title, for the notification. Optional: the alert goes out without it. */
async function streamTitle(env, broadcaster) {
  const {data} = await helix(env, `streams?user_id=${encodeURIComponent(broadcaster)}`).catch(() => ({}));
  const title = data?.data?.[0]?.title;
  return typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
}

/** POST /api/twitch/eventsub. `ctx.waitUntil` sends the alerts after Twitch has its answer. */
export async function eventsubRequest(request, env, ctx, now = Date.now()) {
  // A 204 can't carry a body at all, not even an empty one.
  const plain = (body, status = 200) => new Response(status === 204 ? null : body, {status, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex'}});
  if (request.method !== 'POST') return plain('method not allowed', 405);
  if (!env.ADMIN_GRANTS || !env.ADMIN_GRANT_KEY) return plain('unavailable', 503);
  const secret = await webhookSecret(env);
  if (!secret) return plain('not set up', 403);

  const id = request.headers.get('twitch-eventsub-message-id') ?? '';
  const timestamp = request.headers.get('twitch-eventsub-message-timestamp') ?? '';
  const type = request.headers.get('twitch-eventsub-message-type') ?? '';
  const body = await request.text();
  if (body.length > 64_000 || !id || !timestamp) return plain('bad request', 400);
  if (!await signatureMatches(secret, id, timestamp, body, request.headers.get('twitch-eventsub-message-signature'))) return plain('bad signature', 403);
  const sentAt = Date.parse(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > MAX_AGE_MS) return plain('too old', 403);
  // Twitch retries until it gets a 2xx, so a message it has already delivered is acknowledged and ignored.
  const seen = `eventsub:message:${id.slice(0, 100)}`;
  if (await env.ADMIN_GRANTS.get(seen)) return plain('', 204);
  await env.ADMIN_GRANTS.put(seen, '1', {expirationTtl: 900});

  let message;
  try { message = JSON.parse(body); } catch { return plain('bad request', 400); }

  if (type === 'webhook_callback_verification') return plain(String(message.challenge ?? ''));
  if (type === 'revocation') {
    console.log(JSON.stringify({type: 'eventsub_revoked', status: message.subscription?.status ?? null}));
    return plain('', 204);
  }
  if (type !== 'notification' || message.subscription?.type !== 'stream.online' || message.event?.type !== 'live') return plain('', 204);

  // A stream that drops and restarts within half an hour doesn't alert everyone twice.
  const last = Number(await env.ADMIN_GRANTS.get(COOLDOWN_KEY));
  if (Number.isFinite(last) && now - last < COOLDOWN_MS) return plain('', 204);
  await env.ADMIN_GRANTS.put(COOLDOWN_KEY, String(now));

  const work = (async () => {
    const title = await streamTitle(env, message.event.broadcaster_user_id);
    return sendAlert(env, {
      title: 'Sammy is live!',
      body: title || 'Streaming now on Twitch. Come hang out.',
      url: 'https://akasammythepuppy.me/live/'
    });
  })().catch((error) => console.log(JSON.stringify({type: 'live_alert_failed', reason: String(error?.message ?? error).slice(0, 160)})));
  if (ctx?.waitUntil) ctx.waitUntil(work);
  else await work;
  return plain('', 204);
}
