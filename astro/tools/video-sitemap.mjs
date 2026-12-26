// The <url> entries of /video-sitemap.xml, one per archived video that has a thumbnail and a
// player: Google lists a video only with both. Title and description are Sammy's caption, as on
// the watch page (src/lib/video-pages.ts keeps the same rules).
const SITE = 'https://akasammythepuppy.me';
const LABELS = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
const day = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

export function videoSitemapEntries(archive, xml) {
  const entries = [];
  const base = (video) => video.title || `${LABELS[video.posts[0]?.platform] ?? 'Social'} video, ${day(video.published)}`;
  const counts = new Map();
  for (const video of archive.videos ?? []) counts.set(base(video), (counts.get(base(video)) ?? 0) + 1);
  for (const video of archive.videos ?? []) {
    const player = video.posts.find((post) => post.embed);
    if (!player || !video.thumbnail) continue;
    const names = video.posts.map((post) => LABELS[post.platform] ?? post.platform);
    const title = counts.get(base(video)) > 1 && video.title ? `${video.title} (${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}, ${day(video.published)})` : base(video);
    const description = video.caption?.trim() || `${title}, posted on ${names.join(' and ')}.`;
    const tags = (video.tags ?? []).slice(0, 32).map((tag) => `<video:tag>${xml(tag)}</video:tag>`).join('');
    entries.push(`  <url><loc>${SITE}/social/videos/${video.slug}/</loc><video:video>`
      + `<video:thumbnail_loc>${xml(SITE + video.thumbnail)}</video:thumbnail_loc>`
      + `<video:title>${xml(title.slice(0, 100))}</video:title>`
      + `<video:description>${xml(description.slice(0, 2048))}</video:description>`
      + `<video:player_loc>${xml(player.embed)}</video:player_loc>`
      + `<video:publication_date>${xml(new Date(video.published).toISOString().replace('.000Z', '+00:00'))}</video:publication_date>`
      + `<video:uploader info="${SITE}/about/">Sammy The Femboy Puppy</video:uploader>`
      + `${tags}</video:video></url>`);
  }
  return entries;
}
