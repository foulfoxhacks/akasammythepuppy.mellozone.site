#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimizeImageBuffer, writeOptimizedCacheImage } from './image-cache.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');

async function writeJsonAtomic(file, value) {
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temp, file);
}

function resolvePublicImage(publicPath, requiredPrefix) {
  const normalized = String(publicPath || '').replace(/\\/g, '/');
  if (!normalized.startsWith(requiredPrefix) || normalized.includes('..')) return null;
  return path.join(PUBLIC, normalized.slice(1));
}

async function optimizeFeed(fileRelative, requiredPrefix, filenamePrefix) {
  const file = path.join(PUBLIC, fileRelative);
  const payload = JSON.parse(await fs.readFile(file, 'utf8'));
  const cacheDirectory = path.join(PUBLIC, requiredPrefix.slice(1));
  const removed = [];
  let before = 0;
  let after = 0;
  let changed = 0;

  for (const item of payload.items || []) {
    const source = resolvePublicImage(item.image, requiredPrefix);
    if (!source) continue;
    const input = await fs.readFile(source);
    before += input.length;

    if (item.image.endsWith('.webp') && Number(item.imageWidth) > 0 && Number(item.imageHeight) > 0) {
      after += input.length;
      continue;
    }

    const optimized = await writeOptimizedCacheImage(input, {
      directory: cacheDirectory,
      publicPrefix: requiredPrefix,
      filenamePrefix,
      maxWidth: 960,
      maxHeight: 960,
      quality: 80
    });
    item.image = optimized.image;
    item.imageWidth = optimized.imageWidth;
    item.imageHeight = optimized.imageHeight;
    after += optimized.bytes;
    changed += 1;
    const destination = resolvePublicImage(optimized.image, requiredPrefix);
    if (destination && path.resolve(destination) !== path.resolve(source)) removed.push(source);
  }

  await writeJsonAtomic(file, payload);
  for (const oldFile of [...new Set(removed)]) {
    try { await fs.unlink(oldFile); } catch {}
  }
  return { file: fileRelative, changed, before, after };
}

async function optimizeRadioImage() {
  const source = path.join(PUBLIC, 'assets', 'images', 'professional', 'radio-equipment-collection.png');
  const destination = path.join(PUBLIC, 'assets', 'images', 'professional', 'radio-equipment-collection.webp');
  const input = await fs.readFile(source);
  const optimized = await optimizeImageBuffer(input, { maxWidth: 1280, maxHeight: 1280, quality: 82 });
  await fs.writeFile(destination, optimized.data);
  return { before: input.length, after: optimized.data.length, width: optimized.width, height: optimized.height };
}

const results = [
  await optimizeFeed('assets/data/social-feed.json', '/assets/social-cache/', 'social'),
  await optimizeFeed('assets/data/mellozone-blog.json', '/assets/community-cache/', 'blog')
];
const radio = await optimizeRadioImage();

for (const result of results) {
  console.log(`[image-optimize] ${result.file}: ${result.changed} converted, ${result.before} -> ${result.after} bytes`);
}
console.log(`[image-optimize] radio equipment: ${radio.before} -> ${radio.after} bytes (${radio.width}x${radio.height})`);
