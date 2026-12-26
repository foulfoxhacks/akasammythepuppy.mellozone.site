// Sammy's Reddit posts, pushed to the site by the Devvit app "sammy-autopost" (E:\Codebase\sammy-autopost,
// outside this repository). Reddit now offers new developers Devvit rather than an API key, and a
// Devvit app runs on Reddit's servers, so instead of the site reading Reddit, the app reads
// u/luvzfurrz01998's newest posts with Reddit's own API every 30 minutes and POSTs them here.
//
// POST /api/reddit/push
//   x-reddit-push-timestamp: milliseconds since the epoch
//   x-reddit-push-signature: hex HMAC-SHA256 of `${timestamp}.${body}` with REDDIT_PUSH_SECRET
//   body: {"username": "luvzfurrz01998", "posts": [{id, title, permalink, url, thumbnail, createdAt,
//          score, comments, subreddit, nsfw}]}
// The secret is a Worker secret here and a secret app setting in Devvit; it is never sent. A push
// older than five minutes, or not newer than the last one accepted, is refused, so a captured request
// cannot be replayed. Only posts by u/luvzfurrz01998 that are not marked NSFW are kept.
// What is kept (FEEDS key reddit:posts) is read by the social feed and the content collector.

import { readKey } from './admin-keys.js';

export const REDDIT_USER = 'luvzfurrz01998';
export const REDDIT_POSTS_KEY = 'reddit:posts';
export const REDDIT_LAST_PUSH_KEY = 'reddit:last-push';
export const PUSH_PATH = '/api/reddit/push';
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_POSTS = 25;
export const SKEW_MS = 5 * 60 * 1000;
const encoder = new TextEncoder();

const json = (body, status) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

/** The hex signature the app sends, for tests and for the app's own code to match. */
export async function signPush(secret, timestamp, body) {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(`${timestamp}.${body}`));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verify(secret, timestamp, body, hex) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  const bytes = Uint8Array.from(hex.match(/../g).map((pair) => Number.parseInt(pair, 16)));
  return crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, encoder.encode(`${timestamp}.${body}`));
}

const httpsUrl = (value) => {
  try { const url = new URL(String(value)); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
};
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

/** One pushed post, checked, or null to drop it. */
export function cleanPost(post) {
  if (!post || typeof post !== 'object' || post.nsfw !== false) return null;
  const id = String(post.id ?? '');
  const permalink = String(post.permalink ?? '');
  const created = Date.parse(post.createdAt);
  if (!/^t3_[a-z0-9]{1,12}$/.test(id) || !/^\/(?:r|user|u)\/[A-Za-z0-9_-]{1,40}\/comments\/[a-z0-9]{1,12}\//.test(permalink) || !Number.isFinite(created)) return null;
  const title = String(post.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!title) return null;
  return {
    id,
    title,
    permalink,
    url: httpsUrl(post.url),
    thumbnail: httpsUrl(post.thumbnail),
    createdAt: new Date(created).toISOString(),
    score: typeof post.score === 'number' && Number.isSafeInteger(post.score) ? post.score : null,
    comments: count(post.comments),
    subreddit: /^[A-Za-z0-9_]{1,40}$/.test(String(post.subreddit ?? '')) ? String(post.subreddit) : null
  };
}

/** Handles POST /api/reddit/push. */
export async function redditPush(request, env, now = Date.now()) {
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);
  const secret = await readKey(env, 'REDDIT_PUSH_SECRET');
  if (!secret || !env.FEEDS) return json({error: 'not_configured'}, 503);
  const timestamp = String(request.headers.get('x-reddit-push-timestamp') ?? '');
  const signature = String(request.headers.get('x-reddit-push-signature') ?? '').toLowerCase();
  if (!/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > SKEW_MS) return json({error: 'stale'}, 401);
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return json({error: 'too_large'}, 413);
  const body = await request.text();
  if (encoder.encode(body).length > MAX_BODY_BYTES) return json({error: 'too_large'}, 413);
  if (!await verify(secret, timestamp, body, signature)) return json({error: 'bad_signature'}, 401);
  const last = Number(await env.FEEDS.get(REDDIT_LAST_PUSH_KEY) ?? 0);
  if (Number(timestamp) <= last) return json({error: 'replayed'}, 409);
  let data;
  try { data = JSON.parse(body); } catch { return json({error: 'bad_json'}, 400); }
  if (String(data?.username ?? '').toLowerCase() !== REDDIT_USER || !Array.isArray(data.posts) || data.posts.length > MAX_POSTS) return json({error: 'bad_payload'}, 400);
  const posts = data.posts.map(cleanPost).filter(Boolean);
  await env.FEEDS.put(REDDIT_LAST_PUSH_KEY, timestamp);
  await env.FEEDS.put(REDDIT_POSTS_KEY, JSON.stringify({receivedAt: new Date(now).toISOString(), posts}));
  return json({ok: true, kept: posts.length, dropped: data.posts.length - posts.length}, 200);
}

/** The last push, or null when the app has never pushed. */
export async function readPushedPosts(env) {
  try {
    const stored = JSON.parse(await env.FEEDS?.get(REDDIT_POSTS_KEY) ?? 'null');
    return stored && Array.isArray(stored.posts) ? stored : null;
  } catch { return null; }
}

/** The social feed's items from a push (worker/src/social-feed.js). */
export function redditItems(stored) {
  return (stored?.posts ?? []).map(cleanPost).filter(Boolean).map((post) => ({
    id: post.id,
    platform: 'reddit',
    kind: 'post',
    title: post.title.length > 95 ? `${[...post.title].slice(0, 94).join('').trimEnd()}…` : post.title,
    text: post.subreddit ? `${post.title} (r/${post.subreddit})` : post.title,
    url: `https://www.reddit.com${post.permalink}`,
    imageRemote: post.thumbnail,
    published: post.createdAt,
    author: REDDIT_USER
  }));
}
