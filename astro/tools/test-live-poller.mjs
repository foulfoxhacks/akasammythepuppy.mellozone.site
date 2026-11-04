// The Worker's live poller, against a stand-in for Twitch and for KV.
//
// What matters here is what the site claims when something goes wrong: it must never keep saying
// Sammy is live on a poller that has stopped, and it must not spend the free plan's KV writes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { pollLive } from '../worker/src/live-poller.js';
import { isLiveOnTwitch, LIVE_FRESH_MS } from '../src/lib/feed-render.js';

const FEED_KEY = 'feed:live';
const STREAM = {
  title: 'Cozy VRChat night',
  game_name: 'VRChat',
  started_at: '2026-11-04T20:00:00Z',
  thumbnail_url: 'https://example.test/live-{width}x{height}.jpg'
};

function kv(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    writes: [],
    async get(key) { return values.get(key) ?? null; },
    async put(key, value, options) { this.writes.push({ key, value, options }); values.set(key, value); },
    async delete(key) { values.delete(key); }
  };
}

function setup({ feed = {}, grants = {} } = {}) {
  return {
    TWITCH_CLIENT_ID: 'client-id',
    TWITCH_CLIENT_SECRET: 'client-secret',
    ADMIN_GRANT_KEY: 'ab'.repeat(32),
    FEEDS: kv(feed),
    ADMIN_GRANTS: kv(grants)
  };
}

// Answers as Twitch would, and records what was asked.
function twitch({ stream = null, tokenStatus = 200, streamStatus = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('oauth2/token')) {
      return Response.json({ access_token: 'app-token', expires_in: 5000000 }, { status: tokenStatus });
    }
    return Response.json({ data: stream ? [stream] : [] }, { status: streamStatus });
  };
  return calls;
}

const stored = (env) => JSON.parse(env.FEEDS.values.get(FEED_KEY));
const at = (time) => new Date(time);

test('does nothing until the Twitch credentials are on the Worker', async () => {
  const calls = twitch();
  const env = setup();
  delete env.TWITCH_CLIENT_SECRET;
  assert.equal(await pollLive(env), 'unconfigured');
  assert.equal(calls.length, 0);
  assert.equal(env.FEEDS.writes.length, 0);
});

test('writes a live snapshot in the shape the site already reads', async () => {
  twitch({ stream: STREAM });
  const env = setup();
  assert.equal(await pollLive(env, at('2026-11-04T20:02:00Z')), 'written');
  assert.deepEqual(stored(env), {
    live: true,
    platform: 'twitch',
    channel: 'akasammythepuppy',
    title: 'Cozy VRChat night',
    gameName: 'VRChat',
    startedAt: '2026-11-04T20:00:00Z',
    thumbnailUrl: 'https://example.test/live-1280x720.jpg',
    updatedAt: '2026-11-04T20:02:00.000Z',
    polledAt: '2026-11-04T20:02:00.000Z'
  });
});

test('keeps the app token encrypted and reuses it', async () => {
  const calls = twitch();
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  await pollLive(env, at('2026-11-04T20:02:00Z'));
  assert.equal(calls.filter(({ url }) => url.includes('oauth2/token')).length, 1);
  const [write] = env.ADMIN_GRANTS.writes;
  assert.doesNotMatch(write.value, /app-token/);
  assert.equal(write.options.expirationTtl, 5000000 - 3600);
  assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer app-token');
});

test('offline polls write only once an hour', async () => {
  twitch();
  const env = setup();
  assert.equal(await pollLive(env, at('2026-11-04T20:00:00Z')), 'written');
  assert.equal(await pollLive(env, at('2026-11-04T20:02:00Z')), 'unchanged');
  assert.equal(await pollLive(env, at('2026-11-04T20:58:00Z')), 'unchanged');
  assert.equal(await pollLive(env, at('2026-11-04T21:00:00Z')), 'written');
  assert.equal(env.FEEDS.writes.length, 2);
  assert.equal(stored(env).polledAt, '2026-11-04T21:00:00.000Z');
  assert.equal(stored(env).updatedAt, '2026-11-04T20:00:00.000Z', 'updatedAt marks the last change');
});

test('every poll is written while live, so a stopped poller goes stale', async () => {
  twitch({ stream: STREAM });
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  await pollLive(env, at('2026-11-04T20:02:00Z'));
  assert.equal(env.FEEDS.writes.length, 2);
  assert.equal(stored(env).polledAt, '2026-11-04T20:02:00.000Z');
});

test('the end of a stream is written straight away', async () => {
  twitch({ stream: STREAM });
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  twitch();
  assert.equal(await pollLive(env, at('2026-11-04T20:02:00Z')), 'written');
  assert.equal(stored(env).live, false);
  assert.equal(stored(env).title, undefined);
});

test('a changed title counts as a change', async () => {
  twitch({ stream: STREAM });
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  twitch({ stream: { ...STREAM, title: 'Now in a new world' } });
  await pollLive(env, at('2026-11-04T20:02:00Z'));
  assert.equal(stored(env).title, 'Now in a new world');
  assert.equal(stored(env).updatedAt, '2026-11-04T20:02:00.000Z');
});

test('a Twitch failure leaves the last snapshot alone and throws, so Sentry hears about it', async () => {
  twitch({ stream: STREAM });
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  const before = env.FEEDS.values.get(FEED_KEY);
  twitch({ streamStatus: 503 });
  await assert.rejects(pollLive(env, at('2026-11-04T20:02:00Z')), /twitch streams 503/);
  assert.equal(env.FEEDS.values.get(FEED_KEY), before);
});

test('a rejected token is dropped, so the next poll gets a new one', async () => {
  twitch();
  const env = setup();
  await pollLive(env, at('2026-11-04T20:00:00Z'));
  twitch({ streamStatus: 401 });
  await assert.rejects(pollLive(env, at('2026-11-04T20:02:00Z')), /rejected the app token/);
  assert.equal(env.ADMIN_GRANTS.values.has('twitch-app-token'), false);
});

test('an unreadable previous snapshot does not stop the poller', async () => {
  twitch();
  const env = setup({ feed: { [FEED_KEY]: 'not json' } });
  assert.equal(await pollLive(env, at('2026-11-04T20:00:00Z')), 'written');
  assert.equal(stored(env).live, false);
});

test('a live snapshot stops counting once its poller goes quiet', () => {
  const polledAt = '2026-11-04T20:00:00.000Z';
  const snapshot = { live: true, platform: 'twitch', updatedAt: polledAt, polledAt };
  const polled = Date.parse(polledAt);
  assert.equal(isLiveOnTwitch(snapshot, polled + LIVE_FRESH_MS - 1), true);
  assert.equal(isLiveOnTwitch(snapshot, polled + LIVE_FRESH_MS), false);
});

test('the packaged snapshot has no polledAt and keeps working as it did', () => {
  assert.equal(isLiveOnTwitch({ live: true, platform: 'twitch', updatedAt: '2026-08-24T23:45:00Z' }), true);
  assert.equal(isLiveOnTwitch({ live: false, platform: 'twitch', updatedAt: '2026-08-24T23:45:00Z' }), false);
});
