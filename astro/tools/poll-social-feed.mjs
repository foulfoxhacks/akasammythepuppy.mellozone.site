#!/usr/bin/env node
/**
 * Build a balanced creator feed from TikTok, Instagram, Bluesky, and YouTube.
 *
 * - TikTok: official Display API (`video.list`) using OAuth user tokens.
 * - Instagram: official Instagram API for a Professional account.
 * - Bluesky: public `app.bsky.feed.getAuthorFeed` endpoint; no auth required.
 * - YouTube: official public channel RSS, limited to recent Shorts.
 * - Final previews are downloaded into assets/social-cache so visitors do not
 *   depend on expiring TikTok/Instagram CDN URLs.
 * - Rotating TikTok/Instagram tokens can be persisted as AES-256-GCM encrypted
 *   state when SOCIAL_FEED_STATE_KEY is configured as a GitHub secret.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { writeOptimizedCacheImage } from './image-cache.mjs';
import { PUBLIC_ROOT, recordFeedCheck } from './feed-contract.mjs';
import {activateReconnect} from './tiktok-grant.mjs';

export const ROOT = PUBLIC_ROOT;
const DATA_DIR = path.join(ROOT, 'assets', 'data');
const CACHE_DIR = path.join(ROOT, 'assets', 'social-cache');
const FEED_FILE = path.join(DATA_DIR, 'social-feed.json');
const STATE_FILE = path.join(DATA_DIR, 'social-token-state.enc.json');
const CACHE_PUBLIC_PREFIX = '/assets/social-cache/';

const FEED_LIMIT = clampInt(process.env.SOCIAL_FEED_LIMIT, 16, 4, 16);
const SOURCE_LIMIT = clampInt(process.env.SOCIAL_FEED_SOURCE_LIMIT, 12, 6, 20);
const BLUESKY_HANDLE = process.env.BLUESKY_HANDLE || 'akasammythepuppy.me';
const TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || 'akasammythepuppy';
const INSTAGRAM_API_VERSION = process.env.INSTAGRAM_API_VERSION || 'v25.0';
const INSTAGRAM_AUTH_MODE = String(process.env.INSTAGRAM_AUTH_MODE || 'auto').toLowerCase();
const YOUTUBE_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID || 'UCug0-yBZw7F7CXfIymeBrYQ';
const USER_AGENT = 'AKASammyThePuppy-SocialFeed/1.0 (+https://akasammythepuppy.me/)';

function clampInt(value, fallback, min, max) {
  const number = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function log(message) {
  console.log(`[social-feed] ${message}`);
}

function warn(message) {
  console.warn(`[social-feed] ${message}`);
}

function normalizeCachePublicPath(value) {
  const relative = String(value || '').replace(/^\/+/, '');
  if (!relative.startsWith('assets/social-cache/') || relative.includes('..')) return null;
  return `/${relative}`;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(file, value) {
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temp, file);
}

function parseStateKey(raw) {
  if (!raw) return null;
  const value = raw.trim();
  let key;
  if (/^[a-f0-9]{64}$/i.test(value)) key = Buffer.from(value, 'hex');
  else {
    try { key = Buffer.from(value, 'base64'); } catch { return null; }
  }
  if (key.length !== 32) throw new Error('SOCIAL_FEED_STATE_KEY must decode to exactly 32 bytes (64 hex characters is recommended).');
  return key;
}

async function loadEncryptedState(key) {
  if (!key) return {};
  const wrapper = await readJson(STATE_FILE, null);
  if (!wrapper?.iv || !wrapper?.tag || !wrapper?.data) return {};
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(wrapper.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(wrapper.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(wrapper.data, 'base64')),
      decipher.final()
    ]);
    return JSON.parse(plain.toString('utf8'));
  } catch (error) {
    throw new Error(`Unable to decrypt social token state: ${error.message}`);
  }
}

// Read-only handoff after the social poller has refreshed and persisted tokens.
// Metrics collection must never rotate tokens concurrently with the feed job.
export async function loadMediaKitTokens() {
  const state = await loadEncryptedState(parseStateKey(process.env.SOCIAL_FEED_STATE_KEY));
  return {tiktok:state.tiktok?.accessToken || process.env.TIKTOK_ACCESS_TOKEN || null,instagram:state.instagram?.accessToken || process.env.INSTAGRAM_ACCESS_TOKEN || null};
}

async function saveEncryptedState(key, state) {
  if (!key || !Object.keys(state).length) return false;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(state), 'utf8'), cipher.final()]);
  const wrapper = {
    version: 1,
    algorithm: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64')
  };
  await writeJsonAtomic(STATE_FILE, wrapper);
  return true;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {})
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options = {}, timeoutMs = 20000) {
  const response = await fetchWithTimeout(url, options, timeoutMs);
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; }
  catch { body = { raw: text.slice(0, 500) }; }
  if (!response.ok) {
    const detail = body?.error?.message || body?.error_description || body?.message || body?.error?.code || response.statusText;
    throw new Error(`${response.status} ${detail}`);
  }
  return body;
}

function normalizeText(value, max = 400) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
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
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return decodeXml(match?.[1] || '').trim();
}

function titleFromText(value, fallback, max = 95) {
  const text = normalizeText(value, max + 40);
  if (!text) return fallback;
  const first = text.split(/\n|(?<=[.!?])\s+/)[0] || text;
  return normalizeText(first, max);
}

function platformLabel(platform) {
  return ({
    tiktok: 'TikTok',
    instagram: 'Instagram',
    bluesky: 'Bluesky',
    youtube: 'YouTube'
  })[platform] || 'Creator post';
}

function isoFromUnixSeconds(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Date(number * 1000).toISOString() : null;
}

function itemKey(item) {
  return `${item.platform}:${item.id || item.url}`;
}

async function refreshTikTokToken(state) {
  const replacement=await activateReconnect(state,process.env);
  const clientKey = replacement?.clientKey || process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = replacement?.clientSecret || process.env.TIKTOK_CLIENT_SECRET;
  const refreshToken = state.tiktok?.refreshToken || process.env.TIKTOK_REFRESH_TOKEN;

  if (clientKey && clientSecret && refreshToken) {
    const form = new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken
    });
    const token = await fetchJson('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: form
    });
    state.tiktok = {
      ...(state.tiktok?.grantRevision?{grantRevision:state.tiktok.grantRevision}:{}),
      accessToken: token.access_token,
      refreshToken: token.refresh_token || refreshToken,
      refreshedAt: new Date().toISOString(),
      expiresIn: token.expires_in,
      refreshExpiresIn: token.refresh_expires_in
    };
    return token.access_token;
  }

  return state.tiktok?.accessToken || process.env.TIKTOK_ACCESS_TOKEN || null;
}

async function fetchTikTok(state) {
  const accessToken = await refreshTikTokToken(state);
  if (!accessToken) return { configured: false, items: [] };

  const fields = [
    'id', 'title', 'video_description', 'create_time', 'cover_image_url',
    'embed_link', 'share_url', 'duration'
  ].join(',');
  const payload = await fetchJson(`https://open.tiktokapis.com/v2/video/list/?fields=${encodeURIComponent(fields)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ max_count: Math.min(20, SOURCE_LIMIT) })
  });

  const videos = Array.isArray(payload?.data?.videos) ? payload.data.videos : [];
  return {
    configured: true,
    items: videos.map((video) => {
      const text = normalizeText(video.video_description || video.title || '', 500);
      const url = video.share_url || video.embed_link || `https://www.tiktok.com/@${TIKTOK_USERNAME}/video/${video.id}`;
      return {
        id: String(video.id),
        platform: 'tiktok',
        kind: 'video',
        title: titleFromText(video.title || text, 'TikTok video'),
        text,
        url,
        imageRemote: video.cover_image_url || null,
        published: isoFromUnixSeconds(video.create_time),
        duration: Number(video.duration) || null
      };
    }).filter((item) => item.url && item.published)
  };
}

async function maybeRefreshInstagramToken(state, keyConfigured) {
  const environmentToken = process.env.INSTAGRAM_ACCESS_TOKEN || null;
  let accessToken = environmentToken || state.instagram?.accessToken || null;
  if (!accessToken) return null;

  // A newly supplied GitHub secret must replace stale encrypted state. Previously,
  // an invalid persisted token always won, so rotating the secret could not repair
  // the feed without also deleting the state file.
  if (environmentToken && environmentToken !== state.instagram?.accessToken && keyConfigured) {
    state.instagram = { accessToken: environmentToken, refreshedAt: new Date().toISOString() };
  }

  const last = Date.parse(state.instagram?.refreshedAt || '');
  const ageDays = Number.isFinite(last) ? (Date.now() - last) / 86400000 : 0;
  const shouldRefresh = INSTAGRAM_AUTH_MODE === 'instagram' && keyConfigured && (process.env.INSTAGRAM_FORCE_REFRESH === '1' || ageDays >= 30);

  if (!shouldRefresh) {
    if (!state.instagram?.accessToken && keyConfigured) {
      state.instagram = { accessToken, refreshedAt: new Date().toISOString() };
    }
    return accessToken;
  }

  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', accessToken);
  const refreshed = await fetchJson(url);
  accessToken = refreshed.access_token || accessToken;
  state.instagram = {
    accessToken,
    refreshedAt: new Date().toISOString(),
    expiresIn: refreshed.expires_in || null
  };
  return accessToken;
}

async function fetchInstagram(state, keyConfigured) {
  const accessToken = await maybeRefreshInstagramToken(state, keyConfigured);
  if (!accessToken) return { configured: false, items: [] };

  const userId = process.env.INSTAGRAM_USER_ID || 'me';
  const endpointCandidates = [];
  if (INSTAGRAM_AUTH_MODE !== 'facebook') {
    endpointCandidates.push({ mode: 'instagram', url: new URL(`https://graph.instagram.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(userId)}/media`) });
  }
  if (INSTAGRAM_AUTH_MODE !== 'instagram' && userId !== 'me') {
    endpointCandidates.push({ mode: 'facebook', url: new URL(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(userId)}/media`) });
  }
  if (!endpointCandidates.length) {
    throw new Error('Instagram Facebook Login mode requires a numeric INSTAGRAM_USER_ID.');
  }

  let payload = null;
  const failures = [];
  for (const candidate of endpointCandidates) {
    candidate.url.searchParams.set('fields', 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,username');
    candidate.url.searchParams.set('limit', String(Math.min(25, SOURCE_LIMIT)));
    candidate.url.searchParams.set('access_token', accessToken);
    try {
      payload = await fetchJson(candidate.url);
      log(`instagram: authenticated through ${candidate.mode} login`);
      break;
    } catch (error) {
      failures.push(`${candidate.mode}: ${error.message}`);
    }
  }
  if (!payload) {
    throw new Error(`all supported login modes failed (${failures.join('; ')}). Rotate INSTAGRAM_ACCESS_TOKEN and verify INSTAGRAM_USER_ID/INSTAGRAM_AUTH_MODE.`);
  }
  const media = Array.isArray(payload?.data) ? payload.data : [];

  const items = media.map((entry) => {
    const text = normalizeText(entry.caption || '', 500);
    const isVideo = String(entry.media_type || '').toUpperCase() === 'VIDEO';
    return {
      id: String(entry.id),
      platform: 'instagram',
      kind: isVideo ? 'video' : 'post',
      title: titleFromText(text, isVideo ? 'Instagram Reel' : 'Instagram post'),
      text,
      url: entry.permalink,
      imageRemote: (isVideo ? entry.thumbnail_url : entry.media_url) || entry.thumbnail_url || entry.media_url || null,
      published: entry.timestamp || null,
      author: entry.username || 'akasammythepuppy'
    };
  }).filter((item) => item.url && item.published);

  items.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return { configured: true, items };
}

async function fetchYouTube() {
  const url = new URL('https://www.youtube.com/feeds/videos.xml');
  url.searchParams.set('channel_id', YOUTUBE_CHANNEL_ID);
  const response = await fetchWithTimeout(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const xml = await response.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]);
  const items = entries.map((entry) => {
    const videoId = xmlText(entry, 'yt:videoId');
    const link = entry.match(/<link\s+rel="alternate"\s+href="([^"]+)"\s*\/>/i)?.[1] || '';
    if (!videoId || !/youtube\.com\/shorts\//i.test(link)) return null;
    const title = normalizeText(xmlText(entry, 'title'), 160);
    const description = normalizeText(xmlText(entry, 'media:description'), 500);
    const thumbnail = entry.match(/<media:thumbnail\s+url="([^"]+)"/i)?.[1] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      id: videoId,
      platform: 'youtube',
      kind: 'video',
      title: titleFromText(title, 'YouTube Short'),
      text: description || title,
      url: decodeXml(link),
      imageRemote: decodeXml(thumbnail),
      published: xmlText(entry, 'published') || null,
      author: 'Sammy The Femboy Puppy'
    };
  }).filter((item) => item?.url && item?.published);
  return { configured: true, items };
}

function extractBlueskyImage(embed) {
  if (!embed || typeof embed !== 'object') return null;
  if (Array.isArray(embed.images) && embed.images[0]) return embed.images[0].thumb || embed.images[0].fullsize || null;
  if (embed.thumbnail) return embed.thumbnail;
  if (embed.external?.thumb) return embed.external.thumb;
  if (embed.media) return extractBlueskyImage(embed.media);
  return null;
}

async function fetchBluesky() {
  const url = new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed');
  url.searchParams.set('actor', BLUESKY_HANDLE);
  url.searchParams.set('filter', 'posts_no_replies');
  url.searchParams.set('limit', String(Math.min(100, SOURCE_LIMIT)));
  const payload = await fetchJson(url);
  const feed = Array.isArray(payload?.feed) ? payload.feed : [];

  const items = feed
    .filter((entry) => !entry.reason)
    .map((entry) => {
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
        imageRemote: extractBlueskyImage(post.embed),
        published: record.createdAt || post.indexedAt || null,
        author: handle
      };
    })
    .filter((item) => item?.url && item?.published);

  items.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return { configured: true, items };
}

async function downloadPreview(item, previousItem) {
  const previousPath = normalizeCachePublicPath(item.image) || normalizeCachePublicPath(previousItem?.image);
  if (previousPath) {
    const existing = path.join(ROOT, previousPath.slice(1));
    try {
      await fs.access(existing);
      const width = Number(item.imageWidth || previousItem?.imageWidth);
      const height = Number(item.imageHeight || previousItem?.imageHeight);
      if (previousPath.endsWith('.webp') && width > 0 && height > 0) {
        return { image: previousPath, imageWidth: width, imageHeight: height };
      }
      return writeOptimizedCacheImage(await fs.readFile(existing), {
        directory: CACHE_DIR,
        publicPrefix: CACHE_PUBLIC_PREFIX,
        filenamePrefix: item.platform,
        maxWidth: 960,
        maxHeight: 960,
        quality: 80
      });
    } catch {}
  }

  if (!item.imageRemote) return null;
  try {
    const response = await fetchWithTimeout(item.imageRemote, { headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' } }, 25000);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > 8_000_000) throw new Error('preview image exceeds 8 MB');
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > 8_000_000) throw new Error('preview image exceeds 8 MB');
    return writeOptimizedCacheImage(data, {
      directory: CACHE_DIR,
      publicPrefix: CACHE_PUBLIC_PREFIX,
      filenamePrefix: item.platform,
      maxWidth: 960,
      maxHeight: 960,
      quality: 80
    });
  } catch (error) {
    warn(`${item.platform} preview download failed: ${error.message}`);
    return null;
  }
}

async function cleanPreviewCache(keepPaths) {
  const keep = new Set(keepPaths.filter(Boolean).map((value) => path.basename(value)));
  for (const entry of await fs.readdir(CACHE_DIR, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (entry.name === '.gitkeep') continue;
    if (!keep.has(entry.name)) await fs.rm(path.join(CACHE_DIR, entry.name), { force: true });
  }
}

export async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });

  const previous = await readJson(FEED_FILE, { items: [] });
  const previousItems = Array.isArray(previous.items) ? previous.items : [];
  const previousByKey = new Map(previousItems.map((item) => [itemKey(item), item]));
  const stateKey = parseStateKey(process.env.SOCIAL_FEED_STATE_KEY);
  const state = await loadEncryptedState(stateKey);

  const sourceResults = {};
  const fetchers = {
    tiktok: () => fetchTikTok(state),
    instagram: () => fetchInstagram(state, Boolean(stateKey)),
    bluesky: () => fetchBluesky(),
    youtube: () => fetchYouTube()
  };

  for (const [platform, fetcher] of Object.entries(fetchers)) {
    try {
      const result = await fetcher();
      sourceResults[platform] = { ok: true, configured: result.configured, count: result.items.length };
      if (!result.configured) {
        log(`${platform}: not configured; preserving cached items if present`);
        sourceResults[platform].items = previousItems.filter((item) => item.platform === platform);
      } else {
        sourceResults[platform].items = result.items;
        log(`${platform}: fetched ${result.items.length} item(s)`);
      }
    } catch (error) {
      warn(`${platform}: ${error.message}; preserving cached items`);
      const cached = previousItems.filter((item) => item.platform === platform);
      sourceResults[platform] = { ok: false, configured: true, count: cached.length, error: error.message, items: cached };
    }
  }

  const merged = Object.values(sourceResults)
    .flatMap((result) => result.items || [])
    .filter((item) => item?.url && item?.published)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  // Preserve up to four items per source before filling any remaining capacity.
  // The categorized Work panels therefore cannot be crowded out by whichever
  // platform happened to publish most recently, while the homepage still gets
  // one newest card from every available source.
  const unique = [];
  const seen = new Set();
  for (const platform of ['tiktok', 'instagram', 'bluesky', 'youtube']) {
    for (const item of merged.filter((candidate) => candidate.platform === platform).slice(0, 4)) {
      const key = itemKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(item);
    }
  }
  for (const item of merged) {
    if (unique.length >= FEED_LIMIT) break;
    const key = itemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  unique.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  for (const item of unique) {
    const previousItem = previousByKey.get(itemKey(item));
    const preview = await downloadPreview(item, previousItem);
    item.image = preview?.image || null;
    item.imageWidth = preview?.imageWidth || null;
    item.imageHeight = preview?.imageHeight || null;
    delete item.imageRemote;
    item.imageAlt = item.image
      ? `${platformLabel(item.platform)} preview: ${normalizeText(item.title || item.text || 'creator post', 160)}`
      : '';
  }

  await cleanPreviewCache(unique.map((item) => item.image));

  const output = {
    version: 1,
    generatedAt: new Date().toISOString(),
    itemCount: unique.length,
    sources: Object.fromEntries(Object.entries(sourceResults).map(([platform, result]) => [platform, {
      ok: result.ok,
      configured: result.configured,
      count: result.count,
      ...(result.error ? { error: result.error } : {})
    }])),
    items: unique
  };

  // Preserve the last content-change date when only the polling time changed.
  const comparable = value => JSON.stringify({items:value.items, sources:value.sources});
  const changed = comparable(previous) !== comparable(output);
  if (changed) await writeJsonAtomic(FEED_FILE, output);
  await saveEncryptedState(stateKey, state);
  const healthy = Object.values(sourceResults).every(result => result.ok && result.configured);
  const detail = ['tiktok', 'instagram', 'bluesky', 'youtube'].map(platform => `${platform} ${unique.filter(item => item.platform === platform).length}`).join(', ');
  await recordFeedCheck('social', {healthy, changed, detail});

  if (!stateKey && (process.env.TIKTOK_REFRESH_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN)) {
    warn('SOCIAL_FEED_STATE_KEY is not configured. Feed generation works, but rotated/refreshed tokens cannot be persisted automatically.');
  }

  log(`wrote ${unique.length} item(s) to ${path.relative(ROOT, FEED_FILE)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => {
  console.error(`[social-feed] fatal: ${error.stack || error.message}`);
  process.exitCode = 1;
});
