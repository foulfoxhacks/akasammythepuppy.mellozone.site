// The social feed on the site's own clock (worker/src/social-feed.js) and the build step that turns
// its committed preview images into WebP (tools/convert-feed-images.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { forgetTokenForTests } from '../worker/src/github-app.js';
import { REPOSITORY_ID } from '../worker/src/github-content.js';
import { SITE_JOBS } from '../worker/src/site-jobs.js';
import {
  CACHE_DIR, FEED_PATH, FETCHERS, HIDDEN_KEY, PLATFORMS_HIDDEN_KEY, MAX_DOWNLOADS, MAX_IMAGE_BYTES, blueskyItems, imageSize, imageType, instagramItems,
  refreshNow, refreshSocialFeed, resolveSource, selectFeedItems, setHidden, setPlatformShown, socialStatus, tiktokItems, youtubeItems
} from '../worker/src/social-feed.js';
import { convertFeedImages, needsConversion, MAX_PREVIEW_BYTES } from './convert-feed-images.mjs';
import { MAX_PREVIEW_BYTES as ENCODER_BUDGET, optimizeImageBuffer } from './image-cache.mjs';
import sharp from 'sharp';

const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const PEM = privateKey.export({type: 'pkcs1', format: 'pem'});
const NOW = Date.parse('2026-11-26T12:00:00Z');
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(7)]);
// A JPEG header with an APP0 segment, then SOF0 for 400 high by 300 wide.
const SIZED_JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0), 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x90, 0x01, 0x2c, 0x03, ...new Array(20).fill(1)]);
const kv = (entries = {}) => {
  const store = new Map(Object.entries(entries));
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
};
const env = (extra = {}) => ({GITHUB_APP_ID: '4540226', GITHUB_APP_PRIVATE_KEY: PEM, ADMIN_GRANTS: kv(), FEEDS: kv(), ...extra});

const item = (platform, id, published, extra = {}) => ({id, platform, kind: 'post', title: id, text: id, url: `https://example.com/${platform}/${id}`, published, ...extra});

/** GitHub (App token, repository, GraphQL read and commit) plus whatever else the test serves. */
function fakeWorld({feed, cache = ['.gitkeep'], other = () => null}) {
  const commits = [];
  const requests = [];
  const handler = async (url, init = {}) => {
    const href = String(url);
    requests.push(href);
    if (href === `https://api.github.com/repositories/${REPOSITORY_ID}/installation`) return Response.json({id: 77});
    if (href === 'https://api.github.com/app/installations/77/access_tokens') return Response.json({token: 'ghs_x', expires_at: new Date(Date.now() + 3600000).toISOString()}, {status: 201});
    if (href === `https://api.github.com/repositories/${REPOSITORY_ID}`) return Response.json({full_name: 'owner/repo'});
    if (href === 'https://api.github.com/graphql') {
      const {query, variables} = JSON.parse(init.body);
      if (query.startsWith('mutation')) {
        commits.push(variables.input);
        return Response.json({data: {createCommitOnBranch: {commit: {oid: 'c0ffee', url: 'https://github.com/c'}}}});
      }
      return Response.json({data: {repository: {
        ref: {target: {oid: 'head-1'}},
        feed: feed === undefined ? null : {text: JSON.stringify(feed)},
        cache: {entries: cache.map((name) => ({name}))}
      }}});
    }
    const answer = await other(href, init);
    if (answer) return answer;
    throw new Error(`unexpected fetch ${href}`);
  };
  return {commits, requests, handler};
}

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  forgetTokenForTests();
  try { return await run(); } finally { globalThis.fetch = original; forgetTokenForTests(); }
}

const decode = (change) => JSON.parse(Buffer.from(change.contents, 'base64').toString('utf8'));
const fixed = (items) => async () => ({configured: true, items});

test('the job is on the site clock, hourly', () => {
  const job = SITE_JOBS.find((entry) => entry.name === 'social-feed');
  assert.ok(job, 'registered');
  assert.equal(job.everyMinutes, 60);
});

test('each platform reply becomes feed items, and only https links and images are kept', () => {
  const [tiktok] = tiktokItems({data: {videos: [{id: '71', title: 'Hi there. More', create_time: 1764158400, cover_image_url: 'http://insecure/x.jpg', share_url: 'https://www.tiktok.com/@a/video/71', duration: 9}]}});
  assert.equal(tiktok.published, '2025-11-26T12:00:00.000Z');
  assert.equal(tiktok.imageRemote, null, 'an http image is dropped');
  assert.equal(tiktok.title, 'Hi there.');
  const [reel, photo] = instagramItems({data: [
    {id: '1', caption: 'Reel', media_type: 'VIDEO', thumbnail_url: 'https://cdn/t.jpg', media_url: 'https://cdn/v.mp4', permalink: 'https://instagram.com/p/1', timestamp: '2026-11-20T00:00:00Z'},
    {id: '2', caption: '', media_type: 'IMAGE', media_url: 'https://cdn/p.jpg', permalink: 'javascript:alert(1)', timestamp: '2026-11-21T00:00:00Z'},
    {id: '3', caption: 'ok', media_type: 'IMAGE', media_url: 'https://cdn/q.jpg', permalink: 'https://instagram.com/p/3', timestamp: '2026-11-22T00:00:00Z'}
  ]});
  assert.equal(reel.imageRemote, 'https://cdn/t.jpg', 'a reel shows its thumbnail');
  assert.equal(photo.id, '3', 'a post without an https permalink is dropped');
  const bluesky = blueskyItems({feed: [
    {post: {uri: 'at://did/app.bsky.feed.post/abc', author: {handle: 'akasammythepuppy.me'}, record: {text: 'Hello', createdAt: '2026-11-25T00:00:00Z'}, embed: {images: [{thumb: 'https://cdn.bsky/x'}]}}},
    {reason: {$type: 'repost'}, post: {uri: 'at://x/y/z', record: {text: 'repost', createdAt: '2026-11-25T00:00:00Z'}}},
    {post: {uri: 'at://x/y/r', record: {text: 'reply', reply: {}, createdAt: '2026-11-25T00:00:00Z'}}}
  ]});
  assert.equal(bluesky.length, 1, 'reposts and replies are left out');
  assert.equal(bluesky[0].url, 'https://bsky.app/profile/akasammythepuppy.me/post/abc');
  const youtube = youtubeItems(`<feed><entry><yt:videoId>abcdefghijk</yt:videoId><link rel="alternate" href="https://www.youtube.com/shorts/abcdefghijk"/><title>Short &amp; sweet</title><published>2026-11-24T00:00:00Z</published><media:thumbnail url="https://i.ytimg.com/vi/abcdefghijk/hq.jpg"/></entry>
    <entry><yt:videoId>bad</yt:videoId><link rel="alternate" href="https://evil.example/watch"/><title>x</title><published>2026-11-24T00:00:00Z</published></entry></feed>`);
  assert.equal(youtube.length, 1);
  assert.equal(youtube[0].format, 'short');
  assert.equal(youtube[0].title, 'Short & sweet');
});

test('a failing or empty platform keeps its cached posts, and hidden posts never reach the feed', () => {
  const cached = [item('tiktok', 'old', '2026-11-01T00:00:00Z')];
  assert.equal(resolveSource({failure: 'HTTP 500'}, cached).items, cached);
  assert.equal(resolveSource({configured: true, items: []}, cached).ok, false);
  assert.equal(resolveSource({configured: false, items: []}, cached).configured, false);
  const sources = {
    tiktok: {items: Array.from({length: 10}, (_, index) => item('tiktok', `t${index}`, `2026-11-2${index % 10}T00:00:00Z`))},
    bluesky: {items: [item('bluesky', 'b1', '2026-10-01T00:00:00Z'), item('bluesky', 'b2', '2026-10-02T00:00:00Z')]}
  };
  const chosen = selectFeedItems(sources, new Set(['tiktok:t9']));
  assert.ok(chosen.some((entry) => entry.platform === 'bluesky'), 'an older platform still gets its share');
  assert.ok(!chosen.some((entry) => entry.id === 't9'), 'the hidden post is gone');
  assert.ok(chosen.every((entry, index) => index === 0 || Date.parse(chosen[index - 1].published) >= Date.parse(entry.published)), 'newest first');
});

test('only JPEG, PNG and WebP bytes are accepted as images', () => {
  assert.equal(imageType(JPEG), 'jpg');
  assert.equal(imageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0])), 'png');
  assert.equal(imageType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(imageType(new TextEncoder().encode('<svg onload=alert(1)>')), null);
});

test('without the GitHub App the job waits and touches nothing', async () => {
  const world = fakeWorld({feed: {items: []}});
  const result = await withFetch(world.handler, () => refreshSocialFeed({ADMIN_GRANTS: kv(), FEEDS: kv()}, NOW));
  assert.match(result, /Waiting for the GitHub App/);
  assert.equal(world.requests.length, 0);
});

test('new posts are committed with their images, old cache files removed, and the poll dated', async () => {
  const previous = {version: 1, generatedAt: '2026-11-17T03:00:00Z', polledAt: '2026-11-17', itemCount: 1, sources: {}, items: [
    {...item('bluesky', 'kept', '2026-11-10T00:00:00Z'), image: '/assets/social-cache/bluesky-aaa.webp', imageWidth: 300, imageHeight: 200, imageAlt: 'x'}
  ]};
  const world = fakeWorld({feed: previous, cache: ['.gitkeep', 'bluesky-aaa.webp', 'tiktok-stale.webp'], other: (href) => (href.startsWith('https://img/') ? new Response(JPEG) : null)});
  const fetchers = {
    tiktok: fixed([item('tiktok', 'new', '2026-11-25T00:00:00Z', {imageRemote: 'https://img/1'})]),
    instagram: async () => { throw new Error('HTTP 400 access_token=SECRET'); },
    bluesky: fixed([{...previous.items[0], image: undefined, imageWidth: undefined, imageHeight: undefined, imageAlt: undefined}]),
    youtube: async () => ({configured: false, items: []})
  };
  const result = await withFetch(world.handler, () => refreshSocialFeed(env(), NOW, {fetchers}));
  assert.equal(world.commits.length, 1, result);
  const [commit] = world.commits;
  assert.equal(commit.branch.branchName, 'main');
  assert.equal(commit.expectedHeadOid, 'head-1', 'a commit only on top of what was read');
  const feed = decode(commit.fileChanges.additions.find((change) => change.path === FEED_PATH));
  assert.equal(feed.polledAt, '2026-11-26');
  const tiktok = feed.items.find((entry) => entry.platform === 'tiktok');
  assert.match(tiktok.image, /^\/assets\/social-cache\/tiktok-[0-9a-f]{18}\.jpg$/);
  assert.equal(tiktok.imageRemote, undefined, 'the platform URL is not published');
  assert.ok(commit.fileChanges.additions.some((change) => change.path === `${CACHE_DIR}/${tiktok.image.split('/').pop()}`));
  const bluesky = feed.items.find((entry) => entry.platform === 'bluesky');
  assert.equal(bluesky.image, '/assets/social-cache/bluesky-aaa.webp', 'an image already in the cache is reused');
  assert.equal(bluesky.imageWidth, 300);
  assert.deepEqual(commit.fileChanges.deletions, [{path: `${CACHE_DIR}/tiktok-stale.webp`}]);
  assert.equal(feed.sources.instagram.ok, false);
  assert.ok(!JSON.stringify(feed).includes('SECRET'), 'a token in an error message is never published');
  assert.match(feed.sources.instagram.error, /access_token=\[hidden\]/);
  assert.equal(feed.sources.youtube.configured, false);
});

test('no commit when nothing changed and today is already recorded', async () => {
  const posts = [item('bluesky', 'b', '2026-11-20T00:00:00Z')];
  const fetchers = {tiktok: fixed([]), instagram: fixed([]), bluesky: fixed(posts), youtube: fixed([])};
  const first = fakeWorld({feed: {items: []}});
  await withFetch(first.handler, () => refreshSocialFeed(env(), NOW, {fetchers}));
  const published = decode(first.commits[0].fileChanges.additions.find((change) => change.path === FEED_PATH));
  const second = fakeWorld({feed: published});
  const result = await withFetch(second.handler, () => refreshSocialFeed(env(), NOW + 3600000, {fetchers}));
  assert.equal(second.commits.length, 0, result);
  assert.match(result, /^No change/);
  const nextDay = fakeWorld({feed: published});
  await withFetch(nextDay.handler, () => refreshSocialFeed(env(), NOW + 86400000, {fetchers}));
  assert.equal(nextDay.commits.length, 1, 'a new day is recorded even without new posts');
  assert.equal(nextDay.commits[0].message.headline, 'Record the social feed poll');
  assert.equal(decode(nextDay.commits[0].fileChanges.additions[0]).generatedAt, published.generatedAt, 'generatedAt stays the last change');
});

test('a run downloads at most a few images, refuses large or non-image ones, and hides posts from the console', async () => {
  const posts = Array.from({length: 6}, (_, index) => item('tiktok', `p${index}`, `2026-11-2${index}T00:00:00Z`, {imageRemote: `https://img/${index}`}));
  posts.push(item('tiktok', 'big', '2026-11-19T00:00:00Z', {imageRemote: 'https://img/big'}));
  const world = fakeWorld({feed: {items: []}, other: (href) => {
    if (href === 'https://img/5') return new Response('<html>not an image</html>');
    if (href === 'https://img/4') return new Response(new Uint8Array(MAX_IMAGE_BYTES + 1));
    if (href.startsWith('https://img/')) return new Response(JPEG);
    return null;
  }});
  const fetchers = {tiktok: fixed(posts), instagram: fixed([]), bluesky: fixed([]), youtube: fixed([])};
  const hidden = env({FEEDS: kv({[HIDDEN_KEY]: JSON.stringify(['tiktok:p0'])})});
  const result = await withFetch(world.handler, () => refreshSocialFeed(hidden, NOW, {fetchers}));
  const downloads = world.requests.filter((href) => href.startsWith('https://img/'));
  assert.equal(downloads.length, MAX_DOWNLOADS);
  assert.match(result, /not a JPEG, PNG or WebP image/);
  assert.match(result, /too large/);
  const feed = decode(world.commits[0].fileChanges.additions.find((change) => change.path === FEED_PATH));
  assert.ok(!feed.items.some((entry) => entry.id === 'p0'), 'hidden');
  assert.equal(feed.items.filter((entry) => entry.image).length, 1, 'only the one valid download has an image');
  assert.ok(feed.items.every((entry) => entry.image ? entry.imageAlt.startsWith('TikTok preview: ') : entry.imageAlt === ''));
});

test('the built-in fetchers report unconnected TikTok and Instagram as not configured, and read Bluesky and YouTube', async () => {
  const requests = [];
  const handler = async (url) => {
    requests.push(String(url));
    if (String(url).startsWith('https://public.api.bsky.app/')) return Response.json({feed: []});
    if (String(url).startsWith('https://www.youtube.com/feeds/')) return new Response('<feed></feed>');
    throw new Error(`unexpected ${url}`);
  };
  await withFetch(handler, async () => {
    assert.deepEqual(await FETCHERS.tiktok(env()), {configured: false, items: []});
    assert.deepEqual(await FETCHERS.instagram(env()), {configured: false, items: []});
    assert.deepEqual(await FETCHERS.bluesky(env()), {configured: true, items: []});
    assert.deepEqual(await FETCHERS.youtube(env()), {configured: true, items: []});
  });
  assert.equal(requests.length, 2);
});

test('the build converts committed images to WebP, and writes nothing when there is nothing to convert', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'feed-images-'));
  const feed = path.join(directory, 'social-feed.json');
  const items = [
    {platform: 'tiktok', image: '/assets/social-cache/tiktok-a.jpg', imageWidth: null, imageHeight: null},
    {platform: 'bluesky', image: '/assets/social-cache/bluesky-b.webp', imageWidth: 10, imageHeight: 10},
    {platform: 'bluesky', image: '/assets/social-cache/bluesky-oversize.webp', imageWidth: 980, imageHeight: 1000},
    {platform: 'youtube', image: null}
  ];
  assert.deepEqual(items.map(needsConversion), [true, false, true, false]);
  await fs.writeFile(feed, JSON.stringify({items}));
  await fs.writeFile(path.join(directory, 'tiktok-a.jpg'), JPEG);
  await fs.writeFile(path.join(directory, 'bluesky-oversize.webp'), 'oversized webp');
  const load = async () => ({writeOptimizedCacheImage: async (_buffer, options) => {
    await fs.writeFile(path.join(options.directory, `${options.filenamePrefix}-c.webp`), 'webp');
    return {image: `${options.publicPrefix}${options.filenamePrefix}-c.webp`, imageWidth: 960, imageHeight: 540};
  }});
  assert.deepEqual(await convertFeedImages({feed, directory, load}), {converted: 2, kept: 0, dropped: 0});
  const written = JSON.parse(await fs.readFile(feed, 'utf8'));
  assert.deepEqual(written.items[0], {platform: 'tiktok', image: '/assets/social-cache/tiktok-c.webp', imageWidth: 960, imageHeight: 540});
  assert.deepEqual(written.items[2], {platform: 'bluesky', image: '/assets/social-cache/bluesky-c.webp', imageWidth: 960, imageHeight: 540}, 'an oversized WebP is resized too');
  await assert.rejects(fs.access(path.join(directory, 'tiktok-a.jpg')), 'the original is removed');
  await assert.rejects(fs.access(path.join(directory, 'bluesky-oversize.webp')), 'and so is the oversized one');
  const stat = await fs.stat(feed);
  assert.deepEqual(await convertFeedImages({feed, directory, load}), {converted: 0, kept: 0, dropped: 0});
  assert.equal((await fs.stat(feed)).mtimeMs, stat.mtimeMs, 'untouched the second time');
  written.items[0].image = '/assets/social-cache/tiktok-d.png';
  await fs.writeFile(feed, JSON.stringify(written));
  assert.deepEqual(await convertFeedImages({feed, directory, load: async () => { throw new Error('no sharp'); }}), {converted: 0, kept: 1, dropped: 0}, 'without sharp the original stays');
});

test('a cached preview over 300 KB is encoded again even as a sized WebP, and dropped if it cannot fit', async () => {
  assert.equal(MAX_PREVIEW_BYTES, 300_000, 'the release audit refuses previews over 300 KB');
  assert.equal(ENCODER_BUDGET, MAX_PREVIEW_BYTES);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'feed-images-cap-'));
  const feed = path.join(directory, 'social-feed.json');
  const items = [
    {platform: 'bluesky', image: '/assets/social-cache/bluesky-big.webp', imageWidth: 900, imageHeight: 900},
    {platform: 'bluesky', image: '/assets/social-cache/bluesky-huge.webp', imageWidth: 900, imageHeight: 900},
    {platform: 'bluesky', image: '/assets/social-cache/bluesky-small.webp', imageWidth: 900, imageHeight: 900}
  ];
  assert.deepEqual(items.map(needsConversion), [false, false, false], 'sized WebPs pass on their dimensions alone');
  await fs.writeFile(feed, JSON.stringify({items}));
  await fs.writeFile(path.join(directory, 'bluesky-big.webp'), Buffer.alloc(MAX_PREVIEW_BYTES + 1));
  await fs.writeFile(path.join(directory, 'bluesky-huge.webp'), Buffer.alloc(MAX_PREVIEW_BYTES + 2));
  await fs.writeFile(path.join(directory, 'bluesky-small.webp'), Buffer.alloc(MAX_PREVIEW_BYTES));
  const budgets = [];
  const load = async () => ({writeOptimizedCacheImage: async (buffer, options) => {
    budgets.push(options.maxBytes);
    if (buffer.length > MAX_PREVIEW_BYTES + 1) throw new Error('over the budget');
    await fs.writeFile(path.join(options.directory, 'bluesky-fit.webp'), 'webp');
    return {image: `${options.publicPrefix}bluesky-fit.webp`, imageWidth: 768, imageHeight: 768};
  }});
  assert.deepEqual(await convertFeedImages({feed, directory, load}), {converted: 1, kept: 0, dropped: 1});
  assert.deepEqual(budgets, [MAX_PREVIEW_BYTES, MAX_PREVIEW_BYTES]);
  const written = JSON.parse(await fs.readFile(feed, 'utf8')).items;
  assert.deepEqual(written[0], {platform: 'bluesky', image: '/assets/social-cache/bluesky-fit.webp', imageWidth: 768, imageHeight: 768});
  assert.deepEqual(written[1], {platform: 'bluesky', image: null, imageWidth: null, imageHeight: null}, 'no picture rather than a failed deploy');
  assert.equal(written[2].image, '/assets/social-cache/bluesky-small.webp', 'a file at the limit is left alone');
  await assert.rejects(fs.access(path.join(directory, 'bluesky-big.webp')));
  await assert.rejects(fs.access(path.join(directory, 'bluesky-huge.webp')));
});

test('the encoder keeps a noisy photo under the preview budget, and throws when it cannot', async () => {
  const noise = Buffer.alloc(1000 * 1000 * 3);
  for (let index = 0; index < noise.length; index += 1) noise[index] = (index * 2654435761) >>> 24;
  const source = await sharp(noise, {raw: {width: 1000, height: 1000, channels: 3}}).webp({quality: 95}).toBuffer();
  assert.ok(source.length > MAX_PREVIEW_BYTES, 'the fixture starts over the budget');
  const result = await optimizeImageBuffer(source, {maxWidth: 960, maxHeight: 960, quality: 80});
  assert.ok(result.data.length <= MAX_PREVIEW_BYTES, `${result.data.length} bytes`);
  assert.ok(result.width <= 960 && result.height <= 960);
  await assert.rejects(optimizeImageBuffer(source, {maxBytes: 100}), /over the 100-byte budget/);
});

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE jobs (name TEXT PRIMARY KEY, every_minutes INTEGER NOT NULL, next_run_at TEXT NOT NULL, last_run_at TEXT, last_status TEXT, last_detail TEXT)`);
  return {raw: db, prepare(sql) {
    const statement = db.prepare(sql);
    let args = [];
    const api = {bind: (...values) => { args = values; return api; }, first: async () => statement.get(...args) ?? null, run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})};
    return api;
  }};
}

test('the console hides and shows posts by key, and refuses anything else', async () => {
  const store = env();
  assert.deepEqual(await setHidden(store, 'tiktok:123', true), {ok: true, hidden: true});
  assert.deepEqual(JSON.parse(store.FEEDS.store.get(HIDDEN_KEY)), ['tiktok:123']);
  await setHidden(store, 'tiktok:123', false);
  assert.deepEqual(JSON.parse(store.FEEDS.store.get(HIDDEN_KEY)), []);
  for (const odd of ['', 'myspace:1', 'tiktok:<b>', 42, null]) assert.ok((await setHidden(store, odd, true)).error, String(odd));
});

test('Refresh now runs the job, records it, and waits a minute between runs', async () => {
  const store = env({SITE_DB: d1()});
  const world = fakeWorld({feed: {items: []}, other: (href) => {
    if (href.startsWith('https://public.api.bsky.app/')) return Response.json({feed: []});
    if (href.startsWith('https://www.youtube.com/feeds/')) return new Response('<feed></feed>');
    return null;
  }});
  const first = await withFetch(world.handler, () => refreshNow(store, NOW));
  assert.ok(first.message, JSON.stringify(first));
  const row = store.SITE_DB.raw.prepare('SELECT * FROM jobs WHERE name = ?').get('social-feed');
  assert.equal(row.last_status, 'ok');
  assert.equal(row.last_run_at, new Date(NOW).toISOString());
  const again = await withFetch(world.handler, () => refreshNow(store, NOW + 30000));
  assert.match(again.error, /less than a minute ago/);
  assert.equal(world.commits.length, 1, 'the second press did nothing');
});

test('the console reads the deployed feed, the job and the hide list', async () => {
  const feed = {polledAt: '2026-11-26', generatedAt: '2026-11-26T01:00:00Z', sources: {tiktok: {ok: true, configured: true, count: 1}},
    items: [{...item('tiktok', '9', '2026-11-25T00:00:00Z'), image: '/assets/social-cache/tiktok-a.webp'}]};
  const store = env({SITE_DB: d1(), ASSETS: {fetch: async (request) => (new URL(request.url).pathname === '/assets/data/social-feed.json' ? Response.json(feed) : new Response(null, {status: 404}))}});
  await setHidden(store, 'bluesky:x', true);
  const status = await socialStatus(store);
  assert.equal(status.polledAt, '2026-11-26');
  assert.deepEqual(status.items, [{key: 'tiktok:9', platform: 'tiktok', title: '9', url: 'https://example.com/tiktok/9', published: '2026-11-25T00:00:00Z', image: '/assets/social-cache/tiktok-a.webp'}]);
  assert.deepEqual(status.hidden, ['bluesky:x']);
  assert.equal(status.appConfigured, true);
  assert.equal(status.job, null);
});

test('image sizes are read from JPEG, PNG and WebP headers, and nothing is guessed', () => {
  assert.deepEqual(imageSize(SIZED_JPEG, 'jpg'), {width: 300, height: 400});
  assert.equal(imageSize(JPEG, 'jpg'), null, 'no frame header, no size');
  const png = new Uint8Array(24); png.set([0x89, 0x50, 0x4e, 0x47]); png.set([0, 0, 3, 0xc0], 16); png.set([0, 0, 2, 0x1c], 20);
  assert.deepEqual(imageSize(png, 'png'), {width: 960, height: 540});
  const vp8x = new Uint8Array(30); vp8x.set(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8X'));
  vp8x.set([0xbf, 0x03, 0x00], 24); vp8x.set([0x1b, 0x02, 0x00], 27);
  assert.deepEqual(imageSize(vp8x, 'webp'), {width: 960, height: 540});
  const huge = new Uint8Array(24); huge.set([0xff, 0xff, 0xff, 0xff], 16); huge.set([0, 0, 0, 1], 20);
  assert.equal(imageSize(huge, 'png'), null, 'an impossible size is refused');
});

test('new images get their sizes, and an image committed without them is fetched again', async () => {
  const previous = {version: 1, polledAt: '2026-11-26', items: [
    {...item('tiktok', 'old', '2026-11-20T00:00:00Z'), image: '/assets/social-cache/tiktok-unsized.jpg', imageWidth: null, imageHeight: null, imageAlt: 'x'}
  ]};
  const world = fakeWorld({feed: previous, cache: ['.gitkeep', 'tiktok-unsized.jpg'], other: (href) => (href.startsWith('https://img/') ? new Response(SIZED_JPEG) : null)});
  const fetchers = {
    tiktok: fixed([item('tiktok', 'old', '2026-11-20T00:00:00Z', {imageRemote: 'https://img/old'}), item('tiktok', 'new', '2026-11-25T00:00:00Z', {imageRemote: 'https://img/new'})]),
    instagram: fixed([]), bluesky: fixed([]), youtube: fixed([])
  };
  await withFetch(world.handler, () => refreshSocialFeed(env(), NOW, {fetchers}));
  const feed = decode(world.commits[0].fileChanges.additions.find((change) => change.path === FEED_PATH));
  for (const entry of feed.items) assert.deepEqual([entry.imageWidth, entry.imageHeight], [300, 400], entry.id);
  assert.equal(world.commits[0].fileChanges.additions.filter((change) => change.path.startsWith(CACHE_DIR)).length, 1, 'the same bytes are committed once');
  assert.deepEqual(world.commits[0].fileChanges.deletions, [{path: `${CACHE_DIR}/tiktok-unsized.jpg`}]);

  const failing = fakeWorld({feed: previous, cache: ['.gitkeep', 'tiktok-unsized.jpg'], other: (href) => (href.startsWith('https://img/') ? new Response('nope', {status: 500}) : null)});
  await withFetch(failing.handler, () => refreshSocialFeed(env(), NOW, {fetchers: {...fetchers, tiktok: fixed([item('tiktok', 'old', '2026-11-20T00:00:00Z', {imageRemote: 'https://img/old'})])}}));
  const kept = decode(failing.commits[0].fileChanges.additions.find((change) => change.path === FEED_PATH));
  assert.equal(kept.items[0].image, '/assets/social-cache/tiktok-unsized.jpg', 'a failed re-fetch keeps the image it had');
});

test('shortened text never cuts an emoji in half', async () => {
  const {normalizeText} = await import('../worker/src/social-feed.js');
  const {normalizeText: pollerText} = await import('./poll-social-feed.mjs');
  for (const cut of [normalizeText, pollerText]) {
    const short = cut('SYSTEM OVERLOAD 💗💗 Instant Lap Puppy', 18);
    assert.equal(short, 'SYSTEM OVERLOAD 💗…');
    assert.doesNotMatch(short, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, 'no lone half of an emoji');
  }
});

test('only linked platforms that are switched on reach the site: an unlinked one loses its old posts, a switched-off one is not fetched', async () => {
  assert.deepEqual(resolveSource({configured: false, items: []}, [item('instagram', 'old', '2026-11-01T00:00:00Z')]), {ok: true, configured: false, count: 0, items: []});
  const previous = {version: 1, polledAt: '2026-11-17', sources: {youtube: {configured: true}}, items: [item('instagram', 'old', '2026-11-01T00:00:00Z'), item('youtube', 'yt', '2026-11-02T00:00:00Z')]};
  const world = fakeWorld({feed: previous});
  let youtubeAsked = false;
  const fetchers = {
    tiktok: fixed([item('tiktok', 't1', '2026-11-25T00:00:00Z')]),
    instagram: async () => ({configured: false, items: []}),
    bluesky: fixed([item('bluesky', 'b1', '2026-11-24T00:00:00Z')]),
    youtube: async () => { youtubeAsked = true; return {configured: true, items: [item('youtube', 'yt2', '2026-11-25T00:00:00Z')]}; },
    facebook: async () => ({configured: false, items: []}),
    reddit: async () => ({configured: false, items: []})
  };
  const store = env();
  assert.deepEqual(await setPlatformShown(store, 'youtube', false), {ok: true, platform: 'youtube', shown: false});
  assert.deepEqual(JSON.parse(store.FEEDS.store.get(PLATFORMS_HIDDEN_KEY)), ['youtube']);
  assert.match((await setPlatformShown(store, 'myspace', false)).error, /isn’t part of the social feed/);
  await withFetch(world.handler, () => refreshSocialFeed(store, NOW, {fetchers}));
  assert.equal(youtubeAsked, false, 'a switched-off platform is not fetched');
  const feed = decode(world.commits[0].fileChanges.additions.find((change) => change.path === FEED_PATH));
  assert.deepEqual(Object.fromEntries(Object.entries(feed.sources).map(([id, source]) => [id, source.shown])), {tiktok: true, instagram: false, bluesky: true, youtube: false, facebook: false, reddit: false});
  assert.equal(feed.sources.youtube.configured, true, 'switched off, still linked');
  assert.deepEqual([...new Set(feed.items.map((entry) => entry.platform))].sort(), ['bluesky', 'tiktok']);
  assert.deepEqual((await socialStatus({...store, ASSETS: {fetch: async () => new Response('', {status: 404})}})).platformsHidden, ['youtube']);
  await setPlatformShown(store, 'youtube', true);
  assert.deepEqual(JSON.parse(store.FEEDS.store.get(PLATFORMS_HIDDEN_KEY)), []);
});

test('the pages show only shown platforms, keep the home row three wide, and read older snapshots by configured', async () => {
  const { renderSocialGroup, renderSocialHome, shownPlatforms } = await import('../src/lib/feed-render.js');
  const posts = ['tiktok', 'instagram', 'bluesky', 'youtube'].map((platform) => item(platform, `${platform}-1`, '2026-11-20T00:00:00Z'));
  const feed = {sources: {tiktok: {configured: true, shown: true}, instagram: {configured: false}, bluesky: {configured: true, shown: true}, youtube: {configured: true, shown: true}}, items: posts};
  assert.deepEqual(shownPlatforms(feed), ['tiktok', 'bluesky', 'youtube'], 'instagram is not linked');
  const home = renderSocialHome(feed);
  assert.deepEqual([...home.matchAll(/data-platform="([a-z]+)"/g)].map((match) => match[1]).filter((value, index, all) => all.indexOf(value) === index), ['tiktok', 'bluesky', 'youtube']);
  assert.equal(renderSocialGroup(feed, 'instagram'), '', 'no card, not even a pending one');
  assert.deepEqual(shownPlatforms({...feed, sources: {...feed.sources, bluesky: {configured: true, shown: false}}}), ['tiktok', 'youtube']);
  assert.deepEqual(shownPlatforms({items: []}), ['tiktok', 'instagram', 'bluesky', 'youtube', 'facebook', 'reddit'], 'a snapshot without sources shows everything');
});

test('Facebook Page posts become feed items, are fetched with the Page token, and stay off the site until linked', async () => {
  const { facebookItems } = await import('../worker/src/social-feed.js');
  const items = facebookItems({data: [
    {id: '10_20', message: 'Stream tonight at eight', created_time: '2026-12-01T10:00:00+0000', permalink_url: 'https://www.facebook.com/akasammythepuppy/posts/20', full_picture: 'https://scontent.example.fbcdn.net/p.jpg'},
    {id: '10_21', story: 'Sammy updated the cover photo.', created_time: '2026-12-02T11:30:00-0500', permalink_url: 'https://www.facebook.com/akasammythepuppy/posts/21'},
    {id: '10_22', message: 'no link', created_time: '2026-12-02T00:00:00+0000'},
    {id: '10_23', message: 'bad time', created_time: 'yesterday', permalink_url: 'https://www.facebook.com/x'},
    {id: '10_24', message: 'http only', created_time: '2026-12-02T00:00:00+0000', permalink_url: 'http://www.facebook.com/x'}
  ]});
  assert.deepEqual(items.map((entry) => [entry.id, entry.published, entry.title, entry.imageRemote ?? null]), [
    ['10_20', '2026-12-01T10:00:00.000Z', 'Stream tonight at eight', 'https://scontent.example.fbcdn.net/p.jpg'],
    ['10_21', '2026-12-02T16:30:00.000Z', 'Sammy updated the cover photo.', null]
  ]);
  assert.deepEqual(facebookItems(null), []);
  const { shownPlatforms: shown } = await import('../src/lib/feed-render.js');
  assert.ok(!shown({items: [], sources: {tiktok: {configured: true}}}).includes('facebook'), 'a snapshot without a Facebook source keeps it hidden');
  assert.ok(shown({items: [], sources: {facebook: {configured: true, shown: true}}}).includes('facebook'));
});
