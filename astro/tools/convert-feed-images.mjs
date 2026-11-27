#!/usr/bin/env node
// Turns social-feed preview images that the site clock committed as the platform served them
// (worker/src/social-feed.js: JPEG, PNG or WebP without known dimensions) into 960px WebP, and points
// the feed at them. Runs in prebuild, so the deployed site always serves the optimised copies.
//
// It writes nothing when every image is already a sized WebP, so an ordinary build leaves the
// working tree clean. If sharp can't load where the build runs, the originals are kept: browsers
// show them as they are, which is better than failing the deploy.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FEED = path.join(PUBLIC, 'assets', 'data', 'social-feed.json');
const PREFIX = '/assets/social-cache/';
const DIRECTORY = path.join(PUBLIC, 'assets', 'social-cache');

export function needsConversion(item) {
  const width = Number(item?.imageWidth);
  const height = Number(item?.imageHeight);
  return typeof item?.image === 'string' && item.image.startsWith(PREFIX) && !item.image.includes('..')
    && !(item.image.endsWith('.webp') && width > 0 && width <= 960 && height > 0 && height <= 960);
}

export async function convertFeedImages({feed = FEED, directory = DIRECTORY, load = () => import('./image-cache.mjs')} = {}) {
  const payload = JSON.parse(await fs.readFile(feed, 'utf8'));
  const pending = (payload.items ?? []).filter(needsConversion);
  if (!pending.length) return {converted: 0, kept: 0};
  let writeOptimizedCacheImage;
  try {
    ({writeOptimizedCacheImage} = await load());
  } catch (error) {
    console.warn(`[feed-images] sharp is unavailable (${error.message}); keeping ${pending.length} original image(s).`);
    return {converted: 0, kept: pending.length};
  }
  const removed = [];
  for (const item of pending) {
    const source = path.join(directory, path.basename(item.image));
    const optimized = await writeOptimizedCacheImage(await fs.readFile(source), {
      directory, publicPrefix: PREFIX, filenamePrefix: item.platform, maxWidth: 960, maxHeight: 960, quality: 80
    });
    if (optimized.image !== item.image) removed.push(source);
    Object.assign(item, {image: optimized.image, imageWidth: optimized.imageWidth, imageHeight: optimized.imageHeight});
  }
  await fs.writeFile(feed, `${JSON.stringify(payload, null, 2)}\n`);
  for (const file of new Set(removed)) await fs.unlink(file).catch(() => {});
  console.log(`[feed-images] converted ${pending.length} social preview image(s) to WebP.`);
  return {converted: pending.length, kept: 0};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await convertFeedImages();
