import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { escapeHtml, renderSocialGroup, renderSocialHome, socialUpdatedLabel } from './feed-render.js';

// Renders the packaged social snapshot into the page at build time. The card markup is shared with
// the Worker, which renders the latest snapshot into the same places at request time.

const feedPath = path.join(process.cwd(), 'public', 'assets', 'data', 'social-feed.json');
const feedPromise = readFile(feedPath, 'utf8').then((source) => JSON.parse(source));

const marker = (name: string) => new RegExp(`<!-- SOCIAL_FEED:${name}:START -->[\\s\\S]*?<!-- SOCIAL_FEED:${name}:END -->`, 'g');

export async function injectStaticSocialFeeds(source: string) {
  if (!source.includes('data-social-feed')) return source;
  const feed = await feedPromise;

  let document = source
    .replace(marker('home'), renderSocialHome(feed))
    .replace(marker('tiktok'), renderSocialGroup(feed, 'tiktok'))
    .replace(marker('instagram'), renderSocialGroup(feed, 'instagram'))
    .replace(marker('bluesky'), renderSocialGroup(feed, 'bluesky'))
    .replace(marker('youtube'), renderSocialGroup(feed, 'youtube'));

  const label = socialUpdatedLabel(feed);
  if (label) {
    document = document.replace(/(<p\b[^>]*\bdata-social-feed-updated(?:="")?[^>]*>)[\s\S]*?(<\/p>)/gi, `$1${escapeHtml(label)}$2`);
  }

  return document;
}
