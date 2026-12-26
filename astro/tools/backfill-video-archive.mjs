#!/usr/bin/env node
// Builds src/data/video-archive.json from every version of the social feed in git history, oldest
// first, so videos the rolling feed has since let go keep their watch pages. Each new entry's
// thumbnail is read from the commit where its post first appeared (the feed's image cache keeps
// only current posts) and written as a 960px WebP to public/assets/video-thumbs/.
//
//   node tools/backfill-video-archive.mjs        (from astro/, in a full clone)
//
// It merges into the archive that is there, so it is safe to run again. The site clock keeps the
// archive growing afterwards (worker/src/social-feed.js).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeVideos, THUMB_PUBLIC } from '../worker/src/video-archive.js';
import { writeOptimizedCacheImage } from './image-cache.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(ROOT, '..');
const FEED = 'astro/public/assets/data/social-feed.json';
const ARCHIVE = path.join(ROOT, 'src', 'data', 'video-archive.json');
const THUMBS = path.join(ROOT, 'public', 'assets', 'video-thumbs');

const git = (args, encoding = 'utf8') => execFileSync('git', args, { cwd: REPO, encoding, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

const commits = git(['log', '--reverse', '--format=%H', '--', FEED]).trim().split('\n').filter(Boolean);
let archive = JSON.parse(await fs.readFile(ARCHIVE, 'utf8').catch(() => '{"videos":[]}'));
await fs.mkdir(THUMBS, { recursive: true });
let thumbs = 0;
let missing = 0;
for (const commit of commits) {
  let feed;
  try { feed = JSON.parse(git(['show', `${commit}:${FEED}`])); } catch { continue; }
  const items = Array.isArray(feed.items) ? feed.items : [];
  const merged = mergeVideos(archive, items, { polledAt: feed.polledAt ?? null });
  archive = merged.archive;
  for (const { video, item } of merged.started) {
    if (typeof item.image !== 'string' || !item.image.startsWith('/assets/')) { missing += 1; continue; }
    let bytes;
    try { bytes = git(['show', `${commit}:astro/public${item.image}`], 'buffer'); } catch { missing += 1; continue; }
    try {
      const written = await writeOptimizedCacheImage(bytes, { directory: THUMBS, publicPrefix: THUMB_PUBLIC, filenamePrefix: `${item.platform}-${item.id}`.replace(/[^\w-]/g, '') });
      video.thumbnail = written.image;
      video.thumbnailWidth = written.imageWidth;
      video.thumbnailHeight = written.imageHeight;
      thumbs += 1;
    } catch { missing += 1; }
  }
}
// An entry without a thumbnail takes one from a later copy of the same video when one has it.
await fs.writeFile(ARCHIVE, `${JSON.stringify(archive, null, 2)}\n`);
console.log(`${archive.videos.length} videos from ${commits.length} feed versions; ${thumbs} thumbnails written, ${missing} without one.`);
