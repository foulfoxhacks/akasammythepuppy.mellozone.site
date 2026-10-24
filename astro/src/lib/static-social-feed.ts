import { readFile } from 'node:fs/promises';
import path from 'node:path';

type SocialItem = {
  platform?: string;
  title?: string;
  text?: string;
  url?: string;
  published?: string;
  image?: string | null;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
};

type SocialFeed = {
  generatedAt?: string;
  polledAt?: string;
  items?: SocialItem[];
};

const feedPath = path.join(process.cwd(), 'public', 'assets', 'data', 'social-feed.json');
const feedPromise = readFile(feedPath, 'utf8').then((source) => JSON.parse(source) as SocialFeed);

const platformLabels: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  bluesky: 'Bluesky',
  youtube: 'YouTube'
};

const platformGlyphs: Record<string, string> = {
  tiktok: 'TT',
  instagram: 'IG',
  bluesky: 'BS',
  youtube: 'YT'
};

const platformUrls: Record<string, string> = {
  tiktok: 'https://www.tiktok.com/@akasammythepuppy',
  instagram: 'https://www.instagram.com/akasammythepuppy',
  bluesky: 'https://bsky.app/profile/akasammythepuppy.me',
  youtube: 'https://www.youtube.com/@akasammythepuppy/videos'
};

const platformIcons: Record<string, string> = {
  tiktok: '/assets/icons/tiktok.svg',
  instagram: '/assets/icons/instagram.svg',
  bluesky: '/assets/icons/bluesky.svg',
  youtube: '/assets/icons/youtube.svg'
};

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const cleanText = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
const platformLabel = (platform = '') => platformLabels[platform] || platform || 'Post';

const formatFeedDate = (value?: string) => {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  }).format(date);
};

const renderFeedCard = (item: SocialItem, fallback = false) => {
  const platform = item.platform || '';
  const title = cleanText(item.title || item.text || `${platformLabel(platform)} post`);
  const text = cleanText(item.text);
  const imageAlt = cleanText(item.imageAlt || `${platformLabel(platform)} preview: ${title || 'creator post'}`);
  const image = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(imageAlt)}" width="${Number(item.imageWidth) || 1280}" height="${Number(item.imageHeight) || 720}" loading="lazy" decoding="async"/>`
    : `<div class="feed-card-no-image" aria-hidden="true">${escapeHtml(platformGlyphs[platform] || 'POST')}</div>`;
  const icon = platformIcons[platform]
    ? `<img src="${escapeHtml(platformIcons[platform])}" alt="${escapeHtml(platformLabel(platform))}" width="15" height="15" aria-hidden="true"/>`
    : '';
  const description = text && text !== title ? `<p class="feed-card-text">${escapeHtml(text)}</p>` : '';
  const published = cleanText(item.published);
  const classes = `social-feed-card${fallback ? ' is-fallback' : ''}`;

  return `<a class="${classes}" href="${escapeHtml(item.url || '/connect/')}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"><div class="feed-card-media">${image}<span class="feed-platform" data-platform="${escapeHtml(platform)}">${icon}${escapeHtml(platformLabel(platform))}</span></div><div class="feed-card-body"><h3 class="feed-card-title">${escapeHtml(title)}</h3>${description}<div class="feed-card-meta"><time datetime="${escapeHtml(published)}">${escapeHtml(formatFeedDate(published))}</time><span class="feed-card-open">Open ↗</span></div></div></a>`;
};

const renderSourceFallback = (platform: string) => renderFeedCard({
  platform,
  url: platformUrls[platform],
  title: `${platformLabel(platform)} feed pending`,
  text: `Open my ${platformLabel(platform)} profile while this source is being connected.`
}, true);

const marker = (name: string) => new RegExp(`<!-- SOCIAL_FEED:${name}:START -->[\\s\\S]*?<!-- SOCIAL_FEED:${name}:END -->`, 'g');

const renderGroup = (items: SocialItem[], platform: string, limit: number) => {
  const selected = items.filter((item) => item.platform === platform).slice(0, limit);
  return selected.length ? selected.map((item) => renderFeedCard(item)).join('') : renderSourceFallback(platform);
};

export async function injectStaticSocialFeeds(source: string) {
  if (!source.includes('data-social-feed')) return source;
  const data = await feedPromise;
  const items = Array.isArray(data.items) ? data.items : [];
  const home = ['tiktok', 'instagram', 'bluesky']
    .map((platform) => items.find((item) => item.platform === platform) || { platform, url: platformUrls[platform] })
    .map((item) => item.title || item.text ? renderFeedCard(item) : renderSourceFallback(item.platform || ''))
    .join('');

  let document = source
    .replace(marker('home'), home)
    .replace(marker('tiktok'), renderGroup(items, 'tiktok', 4))
    .replace(marker('instagram'), renderGroup(items, 'instagram', 4))
    .replace(marker('bluesky'), renderGroup(items, 'bluesky', 4))
    .replace(marker('youtube'), renderGroup(items, 'youtube', 4));

  // This label used to read "Feed refreshed <generatedAt>". generatedAt only moves when the
  // content moves, so on a quiet fortnight the site told visitors the feed had not been
  // refreshed for a fortnight — and when the poller stopped running entirely, it said exactly
  // the same thing. Report the two facts separately and accurately: when Sammy last posted,
  // and when the pipeline last checked.
  const newest = items
    .map((item) => Date.parse(item.published || ''))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => b - a)[0];
  const parts: string[] = [];
  if (newest !== undefined) {
    parts.push(`Latest post ${new Date(newest).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/New_York'
    })}`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(data.polledAt || ''))) {
    parts.push(`feed checked ${new Date(`${data.polledAt}T12:00:00Z`).toLocaleDateString('en-US', {
      dateStyle: 'medium',
      timeZone: 'America/New_York'
    })}`);
  }
  if (parts.length) {
    document = document.replace(/(<p\b[^>]*\bdata-social-feed-updated(?:="")?[^>]*>)[\s\S]*?(<\/p>)/gi, `$1${escapeHtml(parts.join(' · '))}$2`);
  }

  return document;
}
