// Whether Sammy is live right now, read from the social-poller Worker.
//
// social-poller asks for the Twitch viewer count every five minutes, so this needs no credentials
// and no cron trigger of its own. That matters: the account is at the free plan's limit of five cron
// triggers, and GitHub runs update-live-status.yml hours late, so a stream can fall between its runs.
//
// The viewer count is the only signal here. A stream with nobody watching reads as offline, and the
// count can trail the start of a stream by a few minutes.

import { LIVE_FRESH_MS } from '../../src/lib/feed-render.js';

const CHANNEL = 'akasammythepuppy';
// The fixed service URL cannot be selected by a visitor.
const PROFILE = `https://social-poller.internal/v1/profiles/twitch/${CHANNEL}`;
// One answer serves every visitor for a minute, so page views cannot become poller traffic.
const CACHE_KEY = 'https://akasammythepuppy.me/__cache/live-status';
const CACHE_SECONDS = 60;
// The home page waits on this, and it has a working fallback, so it should give up quickly.
const TIMEOUT_MS = 1500;

/** The snapshot a poller profile describes. Throws if the count cannot be trusted. */
export function snapshotOf(profile, now = Date.now()) {
  const viewers = profile?.metrics?.viewers;
  if (viewers?.current !== true || !Number.isFinite(viewers.value)) throw Error('live: no current viewer count');
  // A failed poll marks the count as not current, and a stopped poller leaves it to age.
  if (!(now - Date.parse(viewers.observedAt) < LIVE_FRESH_MS)) throw Error('live: viewer count is stale');
  return {
    live: viewers.value > 0,
    platform: 'twitch',
    channel: CHANNEL,
    updatedAt: viewers.observedAt,
    polledAt: viewers.observedAt
  };
}

export async function latestLive(env) {
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(CACHE_KEY);
  if (cached) return cached.json();
  const response = await env.SOCIAL_POLLER.fetch(new Request(PROFILE, { signal: AbortSignal.timeout(TIMEOUT_MS) }));
  if (!response.ok) throw Error(`live: social-poller ${response.status}`);
  const snapshot = snapshotOf(await response.json());
  await cache?.put(CACHE_KEY, Response.json(snapshot, { headers: { 'cache-control': `public, max-age=${CACHE_SECONDS}` } }));
  return snapshot;
}
