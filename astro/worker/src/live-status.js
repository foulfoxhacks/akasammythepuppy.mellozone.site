// Whether Sammy is live right now, on Twitch, TikTok or both.
//
// Twitch comes from social-poller, which asks for the viewer count every five minutes, so this
// needs no credentials and no cron trigger of its own. That matters: the account is at the free
// plan's limit of five cron triggers, and GitHub runs update-live-status.yml hours late, so a
// stream can fall between its runs.
//
// TikTok has no official API, so worker/src/tiktok-live.js reads its public live-room endpoint.
// The two checks run together and are kept apart in the answer: a TikTok check that is blocked or
// unavailable leaves TikTok out, and the Twitch answer still stands. Each platform carries its own
// polledAt, so one stale source cannot keep a platform on the badge.
//
// The Twitch viewer count is the only Twitch signal here. A stream with nobody watching reads as
// offline, and the count can trail the start of a stream by a few minutes.

import { LIVE_FRESH_MS } from '../../src/lib/feed-render.js';
import { tiktokLive } from './tiktok-live.js';

const CHANNEL = 'akasammythepuppy';
// The fixed service URL cannot be selected by a visitor.
const PROFILE = `https://social-poller.internal/v1/profiles/twitch/${CHANNEL}`;
// One answer serves every visitor for a minute, so page views cannot become poller traffic.
const CACHE_KEY = 'https://akasammythepuppy.me/__cache/live-status';
const CACHE_SECONDS = 60;
// The home page waits on this, and it has a working fallback, so it should give up quickly.
const TIMEOUT_MS = 1500;

/** The Twitch half of the snapshot. Throws if the count cannot be trusted. */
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

/**
 * The answer the feed serves: the platforms that are live now, plus each platform's own check so
 * the browser can age them separately. A platform whose check failed is absent, not offline.
 */
export function combinedSnapshot(twitch, tiktok, now = Date.now()) {
  const platforms = [];
  if (twitch?.live === true) platforms.push('twitch');
  if (tiktok?.live === true) platforms.push('tiktok');
  const snapshot = {
    live: platforms.length > 0,
    platform: platforms[0] ?? 'twitch',
    platforms,
    channel: CHANNEL,
    updatedAt: twitch?.updatedAt ?? tiktok?.polledAt ?? new Date(now).toISOString(),
    polledAt: new Date(now).toISOString()
  };
  if (twitch) snapshot.twitch = { live: twitch.live === true, polledAt: twitch.polledAt };
  if (tiktok) snapshot.tiktok = { live: tiktok.live === true, polledAt: tiktok.polledAt };
  return snapshot;
}

async function twitchSnapshot(env) {
  const response = await env.SOCIAL_POLLER.fetch(new Request(PROFILE, { signal: AbortSignal.timeout(TIMEOUT_MS) }));
  if (!response.ok) throw Error(`live: social-poller ${response.status}`);
  return snapshotOf(await response.json());
}

export async function latestLive(env, now = Date.now()) {
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(CACHE_KEY);
  if (cached) return cached.json();
  let twitchError = null;
  const [twitch, tiktok] = await Promise.all([
    twitchSnapshot(env).catch((error) => { twitchError = error; return null; }),
    // TIKTOK_LIVE=false is the test seam; TIKTOK_FETCH lets a test answer without the network.
    env.TIKTOK_LIVE === false ? null : tiktokLive({ fetchImpl: env.TIKTOK_FETCH ?? fetch, now })
  ]);
  // Without a Twitch reading, only a live TikTok room is worth serving. TikTok offline on its own
  // would say "offline" with a fresh date while knowing nothing about Twitch, so in that case, and
  // when neither could be checked, the feed falls back to the packaged snapshot as it always did.
  if (!twitch && tiktok?.live !== true) throw twitchError ?? Error('live: no platform could be checked');
  const snapshot = combinedSnapshot(twitch, tiktok, now);
  await cache?.put(CACHE_KEY, Response.json(snapshot, { headers: { 'cache-control': `public, max-age=${CACHE_SECONDS}` } }));
  return snapshot;
}
