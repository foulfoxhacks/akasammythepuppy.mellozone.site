// Reddit posts pushed by the Devvit app (worker/src/reddit-push.js): only a signed, fresh, unreplayed
// push for u/luvzfurrz01998 is stored, NSFW and malformed posts are dropped, and the stored posts
// reach the social feed and the content collector.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PUSH_PATH, REDDIT_LAST_PUSH_KEY, REDDIT_POSTS_KEY, readPushedPosts, redditItems, redditPush, signPush } from '../worker/src/reddit-push.js';
import { FETCHERS, PLATFORMS } from '../worker/src/social-feed.js';
import { SOCIAL_PLATFORMS, platformLabels } from '../src/lib/feed-render.js';
import { contentCollectors } from './content-collectors.mjs';

const SECRET = 'synthetic-push-secret-0123456789';
const NOW = Date.parse('2026-12-26T12:00:00Z');
const kv = () => { const store = new Map(); return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }}; };
const good = {id: 't3_abc123', title: 'New avatar commission is done', permalink: '/r/VRchat/comments/abc123/new_avatar_commission/', url: 'https://www.reddit.com/r/VRchat/comments/abc123/', thumbnail: 'https://b.thumbs.redditmedia.com/x.jpg', createdAt: '2026-12-26T10:00:00.000Z', score: 12, comments: 3, subreddit: 'VRchat', nsfw: false};

async function push(env, payload, {timestamp = NOW, secret = SECRET, method = 'POST', tamper} = {}) {
  const body = JSON.stringify(payload);
  const signature = await signPush(secret, String(timestamp), body);
  return redditPush(new Request(`https://akasammythepuppy.me${PUSH_PATH}`, {method, headers: {'x-reddit-push-timestamp': String(timestamp), 'x-reddit-push-signature': signature}, body: method === 'POST' ? (tamper ?? body) : undefined}), env, NOW);
}

test('a signed push for Sammy’s account is stored, with NSFW and malformed posts dropped', async () => {
  const env = {REDDIT_PUSH_SECRET: SECRET, FEEDS: kv()};
  const response = await push(env, {username: 'LuvzFurrz01998', posts: [good, {...good, id: 't3_def456', nsfw: true}, {...good, id: 'nope'}, {...good, id: 't3_ghi789', nsfw: undefined}]});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {ok: true, kept: 1, dropped: 3});
  const stored = JSON.parse(env.FEEDS.store.get(REDDIT_POSTS_KEY));
  assert.equal(stored.receivedAt, new Date(NOW).toISOString());
  assert.deepEqual(stored.posts.map((post) => post.id), ['t3_abc123']);
  assert.equal(env.FEEDS.store.get(REDDIT_LAST_PUSH_KEY), String(NOW));
});

test('a push is refused when unsigned, wrongly signed, stale, replayed, too large, for someone else, or not set up', async () => {
  const env = {REDDIT_PUSH_SECRET: SECRET, FEEDS: kv()};
  const payload = {username: 'luvzfurrz01998', posts: [good]};
  assert.equal((await push({FEEDS: kv()}, payload)).status, 503, 'no secret');
  assert.equal((await push(env, payload, {secret: 'another-secret'})).status, 401);
  assert.equal((await push(env, payload, {tamper: JSON.stringify({...payload, posts: []})})).status, 401, 'a changed body fails the signature');
  assert.equal((await push(env, payload, {timestamp: NOW - 6 * 60 * 1000})).status, 401, 'older than five minutes');
  assert.equal((await push(env, payload, {method: 'GET'})).status, 405);
  assert.equal((await push(env, {username: 'someone_else', posts: [good]})).status, 400);
  assert.equal((await push(env, {username: 'luvzfurrz01998', posts: Array(26).fill(good)})).status, 400);
  assert.equal((await push(env, payload, {timestamp: NOW - 1000})).status, 200);
  assert.equal((await push(env, payload, {timestamp: NOW - 1000})).status, 409, 'the same request again is a replay');
  assert.equal((await push(env, payload, {timestamp: NOW - 2000})).status, 409, 'an older one too');
  const big = {username: 'luvzfurrz01998', posts: [{...good, title: 'x'.repeat(70 * 1024)}]};
  assert.equal((await push(env, big, {timestamp: NOW})).status, 413);
  assert.equal(env.FEEDS.store.has(REDDIT_POSTS_KEY), true);
});

test('pushed posts become Reddit items in the social feed, and Reddit is a feed platform', async () => {
  assert.ok(PLATFORMS.includes('reddit') && SOCIAL_PLATFORMS.includes('reddit'));
  assert.equal(platformLabels.reddit, 'Reddit');
  const env = {FEEDS: kv()};
  assert.deepEqual(await FETCHERS.reddit(env), {configured: false, items: []}, 'not linked until the first push');
  env.FEEDS.store.set(REDDIT_POSTS_KEY, JSON.stringify({receivedAt: 'x', posts: [good, {...good, id: 't3_zzz', nsfw: true}]}));
  const {configured, items} = await FETCHERS.reddit(env);
  assert.equal(configured, true);
  assert.deepEqual(items, [{id: 't3_abc123', platform: 'reddit', kind: 'post', title: good.title, text: `${good.title} (r/VRchat)`, url: `https://www.reddit.com${good.permalink}`, imageRemote: good.thumbnail, published: good.createdAt, author: 'luvzfurrz01998'}]);
  assert.equal(redditItems(null).length, 0);
});

test('the content collector uses pushed posts when there is no Reddit token', async () => {
  const env = {FEEDS: kv()};
  env.FEEDS.store.set(REDDIT_POSTS_KEY, JSON.stringify({receivedAt: 'x', posts: [good]}));
  const reddit = await readPushedPosts(env);
  const samples = await contentCollectors({}, {reddit}, async () => { throw new Error('no network'); }).reddit();
  assert.deepEqual(samples.map((sample) => [sample.id, sample.url, sample.metrics.score, sample.metrics.comments]), [['t3_abc123', `https://www.reddit.com${good.permalink}`, 12, 3]]);
  assert.equal(contentCollectors({}, {}, fetch).reddit, null, 'nothing pushed and no token: no Reddit collector');
});

test('autopost queues Reddit posts for the app, which collects them and reports each address or failure into the log', async () => {
  const { OUTBOX_PATH, DONE_PATH, REDDIT_OUTBOX_KEY, REDDIT_LAST_POLL_KEY, redditOutbox, redditOutboxDone, redditAppCheck, redditTitle } = await import('../worker/src/reddit-push.js');
  const { SENDERS, testPlatform } = await import('../worker/src/autopost.js');
  const updates = [];
  const env = {REDDIT_PUSH_SECRET: SECRET, FEEDS: kv(), DB: {prepare: (sql) => ({bind: (...values) => ({run: async () => { updates.push({sql, values}); }})})}};
  const signed = async (handler, path, payload, timestamp) => {
    const body = JSON.stringify(payload);
    return handler(new Request(`https://akasammythepuppy.me${path}`, {method: 'POST', headers: {'x-reddit-push-timestamp': String(timestamp), 'x-reddit-push-signature': await signPush(SECRET, String(timestamp), body)}, body}), env, NOW);
  };
  assert.equal(await SENDERS.reddit.ready(env), true);
  assert.equal(await SENDERS.reddit.ready({FEEDS: kv()}), false, 'no secret, not ready');
  assert.equal(await SENDERS.reddit.send(env, {id: 'mon-night', text: 'goodnight pack\nsecond line', tags: ['furry']}, {}), '');
  await SENDERS.reddit.send(env, {id: 'mon-night', text: 'goodnight pack', tags: []}, {});
  assert.deepEqual(JSON.parse(env.FEEDS.store.get(REDDIT_OUTBOX_KEY)), [{id: 'mon-night', title: 'goodnight pack', text: 'goodnight pack\nsecond line\n\n#furry'}], 'queued once, titled by its first line');
  assert.equal(redditTitle('x'.repeat(400)).length, 300);
  assert.equal((await testPlatform(env, 'reddit', 'check', {now: NOW})).ok, false, 'the app has never collected');
  assert.equal((await signed(redditOutbox, OUTBOX_PATH, {username: 'someone'}, NOW)).status, 400);
  const collected = await signed(redditOutbox, OUTBOX_PATH, {username: 'luvzfurrz01998'}, NOW);
  assert.deepEqual((await collected.json()).posts.map((post) => post.id), ['mon-night']);
  assert.equal(env.FEEDS.store.get(REDDIT_LAST_POLL_KEY), new Date(NOW).toISOString());
  assert.equal(await redditAppCheck(env, NOW + 3 * 60000), 'The Reddit app collected posts 3 minutes ago.');
  await assert.rejects(redditAppCheck(env, NOW + 20 * 60000), /20 minutes ago/);
  assert.equal((await signed(redditOutbox, OUTBOX_PATH, {username: 'luvzfurrz01998'}, NOW)).status, 409, 'replayed');
  await SENDERS.reddit.send(env, {id: 'tue-night', text: 'second', tags: []}, {});
  const done = await signed(redditOutboxDone, DONE_PATH, {username: 'luvzfurrz01998', results: [
    {id: 'mon-night', url: 'https://www.reddit.com/r/AkaSammy/comments/abc123/goodnight_pack/'},
    {id: 'tue-night', url: 'https://evil.example/r/x/comments/1/'}
  ]}, NOW + 1);
  assert.deepEqual(await done.json(), {ok: true, recorded: 2});
  assert.deepEqual(JSON.parse(env.FEEDS.store.get(REDDIT_OUTBOX_KEY)), [], 'both leave the queue');
  assert.match(updates[0].sql, /status = 'sent', url = \?/);
  assert.equal(updates[0].values[0], 'https://www.reddit.com/r/AkaSammy/comments/abc123/goodnight_pack/');
  assert.match(updates[1].sql, /status = 'failed'/);
  assert.equal(updates[1].values[0], 'Reddit: Reddit gave no post address', 'an address off reddit.com is not recorded');
});
