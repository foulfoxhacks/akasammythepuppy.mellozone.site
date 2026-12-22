import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/worker.js';
import { SECURITY_HEADERS, cacheControl } from '../worker/src/hosts.js';
import { SPOTIFY_CACHE_SECONDS, recentlyPlayed, resetSpotifyToken, shapeRecent, trackView } from '../worker/src/spotify.js';

const assets = { fetch: async () => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) };
const get = (url) => worker.fetch(new Request(url), { ASSETS: assets }, { waitUntil() {} });

test('the alternate hostname redirects permanently to the same path on the canonical origin', async () => {
  const response = await get('https://dev.akasammythepuppy.me/projects/?ref=a');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), 'https://foulfoxhacks.dev/projects/?ref=a');
});

test('www redirects to the bare canonical host', async () => {
  const response = await get('https://www.foulfoxhacks.dev/');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), 'https://foulfoxhacks.dev/');
});

test('the canonical host serves the build with security headers', async () => {
  const response = await get('https://foulfoxhacks.dev/');
  assert.equal(response.status, 200);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(response.headers.get(name), value);
});

test('a missing trailing slash is a permanent redirect, not the asset layer\'s temporary one', async () => {
  const slashing = { fetch: async () => new Response(null, { status: 307, headers: { Location: '/about/?a=1' } }) };
  const response = await worker.fetch(new Request('https://foulfoxhacks.dev/about?a=1'), { ASSETS: slashing }, { waitUntil() {} });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), '/about/?a=1');
  const elsewhere = { fetch: async () => new Response(null, { status: 307, headers: { Location: 'https://example.com/' } }) };
  assert.equal((await worker.fetch(new Request('https://foulfoxhacks.dev/x'), { ASSETS: elsewhere }, { waitUntil() {} })).status, 307);
});

test('a local preview is served, not redirected', async () => {
  const response = await get('http://127.0.0.1:8787/');
  assert.equal(response.status, 200);
});

test('the entry module exports only the handler, since the runtime treats every export as an entrypoint', async () => {
  const entry = await import('../worker/src/worker.js');
  assert.deepEqual(Object.keys(entry), ['default']);
});

test('fingerprinted assets are cached for a year, shared assets for a week, HTML not overridden', async () => {
  assert.equal(cacheControl('/_astro/client.C1Zroolg.js'), 'public, max-age=31536000, immutable');
  assert.match(cacheControl('/assets/images/projects/betteryts-20261221.webp'), /max-age=604800/);
  assert.match(cacheControl('/brand/logo-96.webp'), /max-age=86400/);
  assert.match(cacheControl('/og/home.jpg'), /max-age=86400/);
  assert.equal(cacheControl('/about/'), null);
  const response = await get('https://foulfoxhacks.dev/_astro/x.js');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
});

test('HTML is marked no-transform, keeping its revalidation, so the edge cannot inject scripts the CSP would block', async () => {
  const html = (status, cache) => ({ fetch: async () => new Response('<!doctype html>', { status, headers: { 'Content-Type': 'text/html; charset=utf-8', ...(cache ? { 'Cache-Control': cache } : {}) } }) });
  const page = await worker.fetch(new Request('https://foulfoxhacks.dev/about/'), { ASSETS: html(200, 'public, max-age=0, must-revalidate') }, { waitUntil() {} });
  assert.equal(page.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate, no-transform');
  const missing = await worker.fetch(new Request('https://foulfoxhacks.dev/nope/'), { ASSETS: html(404) }, { waitUntil() {} });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), 'no-transform');
  const data = await worker.fetch(new Request('https://foulfoxhacks.dev/rss.xml'), { ASSETS: { fetch: async () => new Response('<rss/>', { headers: { 'Content-Type': 'application/rss+xml' } }) } }, { waitUntil() {} });
  assert.equal(data.headers.get('Cache-Control'), null);
});

test('HTML is gzipped by the Worker, since no-transform stops the edge compressing it', async () => {
  const body = '<!doctype html><title>x</title>'.repeat(200);
  const asset = (status = 200) => ({ fetch: async () => new Response(status === 304 ? null : body, { status, headers: { 'Content-Type': 'text/html', 'Content-Length': String(body.length), ETag: '"abc"' } }) });
  const fetchPage = (headers, env, method = 'GET') => worker.fetch(new Request('https://foulfoxhacks.dev/', { headers, method }), { ASSETS: env }, { waitUntil() {} });

  const gzipped = await fetchPage({ 'Accept-Encoding': 'br, gzip' }, asset());
  assert.equal(gzipped.headers.get('Content-Encoding'), 'gzip');
  assert.equal(gzipped.headers.get('Content-Length'), null);
  assert.match(gzipped.headers.get('Vary'), /Accept-Encoding/);
  assert.equal(gzipped.headers.get('ETag'), 'W/"abc"');
  assert.match(gzipped.headers.get('Cache-Control'), /no-transform/);
  const bytes = new Uint8Array(await gzipped.clone().arrayBuffer());
  assert.ok(bytes.length < body.length / 4, `compressed to ${bytes.length} of ${body.length}`);
  assert.equal(await new Response(gzipped.body.pipeThrough(new DecompressionStream('gzip'))).text(), body);

  const plain = await fetchPage({}, asset());
  assert.equal(plain.headers.get('Content-Encoding'), null);
  assert.equal(await plain.text(), body);
  assert.equal((await fetchPage({ 'Accept-Encoding': 'gzip' }, asset(), 'HEAD')).headers.get('Content-Encoding'), null);
  assert.equal((await fetchPage({ 'Accept-Encoding': 'gzip' }, asset(304))).status, 304);
});

test('the old /projects/ addresses redirect permanently to /tools/', async () => {
  const hub = await get('https://foulfoxhacks.dev/projects/');
  assert.equal(hub.status, 301);
  assert.equal(hub.headers.get('Location'), 'https://foulfoxhacks.dev/tools/');
  const tool = await get('https://foulfoxhacks.dev/projects/tikcord/');
  assert.equal(tool.status, 301);
  assert.equal(tool.headers.get('Location'), 'https://foulfoxhacks.dev/tools/tikcord/');
  assert.equal((await get('https://foulfoxhacks.dev/tools/')).status, 200);
});

test("the blog's first page answers at /blog/, and /blog/1/ redirects there", async () => {
  for (const path of ['/blog/1/', '/blog/1']) {
    const response = await get(`https://foulfoxhacks.dev${path}?ref=a`);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), 'https://foulfoxhacks.dev/blog/?ref=a');
  }
  assert.notEqual((await get('https://foulfoxhacks.dev/blog/12/')).status, 301);
});

test('Markdown versions are noindex, so the HTML stays the search landing page', async () => {
  const markdown = await get('https://foulfoxhacks.dev/tools/tikcord.md');
  assert.equal(markdown.headers.get('X-Robots-Tag'), 'noindex, follow');
  assert.equal((await get('https://foulfoxhacks.dev/tools/tikcord/')).headers.get('X-Robots-Tag'), null);
});

// Spotify ---------------------------------------------------------------------------------------

const track = (name, id = name) => ({
  type: 'track',
  name,
  artists: [{ name: 'Artist A' }, { name: 'Artist B' }],
  album: { name: 'Album', images: [{ url: 'https://i.scdn.co/640', width: 640 }, { url: 'https://i.scdn.co/64', width: 64 }, { url: 'https://i.scdn.co/300', width: 300 }] },
  external_urls: { spotify: `https://open.spotify.com/track/${id}` }
});

test('a track keeps only what the ticker shows, with the smallest image of at least 64 px', () => {
  assert.deepEqual(trackView(track('Song')), {
    title: 'Song',
    artists: 'Artist A, Artist B',
    album: 'Album',
    image: 'https://i.scdn.co/64',
    url: 'https://open.spotify.com/track/Song'
  });
  assert.equal(trackView({ type: 'episode', name: 'A podcast' }), null);
});

test('repeated plays in a row show once, and now playing is set only while playing', () => {
  const recent = { items: [{ track: track('One'), played_at: '2026-10-29T03:00:00Z' }, { track: track('One'), played_at: '2026-10-29T02:56:00Z' }, { track: track('Two'), played_at: '2026-10-29T02:50:00Z' }] };
  const shaped = shapeRecent(recent, { is_playing: true, item: track('Live') }, new Date('2026-10-29T03:05:00Z'));
  assert.deepEqual(shaped.tracks.map((t) => t.title), ['One', 'Two']);
  assert.equal(shaped.nowPlaying.title, 'Live');
  assert.equal(shaped.polledAt, '2026-10-29T03:05:00.000Z');
  assert.equal(shapeRecent(recent, { is_playing: false, item: track('Paused') }).nowPlaying, null);
});

test('without credentials the endpoint says it is not configured', async () => {
  const response = await worker.fetch(new Request('https://foulfoxhacks.dev/api/spotify/recent'), { ASSETS: assets }, { waitUntil() {} });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { configured: false, nowPlaying: null, tracks: [] });
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
});

test('only the Spotify endpoint is readable cross-origin, and only by the retro site', async () => {
  const context = { waitUntil() {} };
  const api = await worker.fetch(new Request('https://foulfoxhacks.dev/api/spotify/recent'), { ASSETS: assets }, context);
  assert.equal(api.headers.get('Access-Control-Allow-Origin'), 'https://retro.akasammythepuppy.me');
  const page = await worker.fetch(new Request('https://foulfoxhacks.dev/'), { ASSETS: assets }, context);
  assert.equal(page.headers.get('Access-Control-Allow-Origin'), null);
});

const env = { SPOTIFY_CLIENT_ID: 'id', SPOTIFY_CLIENT_SECRET: 'secret', SPOTIFY_REFRESH_TOKEN: 'refresh' };

test('with credentials it refreshes the token once and serves a cacheable answer', async () => {
  resetSpotifyToken();
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push(String(url));
    if (String(url).includes('/api/token')) {
      assert.equal(init.headers.Authorization, `Basic ${btoa('id:secret')}`);
      assert.equal(new URLSearchParams(init.body).get('refresh_token'), 'refresh');
      return Response.json({ access_token: 'access', expires_in: 3600 });
    }
    assert.equal(init.headers.Authorization, 'Bearer access');
    if (String(url).includes('recently-played')) return Response.json({ items: [{ track: track('One'), played_at: '2026-10-29T03:00:00Z' }] });
    return new Response(null, { status: 204 });
  };
  const request = new Request('https://foulfoxhacks.dev/api/spotify/recent');
  const first = await recentlyPlayed(request, env, { waitUntil() {} }, fetcher);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('Cache-Control'), 'public, max-age=120');
  const body = await first.json();
  assert.equal(body.tracks[0].title, 'One');
  assert.equal(body.nowPlaying, null);
  await recentlyPlayed(request, env, { waitUntil() {} }, fetcher);
  assert.equal(calls.filter((url) => url.includes('/api/token')).length, 1, 'the access token is reused');
});

test('a cached answer keeps the two-minute lifetime, not the Browser Cache TTL a cache hit comes back with', async () => {
  const body = JSON.stringify({ configured: true, nowPlaying: null, tracks: [] });
  // What caches.default.match() hands back on production: the stored answer with its header replaced.
  const hit = () => new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=14400', 'CF-Cache-Status': 'HIT', Age: '45' } });
  globalThis.caches = { default: { match: async () => hit(), put: async () => assert.fail('a hit is not stored again') } };
  try {
    const response = await worker.fetch(new Request('https://foulfoxhacks.dev/api/spotify/recent'), { ASSETS: assets, ...env }, { waitUntil() {} });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), `public, max-age=${SPOTIFY_CACHE_SECONDS}`);
    assert.equal(response.headers.get('Age'), '45', 'browsers subtract the time already spent at the edge');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://retro.akasammythepuppy.me');
    assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(await response.text(), body);
    const unreachable = async () => assert.fail('a hit does not reach Spotify');
    const direct = await recentlyPlayed(new Request('https://foulfoxhacks.dev/api/spotify/recent'), env, { waitUntil() {} }, unreachable);
    assert.equal(direct.headers.get('Cache-Control'), `public, max-age=${SPOTIFY_CACHE_SECONDS}`);
  } finally {
    delete globalThis.caches;
  }
});

test('a refused token or a Spotify error answers 502 without leaking details', async () => {
  resetSpotifyToken();
  const refused = await recentlyPlayed(new Request('https://foulfoxhacks.dev/api/spotify/recent'), env, {}, async () => new Response('{}', { status: 400 }));
  assert.equal(refused.status, 502);
  assert.deepEqual(await refused.json(), { configured: true, error: 'token', nowPlaying: null, tracks: [] });

  resetSpotifyToken();
  const failing = async (url) => (String(url).includes('/api/token') ? Response.json({ access_token: 'a', expires_in: 3600 }) : new Response('', { status: 401 }));
  const failed = await recentlyPlayed(new Request('https://foulfoxhacks.dev/api/spotify/recent'), env, {}, failing);
  assert.equal(failed.status, 502);
  assert.equal(failed.headers.get('Cache-Control'), 'no-store');
});
