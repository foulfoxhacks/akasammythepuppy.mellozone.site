// Keeps the live snapshot current from the Worker's own cron trigger.
//
// GitHub runs the `*/10` schedule in update-live-status.yml every five to seven hours in practice,
// so a whole stream can start and end between two runs. A cron trigger runs on time, and what it
// writes reaches visitors through /api/feeds/live and the home page's rewriter.
//
// Until TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are on the Worker this does nothing, and the site
// keeps the snapshot packaged in the build. sync-worker-platform-secrets.yml copies them across.

import { seal, unseal } from './admin-connections.js';
import { FEEDS } from './feeds.js';
import { FEED_VALIDATORS } from '../../src/lib/feed-render.js';

const CHANNEL = 'akasammythepuppy';
const TOKEN_KEY = 'twitch-app-token';
// Offline polls change nothing, so one in this long is still written: polledAt proves the poller
// is running, and the free plan's KV write allowance is too small to record every poll.
const HEARTBEAT_MS = 60 * 60 * 1000;
// Twitch app tokens last about two months. Giving this one up an hour early avoids a failed poll.
const TOKEN_MARGIN_SECONDS = 3600;

async function appToken(env) {
  const stored = await unseal(env, await env.ADMIN_GRANTS.get(TOKEN_KEY));
  if (stored) return stored;
  const response = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: 'client_credentials'
    })
  });
  if (!response.ok) throw Error(`twitch token ${response.status}`);
  const { access_token: token, expires_in: lifetime } = await response.json();
  await env.ADMIN_GRANTS.put(TOKEN_KEY, await seal(env, token), {
    expirationTtl: Math.max(60, lifetime - TOKEN_MARGIN_SECONDS)
  });
  return token;
}

async function currentStream(env) {
  const token = await appToken(env);
  const response = await fetch(`https://api.twitch.tv/helix/streams?user_login=${CHANNEL}`, {
    headers: { 'Client-Id': env.TWITCH_CLIENT_ID, Authorization: `Bearer ${token}` }
  });
  if (response.status === 401) {
    // A revoked token would otherwise fail every poll until it expired.
    await env.ADMIN_GRANTS.delete(TOKEN_KEY);
    throw Error('twitch rejected the app token');
  }
  if (!response.ok) throw Error(`twitch streams ${response.status}`);
  return (await response.json()).data?.[0] ?? null;
}

// The same fields update-live-status.mjs writes, plus polledAt.
function snapshotOf(stream, polledAt) {
  const base = { live: Boolean(stream), platform: 'twitch', channel: CHANNEL };
  if (!stream) return { ...base, updatedAt: polledAt, polledAt };
  return {
    ...base,
    title: stream.title,
    gameName: stream.game_name,
    startedAt: stream.started_at,
    thumbnailUrl: stream.thumbnail_url.replace('{width}', '1280').replace('{height}', '720'),
    updatedAt: polledAt,
    polledAt
  };
}

const sameBroadcast = (a, b) => a?.live === b.live && a?.title === b.title && a?.gameName === b.gameName;

async function previousSnapshot(env) {
  const text = await env.FEEDS.get(FEEDS.live.key);
  if (!text) return null;
  try {
    return FEED_VALIDATORS.live(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Polls Twitch once and says what happened: unconfigured, unchanged or written. */
export async function pollLive(env, now = new Date()) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return 'unconfigured';
  const stream = await currentStream(env);
  const snapshot = FEED_VALIDATORS.live(snapshotOf(stream, now.toISOString()));
  const previous = await previousSnapshot(env);
  const unchanged = sameBroadcast(previous, snapshot);
  if (unchanged) snapshot.updatedAt = previous.updatedAt;
  // While live every poll is written, so that a poller that stops leaves a snapshot that goes stale
  // and the site stops saying Sammy is live. A missing polledAt compares as false: due.
  const heartbeatDue = !(now - Date.parse(previous?.polledAt) < HEARTBEAT_MS);
  if (unchanged && !snapshot.live && !heartbeatDue) return 'unchanged';
  await env.FEEDS.put(FEEDS.live.key, JSON.stringify(snapshot));
  return 'written';
}
