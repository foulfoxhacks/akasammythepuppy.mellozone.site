// The reading list's banner images (tools/sync-feeds.mjs). Sammy approved showing each imported
// article's own banner on 2026-12-22. A banner is copied onto the site at sync time, never linked:
// a visitor's browser asks only foulfoxhacks.dev for it, and the build never fetches anything.
//
// Images are untrusted input. Each one comes through toolFetch (public internet only, size-limited,
// with a deadline), must say it is an image, is decoded by sharp with a pixel limit and no animation,
// and is written as a new WebP no wider than 960 pixels and no larger than 160 KB. Nothing of the
// original file is kept. A banner that fails any step is left out and the card shows its cover.

import { createHash } from 'node:crypto';
import { readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { toolFetch } from './http.mjs';
import { shareImageOf } from './feeds.mjs';

export const BANNER_DIR = fileURLToPath(new URL('../../public/reading/', import.meta.url));
export const BANNER_PREFIX = '/reading/';
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_BANNER_BYTES = 160_000;
const MAX_INPUT_PIXELS = 40_000_000;
const MIN_EDGE = 200;

const USER_AGENT = 'foulfoxhacks.dev reading list (+https://foulfoxhacks.dev/blog/)';

/** The file a banner for this article is kept in: named after the article's address. */
export const bannerFile = (articleUrl) => `${createHash('sha256').update(articleUrl).digest('hex').slice(0, 16)}.webp`;

async function body(response, limit) {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > limit) throw new Error('too large');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > limit) throw new Error('too large');
  return buffer;
}

/** The article page's share image, for an entry whose feed names none. */
async function shareImage(articleUrl) {
  const response = await toolFetch(articleUrl, { headers: { Accept: 'text/html', 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`page answered ${response.status}`);
  if (!/text\/html|application\/xhtml/i.test(response.headers.get('content-type') ?? '')) throw new Error('page is not HTML');
  return shareImageOf((await body(response, MAX_PAGE_BYTES)).toString('utf8'), response.url || articleUrl);
}

async function encode(buffer) {
  let width = 960;
  let quality = 74;
  for (;;) {
    const { data, info } = await sharp(buffer, { animated: false, failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width, height: 960, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (Math.min(info.width, info.height) < MIN_EDGE / 2) throw new Error('image is too small to be a banner');
    if (data.length <= MAX_BANNER_BYTES) return { data, width: info.width, height: info.height };
    if (quality > 50) quality -= 8;
    else if (width > 480) width = Math.round(width * 0.8);
    else throw new Error('banner stays over the size budget');
  }
}

async function fetchBanner(remote) {
  const response = await toolFetch(remote, { headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8', 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`image answered ${response.status}`);
  if (!/^image\//i.test(response.headers.get('content-type') ?? '')) throw new Error('not an image');
  const encoded = await encode(await body(response, MAX_SOURCE_BYTES));
  if (encoded.width < MIN_EDGE) throw new Error('image is too small to be a banner');
  return encoded;
}

/**
 * The banner for one item, as { image, imageWidth, imageHeight }, or null. `previous` is the item's
 * entry from the last sync: a banner already copied for the same article is kept, not fetched again.
 */
export async function copyBanner(item, previous) {
  const file = bannerFile(item.url);
  if (previous?.image === `${BANNER_PREFIX}${file}` && previous.imageWidth && previous.imageHeight) {
    try {
      await stat(join(BANNER_DIR, file));
      return { image: previous.image, imageWidth: previous.imageWidth, imageHeight: previous.imageHeight };
    } catch {
      // The file went missing: copy it again.
    }
  }
  // The feed's image first; when it is missing or too small (a release feed's avatar, say), the
  // article page's own share image.
  let encoded = null;
  let problem = null;
  for (const find of [async () => item.banner, () => shareImage(item.url)]) {
    try {
      const remote = await find();
      if (!remote) continue;
      encoded = await fetchBanner(remote);
      break;
    } catch (error) {
      problem = error;
    }
  }
  if (!encoded) {
    if (problem) throw problem;
    return null;
  }
  const { data, width, height } = encoded;
  await writeFile(join(BANNER_DIR, file), data);
  return { image: `${BANNER_PREFIX}${file}`, imageWidth: width, imageHeight: height };
}

/** Removes banners no item uses any more. */
export async function removeStaleBanners(items) {
  const kept = new Set(items.flatMap((item) => (item.image ? [item.image.slice(BANNER_PREFIX.length)] : [])));
  for (const name of await readdir(BANNER_DIR)) {
    if (name.endsWith('.webp') && !kept.has(name)) await rm(join(BANNER_DIR, name));
  }
}
