// Live status from the social-poller Worker, through the Worker's real feed route.
//
// What matters here is what the site claims when something goes wrong. It must never keep saying
// Sammy is live on a count it cannot trust, and it must fall back to the packaged snapshot without
// the visitor noticing.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import worker from '../worker/src/worker.js';
import { FEEDS } from '../worker/src/feeds.js';
import { latestLive, snapshotOf } from '../worker/src/live-status.js';
import { isLiveOnTwitch, LIVE_FRESH_MS } from '../src/lib/feed-render.js';

const root = path.resolve(import.meta.dirname, '..');
const FEED_URL = 'https://akasammythepuppy.me/api/feeds/live';
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const profile = (value, { observedAt = minutesAgo(2), current = true } = {}) => ({
  checkedAt: observedAt,
  metrics: { viewers: { value, observedAt, current } }
});

function env({ answer = () => Response.json(profile(0)), feeds = null } = {}) {
  const calls = [];
  return {
    calls,
    FEEDS: { get: async (key) => feeds?.[key] ?? null },
    SOCIAL_POLLER: {
      fetch: async (request) => {
        calls.push(request);
        return answer();
      }
    },
    ASSETS: {
      fetch: async (request) => new Response(await fs.readFile(path.join(root, 'public', new URL(request.url).pathname)), {
        headers: { 'content-type': 'application/json' }
      })
    }
  };
}

const read = async (bindings) => {
  const response = await worker.fetch(new Request(FEED_URL), bindings, { waitUntil() {}, passThroughOnException() {} });
  return { source: response.headers.get('x-feed-source'), body: await response.json() };
};

test('someone watching means live', async () => {
  const observedAt = minutesAgo(2);
  const { source, body } = await read(env({ answer: () => Response.json(profile(7, { observedAt })) }));
  assert.equal(source, 'social-poller');
  assert.deepEqual(body, { live: true, platform: 'twitch', channel: 'akasammythepuppy', updatedAt: observedAt, polledAt: observedAt });
});

test('no viewers means offline', async () => {
  const { source, body } = await read(env());
  assert.equal(source, 'social-poller');
  assert.equal(body.live, false);
});

test('asks for the fixed profile, and forwards nothing from the visitor', async () => {
  const bindings = env();
  await worker.fetch(new Request(FEED_URL, { headers: { cookie: 'a=1', authorization: 'Bearer visitor' } }), bindings, { waitUntil() {}, passThroughOnException() {} });
  const [request] = bindings.calls;
  assert.equal(request.url, 'https://social-poller.internal/v1/profiles/twitch/akasammythepuppy');
  assert.equal(request.headers.get('cookie'), null);
  assert.equal(request.headers.get('authorization'), null);
});

const untrusted = {
  'a count older than the limit': () => Response.json(profile(7, { observedAt: minutesAgo(11) })),
  'a count marked not current after a failed poll': () => Response.json(profile(7, { current: false })),
  'a profile with no viewer count': () => Response.json({ metrics: {} }),
  'a count with no date': () => Response.json({ metrics: { viewers: { value: 7, current: true } } }),
  'a poller error': () => new Response(null, { status: 503 }),
  'a poller that answers something else': () => new Response('not json'),
  'a poller that cannot be reached': () => { throw Error('unreachable'); }
};
for (const [name, answer] of Object.entries(untrusted)) {
  test(`${name} falls back to the packaged snapshot`, async () => {
    const packaged = JSON.parse(await fs.readFile(path.join(root, 'public', FEEDS.live.packaged), 'utf8'));
    const { source, body } = await read(env({ answer }));
    assert.equal(source, 'build');
    assert.deepEqual(body, packaged);
  });
}

test('without the binding the feed behaves as it did', async () => {
  const bindings = env();
  delete bindings.SOCIAL_POLLER;
  assert.equal((await read(bindings)).source, 'build');
});

test('a snapshot in KV still works behind the poller', async () => {
  const snapshot = { live: true, platform: 'twitch', updatedAt: minutesAgo(1) };
  const bindings = env({ answer: () => new Response(null, { status: 503 }), feeds: { 'feed:live': JSON.stringify(snapshot) } });
  const { source, body } = await read(bindings);
  assert.equal(source, 'kv');
  assert.deepEqual(body, snapshot);
});

test('a minute of visitors costs the poller one read', async () => {
  const stored = new Map();
  const previous = globalThis.caches;
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { default: { match: async (key) => stored.get(key)?.clone(), put: async (key, response) => { stored.set(key, response); } } }
  });
  try {
    const bindings = env({ answer: () => Response.json(profile(3)) });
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
