// Live status from DecAPI's Twitch viewer count (public-counters.js) and TikTok's public room endpoint, through the
// Worker's real feed route.
//
// What matters here is what the site claims when something goes wrong. It must never keep saying
// Sammy is live on a count it cannot trust, a platform whose check failed must not turn into an
// offline claim about the other, and the feed must fall back to the packaged snapshot without the
// visitor noticing.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import worker from '../worker/src/worker.js';
import { FEEDS } from '../worker/src/feeds.js';
import { latestLive, snapshotOf } from '../worker/src/live-status.js';
import { tiktokLive } from '../worker/src/tiktok-live.js';
import { TWITCH_ID } from '../worker/src/public-counters.js';
import { isLiveOnTwitch, LIVE_FRESH_MS } from '../src/lib/feed-render.js';

const root = path.resolve(import.meta.dirname, '..');
const FEED_URL = 'https://akasammythepuppy.me/api/feeds/live';
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const profile = (value, { observedAt = minutesAgo(2), current = true } = {}) => ({
  checkedAt: observedAt,
  metrics: { viewers: { value, observedAt, current } }
});
const tiktokAnswer = (status) => async () => Response.json({ data: { liveRoom: { status } } });

// DecAPI answers in plain text: a number, or "<id> is offline".
const text = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const viewers = (count) => () => text(String(count));
const offline = () => text(`${TWITCH_ID} is offline`);

function env({ answer = offline, feeds = null, tiktok = null } = {}) {
  const calls = [];
  const bindings = {
    calls,
    FEEDS: { get: async (key) => feeds?.[key] ?? null },
    // Stands in for DecAPI (public-counters.js). Only the viewer count is recorded in `calls`.
    COUNTER_FETCH: async (url, init) => {
      if (String(url).includes('/followcount/')) return text('12');
      calls.push({ url: String(url), headers: new Headers(init?.headers) });
      return answer();
    },
    ASSETS: {
      fetch: async (request) => new Response(await fs.readFile(path.join(root, 'public', new URL(request.url).pathname)), {
        headers: { 'content-type': 'application/json' }
      })
    }
  };
  // A Twitch test must not reach tiktok.com. A TikTok test supplies its own answer instead.
  if (tiktok) bindings.TIKTOK_FETCH = tiktok;
  else bindings.TIKTOK_LIVE = false;
  return bindings;
}

const read = async (bindings) => {
  const response = await worker.fetch(new Request(FEED_URL), bindings, { waitUntil() {}, passThroughOnException() {} });
  return { source: response.headers.get('x-feed-source'), body: await response.json() };
};

test('someone watching means live', async () => {
  const { source, body } = await read(env({ answer: viewers(7) }));
  assert.equal(source, 'live-check');
  assert.equal(body.live, true);
  assert.equal(body.platform, 'twitch');
  assert.deepEqual(body.platforms, ['twitch']);
  assert.equal(body.twitch.live, true);
  assert.ok(Date.now() - Date.parse(body.twitch.polledAt) < 60000, 'the count is dated when it was read');
  assert.equal(body.tiktok, undefined);
  assert.equal(body.channel, 'akasammythepuppy');
  assert.ok(Number.isFinite(Date.parse(body.polledAt)));
});

test('no viewers means offline', async () => {
  const { source, body } = await read(env());
  assert.equal(source, 'live-check');
  assert.equal(body.live, false);
  assert.deepEqual(body.platforms, []);
});

test('a live TikTok room counts even with Twitch offline', async () => {
  const { body } = await read(env({ tiktok: tiktokAnswer(2) }));
  assert.equal(body.live, true);
  assert.equal(body.platform, 'tiktok');
  assert.deepEqual(body.platforms, ['tiktok']);
  assert.equal(body.twitch.live, false);
  assert.equal(body.tiktok.live, true);
  assert.ok(Number.isFinite(Date.parse(body.tiktok.polledAt)));
});

test('both platforms are named when both are live', async () => {
  const { body } = await read(env({ answer: viewers(7), tiktok: tiktokAnswer(2) }));
  assert.equal(body.live, true);
  assert.equal(body.platform, 'twitch');
  assert.deepEqual(body.platforms, ['twitch', 'tiktok']);
  assert.equal(body.updatedAt, body.twitch.polledAt);
});

test('a TikTok room that is not live still records the check', async () => {
  const { body } = await read(env({ tiktok: tiktokAnswer(4) }));
  assert.equal(body.live, false);
  assert.deepEqual(body.platforms, []);
  assert.equal(body.tiktok.live, false);
});

test('an unavailable TikTok leaves the Twitch answer standing', async () => {
  const { body } = await read(env({
    answer: viewers(7),
    tiktok: async () => new Response(null, { status: 403 })
  }));
  assert.deepEqual(body.platforms, ['twitch']);
  assert.equal(body.tiktok, undefined);
});

test('the TikTok room status is read as live or offline, and anything else is unknown', async () => {
  const answer = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
  assert.equal((await tiktokLive({ fetchImpl: answer({ data: { liveRoom: { status: 2 } } }) })).live, true);
  assert.equal((await tiktokLive({ fetchImpl: answer({ data: { liveRoom: { status: 4 } } }) })).live, false);
  assert.equal(await tiktokLive({ fetchImpl: answer({ data: { liveRoom: { status: 1 } } }) }), null);
  assert.equal(await tiktokLive({ fetchImpl: answer({}, 403) }), null);
  assert.equal(await tiktokLive({ fetchImpl: async () => { throw Error('blocked'); } }), null);
});

test('asks DecAPI for the fixed channel ID, and forwards nothing from the visitor', async () => {
  const bindings = env();
  await worker.fetch(new Request(FEED_URL, { headers: { cookie: 'a=1', authorization: 'Bearer visitor' } }), bindings, { waitUntil() {}, passThroughOnException() {} });
  const [request] = bindings.calls;
  assert.equal(request.url, `https://decapi.me/twitch/viewercount/${TWITCH_ID}?id=true`);
  assert.equal(request.headers.get('cookie'), null);
  assert.equal(request.headers.get('authorization'), null);
});

const untrusted = {
  'a count that is not a number': () => text('Channel not found'),
  'a negative or decimal count': () => text('-3.5'),
  'a count that is not plain text': () => Response.json(7),
  'a DecAPI error': () => text('', 503),
  'DecAPI rate limiting': () => text('', 429),
  'a DecAPI that cannot be reached': () => { throw Error('unreachable'); }
};
for (const [name, answer] of Object.entries(untrusted)) {
  test(`${name} falls back to the packaged snapshot`, async () => {
    const packaged = JSON.parse(await fs.readFile(path.join(root, 'public', FEEDS.live.packaged), 'utf8'));
    const { source, body } = await read(env({ answer }));
    assert.equal(source, 'build');
    assert.deepEqual(body, packaged);
  });
}

test('when neither platform can be checked the packaged snapshot still answers', async () => {
  const packaged = JSON.parse(await fs.readFile(path.join(root, 'public', FEEDS.live.packaged), 'utf8'));
  const { source, body } = await read(env({
    answer: () => new Response(null, { status: 503 }),
    tiktok: async () => new Response(null, { status: 403 })
  }));
  assert.equal(source, 'build');
  assert.deepEqual(body, packaged);
});

test('without a Twitch reading, a TikTok room that is offline does not stand in for one', async () => {
  const packaged = JSON.parse(await fs.readFile(path.join(root, 'public', FEEDS.live.packaged), 'utf8'));
  const { source, body } = await read(env({
    answer: () => new Response(null, { status: 503 }),
    tiktok: async () => Response.json({ data: { liveRoom: { status: 4 } } })
  }));
  assert.equal(source, 'build', 'the packaged snapshot answers');
  assert.deepEqual(body, packaged);
});

test('the TikTok request names the site instead of pretending to be a browser', async () => {
  const sent = [];
  await read(env({ tiktok: async (url, init) => { sent.push(new Headers(init.headers)); return Response.json({ data: { liveRoom: { status: 4 } } }); } }));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].get('user-agent'), 'akasammythepuppy-live-status (+https://akasammythepuppy.me/live/)');
});

test('with the public counters off the feed behaves as it did', async () => {
  const bindings = env();
  delete bindings.COUNTER_FETCH;
  assert.equal((await read(bindings)).source, 'build');
});

test('a snapshot in KV still works behind the live check', async () => {
  const snapshot = { live: true, platform: 'twitch', updatedAt: minutesAgo(1) };
  const bindings = env({ answer: () => new Response(null, { status: 503 }), feeds: { 'feed:live': JSON.stringify(snapshot) } });
  const { source, body } = await read(bindings);
  assert.equal(source, 'kv');
  assert.deepEqual(body, snapshot);
});

test('a minute of visitors costs DecAPI one read', async () => {
  const stored = new Map();
  const previous = globalThis.caches;
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { default: { match: async (key) => stored.get(key)?.clone(), put: async (key, response) => { stored.set(key, response); } } }
  });
  try {
    const bindings = env({ answer: viewers(3) });
    await latestLive(bindings);
    const second = await latestLive(bindings);
    assert.equal(bindings.calls.length, 1);
    assert.equal(second.live, true);
    assert.match(stored.values().next().value.headers.get('cache-control'), /max-age=60/);
  } finally {
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: previous });
  }
});

test('the freshness limit is exact', () => {
  const observedAt = '2026-11-04T20:00:00.000Z';
  const time = Date.parse(observedAt);
  assert.equal(snapshotOf(profile(1, { observedAt }), time + LIVE_FRESH_MS - 1).live, true);
  assert.throws(() => snapshotOf(profile(1, { observedAt }), time + LIVE_FRESH_MS), /stale/);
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

test('a combined snapshot keeps each platform apart', () => {
  const now = Date.parse('2026-11-04T20:00:00.000Z');
  const both = {
    live: true,
    platform: 'twitch',
    platforms: ['twitch', 'tiktok'],
    updatedAt: new Date(now).toISOString(),
    polledAt: new Date(now).toISOString(),
    twitch: { live: true, polledAt: new Date(now).toISOString() },
    tiktok: { live: true, polledAt: new Date(now).toISOString() }
  };
  assert.equal(isLiveOnTwitch(both, now + LIVE_FRESH_MS - 1), true);
  assert.equal(isLiveOnTwitch({ ...both, platform: 'tiktok', twitch: { live: false, polledAt: both.polledAt } }, now), false);
  assert.equal(isLiveOnTwitch({ ...both, twitch: { live: true, polledAt: new Date(now - LIVE_FRESH_MS).toISOString() } }, now), false);
});
