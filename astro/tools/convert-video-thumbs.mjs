#!/usr/bin/env node
// Turns the video archive's thumbnails that the site clock committed as the platform served them
// (worker/src/social-feed.js archiveVideos: JPEG, PNG or WebP) into 960px WebP under the audit's
// 300 KB limit, and points the archive at them. Runs in prebuild, like convert-feed-images.mjs, so
// the deployed watch pages always serve the optimised copies. A thumbnail that cannot be read is
// dropped: the page shows without one rather than failing the deploy. Writes nothing when every
// thumbnail is already a sized WebP, so an ordinary build leaves the working tree clean.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARCHIVE = path.join(ROOT, 'src', 'data', 'video-archive.json');
const DIRECTORY = path.join(ROOT, 'public', 'assets', 'video-thumbs');
const PREFIX = '/assets/video-thumbs/';

export const needsConversion = (video) => typeof video?.thumbnail === 'string' && video.thumbnail.startsWith(PREFIX) && !video.thumbnail.includes('..')
  && !(video.thumbnail.endsWith('.webp') && video.thumbnailWidth > 0 && video.thumbnailWidth <= 960 && video.thumbnailHeight > 0 && video.thumbnailHeight <= 960);

export async function convertVideoThumbs({archive = ARCHIVE, directory = DIRECTORY, load = () => import('./image-cache.mjs')} = {}) {
  const data = JSON.parse(await fs.readFile(archive, 'utf8').catch(() => '{"videos":[]}'));
  const pending = (data.videos ?? []).filter(needsConversion);
  // A thumbnail whose file is missing is dropped too.
  const missing = [];
  for (const video of data.videos ?? []) {
    if (typeof video.thumbnail === 'string' && !(await fs.stat(path.join(directory, path.basename(video.thumbnail))).catch(() => null))) missing.push(video);
  }
  if (!pending.length && !missing.length) return {converted: 0, dropped: 0};
  let writeOptimizedCacheImage = null;
  try { ({writeOptimizedCacheImage} = await load()); } catch {}
  let converted = 0;
  let dropped = 0;
  for (const video of new Set([...missing, ...pending])) {
    const source = path.join(directory, path.basename(video.thumbnail));
    const bytes = await fs.readFile(source).catch(() => null);
    if (bytes && !writeOptimizedCacheImage) continue;
    try {
      if (!bytes) throw new Error('missing');
      const post = video.posts[0];
      const written = await writeOptimizedCacheImage(bytes, {directory, publicPrefix: PREFIX, filenamePrefix: `${post.platform}-${post.id}`.replace(/[^\w-]/g, '')});
      if (path.basename(written.image) !== path.basename(source)) await fs.rm(source, {force: true});
      video.thumbnail = written.image;
      video.thumbnailWidth = written.imageWidth;
      video.thumbnailHeight = written.imageHeight;
      converted += 1;
    } catch {
      video.thumbnail = null;
      video.thumbnailWidth = null;
      video.thumbnailHeight = null;
      dropped += 1;
    }
  }
  await fs.writeFile(archive, `${JSON.stringify(data, null, 2)}\n`);
  return {converted, dropped};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await convertVideoThumbs();
  console.log(`[video-thumbs] ${result.converted} converted, ${result.dropped} dropped`);
}
