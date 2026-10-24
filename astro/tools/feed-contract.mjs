import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
export const PUBLIC_ROOT = path.join(PROJECT_ROOT, 'public');
export const FEEDS = {
  social: {file:'assets/data/social-feed.json', cache:'assets/social-cache', page:'/work/'},
  community: {file:'assets/data/mellozone-blog.json', cache:'assets/community-cache', page:'/community/'},
  live: {file:'assets/data/live-status.json', page:'/live/'}
};
export const digest = value => createHash('sha256').update(value).digest('hex');
export const serializeJsonLd = value => JSON.stringify(value, null, 2).replaceAll('<', '\\u003c');
export function assetPath(url, directory = PUBLIC_ROOT) {
  if (!/^\/assets\/(social|community)-cache\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(url)) throw Error('Unexpected feed image path');
  return path.join(directory, url.slice(1));
}

// Receipts are private CI evidence, never public data or credentials. They prove
// this run touched the actual build input, including an unchanged snapshot.
export async function recordFeedCheck(name, {healthy = true, changed = false, detail = '', concerns = []} = {}) {
  const config = FEEDS[name];
  if (!config) throw Error('Unknown feed');
  const bytes = await fs.readFile(path.join(PUBLIC_ROOT, config.file));
  // concerns carries operational warnings (an expiring grant, a source serving its cache) that
  // belong in CI output and never in the public changelog line built from detail.
  const receipt = {name, checkedAt:new Date().toISOString(), file:config.file, sha256:digest(bytes), healthy, changed, detail, concerns:concerns.map(String).slice(0, 12)};
  const directory = path.join(PROJECT_ROOT, '.astro/feed-checks');
  await fs.mkdir(directory, {recursive:true});
  await fs.writeFile(path.join(directory, `${name}.json`), JSON.stringify(receipt, null, 2) + '\n');
  if (changed) await recordFeedChangelog(name, receipt.checkedAt, detail);
  return receipt;
}

export async function recordFeedChangelog(name, date, detail) {
  const file = path.join(PROJECT_ROOT, 'src/content/changelog/2026-09-05-rendering-resilience-and-static-social-feeds.md');
  const start = '<!-- AUTOMATED_FEED_UPDATES:START -->';
  const end = '<!-- AUTOMATED_FEED_UPDATES:END -->';
  const source = (await fs.readFile(file, 'utf8')).replace(/^updated:.*$/m, `updated: "${date.slice(0, 10)}"`);
  const begin = source.indexOf(start), finish = source.indexOf(end);
  if (begin < 0 || finish < begin) throw Error('Changelog feed-update markers are missing');
  const previous = source.slice(begin + start.length, finish).split('\n').filter(line => line.startsWith('- '));
  const safeDetail = detail.replace(/[\r\n<>]/g, ' ').slice(0, 160);
  const line = `- ${date} — ${name} content refreshed: ${safeDetail}.`;
  const body = [line, ...previous].slice(0, 12).join('\n');
  await fs.writeFile(file, source.slice(0, begin + start.length) + '\n' + body + '\n' + source.slice(finish));
}
