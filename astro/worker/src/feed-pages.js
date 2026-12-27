// Renders the latest feed snapshots into pages as they are served.
//
// Every page that shows a feed is built with the snapshot packaged at build time. When the FEEDS
// KV namespace holds a valid snapshot, the Worker rewrites that page's feed containers with the
// markup the build would have produced from it (src/lib/feed-render.js), so a poll reaches
// visitors and crawlers without a rebuild. Without one the built page is served untouched.

import {
  SOCIAL_PLATFORMS,
  liveHeroAttributes,
  renderCommunityCards,
  renderSocialGroup,
  renderSocialHome,
  socialUpdatedLabel
} from '../../src/lib/feed-render.js';
import { localeOfPath } from '../../src/i18n/locales.mjs';
import { contentTag, readSnapshot } from './feeds.js';

// Which feeds each page shows. Their containers are elements that survive the build unchanged.
export const FEED_PAGES = {
  '/': ['social', 'live'],
  '/work/': ['social'],
  '/community/': ['community']
};

// [selector, { html } | { text } | { attrs }] pairs: what replaces each container's contents, or
// which of its attributes change.
const REWRITES = {
  live: (feed) => liveHeroAttributes(feed).map(([selector, attrs]) => [selector, { attrs }]),
  social(feed) {
    const label = socialUpdatedLabel(feed);
    return [
      ['[data-social-feed][data-feed-mode="one-per-source"]', { html: renderSocialHome(feed) }],
      ...SOCIAL_PLATFORMS.map((platform) => [`[data-social-feed][data-feed-platform="${platform}"]`, { html: renderSocialGroup(feed, platform) }]),
      ...(label ? [['[data-social-feed-updated]', { text: label }]] : [])
    ];
  },
  community: (feed) => [['[data-mellozone-blog]', { html: renderCommunityCards(feed) }]]
};

/**
 * What to render into the page at `pathname`: { rewrites, tag }, or null when the page shows no
 * feed or none of its feeds has a snapshot in KV. `tag` identifies the snapshots used, so it can
 * be added to the page's ETag.
 */
export async function feedPagePlan(env, pathname) {
  // A translated page shows the same feeds as its English page; the posts stay as written.
  const names = FEED_PAGES[pathname] || FEED_PAGES[localeOfPath(pathname)?.route];
  if (!names) return null;
  const rewrites = [];
  const tags = [];
  for (const name of names) {
    const snapshot = await readSnapshot(env, name);
    if (!snapshot) continue;
    try {
      rewrites.push(...REWRITES[name](snapshot));
      tags.push(await contentTag(JSON.stringify(snapshot)));
    } catch (error) {
      console.log(JSON.stringify({ type: 'feed_render_failed', feed: name, reason: String(error?.message || error).slice(0, 160) }));
    }
  }
  return rewrites.length ? { rewrites, tag: tags.join('.') } : null;
}

// The built page's ETag with the snapshot tag added, so a browser holding the built page (or an
// older snapshot) revalidates to the current one.
export function feedPageEtag(builtEtag, tag) {
  const base = (builtEtag || '').replace(/^W\//, '').replace(/^"|"$/g, '') || 'page';
  return `"${base}-${tag}"`;
}

const CONDITIONAL_HEADERS = ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range'];

const matchesEtag = (header, etag) => (header || '').split(',')
  .map((value) => value.trim().replace(/^W\//, ''))
  .some((value) => value === etag.replace(/^W\//, '') || value === '*');

// The asset layer normally supplies an ETag; if it does not, hash the actual built
// bytes, not the route or feed alone. GET and HEAD use the same representation.
async function builtTag(built) {
  const provided = built.headers.get('etag');
  if (provided) return provided;
  const bytes = await built.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return '"' + [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('') + '"';
}

/** Validators for unmodified public HTML. Dynamic plans are handled separately. */
export async function serveStaticPage(request, env) {
  // Preserve the asset layer's special precondition/range handling.
  if (['if-match', 'if-unmodified-since', 'if-range', 'range'].some(name => request.headers.has(name))) return env.ASSETS.fetch(request);
  const headers = new Headers(request.headers);
  for (const name of CONDITIONAL_HEADERS) headers.delete(name);
  const built = await env.ASSETS.fetch(new Request(request.url, {method:'GET', headers}));
  if (built.status !== 200 || !built.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    if (request.method !== 'HEAD') return built;
    await built.body?.cancel();
    return new Response(null, {status:built.status, headers:built.headers});
  }
  const responseHeaders = new Headers(built.headers);
  const etag = await builtTag(built);
  responseHeaders.set('etag', etag);
  if (!responseHeaders.has('last-modified')) {
    try {
      const metadata = await env.ASSETS.fetch(new Request(new URL('/assets/data/build-validators.json', request.url)));
      if (metadata.ok) {
        const value = (await metadata.json()).lastModified;
        if (typeof value === 'string' && Number.isFinite(Date.parse(value))) responseHeaders.set('last-modified', value);
      }
    } catch { /* No invented timestamps when build metadata is unavailable. */ }
  }
  // ETag takes precedence over a date validator. The date is only used for unchanged static HTML.
  const inm = request.headers.get('if-none-match');
  const ims = Date.parse(request.headers.get('if-modified-since') ?? '');
  const modified = Date.parse(responseHeaders.get('last-modified') ?? '');
  const unchanged = inm !== null ? matchesEtag(inm, etag) : Number.isFinite(ims) && Number.isFinite(modified) && ims >= modified;
  if (unchanged || request.method === 'HEAD') {
    await built.body?.cancel();
    return new Response(null, {status:unchanged ? 304 : 200, headers:responseHeaders});
  }
  return new Response(built.body, {status:200, headers:responseHeaders});
}

/** Two plans as one: both sets of rewrites, and both tags in the ETag. */
export function mergePlans(...plans) {
  const present = plans.filter(Boolean);
  if (!present.length) return null;
  return {rewrites: present.flatMap((plan) => plan.rewrites), tag: present.map((plan) => plan.tag).join('.')};
}

/**
 * The page at `pathname` with the latest feed snapshots, and anything in `extra` (the admin
 * panel's site settings), rendered into it. Null when there is nothing to change from the build,
 * so the caller serves the built page as usual.
 */
export async function serveFeedPage(request, env, pathname, extra = null) {
  const plan = mergePlans(await feedPagePlan(env, pathname), extra);
  if (!plan) return null;

  // Always ask for the full built page. Answered conditionally, the asset layer would return 304
  // for the built version even though the feed inside it has moved on.
  const headers = new Headers(request.headers);
  for (const name of CONDITIONAL_HEADERS) headers.delete(name);
  const built = await env.ASSETS.fetch(new Request(request.url, { method: 'GET', headers }));
  if (built.status !== 200 || !(built.headers.get('content-type') || '').toLowerCase().includes('text/html')) return built;

  const etag = feedPageEtag(await builtTag(built), plan.tag);
  const responseHeaders = new Headers(built.headers);
  responseHeaders.set('etag', etag);
  responseHeaders.delete('content-length');
  responseHeaders.delete('last-modified');
  if (matchesEtag(request.headers.get('if-none-match'), etag)) {
    await built.body?.cancel();
    return new Response(null, { status: 304, headers: responseHeaders });
  }
  if (request.method === 'HEAD') {
    await built.body?.cancel();
    return new Response(null, { status: 200, headers: responseHeaders });
  }
  return renderFeedPage(new Response(built.body, { status: 200, headers: responseHeaders }), plan.rewrites);
}

export function renderFeedPage(response, rewrites) {
  let rewriter = new HTMLRewriter();
  for (const [selector, content] of rewrites) {
    rewriter = rewriter.on(selector, {
      element(element) {
        if ('attrs' in content) {
          for (const [name, value] of Object.entries(content.attrs)) {
            if (value === null) element.removeAttribute(name);
            else element.setAttribute(name, value);
          }
        } else if ('html' in content) element.setInnerContent(content.html, { html: true });
        else if ('prepend' in content) element.prepend(content.prepend, { html: true });
        else if ('append' in content) element.append(content.append, { html: true });
        else if ('replace' in content) element.replace(content.replace, { html: true });
        else element.setInnerContent(content.text);
      }
    });
  }
  return rewriter.transform(response);
}
