// What the video watch pages (src/pages/social/videos/[slug].astro), the Social page's video list
// and the video sitemap (tools/generate-sitemap.mjs) say about each archived video. Every word of a
// title or description is Sammy's own caption; only the fallback for a caption that is nothing but
// hashtags is a plain label of platform and date.
import archive from '../data/video-archive.json';

export const SITE = 'https://akasammythepuppy.me';
export const PLATFORM_LABELS: Record<string, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };

export interface VideoPost { platform: string; id: string; url: string; embed: string | null; published: string; }
export interface Video { slug: string; title: string; caption: string; tags: string[]; published: string; posts: VideoPost[]; thumbnail: string | null; thumbnailWidth: number | null; thumbnailHeight: number | null; }

export const videos: Video[] = (archive.videos as Video[]).filter((video) => video.posts.length > 0);

const day = (value: string) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

export const videoPath = (video: Video) => `/social/videos/${video.slug}/`;
export const platformsOf = (video: Video) => video.posts.map((post) => PLATFORM_LABELS[post.platform] ?? post.platform);
export const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');

/** The caption without hashtags, or "TikTok video, December 16, 2026" when that leaves nothing. */
function baseTitle(video: Video) {
  return video.title || `${platformsOf(video)[0]} video, ${day(video.published)}`;
}
// Two videos with the same caption are told apart by their date, so every page's title is its own.
const titleCounts = new Map<string, number>();
for (const video of videos) titleCounts.set(baseTitle(video), (titleCounts.get(baseTitle(video)) ?? 0) + 1);
export function videoTitle(video: Video) {
  const title = baseTitle(video);
  return (titleCounts.get(title) ?? 0) > 1 && video.title ? `${title} (${listed(platformsOf(video))}, ${day(video.published)})` : title;
}

/** The whole caption, which is what Sammy wrote under the video, for the page and the sitemap. */
export function videoDescription(video: Video) {
  const caption = video.caption.trim();
  const posted = `Posted ${day(video.published)} on ${listed(platformsOf(video))}.`;
  // A caption of hashtags alone says nothing on its own, so the page says what and when first.
  if (!video.title) return `${videoTitle(video)}. ${posted}${caption ? ` ${caption}` : ''}`;
  return (titleCounts.get(baseTitle(video)) ?? 0) > 1 ? `${posted} ${caption}` : caption;
}

/** The first player search engines can load: YouTube's, then TikTok's, then Instagram's. */
export const primaryPost = (video: Video) => video.posts.find((post) => post.embed) ?? null;

export const publishedDay = day;
