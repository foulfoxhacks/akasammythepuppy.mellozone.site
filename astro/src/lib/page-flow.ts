// "Where next": the onward links every page ends with (docs/page-flow.md).
//
// A page reaches its end and the site should carry on, not stop. Each page source marks the spot
// with <!--page-next--> just before </main>, and PageDocument.astro renders three onward links
// there from the table below, so the whole site's flow can be read, and changed, in one place.
// A page that carries the marker but has no entry here fails the build.
//
// Each destination has one title and one line, used wherever it is linked, so a visitor meets
// the same description of a page from every page that points to it, and each sentence is
// translated once (src/i18n/messages). Titles reuse the navigation labels where there is one.
// The lines describe what each page already says about itself; they add no new facts.

export interface Destination {
  readonly title: string;
  readonly line: string;
}

export const MELLO_ZONE = 'https://mellozone.site/';

export const DESTINATIONS: Readonly<Record<string, Destination>> = {
  '/': { title: 'Home', line: 'Start at the top: who I am, what I make and where to find it.' },
  '/about/': { title: 'About', line: 'The full story: the fandom, VRChat and the road to Mello Zone.' },
  '/work/': { title: 'Work', line: 'Skills, streaming, VRChat avatars, development and music.' },
  '/projects/': { title: 'Projects', line: 'Software and web projects, with setup notes and source.' },
  '/community/': { title: 'Community', line: 'How I build communities across Discord, VRChat and the web.' },
  '/schedule/': { title: 'Schedule', line: 'Planned streams and community events, and how to read them.' },
  '/live/': { title: 'Live', line: 'Whether I’m live right now, and where to watch.' },
  '/connect/': { title: 'Connect', line: 'Every official profile, and how to reach me.' },
  '/accounts/': { title: 'Accounts', line: 'Every official account, with its status and when it was last checked.' },
  '/timeline/': { title: 'Timeline', line: 'Milestones and releases, in the order they happened.' },
  '/social/': { title: 'Social archive', line: 'Recent posts from each platform, and when each was last synced.' },
  '/social/posts/': { title: 'Posts', line: 'Posts Sammy writes here, newest first.' },
  '/press/': { title: 'Press', line: 'Official bios, names, photos and interview contact.' },
  '/media-kit/': { title: 'Media kit', line: 'Platforms, dated audience numbers and recent work.' },
  '/blog/': { title: 'Blog', line: 'Announcements and life updates.' },
  '/changelog/': { title: 'Changelog', line: 'Every change to this site, and how it was checked.' },
  '/now/': { title: 'Now', line: 'What I’m doing now, and what’s coming up.' },
  '/avatars/': { title: 'Avatars', line: 'VRChat avatars I’ve built, customized or worked on.' },
  '/buttons/': { title: 'Buttons', line: 'Old-web 88×31 buttons, and a furry webring.' },
  '/guestbook/': { title: 'Guestbook', line: 'Leave a message, and read what others left.' },
  '/trust/': { title: 'Trust', line: 'Safety, privacy and where to go if something’s wrong.' },
  '/privacy/': { title: 'Privacy', line: 'What this site collects, and the choices you have.' },
  '/terms/': { title: 'Terms', line: 'The terms for using this site.' },
  '/stream-rules/': { title: 'Stream rules', line: 'The rules for my stream chat, and a guide for new viewers.' },
  '/conduct/': { title: 'Conduct policy', line: 'How people treat each other in my spaces.' },
  '/report/': { title: 'Report a problem', line: 'Tell me about abuse, a scam or something broken. I read every report.' },
  '/do-not-share/': { title: 'Do not share my information', line: 'What counts as private, and what to do if you see it posted.' },
  '/trust/gdpr/': { title: 'GDPR and your rights', line: 'Your rights over your personal data in the EU and UK.' },
  '/trust/coppa/': { title: 'Children’s privacy', line: 'This site is for adults; what parents and guardians can do.' },
  '/trust/responsible-ai/': { title: 'Responsible AI', line: 'Where AI is used on this site, and where it isn’t.' },
  [MELLO_ZONE]: { title: 'Mello Zone', line: 'The community’s own site: joining, standards, events and safety.' }
};

/**
 * The three onward links of each page, in order. Blog posts share 'blog-entry' and changelog
 * entries share 'changelog-entry'. Each list points forward to what a visitor on that page is
 * most likely to want next, and never back to the page itself.
 */
export const PAGE_NEXT: Readonly<Record<string, readonly [string, string, string]>> = {
  '/': ['/now/', '/blog/', '/press/'],
  '/about/': ['/work/', '/timeline/', '/connect/'],
  '/work/': ['/projects/', '/schedule/', '/press/'],
  '/projects/': ['/work/', '/about/', '/connect/'],
  '/community/': [MELLO_ZONE, '/schedule/', '/connect/'],
  '/schedule/': ['/live/', '/community/', '/connect/'],
  '/live/': ['/schedule/', '/stream-rules/', '/connect/'],
  '/connect/': ['/accounts/', '/press/', '/media-kit/'],
  '/accounts/': ['/connect/', '/press/', '/timeline/'],
  '/timeline/': ['/about/', '/projects/', '/accounts/'],
  '/social/': ['/media-kit/', '/accounts/', '/connect/'],
  '/social/posts/': ['/social/', '/connect/', '/community/'],
  // A video's watch page: more videos, then the places to follow Sammy and join the community.
  'video-entry': ['/social/', '/connect/', '/community/'],
  '/press/': ['/media-kit/', '/about/', '/connect/'],
  '/media-kit/': ['/press/', '/projects/', '/connect/'],
  '/blog/': ['/now/', '/schedule/', '/connect/'],
  'blog-entry': ['/blog/', '/now/', '/connect/'],
  '/changelog/': ['/trust/', '/blog/', '/projects/'],
  'changelog-entry': ['/changelog/', '/trust/', '/blog/'],
  '/now/': ['/blog/', '/schedule/', '/projects/'],
  '/avatars/': ['/work/', '/about/', '/connect/'],
  '/buttons/': ['/guestbook/', '/now/', '/connect/'],
  '/guestbook/': ['/buttons/', '/now/', '/connect/'],
  '/trust/': ['/privacy/', '/terms/', '/report/'],
  '/privacy/': ['/trust/', '/terms/', '/report/'],
  '/terms/': ['/privacy/', '/trust/', '/conduct/'],
  '/stream-rules/': ['/conduct/', '/live/', '/report/'],
  '/conduct/': ['/stream-rules/', '/report/', '/trust/'],
  '/report/': ['/trust/', '/conduct/', '/do-not-share/'],
  '/do-not-share/': ['/report/', '/press/', '/trust/'],
  '/mellozone/safety/': [MELLO_ZONE, '/report/', '/trust/'],
  '/trust/gdpr/': ['/privacy/', '/trust/coppa/', '/trust/'],
  '/trust/coppa/': ['/privacy/', '/trust/gdpr/', '/trust/'],
  '/trust/responsible-ai/': ['/trust/', '/privacy/', '/changelog/'],
  // The error page is served at any address, so it routes back into the site.
  '/404/': ['/', '/about/', '/connect/']
};

export const NEXT_EYEBROW = 'Keep exploring';
export const NEXT_HEADING = 'Where to next?';

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** The PAGE_NEXT key for a pathname: entries share their collection's key. */
export function pageNextKey(pathname: string): string {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  if (path === '/404.html/' || path === '/404/') return '/404/';
  if (/^\/blog\/[^/]+\/$/.test(path)) return 'blog-entry';
  if (/^\/changelog\/[^/]+\/$/.test(path)) return 'changelog-entry';
  if (/^\/social\/videos\/[^/]+\/$/.test(path)) return 'video-entry';
  return path;
}

/** The "where next" block for a page, as HTML. */
export function renderPageNext(pathname: string): string {
  const key = pageNextKey(pathname);
  const targets = PAGE_NEXT[key];
  if (!targets) throw new Error(`src/lib/page-flow.ts has no "where next" links for ${pathname}`);
  const cards = targets.map((href) => {
    const destination = DESTINATIONS[href];
    if (!destination) throw new Error(`src/lib/page-flow.ts has no description of ${href}`);
    const external = /^https?:/.test(href);
    return `<li><a class="flow-card" href="${escapeHtml(href)}"><h3>${escapeHtml(destination.title)}</h3><p>${escapeHtml(destination.line)}</p><span aria-hidden="true" class="flow-card-go">${external ? '↗' : '→'}</span></a></li>`;
  }).join('');
  return `<nav aria-labelledby="page-next-title" class="flow-section flow-next" data-page-next=""><div class="flow-shell"><div class="flow-section-head"><p class="flow-eyebrow">${NEXT_EYEBROW}</p><h2 id="page-next-title">${NEXT_HEADING}</h2></div><ul class="flow-grid" data-cols="3">${cards}</ul></div></nav>`;
}

const PLACEHOLDER = /<!--\s*page-next\s*-->/;

/** Replaces a page source's <!--page-next--> marker with its "where next" block. */
export function injectPageNext(source: string, pathname: string): string {
  if (!PLACEHOLDER.test(source)) return source;
  return source.replace(PLACEHOLDER, renderPageNext(pathname));
}
