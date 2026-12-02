// Public counters that change by the minute: Twitch followers and live viewers (DecAPI) and the
// public X profile counts (FxEmbed), read by this Worker itself.
//
// The social-poller Worker used to ask for these every five minutes and the site read its answer
// over the SOCIAL_POLLER binding. Now the site asks when a page needs them, and one answer serves
// every visitor of a Cloudflare location for CACHE_SECONDS, so page views can't become upstream
// traffic and no cron trigger or KV write is spent on them.
//
// - Both are keyless, documented third-party APIs (https://docs.decapi.me/twitch,
//   https://docs.fxembed.com); nothing here reads a Twitch or X page. Every call goes through
//   ametherian-http's edge client: fixed public destinations, no redirects, a small response cap.
// - Only DecAPI's exact offline reply is a real zero viewers. Anything else that isn't a plain
//   integer is an error, never a count.
// - The Twitch channel is addressed by its numeric ID, so a renamed account can't answer for it.
// - PUBLIC_COUNTERS=on (wrangler.jsonc) turns these on, as the binding's presence used to; tests
//   leave it off unless they supply COUNTER_FETCH, so they never reach the network.

import { createFetch } from '@foulfoxhacks/ametherian-http/edge';

export const TWITCH_ID = '1453387258';
export const X_ID = '1818144246383149056';
const X_HANDLE = 'akasammythepup';
const DECAPI = 'https://decapi.me';
const FXEMBED = `https://api.fxtwitter.com/2/profile/${X_HANDLE}`;
const USER_AGENT = 'AKASammyThePuppy-Site/1.0 (+https://akasammythepuppy.me/media-kit/)';
const CACHE_SECONDS = 60;
// The home page waits on the live check, and it has a working fallback, so give up quickly.
const TIMEOUT_MS = 2000;
const cacheKey = (name) => `https://akasammythepuppy.me/__cache/counters/${name}`;

export const countersEnabled = (env) => env?.PUBLIC_COUNTERS === 'on' || typeof env?.COUNTER_FETCH === 'function';

function fetcher(env) {
  if (typeof env?.COUNTER_FETCH === 'function') return env.COUNTER_FETCH;
  return createFetch({timeoutMs: TIMEOUT_MS, maxResponseBytes: 64 * 1024});
}

async function cached(name, read) {
  const cache = globalThis.caches?.default;
  const hit = await cache?.match(cacheKey(name)).catch(() => null);
  if (hit) return hit.json();
  const value = await read();
  await cache?.put(cacheKey(name), Response.json(value, {headers: {'cache-control': `public, max-age=${CACHE_SECONDS}`}})).catch(() => {});
  return value;
}

async function decapi(env, path) {
  const response = await fetcher(env)(`${DECAPI}${path}`, {redirect: 'error', headers: {accept: 'text/plain', 'user-agent': USER_AGENT}});
  if (!response.ok) { await response.body?.cancel(); throw new Error([403, 429].includes(response.status) ? 'upstream_limited' : 'upstream_unavailable'); }
  if (!(response.headers.get('content-type') || '').startsWith('text/plain')) { await response.body?.cancel(); throw new Error('invalid_counter_response'); }
  return (await response.text()).slice(0, 200).trim();
}

/** A plain non-negative integer, or throws. */
export function integerCounter(body) {
  if (!/^\d{1,15}$/.test(body) || !Number.isSafeInteger(Number(body))) throw new Error('invalid_counter_response');
  return Number(body);
}

const metric = (value, observedAt, url) => ({value, observedAt, current: true, source: {kind: 'third_party_api', url}});

/**
 * Twitch followers and viewers in the shape social-poller's profiles had
 * ({checkedAt, metrics: {followers, viewers}}), so live-status.js reads it unchanged. A counter
 * that failed is absent rather than zero.
 */
export async function twitchCounters(env, now = Date.now()) {
  if (!countersEnabled(env)) throw new Error('counters_off');
  return cached('twitch', async () => {
    const observedAt = new Date(now).toISOString();
    const metrics = {};
    const [followers, viewers] = await Promise.allSettled([
      decapi(env, `/twitch/followcount/${TWITCH_ID}?id=true`),
      decapi(env, `/twitch/viewercount/${TWITCH_ID}?id=true`)
    ]);
    if (followers.status === 'fulfilled') {
      try { metrics.followers = metric(integerCounter(followers.value), observedAt, `${DECAPI}/twitch/followcount/${TWITCH_ID}?id=true`); } catch {}
    }
    if (viewers.status === 'fulfilled') {
      try {
        const value = viewers.value === `${TWITCH_ID} is offline` ? 0 : integerCounter(viewers.value);
        metrics.viewers = metric(value, observedAt, `${DECAPI}/twitch/viewercount/${TWITCH_ID}?id=true`);
      } catch {}
    }
    if (!Object.keys(metrics).length) throw new Error('twitch_counters_unavailable');
    return {checkedAt: observedAt, metrics};
  });
}

/** The public X profile counts for Sammy's own account, checked against its numeric ID. */
export async function xCounters(env, now = Date.now()) {
  if (!countersEnabled(env)) throw new Error('counters_off');
  return cached('x', async () => {
    const response = await fetcher(env)(FXEMBED, {redirect: 'error', headers: {accept: 'application/json', 'user-agent': USER_AGENT}});
    if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) {
      await response.body?.cancel();
      throw new Error([403, 404, 410].includes(response.status) ? 'profile_not_public' : 'upstream_unavailable');
    }
    const body = await response.json();
    const user = body?.user ?? {};
    if (body?.code !== 200 || user.protected !== false) throw new Error('profile_not_public');
    if (user.screen_name !== X_HANDLE || user.id !== X_ID) throw new Error('identity_mismatch');
    const observedAt = new Date(now).toISOString();
    const metrics = {};
    for (const [key, value] of Object.entries({followers: user.followers, following: user.following, posts: user.statuses})) {
      if (Number.isSafeInteger(value) && value >= 0) metrics[key] = metric(value, observedAt, FXEMBED);
    }
    if (!Object.keys(metrics).length) throw new Error('x_counters_unavailable');
    return {checkedAt: observedAt, metrics};
  });
}
