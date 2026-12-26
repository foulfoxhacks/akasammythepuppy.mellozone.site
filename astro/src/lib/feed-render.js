// Feed markup and feed validation, shared by the build and the Worker.
//
// The build renders the packaged snapshots in public/assets/data into each page (through
// static-social-feed.ts and static-community-feed.ts). The Worker renders the latest snapshots it
// holds in the FEEDS KV namespace into the same places at request time, so a feed refresh no
// longer needs a rebuild. Both must produce the same cards, so the markup lives only here.
//
// Everything here is pure: no file system, no network, no DOM.

export const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

// ── Social ──────────────────────────────────────────────────────────────────────────────────

export const SOCIAL_PLATFORMS = ['tiktok', 'instagram', 'bluesky', 'youtube', 'facebook', 'reddit'];
export const SOCIAL_HOME_PLATFORMS = ['tiktok', 'instagram', 'bluesky'];
export const SOCIAL_GROUP_LIMIT = 4;

// The platforms the site shows: linked and not switched off on the console. The feed job records
// that as each source's `shown`; a snapshot from before it existed falls back to `configured`, and
// one with no sources at all shows every platform.
export function shownPlatforms(feed) {
  const sources = feed?.sources;
  if (!sources || typeof sources !== 'object') return [...SOCIAL_PLATFORMS];
  return SOCIAL_PLATFORMS.filter((platform) => {
    const source = sources[platform];
    if (!source) return false;
    return typeof source.shown === 'boolean' ? source.shown : source.configured !== false;
  });
}

export const platformLabels = { tiktok: 'TikTok', instagram: 'Instagram', bluesky: 'Bluesky', youtube: 'YouTube', facebook: 'Facebook', reddit: 'Reddit' };
export const platformUrls = {
  tiktok: 'https://www.tiktok.com/@akasammythepuppy',
  instagram: 'https://www.instagram.com/akasammythepuppy',
  bluesky: 'https://bsky.app/profile/akasammythepuppy.me',
  youtube: 'https://www.youtube.com/@akasammythepuppy/videos',
  facebook: 'https://www.facebook.com/akasammythepuppy',
  reddit: 'https://www.reddit.com/user/luvzfurrz01998'
};
const platformIcons = {
  tiktok: '/assets/icons/tiktok.svg',
  instagram: '/assets/icons/instagram.svg',
  bluesky: '/assets/icons/bluesky.svg',
  youtube: '/assets/icons/youtube.svg',
  facebook: '/assets/icons/facebook.svg',
  reddit: '/assets/icons/reddit.svg'
};

const platformLabel = (platform = '') => platformLabels[platform] || platform || 'Post';

const formatFeedDate = (value) => {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  }).format(date);
};

export function renderSocialCard(item, fallback = false) {
  const platform = item.platform || '';
  const title = cleanText(item.title || item.text || `${platformLabel(platform)} post`);
  const text = cleanText(item.text);
  const imageAlt = cleanText(item.imageAlt || `${platformLabel(platform)} preview: ${title || 'creator post'}`);
  // A post without an image (most Bluesky posts) shows the platform's own mark on its colour
  // instead of an empty panel. It used to show a two-letter code such as "BS".
  const image = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(imageAlt)}" width="${Number(item.imageWidth) || 1280}" height="${Number(item.imageHeight) || 720}" loading="lazy" decoding="async"/>`
    : `<div class="feed-card-no-image" data-platform="${escapeHtml(platform)}" aria-hidden="true">${platformIcons[platform] ? `<img src="${escapeHtml(platformIcons[platform])}" alt="" width="64" height="64"/>` : ''}</div>`;
  const icon = platformIcons[platform]
    ? `<img src="${escapeHtml(platformIcons[platform])}" alt="${escapeHtml(platformLabel(platform))}" width="15" height="15" aria-hidden="true"/>`
    : '';
  const description = text && text !== title ? `<p class="feed-card-text">${escapeHtml(text)}</p>` : '';
  const published = cleanText(item.published);
  const classes = `social-feed-card${fallback ? ' is-fallback' : ''}`;

  return `<a class="${classes}" href="${escapeHtml(item.url || '/connect/')}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"><div class="feed-card-media">${image}<span class="feed-platform" data-platform="${escapeHtml(platform)}">${icon}${escapeHtml(platformLabel(platform))}</span></div><div class="feed-card-body"><h3 class="feed-card-title">${escapeHtml(title)}</h3>${description}<div class="feed-card-meta"><time datetime="${escapeHtml(published)}">${escapeHtml(formatFeedDate(published))}</time><span class="feed-card-open">Open ↗</span></div></div></a>`;
}

const renderSourceFallback = (platform) => renderSocialCard({
  platform,
  url: platformUrls[platform],
  title: `${platformLabel(platform)} feed pending`,
  text: `Open my ${platformLabel(platform)} profile while this source is being connected.`
}, true);

const socialItems = (feed) => {
  const shown = shownPlatforms(feed);
  return (Array.isArray(feed?.items) ? feed.items : []).filter((item) => shown.includes(item.platform));
};

// The home page shows one card per source; the work page shows up to four per platform.
// The home row's platforms: the home platforms first, then any other shown one, so the row stays
// three wide when one is off or unlinked. check-feed-delivery.mjs checks the same list.
export function socialHomePlatforms(feed) {
  const shown = shownPlatforms(feed);
  return [...new Set([...SOCIAL_HOME_PLATFORMS, ...SOCIAL_PLATFORMS])]
    .filter((platform) => shown.includes(platform))
    .slice(0, SOCIAL_HOME_PLATFORMS.length);
}

// One video is often posted to TikTok, YouTube and Bluesky with the same caption. The home row
// takes each platform's newest post that is not the same story as a card already in the row, so
// the three cards are three different things; a platform with nothing else keeps its newest.
const storyKey = (item) => cleanText(item?.title || item?.text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);

export function socialHomeItems(feed) {
  const items = socialItems(feed);
  const chosen = [];
  for (const platform of socialHomePlatforms(feed)) {
    const own = items.filter((item) => item.platform === platform);
    const taken = new Set(chosen.filter(Boolean).map(storyKey));
    chosen.push(own.find((item) => !taken.has(storyKey(item))) || own[0] || null);
  }
  return chosen;
}

export function renderSocialHome(feed) {
  const platforms = socialHomePlatforms(feed);
  return socialHomeItems(feed)
    .map((item, index) => item || { platform: platforms[index], url: platformUrls[platforms[index]] })
    .map((item) => (item.title || item.text ? renderSocialCard(item) : renderSourceFallback(item.platform || '')))
    .join('');
}

export function renderSocialGroup(feed, platform, limit = SOCIAL_GROUP_LIMIT) {
  if (!shownPlatforms(feed).includes(platform)) return '';
  const selected = socialItems(feed).filter((item) => item.platform === platform).slice(0, limit);
  return selected.length ? selected.map((item) => renderSocialCard(item)).join('') : renderSourceFallback(platform);
}

// This label used to read "Feed refreshed <generatedAt>". generatedAt only moves when the content
// moves, so on a quiet fortnight the site told visitors the feed had not been refreshed for a
// fortnight — and when the poller stopped running entirely, it said exactly the same thing. Report
// the two facts separately and accurately: when Sammy last posted, and when the pipeline last
// checked. Returns plain text; callers escape it for their context.
export function socialUpdatedLabel(feed) {
  const newest = socialItems(feed)
    .map((item) => Date.parse(item.published || ''))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => b - a)[0];
  const parts = [];
  if (newest !== undefined) {
    parts.push(`Latest post ${new Date(newest).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/New_York'
    })}`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(feed?.polledAt || ''))) {
    parts.push(`feed checked ${new Date(`${feed.polledAt}T12:00:00Z`).toLocaleDateString('en-US', {
      dateStyle: 'medium',
      timeZone: 'America/New_York'
    })}`);
  }
  return parts.join(' · ');
}

// ── Community (Mello Zone blog) ──────────────────────────────────────────────────────────────

export const COMMUNITY_ORIGIN = 'https://mellozone.site';
export const COMMUNITY_LIMIT = 3;

export function renderCommunityCards(feed) {
  const items = (Array.isArray(feed?.items) ? feed.items : []).slice(0, COMMUNITY_LIMIT);
  if (!items.length) throw Error('Community feed has no packaged articles');
  return items.map((item, index) => {
    if (new URL(item.url).origin !== COMMUNITY_ORIGIN) throw Error('Unexpected community article origin');
    const alt = item.imageAlt || `Mello Zone article preview: ${item.title}`;
    const media = item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(alt)}" width="${Number(item.imageWidth) || 1280}" height="${Number(item.imageHeight) || 720}" loading="lazy" decoding="async"/>` : '<span aria-hidden="true">MZ BLOG</span>';
    const date = new Date(item.published || '');
    const label = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
    return `<a class="community-blog-card${index === 0 ? ' is-featured' : ''}" href="${escapeHtml(item.url)}" title="${escapeHtml(item.title)}"><div class="community-blog-media">${media}</div><div class="community-blog-copy"><p class="community-blog-taxonomy">${escapeHtml(item.category || item.tags?.slice(0, 2).join(' / ') || 'Mello Zone Blog')}</p><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.summary)}</p><div class="community-blog-meta"><time datetime="${escapeHtml(item.published)}">${escapeHtml(label)}</time><span>${escapeHtml(item.readingTime || 'Read article')}</span></div></div></a>`;
  }).join('');
}

// ── Validation ───────────────────────────────────────────────────────────────────────────────
//
// A snapshot from KV is rendered into public pages, so it is checked before use. These mirror the
// rules tools/check-feed-delivery.mjs enforces on packaged snapshots. Each returns the snapshot
// unchanged when it is acceptable and throws otherwise.

const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

// A cached image is served by this site or, for community articles, linked from Mello Zone.
const isAllowedImage = (value, community) => typeof value === 'string'
  && (value.startsWith('/assets/') || (community && value.startsWith(`${COMMUNITY_ORIGIN}/`)));

function checkItems(name, items, { community = false } = {}) {
  if (!Array.isArray(items) || !items.length) throw Error(`${name}: empty or missing items`);
  for (const item of items) {
    if (!item || typeof item !== 'object') throw Error(`${name}: item is not an object`);
    if (!isHttpsUrl(item.url)) throw Error(`${name}: item link must use HTTPS`);
    if (community && new URL(item.url).origin !== COMMUNITY_ORIGIN) throw Error(`${name}: unexpected article origin`);
    if (!community && !SOCIAL_PLATFORMS.includes(item.platform)) throw Error(`${name}: unknown platform`);
    if (item.image != null) {
      if (!isAllowedImage(item.image, community)) throw Error(`${name}: image must be cached on this site`);
      if (!(item.imageWidth > 0 && item.imageHeight > 0)) throw Error(`${name}: image requires dimensions`);
    }
  }
}

const checkDates = (name, snapshot) => {
  if (!Number.isFinite(Date.parse(snapshot.generatedAt))) throw Error(`${name}: generatedAt is not a date`);
  if (Date.parse(snapshot.generatedAt) > Date.now() + 60000) throw Error(`${name}: generatedAt is in the future`);
};

// ── Live ────────────────────────────────────────────────────────────────────────────────────

// While Sammy is live on Twitch the home hero shows its "LIVE now on Twitch" link and takes its
// live look. Every built home page carries the link with `hidden`. The build applies the packaged
// status and the Worker the latest snapshot, both through these attribute changes, so the two
// cannot disagree about what live looks like. A null value removes the attribute.
//
// A snapshot from social-poller carries polledAt, renewed every five minutes, so one older than this
// means polling stopped and the stream's state is unknown. The packaged snapshot has no polledAt,
// and that comparison is false. site-v18.js holds the same limit for the header badge.
export const LIVE_FRESH_MS = 10 * 60 * 1000;

// A combined snapshot keeps the Twitch check under `twitch`, with its own polledAt, so a TikTok
// answer can never make a stale Twitch count look fresh. Older and packaged snapshots name the
// platform at the top level instead, and have no polledAt at all.
export const isLiveOnTwitch = (snapshot, now = Date.now()) => {
  const entry = snapshot?.twitch ?? snapshot;
  const platform = snapshot?.platform ?? 'twitch';
  return entry?.live === true
    && platform === 'twitch'
    && !(now - Date.parse(entry.polledAt) >= LIVE_FRESH_MS);
};

export function liveHeroAttributes(snapshot) {
  const live = isLiveOnTwitch(snapshot);
  return [
    ['#home', { 'data-live': live ? 'twitch' : null }],
    ['[data-live-hero]', { hidden: live ? null : '' }]
  ];
}

export const FEED_VALIDATORS = {
  social(snapshot) {
    if (!snapshot || snapshot.version !== 1) throw Error('social: unsupported version');
    checkDates('social', snapshot);
    checkItems('social', snapshot.items);
    return snapshot;
  },
  community(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') throw Error('community: not an object');
    checkDates('community', snapshot);
    checkItems('community', snapshot.items, { community: true });
    return snapshot;
  },
  live(snapshot) {
    if (!snapshot || typeof snapshot.live !== 'boolean') throw Error('live: requires a boolean');
    if (!Number.isFinite(Date.parse(snapshot.updatedAt))) throw Error('live: updatedAt is not a date');
    if (snapshot.platforms !== undefined) {
      if (!Array.isArray(snapshot.platforms) || snapshot.platforms.some((name) => name !== 'twitch' && name !== 'tiktok')) {
        throw Error('live: platforms must name known platforms');
      }
    }
    for (const name of ['twitch', 'tiktok']) {
      const entry = snapshot[name];
      if (entry === undefined) continue;
      if (!entry || typeof entry.live !== 'boolean' || !Number.isFinite(Date.parse(entry.polledAt))) {
        throw Error(`live: ${name} is malformed`);
      }
    }
    return snapshot;
  }
};
