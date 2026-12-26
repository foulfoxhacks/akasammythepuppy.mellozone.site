// The post feed at /social/posts/: posts Sammy writes in the console's Feeder with "Show on my site"
// ticked. The page is built with an empty list (src/pages/social/posts.astro); the Worker renders
// the posts from FEEDS `feeder:posts` into its [data-site-posts] container as the page is served
// (feed-pages.js renderFeedPage), so a post appears without a rebuild, for visitors and crawlers.
//
// Never shown: a post marked NSFW (the public site carries no NSFW), a post whose time hasn't come,
// and a deleted one. Every value is escaped; images and links are https only.

import { POSTS_KEY, publicHttps } from './feeder.js';
import { contentTag } from './feeds.js';

export const POSTS_PATH = '/social/posts/';
export const MAX_SHOWN = 50;
const KV_CACHE_TTL = 60;

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[char]);
const DAY = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short'});

/** The posts the site may show at `now`, newest first. `toInstant` turns a New York time into ms. */
export function shownPosts(posts, now, toInstant) {
  return (Array.isArray(posts) ? posts : [])
    .filter((post) => post && post.site === true && !post.nsfw && post.status !== 'deleted' && typeof post.text === 'string')
    .map((post) => ({...post, shownAt: post.at ? toInstant(post.at) : Date.parse(post.createdAt)}))
    .filter((post) => Number.isFinite(post.shownAt) && post.shownAt <= now)
    .sort((a, b) => b.shownAt - a.shownAt)
    .slice(0, MAX_SHOWN);
}

/** A post's text as HTML: escaped, with line breaks kept and its own https links made clickable. */
function richText(text) {
  return escape(text).replace(/https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g, (url) => `<a href="${url}" rel="noopener nofollow ugc">${url.replace(/^https:\/\//, '')}</a>`).replace(/\n/g, '<br>');
}

/** One post as the list item the page shows. */
export function renderPost(post) {
  const iso = new Date(post.shownAt).toISOString();
  const image = publicHttps(post.image);
  const link = publicHttps(post.url);
  const tags = (post.hashtags ?? []).filter((tag) => /^[\p{L}\p{N}_]{1,40}$/u.test(tag));
  return [
    `<li class="records-row site-post" id="${escape(post.id)}">`,
    `<p class="records-platform"><a href="#${escape(post.id)}"><time datetime="${iso}">${escape(DAY.format(post.shownAt))}</time></a></p>`,
    '<div class="records-main">',
    post.title ? `<h3>${escape(post.title)}</h3>` : '',
    `<p class="site-post-text">${richText(post.text)}</p>`,
    image ? `<figure class="site-post-image"><img src="${escape(image)}" alt="${escape(post.imageAlt || '')}" loading="lazy" decoding="async"></figure>` : '',
    link ? `<p class="site-post-link"><a href="${escape(link)}" rel="noopener nofollow ugc">${escape(new URL(link).hostname.replace(/^www\./, ''))} ↗</a></p>` : '',
    '</div>',
    `<p class="records-meta">${tags.map((tag) => `<span class="records-status">#${escape(tag)}</span>`).join('')}</p>`,
    '</li>'
  ].join('');
}

/** The list's markup: the posts, or the empty line the build also shows. */
export function renderPosts(posts) {
  if (!posts.length) return '<li class="records-row"><p class="records-main">No posts yet.</p></li>';
  return posts.map(renderPost).join('');
}

/** A feed-pages plan for /social/posts/: the list and its count. Null on any other page. */
export async function sitePostsPlan(env, pathname, now = Date.now(), toInstant) {
  if (pathname !== POSTS_PATH || !env.FEEDS) return null;
  let posts = [];
  try { posts = JSON.parse(await env.FEEDS.get(POSTS_KEY, {cacheTtl: KV_CACHE_TTL}) ?? '[]'); } catch { posts = []; }
  const shown = shownPosts(posts, now, toInstant);
  if (!shown.length) return null;
  const html = renderPosts(shown);
  return {rewrites: [['[data-site-posts]', {html}], ['[data-site-posts-count]', {text: `${shown.length} ${shown.length === 1 ? 'post' : 'posts'}, newest first.`}]], tag: await contentTag(html)};
}
