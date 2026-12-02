// /api/feeds/:name — the latest social, community and live snapshots.
//
// The pollers write each snapshot into the FEEDS KV namespace instead of committing it, so a feed
// refresh no longer rebuilds the site. A snapshot from KV is checked with the same rules the build
// applies (src/lib/feed-render.js) before it is served. A missing, malformed or unreachable one
// falls back to the snapshot packaged in the build, so this always answers with the best data the
// site has, and says which one it used in x-feed-source.

import { FEED_VALIDATORS } from '../../src/lib/feed-render.js';
import { latestLive } from './live-status.js';
import { countersEnabled } from './public-counters.js';

export const FEEDS = {
  social: { key: 'feed:social', packaged: '/assets/data/social-feed.json', maxAge: 60 },
  community: { key: 'feed:community', packaged: '/assets/data/mellozone-blog.json', maxAge: 300 },
  // `latest` reads a fresher source than KV (the live check itself), and comes first when the
  // public counters are on (PUBLIC_COUNTERS in wrangler.jsonc, or a test's COUNTER_FETCH).
  live: { key: 'feed:live', packaged: '/assets/data/live-status.json', maxAge: 30, latest: latestLive }
};

// KV keeps a copy at the edge for this long before checking for a newer write. 60 seconds is the
// floor that holds on every plan, and it bounds how stale a page can be after a poll.
const KV_CACHE_TTL = 60;

async function fromKv(env, feed, validate) {
  const text = await env.FEEDS?.get(feed.key, { cacheTtl: KV_CACHE_TTL });
  if (!text) return null;
  return validate(JSON.parse(text));
}

const logRejected = (name, error) => console.log(JSON.stringify({
  type: 'feed_snapshot_rejected',
  feed: name,
  reason: String(error?.message || error).slice(0, 160)
}));

async function readNewest(env, name) {
  const feed = FEEDS[name];
  const validate = FEED_VALIDATORS[name];
  if (feed.latest && countersEnabled(env)) {
    try {
      return { snapshot: validate(await feed.latest(env)), source: 'live-check' };
    } catch (error) {
      logRejected(name, error);
    }
  }
  try {
    const snapshot = await fromKv(env, feed, validate);
    return snapshot && { snapshot, source: 'kv' };
  } catch (error) {
    logRejected(name, error);
    return null;
  }
}

/**
 * The newest valid snapshot, otherwise null. Pages use this: without a newer snapshot the built
 * page already shows the packaged one, so there is nothing to fall back to.
 */
export async function readSnapshot(env, name) {
  return (await readNewest(env, name))?.snapshot ?? null;
}

async function fromBuild(request, env, feed, validate) {
  const response = await env.ASSETS.fetch(new Request(new URL(feed.packaged, request.url)));
  if (!response.ok) throw Error(`packaged snapshot ${response.status}`);
  return validate(await response.json());
}

/**
 * Returns { snapshot, source } for a known feed name, falling back to the build.
 * Throws only when neither has an acceptable snapshot.
 */
export async function readFeed(request, env, name) {
  const newest = await readNewest(env, name);
  if (newest) return newest;
  return { snapshot: await fromBuild(request, env, FEEDS[name], FEED_VALIDATORS[name]), source: 'build' };
}

// A short content hash: the feed's ETag, and the suffix a page's ETag gains when a snapshot is
// rendered into it.
export async function contentTag(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const etagFor = async (body) => `"${await contentTag(body)}"`;

const baseHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, follow'
};

export async function feedResponse(request, env, name) {
  const feed = FEEDS[name];
  if (!feed) return new Response(null, { status: 404, headers: { ...baseHeaders, 'cache-control': 'no-store' } });
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { ...baseHeaders, allow: 'GET, HEAD', 'cache-control': 'no-store' } });
  }

  let result;
  try {
    result = await readFeed(request, env, name);
  } catch {
    return new Response(null, { status: 503, headers: { ...baseHeaders, 'cache-control': 'no-store' } });
  }

  const body = JSON.stringify(result.snapshot);
  const etag = await etagFor(body);
  const headers = {
    ...baseHeaders,
    'cache-control': `public, max-age=${feed.maxAge}, stale-while-revalidate=${feed.maxAge * 5}`,
    etag,
    'x-feed-source': result.source
  };
  const ifNoneMatch = request.headers.get('if-none-match') || '';
  if (ifNoneMatch.split(',').map((value) => value.trim().replace(/^W\//, '')).includes(etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}
