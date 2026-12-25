#!/usr/bin/env node
/**
 * Build a balanced creator feed from TikTok, Instagram, Bluesky, and YouTube.
 *
 * - TikTok: official Display API (`video.list`) using OAuth user tokens.
 * - Instagram: official Instagram API for a Professional account.
 * - Bluesky: public `app.bsky.feed.getAuthorFeed` endpoint; no auth required.
 * - YouTube: official Data API with YOUTUBE_API_KEY, falling back to the public channel RSS.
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
import {adminGrant,adminAccessToken} from './platform-grants.mjs';
import { toolFetch } from './lib/http.mjs';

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
const INSTAGRAM_API_VERSION = process.env.INSTAGRAM_API_VERSION || 'v26.0';
const INSTAGRAM_AUTH_MODE = String(process.env.INSTAGRAM_AUTH_MODE || 'auto').toLowerCase();
const YOUTUBE_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID || 'UCug0-yBZw7F7CXfIymeBrYQ';
const YOUTUBE_API_ITEMS = 15;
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
// The admin grant store is preferred where it is configured, because it holds the credential
// that was consented with the right scopes; the encrypted state and the raw Actions secrets stay
// as the fallback so metrics collection still works when the store is unreachable.
export async function loadMediaKitTokens() {
  const state = await loadEncryptedState(parseStateKey(process.env.SOCIAL_FEED_STATE_KEY));
  const fromAdmin = Object.fromEntries(await Promise.all(['tiktok', 'instagram', 'twitch', 'kick']
    .map(async (platform) => [platform, await adminGrant(platform, process.env, fetch, warn)])));
  return {
    tiktok: fromAdmin.tiktok?.accessToken || state.tiktok?.accessToken || process.env.TIKTOK_ACCESS_TOKEN || null,
    instagram: fromAdmin.instagram?.accessToken || state.instagram?.accessToken || process.env.INSTAGRAM_ACCESS_TOKEN || null,
    instagramUserId: fromAdmin.instagram?.accountId || process.env.INSTAGRAM_USER_ID || null,
    instagramAuthMode: fromAdmin.instagram ? (fromAdmin.instagram.tokenType === 'INSTAGRAM_LOGIN' ? 'instagram' : 'facebook') : INSTAGRAM_AUTH_MODE,
    twitch: fromAdmin.twitch?.accessToken || process.env.TWITCH_ACCESS_TOKEN || null,
    kick: fromAdmin.kick?.accessToken || process.env.KICK_ACCESS_TOKEN || null
  };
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

// Statuses that mean "ask again", as opposed to a credential or request problem. A single
// transient 503 from TikTok or Instagram used to drop that platform to its cached items for a
// whole hour and report the source as failed; 401, 403 and 400 are not retried because repeating
// them cannot help.
const RETRY_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const ATTEMPTS = clampInt(process.env.SOCIAL_FEED_ATTEMPTS, 3, 1, 5);

function retryDelay(response, attempt) {
  const after = Number.parseFloat(response?.headers.get('retry-after') || '');
  if (Number.isFinite(after) && after > 0 && after <= 10) return after * 1000;
  return 500 * attempt;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let wait = 0;
    try {
      const response = await toolFetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          ...(options.headers || {})
        }
      });
      if (attempt === ATTEMPTS || !RETRY_STATUSES.has(response.status)) return response;
      lastError = new Error(`${response.status} ${response.statusText}`);
      wait = retryDelay(response, attempt);
      await response.body?.cancel().catch(() => {});
      warn(`${new URL(url).host} answered ${response.status}; retrying (${attempt}/${ATTEMPTS - 1})`);
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      lastError = error;
      wait = 500 * attempt;
      warn(`${new URL(url).host} request failed (${error.message}); retrying (${attempt}/${ATTEMPTS - 1})`);
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  throw lastError;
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

// Whole characters (code points) only, so an emoji is never cut in half (worker/src/social-feed.js).
export function normalizeText(value, max = 400) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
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

// Credential problems that do not fail a fetch today but will stop the feed on a known date.
// They are reported through the run receipt so the hourly workflow can go red before a
// platform silently falls back to its cache forever. Never add credential material here.
const credentialConcerns = [];
function noteCredentialConcern(message) {
  if (!credentialConcerns.includes(message)) credentialConcerns.push(message);
  warn(message);
}

// A TikTok refresh token is itself finite. Once it lapses, every hourly run throws, every run
// quietly serves the cached videos, and only the Actions log says why.
function reviewTikTokGrant(state) {
  const issued = Date.parse(state.tiktok?.refreshedAt || '');
  const lifetime = Number(state.tiktok?.refreshExpiresIn);
  if (!Number.isFinite(issued) || !Number.isFinite(lifetime) || lifetime <= 0) return;
  const daysLeft = (issued + lifetime * 1000 - Date.now()) / 86400000;
  if (daysLeft <= 0) noteCredentialConcern('tiktok: the refresh token has expired; stage a new grant through TIKTOK_RECONNECT_BUNDLE');
  else if (daysLeft <= 14) noteCredentialConcern(`tiktok: the refresh token expires in ${Math.floor(daysLeft)} day(s); stage a new grant through TIKTOK_RECONNECT_BUNDLE`);
}

async function refreshTikTokToken(state) {
  // A grant connected on /admin/ has already been scope- and identity-checked, and the Worker
  // refreshes it, so it is preferred over the reconnect bundle and the raw secrets below.
  const administered = await adminAccessToken('tiktok', process.env, fetch, warn);
  if (administered) return administered;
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
    reviewTikTokGrant(state);
    return token.access_token;
  }

  const fallback = state.tiktok?.accessToken || process.env.TIKTOK_ACCESS_TOKEN || null;
  if (fallback) {
    // A bare access token lasts 24 hours and cannot be renewed, so this path is a feed that is
    // already a day from going stale.
    noteCredentialConcern('tiktok: no refresh credentials available, so the access token cannot be renewed when it expires');
  }
  reviewTikTokGrant(state);
  return fallback;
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
  const administered = await adminGrant('instagram', process.env, fetch, warn);
  if (administered) {
    return {accessToken: administered.accessToken, accountId: administered.accountId, mode: 'facebook'};
  }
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
  const recordedExpiry = Number(state.instagram?.expiresIn);
  const daysLeft = Number.isFinite(last) && Number.isFinite(recordedExpiry)
    ? (last + recordedExpiry * 1000 - Date.now()) / 86400000
    : null;
  // A long-lived Instagram token expires 60 days after it was issued and can only be extended
  // while it is still valid. This gate used to require INSTAGRAM_AUTH_MODE === 'instagram', but
  // the workflow leaves that variable unset, so the default 'auto' meant the refresh branch was
  // unreachable and the token expired permanently on day 60. Refresh for every mode except
  // Facebook login, whose tokens use a different endpoint.
  const shouldRefresh = INSTAGRAM_AUTH_MODE !== 'facebook' && keyConfigured
    && (process.env.INSTAGRAM_FORCE_REFRESH === '1' || ageDays >= 30 || (daysLeft !== null && daysLeft <= 20));

  if (!shouldRefresh) {
    if (!state.instagram?.accessToken && keyConfigured) {
      state.instagram = { accessToken, refreshedAt: new Date().toISOString() };
    }
    return {accessToken, accountId: process.env.INSTAGRAM_USER_ID || null, mode: INSTAGRAM_AUTH_MODE};
  }

  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', accessToken);
  try {
    const refreshed = await fetchJson(url);
    accessToken = refreshed.access_token || accessToken;
    state.instagram = {
      accessToken,
      refreshedAt: new Date().toISOString(),
      expiresIn: refreshed.expires_in || null
    };
    log(`instagram: access token extended${refreshed.expires_in ? ` for ${Math.round(refreshed.expires_in / 86400)} day(s)` : ''}`);
  } catch (error) {
    // An unextendable token may still be a working token: a Facebook-login credential under
    // 'auto', or a refresh attempted too soon after issue. Keep polling with what we have
    // rather than losing the platform, and let the media request decide.
    warn(`instagram: token extension failed (${error.message}); continuing with the current token`);
  }
  return {accessToken, accountId: process.env.INSTAGRAM_USER_ID || null, mode: INSTAGRAM_AUTH_MODE};
}

async function fetchInstagram(state, keyConfigured) {
  const credential = await maybeRefreshInstagramToken(state, keyConfigured);
  if (!credential?.accessToken) return { configured: false, items: [] };

  const {accessToken} = credential;
  const mode = credential.mode || INSTAGRAM_AUTH_MODE;
  const userId = credential.accountId || process.env.INSTAGRAM_USER_ID || 'me';
  const endpointCandidates = [];
  if (mode !== 'facebook') {
    endpointCandidates.push({ mode: 'instagram', url: new URL(`https://graph.instagram.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(userId)}/media`) });
  }
  if (mode !== 'instagram' && userId !== 'me') {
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

function youtubeItem({ videoId, link, title: rawTitle, description: rawDescription, thumbnail, published }) {
  const title = normalizeText(rawTitle, 160);
  const description = normalizeText(rawDescription, 500);
  const short = /\/shorts\//i.test(link);
  return {
    id: videoId,
    platform: 'youtube',
    kind: 'video',
    format: short ? 'short' : 'upload',
    title: titleFromText(title, short ? 'YouTube Short' : 'YouTube video'),
    text: description || title,
    url: link,
    imageRemote: thumbnail,
    published,
    author: 'Sammy The Femboy Puppy'
  };
}

// The Data API is the primary source: from late October 2026 the public feed below answered 404 or
// 500 to more than half of all polls, for YouTube's own channel as well. A poll costs three of the
// key's 10,000 daily quota units.
async function fetchYouTubeFromApi(key) {
  const root = 'https://www.googleapis.com/youtube/v3/';
  const auth = `&key=${encodeURIComponent(key)}`;
  const channel = YOUTUBE_CHANNEL_ID.slice(2);
  const playlist = (prefix, maxResults) => `${root}playlistItems?part=contentDetails&maxResults=${maxResults}&playlistId=${prefix}${channel}${auth}`;
  const ids = (await fetchJson(playlist('UU', YOUTUBE_API_ITEMS))).items
    ?.map((entry) => entry.contentDetails?.videoId)
    .filter((id) => /^[\w-]{11}$/.test(id ?? ''));
  if (!ids?.length) throw new Error('no uploads in the channel playlist');
  const videos = (await fetchJson(`${root}videos?part=snippet&id=${ids.join(',')}${auth}`)).items;
  if (!Array.isArray(videos)) throw new Error('no video details');
  // UUSH is the channel's Shorts playlist. It is undocumented, so losing it costs only the /shorts/
  // address: a Short opens at /watch as well.
  const shorts = await fetchJson(playlist('UUSH', 50))
    .then((list) => new Set(list.items?.map((entry) => entry.contentDetails?.videoId)))
    .catch(() => new Set());
  const items = videos.map((video) => {
    if (video.snippet?.channelId !== YOUTUBE_CHANNEL_ID) throw new Error('a video from another channel');
    return youtubeItem({
      videoId: video.id,
      link: shorts.has(video.id) ? `https://www.youtube.com/shorts/${video.id}` : `https://www.youtube.com/watch?v=${video.id}`,
      title: video.snippet.title,
      description: video.snippet.description,
      thumbnail: video.snippet.thumbnails?.high?.url || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
      published: video.snippet.publishedAt || null
    });
  }).filter((item) => item.published);
  return { configured: true, items };
}

async function fetchYouTubeFromFeed() {
  const url = new URL('https://www.youtube.com/feeds/videos.xml');
  url.searchParams.set('channel_id', YOUTUBE_CHANNEL_ID);
  const response = await fetchWithTimeout(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const xml = await response.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]);
  // The channel feed mixes Shorts (/shorts/<id>) with ordinary uploads (/watch?v=<id>). This
  // used to require /shorts/ in the link, so every full-length upload was discarded and YouTube
  // reported a successful fetch of zero items — a platform silently missing from the site.
  const items = entries.map((entry) => {
    const videoId = xmlText(entry, 'yt:videoId');
    const link = entry.match(/<link\s+rel="alternate"\s+href="([^"]+)"\s*\/>/i)?.[1] || '';
    if (!videoId || !/youtube\.com\//i.test(link)) return null;
    const thumbnail = entry.match(/<media:thumbnail\s+url="([^"]+)"/i)?.[1] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return youtubeItem({
      videoId,
      link: decodeXml(link),
      title: xmlText(entry, 'title'),
      description: xmlText(entry, 'media:description'),
      thumbnail: decodeXml(thumbnail),
      published: xmlText(entry, 'published') || null
    });
  }).filter((item) => item?.url && item?.published);
  return { configured: true, items };
}

// A failure message is published in social-feed.json, so the key is taken out of it.
export async function fetchYouTube() {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return fetchYouTubeFromFeed();
  try {
    return await fetchYouTubeFromApi(key);
  } catch (error) {
    const reason = String(error.message).replaceAll(key, '[key]');
    warn(`YouTube API failed (${reason}); trying the public feed`);
    try {
      return await fetchYouTubeFromFeed();
    } catch (feedError) {
      throw new Error(`API: ${reason}; feed: ${feedError.message}`);
    }
  }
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

// Decides what one platform contributes this run, given what it just returned and what the
// published feed already holds. Exported so each branch is testable without the network: the
// empty-result branch below is the one that used to delete a platform from the site silently.
export function resolveSource(result, cached = []) {
  if (result?.failure) {
    return { ok: false, configured: true, count: cached.length, error: `${result.failure}; cached items preserved`, items: cached };
  }
  if (!result.configured) {
    return { ok: true, configured: false, count: cached.length, items: cached };
  }
  // An authorized call that returns nothing is not the same as an account with nothing in it.
  // This used to overwrite the platform's cached entries with an empty list while reporting ok,
  // so a scope change or an upstream hiccup removed a platform from the home page and from the
  // Work page panels without failing anything.
  if (!result.items.length && cached.length) {
    return {
      ok: false,
      configured: true,
      count: cached.length,
      error: `upstream returned no items while ${cached.length} are cached; keeping the cache`,
      items: cached
    };
  }
  return { ok: true, configured: true, count: result.items.length, items: result.items };
}

// Keeps up to four items per source before filling any remaining capacity, so the categorized
// Work panels cannot be crowded out by whichever platform posted most recently.
export function selectFeedItems(sourceResults, limit = FEED_LIMIT) {
  const merged = Object.values(sourceResults)
    .flatMap((result) => result.items || [])
    .filter((item) => item?.url && item?.published)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  const unique = [];
  const seen = new Set();
  const take = (item) => {
    const key = itemKey(item);
    if (seen.has(key)) return;
    seen.add(key);
    unique.push(item);
  };

  for (const platform of ['tiktok', 'instagram', 'bluesky', 'youtube']) {
    merged.filter((candidate) => candidate.platform === platform).slice(0, 4).forEach(take);
  }
  for (const item of merged) {
    if (unique.length >= limit) break;
    take(item);
  }
  unique.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return unique;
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
    const cached = previousItems.filter((item) => item.platform === platform);
    try {
      sourceResults[platform] = resolveSource(await fetcher(), cached);
    } catch (error) {
      sourceResults[platform] = resolveSource({ failure: error.message }, cached);
    }
    const state = sourceResults[platform];
    if (state.ok) log(`${platform}: ${state.configured ? `fetched ${state.count} item(s)` : 'not configured; preserving cached items if present'}`);
    else warn(`${platform}: ${state.error}`);
  }

  const unique = selectFeedItems(sourceResults);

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

  const now = new Date();
  const output = {
    version: 1,
    // generatedAt moves only when the content or a source's state moves, so it is a
    // last-change date and not evidence that the poller ran. polledAt is that evidence,
    // rounded to the UTC day: a quiet week commits one line instead of 168, and a run that
    // stops reaching this file becomes visible in Git and to check:freshness.
    generatedAt: now.toISOString(),
    polledAt: now.toISOString().slice(0, 10),
    itemCount: unique.length,
    sources: Object.fromEntries(Object.entries(sourceResults).map(([platform, result]) => [platform, {
      ok: result.ok,
      configured: result.configured,
      count: result.count,
      ...(result.error ? { error: result.error } : {})
    }])),
    items: unique
  };

  // Preserve the last content-change date when only the polling day changed.
  const comparable = value => JSON.stringify({items: value.items, sources: value.sources});
  const contentChanged = comparable(previous) !== comparable(output);
  if (!contentChanged && previous.generatedAt) output.generatedAt = previous.generatedAt;
  if (contentChanged || previous.polledAt !== output.polledAt) await writeJsonAtomic(FEED_FILE, output);
  await saveEncryptedState(stateKey, state);
  const sourcesHealthy = Object.values(sourceResults).every(result => result.ok && result.configured);
  const healthy = sourcesHealthy && credentialConcerns.length === 0;
  const detail = ['tiktok', 'instagram', 'bluesky', 'youtube'].map(platform => `${platform} ${unique.filter(item => item.platform === platform).length}`).join(', ');
  // Only the item counts reach the public changelog. Credential expiry is operational detail
  // and stays in the private run receipt.
  await recordFeedCheck('social', {healthy, changed: contentChanged, detail, concerns: credentialConcerns});

  if (!stateKey && (process.env.TIKTOK_REFRESH_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN)) {
    warn('SOCIAL_FEED_STATE_KEY is not configured. Feed generation works, but rotated/refreshed tokens cannot be persisted automatically.');
  }

  log(`wrote ${unique.length} item(s) to ${path.relative(ROOT, FEED_FILE)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => {
  console.error(`[social-feed] fatal: ${error.stack || error.message}`);
  process.exitCode = 1;
});
