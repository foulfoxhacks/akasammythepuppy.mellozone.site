#!/usr/bin/env node
/**
 * Cache the latest public Mello Zone blog entries for the creator-site community page.
 *
 * Primary source: JSON Feed 1.x at https://mellozone.site/blog/feed.json
 * Fallback source: RSS at https://mellozone.site/blog/feed.xml
 *
 * The visitor-facing page reads only assets/data/mellozone-blog.json. Article hero
 * images are cached only when the image itself is served from a mellozone.site host.
 * This keeps the page independent of browser CORS and avoids copying arbitrary
 * third-party media referenced by editorial articles.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { writeOptimizedCacheImage } from './image-cache.mjs';
import { PUBLIC_ROOT, recordFeedCheck } from './feed-contract.mjs';
import { toolFetch } from './lib/http.mjs';

export const ROOT = PUBLIC_ROOT;
const DATA_DIR = path.join(ROOT, 'assets', 'data');
const CACHE_DIR = path.join(ROOT, 'assets', 'community-cache');
const OUTPUT_FILE = path.join(DATA_DIR, 'mellozone-blog.json');

const JSON_FEED_URL = process.env.MELLOZONE_JSON_FEED || 'https://mellozone.site/blog/feed.json';
const RSS_FEED_URL = process.env.MELLOZONE_RSS_FEED || 'https://mellozone.site/blog/feed.xml';
const ITEM_LIMIT = clampInt(process.env.MELLOZONE_BLOG_LIMIT, 6, 3, 12);
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 7 * 1024 * 1024;
const USER_AGENT = 'AKASammyThePuppy-CommunityFeed/1.0 (+https://akasammythepuppy.me/community/)';

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function log(message) { console.log(`[community-feed] ${message}`); }
function warn(message) { console.warn(`[community-feed] ${message}`); }

async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch { return fallback; }
}

async function writeJsonAtomic(file, value) {
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temp, file);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await toolFetch(url, {
      ...options,
      redirect: 'follow',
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

async function fetchTextLimited(url, accept) {
  const response = await fetchWithTimeout(url, { headers: { Accept: accept } });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  if (!isMelloHost(response.url)) throw new Error(`feed redirected outside mellozone.site: ${response.url}`);
  const length = Number(response.headers.get('content-length') || 0);
  if (length && length > MAX_FEED_BYTES) throw new Error(`feed exceeds ${MAX_FEED_BYTES} bytes`);
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_FEED_BYTES) throw new Error(`decoded feed exceeds ${MAX_FEED_BYTES} bytes`);
  return text;
}

function isMelloHost(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'mellozone.site' || host.endsWith('.mellozone.site');
  } catch { return false; }
}

function resolveUrl(value, base = 'https://mellozone.site/') {
  if (!value) return null;
  try { return new URL(String(value).trim(), base).toString(); }
  catch { return null; }
}

function decodeEntities(value = '') {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '
  };
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

function stripHtml(value = '') {
  return decodeEntities(String(value))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(value = '', max = 420) {
  const text = stripHtml(value).replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function normalizeDate(value) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function estimateReadingTime(text) {
  const words = stripHtml(text).split(/\s+/).filter(Boolean).length;
  if (!words) return null;
  return `${Math.max(1, Math.round(words / 225))} min read`;
}

function firstHtmlImage(html, base) {
  const match = String(html || '').match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  return match ? resolveUrl(decodeEntities(match[1]), base) : null;
}

function jsonFeedImage(item, base) {
  const attachment = Array.isArray(item.attachments)
    ? item.attachments.find((entry) => /^image\//i.test(entry?.mime_type || '') && entry?.url)
    : null;
  return resolveUrl(
    item.image || item.banner_image || attachment?.url || firstHtmlImage(item.content_html, base),
    base
  );
}

function normalizeJsonFeed(payload) {
  if (!payload || !Array.isArray(payload.items)) throw new Error('JSON Feed has no items array');
  return payload.items.map((item) => {
    const url = resolveUrl(item.url || item.external_url || item.id, JSON_FEED_URL);
    if (!url || !isMelloHost(url)) return null;
    const fullText = item.content_text || stripHtml(item.content_html || '');
    const summary = cleanText(item.summary || fullText, 360);
    const tags = Array.isArray(item.tags) ? item.tags.map((tag) => cleanText(tag, 70)).filter(Boolean).slice(0, 5) : [];
    const category = cleanText(item.category || item._category || tags.slice(0, 2).join(' / '), 110) || 'Mello Zone Blog';
    const readingTime = cleanText(item.reading_time || item.readingTime || item._reading_time || '', 40) || estimateReadingTime(fullText);
    return {
      id: String(item.id || url),
      title: cleanText(item.title || 'Mello Zone article', 180),
      url,
      summary,
      category,
      tags,
      published: normalizeDate(item.date_published || item.date_modified),
      modified: normalizeDate(item.date_modified),
      readingTime,
      imageRemote: jsonFeedImage(item, url),
      imageAlt: cleanText(item.image_alt || item._image_alt || '', 180)
    };
  }).filter(Boolean);
}

function tagValue(block, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? decodeEntities(match[1]).trim() : '';
}

function attrValue(block, tagPattern, attr) {
  const match = block.match(new RegExp(`<${tagPattern}\\b[^>]*\\b${attr}=["']([^"']+)["'][^>]*>`, 'i'));
  return match ? decodeEntities(match[1]).trim() : '';
}

function normalizeRss(xml) {
  const blocks = [...String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((match) => match[1]);
  if (!blocks.length) throw new Error('RSS feed has no item elements');
  return blocks.map((block, index) => {
    const url = resolveUrl(tagValue(block, 'link') || tagValue(block, 'guid'), RSS_FEED_URL);
    if (!url || !isMelloHost(url)) return null;
    const description = tagValue(block, 'description') || tagValue(block, 'content:encoded');
    const categories = [...block.matchAll(/<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi)]
      .map((match) => cleanText(match[1], 70)).filter(Boolean).slice(0, 5);
    const imageRemote = resolveUrl(
      attrValue(block, 'media:content', 'url') || attrValue(block, 'enclosure', 'url') || firstHtmlImage(description, url),
      url
    );
    return {
      id: tagValue(block, 'guid') || url || String(index),
      title: cleanText(tagValue(block, 'title') || 'Mello Zone article', 180),
      url,
      summary: cleanText(description, 360),
      category: categories.slice(0, 2).join(' / ') || 'Mello Zone Blog',
      tags: categories,
      published: normalizeDate(tagValue(block, 'pubDate') || tagValue(block, 'dc:date')),
      modified: null,
      readingTime: estimateReadingTime(tagValue(block, 'content:encoded') || description),
      imageRemote,
      imageAlt: ''
    };
  }).filter(Boolean);
}

function sortItems(items) {
  return items.sort((a, b) => {
    const right = Date.parse(b.published || b.modified || '') || 0;
    const left = Date.parse(a.published || a.modified || '') || 0;
    return right - left;
  });
}

async function cacheImage(remoteUrl) {
  if (!remoteUrl || !isMelloHost(remoteUrl)) return null;
  try {
    const response = await fetchWithTimeout(remoteUrl, { headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8,*/*;q=0.2' } }, 25000);
    if (!response.ok || !isMelloHost(response.url)) throw new Error(`${response.status} ${response.statusText}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length && length > MAX_IMAGE_BYTES) throw new Error('image too large');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error('decoded image too large');
    return writeOptimizedCacheImage(buffer, {
      directory: CACHE_DIR,
      publicPrefix: '/assets/community-cache/',
      filenamePrefix: 'blog',
      maxWidth: 960,
      maxHeight: 960,
      quality: 80
    });
  } catch (error) {
    warn(`image cache skipped: ${error.message}`);
    return null;
  }
}

async function fetchItems() {
  try {
    const text = await fetchTextLimited(JSON_FEED_URL, 'application/feed+json, application/json;q=0.9, */*;q=0.1');
    const payload = JSON.parse(text);
    log('source: JSON Feed');
    return normalizeJsonFeed(payload);
  } catch (jsonError) {
    warn(`JSON Feed failed: ${jsonError.message}`);
    const text = await fetchTextLimited(RSS_FEED_URL, 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.1');
    log('source: RSS fallback');
    return normalizeRss(text);
  }
}

async function removeStaleImages(keepPaths) {
  const keep = new Set(keepPaths.filter(Boolean).map((value) => path.basename(value)));
  let entries = [];
  try { entries = await fs.readdir(CACHE_DIR); } catch { return; }
  await Promise.all(entries.filter((name) => name.startsWith('blog-') && !keep.has(name)).map(async (name) => {
    try { await fs.unlink(path.join(CACHE_DIR, name)); } catch {}
  }));
}

export async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });

  const previous = await readJson(OUTPUT_FILE, { items: [] });
  let normalized;
  try {
    normalized = sortItems(await fetchItems()).slice(0, ITEM_LIMIT);
  } catch (error) {
    if (Array.isArray(previous?.items) && previous.items.length) {
      warn(`feed refresh failed; preserving ${previous.items.length} cached item(s): ${error.message}`);
      await recordFeedCheck('community', {healthy:false, detail:'Upstream refresh failed; cached articles retained'});
      return;
    }
    throw error;
  }

  const items = [];
  for (const item of normalized) {
    const preview = await cacheImage(item.imageRemote);
    const { imageRemote, ...publicItem } = item;
    items.push({
      ...publicItem,
      image: preview?.image || null,
      imageWidth: preview?.imageWidth || null,
      imageHeight: preview?.imageHeight || null
    });
  }

  const previousComparable = JSON.stringify(previous?.items || []);
  const nextComparable = JSON.stringify(items);
  const polledAt = new Date().toISOString().slice(0, 10);
  if (previousComparable === nextComparable) {
    log(`unchanged: ${items.length} item(s)`);
    await removeStaleImages(items.map((item) => item.image));
    // Record that the poll happened even when nothing changed, at day granularity so a quiet
    // week commits one line instead of twenty-eight. Without it the newest timestamp in Git was
    // the last content change, and a poller that had stopped running was indistinguishable from
    // a community that had not published.
    if (previous.polledAt !== polledAt) await writeJsonAtomic(OUTPUT_FILE, {...previous, polledAt});
    await recordFeedCheck('community', {detail:`${items.length} articles unchanged`});
    return;
  }

  const output = {
    version: 1,
    generatedAt: new Date().toISOString(),
    polledAt,
    source: JSON_FEED_URL,
    fallbackSource: RSS_FEED_URL,
    items
  };
  await writeJsonAtomic(OUTPUT_FILE, output);
  await removeStaleImages(items.map((item) => item.image));
  await recordFeedCheck('community', {changed:true, detail:`${items.length} articles from Mello Zone`});
  log(`wrote ${items.length} item(s) to assets/data/mellozone-blog.json`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => {
  console.error(`[community-feed] fatal: ${error.stack || error.message}`);
  process.exitCode = 1;
});
