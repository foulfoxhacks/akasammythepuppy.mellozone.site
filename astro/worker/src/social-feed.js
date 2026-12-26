// The home page's social feed (astro/public/assets/data/social-feed.json), refreshed by the site's
// own clock (site-jobs.js) instead of the hourly GitHub Actions workflow, which stopped running on
// 2026-11-17 when Actions billing was blocked.
//
// One run reads the published feed and its image cache from the repository, asks each platform for
// its latest posts, and commits through the mello-zone-cms GitHub App (github-app.js) only when the
// posts or a source's state changed, or once a day so the file's polledAt stays true (AGENTS.md
// rule 13). The push deploys the site like any other commit.
//
// - TikTok and Instagram use the connections saved in the console (usableGrant), refreshed there.
// - Bluesky uses its public AppView API; YouTube its public channel feed.
// - Preview images are committed as the platform serves them; the build's convert-feed-images
//   step (tools/convert-feed-images.mjs) turns them into WebP and re-encodes any file over the
//   audit's 300 KB preview limit, even a sized WebP, or drops it. A run downloads at most
//   MAX_DOWNLOADS images, each at most MAX_IMAGE_BYTES, so it fits a Workers Free invocation; the
//   rest follow on later runs.
// - A post on the hide list (KV `social:hidden`, managed in the console) never reaches the feed.
// - Only linked platforms the console shows reach the site: a platform that isn't connected (no
//   grant or public source) contributes no posts, not even old ones, and a platform switched off on
//   the console (KV `social:platforms-hidden`) isn't fetched at all. Each source records `shown`,
//   which the Social page, the home page and the Work page read (src/lib/feed-render.js).
//
// A connected platform that answers with nothing, or fails, keeps its cached posts instead of
// vanishing (resolveSource, selectFeedItems).

import { ITEM_KEY } from './social-feed-key.js';
export { ITEM_KEY } from './social-feed-key.js';
import { usableGrant } from './admin-connections.js';
import { readPushedPosts, redditItems } from './reddit-push.js';
import { appConfigured, graphql, repositoryFullName } from './github-app.js';
import { mergeVideos, THUMB_PUBLIC } from './video-archive.js';

export const FEED_PATH = 'astro/public/assets/data/social-feed.json';
export const CACHE_DIR = 'astro/public/assets/social-cache';
// Every video ever posted (worker/src/video-archive.js), kept after the feed lets it go, and the
// thumbnails of its watch pages. The build turns each thumbnail into WebP (tools/convert-video-thumbs.mjs).
export const ARCHIVE_PATH = 'astro/src/data/video-archive.json';
export const THUMB_DIR = 'astro/public/assets/video-thumbs';
export const MAX_THUMB_DOWNLOADS = 3;
const CACHE_PUBLIC = '/assets/social-cache/';
export const HIDDEN_KEY = 'social:hidden';
export const PLATFORMS_HIDDEN_KEY = 'social:platforms-hidden';
export const PLATFORMS = ['tiktok', 'instagram', 'bluesky', 'youtube', 'facebook', 'reddit'];
const FEED_LIMIT = 16;
const SOURCE_LIMIT = 12;
const PER_PLATFORM = 4;
export const MAX_DOWNLOADS = 3;
export const MAX_IMAGE_BYTES = 600 * 1024;
const TIMEOUT_MS = 12000;
export const BLUESKY_HANDLE = 'akasammythepuppy.me';
const TIKTOK_USERNAME = 'akasammythepuppy';
export const YOUTUBE_CHANNEL_ID = 'UCug0-yBZw7F7CXfIymeBrYQ';
const INSTAGRAM_API_VERSION = 'v26.0';
const USER_AGENT = 'AKASammyThePuppy-SocialFeed/2.0 (+https://akasammythepuppy.me/)';
const LABELS = {tiktok: 'TikTok', instagram: 'Instagram', bluesky: 'Bluesky', youtube: 'YouTube', facebook: 'Facebook', reddit: 'Reddit'};

// ---------------------------------------------------------------------------- text

export const itemKey = (item) => `${item.platform}:${item.id || item.url}`;

// Cut by whole characters (code points), never between the two halves of an emoji, which would leave
// a broken character before the ellipsis.
export function normalizeText(value, max = 400) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

function titleFromText(value, fallback, max = 95) {
  const text = normalizeText(value, max + 40);
  if (!text) return fallback;
  return normalizeText(text.split(/\n|(?<=[.!?])\s+/)[0] || text, max);
}

function decodeXml(value = '') {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function xmlText(block, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return decodeXml(block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'))?.[1] || '').trim();
}

// A failure message is published in the feed file, so anything shaped like a credential is blanked.
export const scrub = (message) => normalizeText(String(message ?? '')
  .replace(/((?:access_token|refresh_token|client_secret|key|token)=)[^&\s]+/gi, '$1[hidden]')
  .replace(/\bBearer\s+\S+/gi, 'Bearer [hidden]'), 160);

const httpsOnly = (value) => (typeof value === 'string' && /^https:\/\//i.test(value) ? value : null);

// ---------------------------------------------------------------------------- platform replies

export function tiktokItems(payload) {
  const videos = Array.isArray(payload?.data?.videos) ? payload.data.videos : [];
  return videos.map((video) => {
    const text = normalizeText(video.video_description || video.title || '', 500);
    const created = Number(video.create_time);
    return {
      id: String(video.id),
      platform: 'tiktok',
      kind: 'video',
      title: titleFromText(video.title || text, 'TikTok video'),
      text,
      url: httpsOnly(video.share_url) || httpsOnly(video.embed_link) || `https://www.tiktok.com/@${TIKTOK_USERNAME}/video/${encodeURIComponent(String(video.id))}`,
      imageRemote: httpsOnly(video.cover_image_url),
      published: Number.isFinite(created) && created > 0 ? new Date(created * 1000).toISOString() : null,
      duration: Number(video.duration) || null
    };
  }).filter((item) => item.id && item.published);
}

export function instagramItems(payload) {
  const media = Array.isArray(payload?.data) ? payload.data : [];
  return media.map((entry) => {
    const text = normalizeText(entry.caption || '', 500);
    const isVideo = String(entry.media_type || '').toUpperCase() === 'VIDEO';
    return {
      id: String(entry.id),
      platform: 'instagram',
      kind: isVideo ? 'video' : 'post',
      title: titleFromText(text, isVideo ? 'Instagram Reel' : 'Instagram post'),
      text,
      url: httpsOnly(entry.permalink),
      imageRemote: httpsOnly(isVideo ? entry.thumbnail_url : entry.media_url) || httpsOnly(entry.thumbnail_url) || httpsOnly(entry.media_url),
      published: entry.timestamp || null,
      author: entry.username || 'akasammythepuppy'
    };
  }).filter((item) => item.url && item.published);
}

// A Facebook Page's own posts (GET /{page-id}/posts with the Page token). Graph times read like
// 2026-12-01T10:00:00+0000, which is normalised to ISO; a post without a permalink is left out.
export function facebookItems(payload) {
  const posts = Array.isArray(payload?.data) ? payload.data : [];
  return posts.map((post) => {
    const text = normalizeText(post.message || post.story || '', 500);
    const created = Date.parse(String(post.created_time || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return {
      id: String(post.id || ''),
      platform: 'facebook',
      kind: 'post',
      title: titleFromText(text, 'Facebook post'),
      text,
      url: httpsOnly(post.permalink_url),
      imageRemote: httpsOnly(post.full_picture),
      published: Number.isFinite(created) ? new Date(created).toISOString() : null,
      author: 'akasammythepuppy'
    };
  }).filter((item) => item.id && item.url && item.published);
}

function blueskyImage(embed) {
  if (!embed || typeof embed !== 'object') return null;
  if (Array.isArray(embed.images) && embed.images[0]) return embed.images[0].thumb || embed.images[0].fullsize || null;
  if (embed.thumbnail) return embed.thumbnail;
  if (embed.external?.thumb) return embed.external.thumb;
  if (embed.media) return blueskyImage(embed.media);
  return null;
}

export function blueskyItems(payload) {
  const feed = Array.isArray(payload?.feed) ? payload.feed : [];
  return feed.filter((entry) => !entry.reason).map((entry) => {
    const post = entry.post || {};
    const record = post.record || {};
    if (record.reply) return null;
    const uri = String(post.uri || '');
    const rkey = uri.split('/').pop();
    const handle = post.author?.handle || BLUESKY_HANDLE;
    const text = normalizeText(record.text || '', 500);
    return {
      id: uri || `${handle}-${rkey}`,
      platform: 'bluesky',
      kind: post.embed?.$type?.includes('video') ? 'video' : 'post',
      title: titleFromText(text, 'Bluesky post'),
      text,
      url: rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${handle}`,
      imageRemote: httpsOnly(blueskyImage(post.embed)),
      published: record.createdAt || post.indexedAt || null,
      author: handle
    };
  }).filter((item) => item?.url && item?.published);
}

export function youtubeItems(xml) {
  return [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map(([, entry]) => {
    const videoId = xmlText(entry, 'yt:videoId');
    const link = decodeXml(entry.match(/<link\s+rel="alternate"\s+href="([^"]+)"\s*\/>/i)?.[1] || '');
    if (!/^[\w-]{11}$/.test(videoId) || !/^https:\/\/www\.youtube\.com\//i.test(link)) return null;
    const title = normalizeText(xmlText(entry, 'title'), 160);
    const description = normalizeText(xmlText(entry, 'media:description'), 500);
    const short = /\/shorts\//i.test(link);
    return {
      id: videoId,
      platform: 'youtube',
      kind: 'video',
      format: short ? 'short' : 'upload',
      title: titleFromText(title, short ? 'YouTube Short' : 'YouTube video'),
      text: description || title,
      url: link,
      imageRemote: httpsOnly(decodeXml(entry.match(/<media:thumbnail\s+url="([^"]+)"/i)?.[1] || '')) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      published: xmlText(entry, 'published') || null,
      author: 'Sammy The Femboy Puppy'
    };
  }).filter((item) => item?.url && item?.published);
}

// ---------------------------------------------------------------------------- fetching

async function getJson(url, init = {}) {
  const response = await fetch(url, {...init, headers: {accept: 'application/json', 'user-agent': USER_AGENT, ...init.headers}, signal: AbortSignal.timeout(TIMEOUT_MS)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// Each returns {configured, items}, or throws a message that never contains a credential.
export const FETCHERS = {
  async tiktok(env) {
    const {grant, error} = await usableGrant(env, 'tiktok');
    if (error === 'not_connected') return {configured: false, items: []};
    if (!grant) throw new Error(`connection ${error}`);
    const fields = 'id,title,video_description,create_time,cover_image_url,embed_link,share_url,duration';
    return {configured: true, items: tiktokItems(await getJson(`https://open.tiktokapis.com/v2/video/list/?fields=${fields}`, {
      method: 'POST',
      headers: {authorization: `Bearer ${grant.accessToken}`, 'content-type': 'application/json'},
      body: JSON.stringify({max_count: SOURCE_LIMIT})
    }))};
  },
  async instagram(env) {
    const {grant, error} = await usableGrant(env, 'instagram');
    if (error === 'not_connected') return {configured: false, items: []};
    if (!grant) throw new Error(`connection ${error}`);
    if (!/^\d+$/.test(String(grant.accountId ?? ''))) throw new Error('the connection has no Instagram account ID; reconnect it');
    const url = new URL(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${grant.accountId}/media`);
    url.searchParams.set('fields', 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,username');
    url.searchParams.set('limit', String(SOURCE_LIMIT));
    url.searchParams.set('access_token', grant.accessToken);
    try {
      return {configured: true, items: instagramItems(await getJson(url))};
    } catch (failure) {
      throw new Error(String(failure.message).replaceAll(grant.accessToken, '[token]'));
    }
  },
  // The Page's posts are read with the Page token the Instagram connection keeps (its pageId).
  // The Facebook connection is a personal sign-in with no Page permission, so it is not used here.
  async facebook(env) {
    const {grant, error} = await usableGrant(env, 'instagram');
    if (error === 'not_connected' || (grant && !grant.pageId)) return {configured: false, items: []};
    if (!grant) throw new Error(`connection ${error}`);
    if (!/^\d+$/.test(String(grant.pageId ?? ''))) throw new Error('the Instagram connection has no Facebook Page ID; reconnect it');
    const url = new URL(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${grant.pageId}/posts`);
    url.searchParams.set('fields', 'id,message,story,created_time,permalink_url,full_picture');
    url.searchParams.set('limit', String(SOURCE_LIMIT));
    url.searchParams.set('access_token', grant.accessToken);
    try {
      return {configured: true, items: facebookItems(await getJson(url))};
    } catch (failure) {
      throw new Error(String(failure.message).replaceAll(grant.accessToken, '[token]'));
    }
  },
  async bluesky() {
    const url = new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed');
    url.searchParams.set('actor', BLUESKY_HANDLE);
    url.searchParams.set('filter', 'posts_no_replies');
    url.searchParams.set('limit', String(SOURCE_LIMIT));
    return {configured: true, items: blueskyItems(await getJson(url))};
  },
  // Pushed by the Devvit app rather than fetched (reddit-push.js): until its first push, not linked.
  async reddit(env) {
    const stored = await readPushedPosts(env);
    return stored ? {configured: true, items: redditItems(stored)} : {configured: false, items: []};
  },
  async youtube() {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`, {headers: {'user-agent': USER_AGENT}, signal: AbortSignal.timeout(TIMEOUT_MS)});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return {configured: true, items: youtubeItems(await response.text())};
  }
};

// ---------------------------------------------------------------------------- choosing posts

/** What one platform contributes, given its reply and what the published feed holds for it. */
export function resolveSource(result, cached = []) {
  if (result?.failure) return {ok: false, configured: true, count: cached.length, error: `${result.failure}; cached items preserved`, items: cached};
  // Not linked: nothing from it reaches the site, not even what an earlier connection fetched.
  if (!result.configured) return {ok: true, configured: false, count: 0, items: []};
  if (!result.items.length && cached.length) {
    return {ok: false, configured: true, count: cached.length, error: `upstream returned no items while ${cached.length} are cached; keeping the cache`, items: cached};
  }
  return {ok: true, configured: true, count: result.items.length, items: result.items};
}

/** Up to four posts per platform first, then the newest of the rest, newest first overall. */
export function selectFeedItems(sourceResults, hidden = new Set(), limit = FEED_LIMIT) {
  const merged = Object.values(sourceResults).flatMap((result) => result.items || [])
    .filter((item) => item?.url && item?.published && !hidden.has(itemKey(item)))
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  const chosen = [];
  const seen = new Set();
  const take = (item) => { const key = itemKey(item); if (!seen.has(key)) { seen.add(key); chosen.push(item); } };
  for (const platform of PLATFORMS) merged.filter((item) => item.platform === platform).slice(0, PER_PLATFORM).forEach(take);
  for (const item of merged) { if (chosen.length >= limit) break; take(item); }
  return chosen.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}

// ---------------------------------------------------------------------------- images

/** The image type from its first bytes, or null for anything that isn't JPEG, PNG or WebP. */
export function imageType(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'webp';
  return null;
}

/**
 * Width and height from an image's header, without decoding it: the feed contract requires them
 * for every image, and the build's WebP conversion shouldn't be the only thing that supplies them.
 * Returns null for a header it can't read.
 */
export function imageSize(bytes, type) {
  const u16 = (at) => (bytes[at] << 8) | bytes[at + 1];
  const u32 = (at) => ((bytes[at] << 24) >>> 0) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
  const le24 = (at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  const valid = (width, height) => (width > 0 && height > 0 && width <= 20000 && height <= 20000 ? {width, height} : null);
  if (type === 'png' && bytes.length >= 24) return valid(u32(16), u32(20));
  if (type === 'jpg') {
    for (let at = 2; at + 9 < bytes.length;) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return valid(u16(at + 7), u16(at + 5));
      at += 2 + u16(at + 2);
    }
    return null;
  }
  if (type === 'webp' && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.subarray(12, 16));
    if (chunk === 'VP8 ') return valid(u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff);
    if (chunk === 'VP8L') {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return valid((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8X') return valid(le24(24) + 1, le24(27) + 1);
  }
  return null;
}
const u16le = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);

const toBase64 = (bytes) => {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};

async function download(url) {
  const response = await fetch(url, {headers: {accept: 'image/webp,image/png,image/jpeg;q=0.9', 'user-agent': USER_AGENT}, signal: AbortSignal.timeout(TIMEOUT_MS)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) { await response.body?.cancel(); throw new Error('too large'); }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('too large');
  const type = imageType(bytes);
  if (!type) throw new Error('not a JPEG, PNG or WebP image');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = [...digest.subarray(0, 9)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return {bytes, type, hash};
}

// ---------------------------------------------------------------------------- the repository

const READ = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: "refs/heads/main") { target { oid } }
    feed: object(expression: "main:${FEED_PATH}") { ... on Blob { text } }
    cache: object(expression: "main:${CACHE_DIR}") { ... on Tree { entries { name } } }
    archive: object(expression: "main:${ARCHIVE_PATH}") { ... on Blob { text } }
  }
}`;
const COMMIT = 'mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid url } } }';

export async function readHidden(env) {
  try {
    const list = JSON.parse(await env.FEEDS?.get(HIDDEN_KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((key) => typeof key === 'string') : []);
  } catch { return new Set(); }
}

/** The platforms switched off on the console: never fetched, never shown. */
export async function readHiddenPlatforms(env) {
  try {
    const list = JSON.parse(await env.FEEDS?.get(PLATFORMS_HIDDEN_KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((id) => PLATFORMS.includes(id)) : []);
  } catch { return new Set(); }
}

/** Shows a platform on the site again, or switches it off. The next refresh applies it. */
export async function setPlatformShown(env, platform, shown) {
  if (!PLATFORMS.includes(platform)) return {error: 'That platform isn’t part of the social feed.'};
  if (!env.FEEDS) return {error: 'The site has no storage for this setting.'};
  const hidden = await readHiddenPlatforms(env);
  if (shown) hidden.delete(platform); else hidden.add(platform);
  await env.FEEDS.put(PLATFORMS_HIDDEN_KEY, JSON.stringify([...hidden]));
  return {ok: true, platform, shown: Boolean(shown)};
}

/** One run. Returns a short line for the System page; throws only when nothing could be done. */
/**
 * Adds the feed's videos to the archive, with a thumbnail for each new one (and for an older one
 * still missing its thumbnail while its post is in the feed). Returns the files to commit.
 */
export async function archiveVideos(text, chosen, remotes, hidden, polledAt, {fetchImage = download, downloaded = new Map(), budget = MAX_THUMB_DOWNLOADS} = {}) {
  let before = {videos: []};
  try { before = JSON.parse(text ?? '{"videos":[]}'); } catch {}
  const {archive} = mergeVideos(before, chosen, {hidden, polledAt: before.polledAt ?? polledAt});
  const additions = [];
  let downloads = 0;
  for (const video of archive.videos) {
    if (video.thumbnail) continue;
    // The feed usually downloaded this post's image in the same run: those bytes are reused, and
    // only a fetch of its own counts against the run's image budget.
    // A video that has left the feed keeps no image address there, but YouTube serves every video's
    // poster at a fixed address, so a YouTube copy fills the gap on a later run.
    const youtube = video.posts.find((candidate) => candidate.platform === 'youtube' && /^[\w-]{11}$/.test(candidate.id));
    const post = video.posts.find((candidate) => downloaded.has(`${candidate.platform}:${candidate.id}`))
      ?? video.posts.find((candidate) => remotes.has(`${candidate.platform}:${candidate.id}`))
      ?? youtube;
    if (!post) continue;
    const key = `${post.platform}:${post.id}`;
    if (post === youtube && !remotes.has(key)) remotes.set(key, `https://i.ytimg.com/vi/${post.id}/hqdefault.jpg`);
    if (!downloaded.has(key)) {
      if (downloads >= budget) continue;
      downloads += 1;
    }
    try {
      const {bytes, type, hash} = downloaded.get(key) ?? await fetchImage(remotes.get(key));
      const file = `${post.platform}-${post.id}-${hash}.${type}`.replace(/[^\w.-]/g, '');
      additions.push({path: `${THUMB_DIR}/${file}`, contents: toBase64(bytes)});
      const size = imageSize(bytes, type);
      video.thumbnail = `${THUMB_PUBLIC}${file}`;
      video.thumbnailWidth = size?.width ?? null;
      video.thumbnailHeight = size?.height ?? null;
    } catch {}
  }
  const changed = JSON.stringify(before.videos ?? []) !== JSON.stringify(archive.videos);
  if (changed) {
    archive.polledAt = polledAt;
    additions.push({path: ARCHIVE_PATH, contents: toBase64(new TextEncoder().encode(`${JSON.stringify(archive, null, 2)}\n`))});
  }
  return {changed, additions, archive};
}

export async function refreshSocialFeed(env, now = Date.now(), {fetchers = FETCHERS} = {}) {
  if (!(await appConfigured(env))) return 'Waiting for the GitHub App on the Keys page.';
  const fullName = await repositoryFullName(env);
  const [owner, name] = fullName.split('/');
  const {repository} = await graphql(env, READ, {owner, name});
  const previous = JSON.parse(repository.feed?.text ?? '{"items":[]}');
  const previousItems = Array.isArray(previous.items) ? previous.items : [];
  const previousByKey = new Map(previousItems.map((item) => [itemKey(item), item]));
  const cacheFiles = new Set((repository.cache?.entries ?? []).map((entry) => entry.name));
  const hidden = await readHidden(env);
  const switchedOff = await readHiddenPlatforms(env);

  const sources = {};
  for (const platform of PLATFORMS) {
    const cached = previousItems.filter((item) => item.platform === platform);
    if (switchedOff.has(platform)) {
      sources[platform] = {ok: true, configured: previous.sources?.[platform]?.configured === true, off: true, count: 0, items: []};
      continue;
    }
    try {
      sources[platform] = resolveSource(await fetchers[platform](env), cached);
    } catch (failure) {
      sources[platform] = resolveSource({failure: scrub(failure?.message ?? failure)}, cached);
    }
  }

  const chosen = selectFeedItems(sources, hidden);
  const remotes = new Map(chosen.filter((item) => item.imageRemote).map((item) => [itemKey(item), item.imageRemote]));
  const downloaded = new Map();
  const additions = [];
  let downloads = 0;
  const imageNotes = [];
  for (const item of chosen) {
    const before = previousByKey.get(itemKey(item));
    const found = [item.image, before?.image].find((value) => typeof value === 'string' && value.startsWith(CACHE_PUBLIC) && cacheFiles.has(value.slice(CACHE_PUBLIC.length)));
    // An image committed before sizes were read (no width) is fetched again when there's room, so
    // every feed image ends up with its dimensions; until then it is kept as it is.
    const sized = found && (found !== before?.image || (before.imageWidth > 0 && before.imageHeight > 0));
    const kept = found && (sized || !item.imageRemote || downloads >= MAX_DOWNLOADS) ? found : null;
    if (kept) {
      const same = kept === before?.image;
      item.image = kept;
      item.imageWidth = same ? before.imageWidth ?? null : null;
      item.imageHeight = same ? before.imageHeight ?? null : null;
    } else if (item.imageRemote && downloads < MAX_DOWNLOADS) {
      downloads += 1;
      try {
        const {bytes, type, hash} = await download(item.imageRemote);
        downloaded.set(itemKey(item), {bytes, type, hash});
        const file = `${item.platform}-${hash}.${type}`;
        if (!cacheFiles.has(file)) additions.push({path: `${CACHE_DIR}/${file}`, contents: toBase64(bytes)});
        cacheFiles.add(file);
        const size = imageSize(bytes, type);
        item.image = `${CACHE_PUBLIC}${file}`;
        item.imageWidth = size?.width ?? null;
        item.imageHeight = size?.height ?? null;
      } catch (failure) {
        imageNotes.push(`${item.platform} image: ${normalizeText(failure?.message ?? failure, 60)}`);
        item.image = found ?? null;
        item.imageWidth = found ? before?.imageWidth ?? null : null;
        item.imageHeight = found ? before?.imageHeight ?? null : null;
      }
    } else {
      item.image = null;
    }
    if (!item.image) { item.imageWidth = null; item.imageHeight = null; }
    delete item.imageRemote;
    item.imageAlt = item.image ? `${LABELS[item.platform]} preview: ${normalizeText(item.title || item.text || 'creator post', 160)}` : '';
  }

  const today = new Date(now).toISOString().slice(0, 10);
  const output = {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    polledAt: today,
    itemCount: chosen.length,
    sources: Object.fromEntries(PLATFORMS.map((platform) => [platform, {
      ok: sources[platform].ok,
      configured: sources[platform].configured,
      shown: sources[platform].configured && !sources[platform].off,
      count: sources[platform].count,
      ...(sources[platform].error ? {error: sources[platform].error} : {})
    }])),
    items: chosen
  };
  const comparable = (value) => JSON.stringify({items: value.items, sources: value.sources});
  const videos = await archiveVideos(repository.archive?.text, chosen, remotes, hidden, today, {downloaded, budget: MAX_DOWNLOADS - downloads});
  const changed = comparable(previous) !== comparable(output) || videos.changed;
  if (!changed && previous.generatedAt) output.generatedAt = previous.generatedAt;
  const summary = PLATFORMS.map((platform) => `${platform} ${chosen.filter((item) => item.platform === platform).length}${sources[platform].ok ? '' : '!'}`).join(', ');
  if (!changed && previous.polledAt === today) return `No change (${summary}).${imageNotes.length ? ` ${imageNotes.join('; ')}.` : ''}`;

  const keep = new Set(chosen.map((item) => item.image).filter(Boolean).map((image) => image.slice(CACHE_PUBLIC.length)));
  const deletions = [...cacheFiles].filter((file) => file !== '.gitkeep' && !keep.has(file) && !additions.some((added) => added.path.endsWith(`/${file}`)))
    .map((file) => ({path: `${CACHE_DIR}/${file}`}));
  additions.push(...videos.additions);
  additions.push({path: FEED_PATH, contents: toBase64(new TextEncoder().encode(`${JSON.stringify(output, null, 2)}\n`))});
  await graphql(env, COMMIT, {input: {
    branch: {repositoryNameWithOwner: fullName, branchName: 'main'},
    message: {headline: changed ? 'Update latest social content' : 'Record the social feed poll', body: `From the site clock: ${summary}.`},
    fileChanges: {additions, deletions},
    expectedHeadOid: repository.ref.target.oid
  }});
  return `${changed ? 'Updated' : 'Recorded the poll'} (${summary}); ${additions.length - 1} new image${additions.length === 2 ? '' : 's'}, ${deletions.length} removed.${imageNotes.length ? ` ${imageNotes.join('; ')}.` : ''}`;
}

// ---------------------------------------------------------------------------- the console

const JOB = 'social-feed';
export const REFRESH_GAP_MS = 60000;
const HIDDEN_LIMIT = 200;

async function jobRow(env) {
  return await env.SITE_DB?.prepare('SELECT last_run_at, last_status, last_detail, next_run_at FROM jobs WHERE name = ?').bind(JOB).first().catch(() => null) ?? null;
}

/** What the console's Social feed page shows: the deployed feed, the job's last run and the hide list. */
export async function socialStatus(env) {
  let feed = null;
  try {
    const response = await env.ASSETS.fetch(new Request('https://akasammythepuppy.me/assets/data/social-feed.json'));
    if (response.ok) feed = await response.json();
  } catch {}
  const hidden = [...await readHidden(env)];
  const platformsHidden = [...await readHiddenPlatforms(env)];
  return {
    platformsHidden,
    polledAt: feed?.polledAt ?? null,
    generatedAt: feed?.generatedAt ?? null,
    sources: feed?.sources ?? {},
    items: (feed?.items ?? []).map((item) => ({
      key: itemKey(item), platform: item.platform, title: item.title, url: item.url, published: item.published, image: item.image ?? null
    })),
    hidden,
    job: await jobRow(env),
    appConfigured: await appConfigured(env)
  };
}

/** Runs the refresh now, at most once a minute, and records it like a clock run. */
export async function refreshNow(env, now = Date.now()) {
  const row = await jobRow(env);
  if (row?.last_run_at && now - Date.parse(row.last_run_at) < REFRESH_GAP_MS) return {error: 'The feed was refreshed less than a minute ago. Try again shortly.'};
  const at = new Date(now).toISOString();
  let status = 'ok';
  let detail;
  try { detail = await refreshSocialFeed(env, now); } catch (failure) { status = 'failed'; detail = scrub(failure?.message ?? failure); }
  await env.SITE_DB?.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at, last_run_at, last_status, last_detail) VALUES (?, 60, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET last_run_at = excluded.last_run_at, last_status = excluded.last_status, last_detail = excluded.last_detail`)
    .bind(JOB, new Date(now + 3600000).toISOString(), at, status, String(detail).slice(0, 200)).run().catch(() => {});
  return status === 'ok' ? {message: String(detail)} : {error: `The refresh failed: ${detail}`};
}

/** Adds a post to the hide list, or takes it off. The next refresh applies it. */
export async function setHidden(env, key, hide) {
  if (typeof key !== 'string' || !ITEM_KEY.test(key)) return {error: 'That isn’t a post from the feed.'};
  if (!env.FEEDS) return {error: 'The site has no storage for the hide list.'};
  const hidden = await readHidden(env);
  if (hide) hidden.add(key); else hidden.delete(key);
  if (hidden.size > HIDDEN_LIMIT) return {error: `The hide list holds at most ${HIDDEN_LIMIT} posts.`};
  await env.FEEDS.put(HIDDEN_KEY, JSON.stringify([...hidden]));
  return {ok: true, hidden: hide};
}
