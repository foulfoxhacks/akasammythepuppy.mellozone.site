// Public archive routes remain accessible; only editor-selected standalone records join search.
import inventory from '../data/search-inventory.json' with { type: 'json' };

export const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
export const NOINDEX_ROBOTS = 'noindex, follow';
export function archiveNoindex(pathname) {
  if (pathname === '/social/posts/') return true;
  const change = pathname.match(/^\/changelog\/([^/]+)\/$/);
  if (change) return !inventory.changelog.includes(change[1]);
  const video = pathname.match(/^\/social\/videos\/([^/]+)\/$/);
  if (video) return !Object.hasOwn(inventory.videos, video[1]);
  return false;
}
export const archiveRobots = (pathname) => archiveNoindex(pathname) ? NOINDEX_ROBOTS : INDEX_ROBOTS;
export const curatedVideo = (slug) => Object.hasOwn(inventory.videos, slug) ? inventory.videos[slug] : null;
export const curatedArchive = (archive) => ({ ...archive, videos: (archive.videos ?? []).filter(video => curatedVideo(video.slug) && video.thumbnail && video.posts.find(post => post.embed)?.embed.startsWith('https://www.youtube-nocookie.com/')) });
