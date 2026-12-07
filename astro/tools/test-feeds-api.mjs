// /api/feeds/:name — the Worker's read path for feed snapshots.
//
// The pollers will write snapshots into the FEEDS KV namespace instead of committing them. A
// snapshot from KV is rendered into public pages, so the endpoint must only ever serve one that
// passes the build's own rules, and must fall back to the packaged snapshot whenever KV is empty,
// unreachable, unbound or holding something it should not serve.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import worker from '../worker/src/worker.js';
import { FEEDS } from '../worker/src/feeds.js';

const root = path.resolve(import.meta.dirname, '..');
const SITE = 'https://akasammythepuppy.me';
const packaged = Object.fromEntries(await Promise.all(Object.entries(FEEDS).map(async ([name, feed]) =>
  [name, JSON.parse(await fs.readFile(path.join(root, 'public', feed.packaged), 'utf8'))])));

function kv(entries = {}, { fail = false } = {}) {
  const calls = [];
  return {
    calls,
    async get(key, options) {
      calls.push({ key, options });
      if (fail) throw Error('KV unavailable');
      return entries[key] ?? null;
    }
  };
}

function env({ feeds = kv(), assets = true } = {}) {
  return {
    FEEDS: feeds,
    ASSETS: {
      fetch: async (request) => {
        const pathname = new URL(request.url).pathname;
        const match = Object.values(FEEDS).find((feed) => feed.packaged === pathname);
        if (!assets || !match) return new Response('not found', { status: 404 });
        return new Response(await fs.readFile(path.join(root, 'public', pathname)), { headers: { 'content-type': 'application/json' } });
      }
    }
  };
}

const get = (name, init, environment) => worker.fetch(new Request(`${SITE}/api/feeds/${name}`, init), environment);
const fresh = (name) => ({ ...structuredClone(packaged[name]), generatedAt: new Date(Date.now() - 1000).toISOString() });

test('a valid snapshot in KV is served as-is, cached briefly, and labelled as coming from KV', async () => {
  const snapshot = fresh('social');
  const feeds = kv({ 'feed:social': JSON.stringify(snapshot) });
  const response = await get('social', undefined, env({ feeds }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-feed-source'), 'kv');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=300');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  assert.match(response.headers.get('etag'), /^"[0-9a-f]{32}"$/);
  assert.deepEqual(await response.json(), snapshot);
  assert.deepEqual(feeds.calls, [{ key: 'feed:social', options: { cacheTtl: 60 } }]);
});

test('each feed has its own key and cache lifetime', async () => {
  for (const [name, maxAge] of [['community', 300], ['live', 30]]) {
    const snapshot = name === 'live' ? { ...packaged.live, updatedAt: new Date().toISOString() } : fresh(name);
    const feeds = kv({ [`feed:${name}`]: JSON.stringify(snapshot) });
    const response = await get(name, undefined, env({ feeds }));
    assert.equal(response.headers.get('x-feed-source'), 'kv', name);
    assert.equal(response.headers.get('cache-control'), `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 5}`, name);
    assert.deepEqual(await response.json(), snapshot, name);
  }
});

test('an empty, unreachable or unbound KV falls back to the packaged snapshot', async () => {
  for (const [label, environment] of [
    ['empty', env()],
    ['unreachable', env({ feeds: kv({}, { fail: true }) })],
    ['unbound', { ...env(), FEEDS: undefined }]
  ]) {
    const response = await get('social', undefined, environment);
    assert.equal(response.status, 200, label);
    assert.equal(response.headers.get('x-feed-source'), 'build', label);
    assert.deepEqual(await response.json(), packaged.social, label);
  }
});

test('a snapshot that breaks the build rules is never served', async () => {
  const bad = {
    'not JSON': '{"version":1,',
    'wrong version': JSON.stringify({ ...fresh('social'), version: 2 }),
    'no items': JSON.stringify({ ...fresh('social'), items: [] }),
    'plain-HTTP link': JSON.stringify({ ...fresh('social'), items: [{ ...packaged.social.items[0], url: 'http://example.com/' }] }),
    'hotlinked image': JSON.stringify({ ...fresh('social'), items: [{ ...packaged.social.items[0], image: 'https://evil.example/x.webp' }] }),
    'image without size': JSON.stringify({ ...fresh('social'), items: [{ ...packaged.social.items.find((item) => item.image), imageWidth: 0 }] }),
    'unknown platform': JSON.stringify({ ...fresh('social'), items: [{ ...packaged.social.items[0], platform: 'myspace' }] }),
    'dated in the future': JSON.stringify({ ...fresh('social'), generatedAt: new Date(Date.now() + 3600000).toISOString() })
  };
  for (const [label, text] of Object.entries(bad)) {
    const response = await get('social', undefined, env({ feeds: kv({ 'feed:social': text }) }));
    assert.equal(response.headers.get('x-feed-source'), 'build', label);
    assert.deepEqual(await response.json(), packaged.social, label);
  }

  const foreignArticle = { ...fresh('community'), items: [{ ...packaged.community.items[0], url: 'https://elsewhere.example/post' }] };
  const community = await get('community', undefined, env({ feeds: kv({ 'feed:community': JSON.stringify(foreignArticle) }) }));
  assert.equal(community.headers.get('x-feed-source'), 'build', 'community articles must come from Mello Zone');

  const liveWithoutBoolean = await get('live', undefined, env({ feeds: kv({ 'feed:live': JSON.stringify({ live: 'yes', updatedAt: new Date().toISOString() }) }) }));
  assert.equal(liveWithoutBoolean.headers.get('x-feed-source'), 'build', 'live status requires a boolean');
});

test('community images may be linked from Mello Zone directly', async () => {
  const linked = { ...fresh('community'), items: packaged.community.items.map((item) => ({ ...item, image: 'https://mellozone.site/images/post.webp' })) };
  const response = await get('community', undefined, env({ feeds: kv({ 'feed:community': JSON.stringify(linked) }) }));
  assert.equal(response.headers.get('x-feed-source'), 'kv');
});

test('a matching If-None-Match answers 304 with no body', async () => {
  const environment = env({ feeds: kv({ 'feed:social': JSON.stringify(fresh('social')) }) });
  const first = await get('social', undefined, environment);
  const etag = first.headers.get('etag');
  const revalidated = await get('social', { headers: { 'if-none-match': `W/${etag}` } }, environment);
  assert.equal(revalidated.status, 304);
  assert.equal(revalidated.headers.get('etag'), etag);
  assert.equal(await revalidated.text(), '');
  const changed = await get('social', { headers: { 'if-none-match': '"0000"' } }, environment);
  assert.equal(changed.status, 200);
});

test('HEAD has headers only; other methods, unknown feeds and total failure are refused', async () => {
  const head = await get('live', { method: 'HEAD' }, env());
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');

  const post = await get('social', { method: 'POST', body: '{}' }, env());
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');

  const unknown = await get('myspace', undefined, env());
  assert.equal(unknown.status, 404);

  const nothing = await get('social', undefined, env({ assets: false }));
  assert.equal(nothing.status, 503);
  assert.equal(nothing.headers.get('cache-control'), 'no-store');
});
