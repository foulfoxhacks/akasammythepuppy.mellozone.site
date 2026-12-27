// The video archive (astro/src/data/video-archive.json): every video Sammy has posted on TikTok,
// YouTube and Instagram since the feed began, kept after the rolling social feed lets it go.
//
// One piece of work is often posted on several platforms with the same caption. Those posts become
// one entry, with each platform's copy listed, so each video has one watch page on the site
// (src/pages/social/videos/[slug].astro) and one entry in /video-sitemap.xml rather than a
// near-duplicate page per platform.
//
// Pure functions only: the site clock's refresh (social-feed.js), the one-off backfill from the
// feed's git history (tools/backfill-video-archive.mjs) and the build all use them.

export const VIDEO_PLATFORMS = ['youtube', 'tiktok', 'instagram'];
export const THUMB_PUBLIC = '/assets/video-thumbs/';
// Posts of one video across platforms land within days of each other.
const SAME_VIDEO_WINDOW_MS = 14 * 24 * 3600 * 1000;

const HASHTAG = /#[\p{L}\p{N}_]+/gu;

/** The caption without its hashtags, on one line. */
export function cleanCaption(value) {
  return String(value ?? '').replace(/…$/, '').replace(HASHTAG, ' ').replace(/\s+/g, ' ').trim();
}

/** The hashtags in a caption, without the #, lowercased and unique. */
export function hashtags(value) {
  return [...new Set([...String(value ?? '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map((match) => match[1].toLowerCase()))].slice(0, 12);
}

/** What two posts of the same video share: the caption's first words, letters and digits only. */
export function matchKey(value) {
  return cleanCaption(value).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
}

export function isVideoItem(item) {
  if (!item || !VIDEO_PLATFORMS.includes(item.platform) || typeof item.id !== 'string' || !item.id) return false;
  if (item.platform === 'instagram') return item.kind === 'video' || /\/reel\//.test(item.url ?? '');
  return true;
}

/** The address of the platform's own embeddable player for a post, or null. */
export function embedUrl(platform, id, url = '') {
  if (platform === 'youtube' && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  if (platform === 'tiktok' && /^\d{8,25}$/.test(id)) return `https://www.tiktok.com/embed/v2/${id}`;
  if (platform === 'instagram') {
    const code = String(url).match(/instagram\.com\/(?:reel|p)\/([\w-]{5,40})/)?.[1];
    return code ? `https://www.instagram.com/reel/${code}/embed` : null;
  }
  return null;
}

/** The post's address without tracking parameters. */
export function cleanUrl(url) {
  try {
    const parsed = new URL(url);
    for (const name of [...parsed.searchParams.keys()]) if (/^utm_|^(si|igsh|is_from_webapp|sender_device)$/.test(name)) parsed.searchParams.delete(name);
    return parsed.toString();
  } catch {
    return String(url ?? '');
  }
}

const slugWords = (value) => cleanCaption(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 8).join('-');

/** A unique address for a new entry: its caption's words, then its date if they are taken. */
export function slugFor(caption, published, taken) {
  const day = String(published ?? '').slice(0, 10);
  const base = slugWords(caption) || `video-${day}`;
  if (!taken.has(base)) return base;
  const dated = `${base}-${day}`;
  if (!taken.has(dated)) return dated;
  let n = 2;
  while (taken.has(`${dated}-${n}`)) n += 1;
  return `${dated}-${n}`;
}

const postKey = (platform, id) => `${platform}:${id}`;

// A platform caption may add a preface or suffix. Match only a distinctive full
// phrase at a word boundary, on disjoint platforms within two hours. Similar
// topics, generic short captions and repeated same-platform posts stay separate.
const normalizedCaption = value => cleanCaption(value).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
export function expandedCaptionMatch(first, second) {
  const [short, long] = [normalizedCaption(first), normalizedCaption(second)].sort((a,b)=>a.length-b.length);
  return short.split(' ').length >= 4 && long !== short && (long.startsWith(short+' ') || long.endsWith(' '+short));
}

/**
 * Adds the feed's video posts to the archive. Returns the new archive and the posts that started a
 * new entry (whose thumbnail the caller stores). Nothing is ever removed here, apart from posts on
 * the hide list.
 */
export function mergeVideos(archive, items, {hidden = new Set(), polledAt = null} = {}) {
  const videos = (archive?.videos ?? []).map((video) => ({...video, posts: video.posts.filter((post) => !hidden.has(postKey(post.platform, post.id)))}))
    .filter((video) => video.posts.length);
  const known = new Set(videos.flatMap((video) => video.posts.map((post) => postKey(post.platform, post.id))));
  const taken = new Set(videos.map((video) => video.slug));
  const started = [];
  const ordered = items.filter(isVideoItem).sort((a, b) => Date.parse(a.published) - Date.parse(b.published));
  for (const item of ordered) {
    const key = postKey(item.platform, item.id);
    if (known.has(key) || hidden.has(key)) continue;
    const caption = String(item.text || item.title || '').trim();
    const post = {platform: item.platform, id: item.id, url: cleanUrl(item.url), embed: embedUrl(item.platform, item.id, item.url), published: item.published};
    const match = matchKey(caption);
    const at = Date.parse(item.published);
    const same = match && videos.find((video) => !video.posts.some((existing) => existing.platform === item.platform)
      && ((video.matchKey === match && Math.abs(Date.parse(video.published) - at) <= SAME_VIDEO_WINDOW_MS)
          || (Math.abs(Date.parse(video.published) - at) <= 2 * 3600000 && expandedCaptionMatch(video.caption, caption))));
    if (same) {
      same.posts.push(post);
      if (caption.length > same.caption.length) { same.caption = caption; same.title = cleanCaption(caption).slice(0, 110); same.tags = hashtags(caption); }
      if (at < Date.parse(same.published)) same.published = item.published;
    } else {
      const slug = slugFor(caption, item.published, taken);
      taken.add(slug);
      const video = {slug, matchKey: match, title: cleanCaption(caption).slice(0, 110), caption, tags: hashtags(caption), published: item.published, posts: [post], thumbnail: null, thumbnailWidth: null, thumbnailHeight: null};
      videos.push(video);
      started.push({video, item});
    }
    known.add(key);
  }
  // YouTube's player first: it is the one search engines read most reliably.
  const rank = (platform) => VIDEO_PLATFORMS.indexOf(platform);
  for (const video of videos) video.posts.sort((a, b) => rank(a.platform) - rank(b.platform));
  videos.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return {archive: {version: 1, polledAt: polledAt ?? archive?.polledAt ?? null, count: videos.length, videos}, started};
}
