// Search and machine-readable identity for foulfoxhacks.dev, the same discipline as the creator
// site (AGENTS.md, rule 7): every canonical route has one H1, complete index/follow directives, a
// self-canonical, a structured identity, valid internal links and sitemap coverage.
// tools/test-built.mjs checks all of it against dist/.

import { HANDLE, PERSON_DESCRIPTION, SITE, SITE_NAME } from './profile';
import { getCollection } from 'astro:content';
import { AUTHOR, CREATOR_SITE, PROJECT_REVIEW_DATE, SOCIAL_LINKS, projects } from './shared';
import { entryModified, entryPath, published } from './content';
import { ABOUT_UPDATED } from './about';
import { CARD, cardPath } from './social-card.mjs';
import { READING_ITEMS, READING_POLLED } from './reading';
import { POLICY_EFFECTIVE } from './legal';
import { GITHUB_POLLED, allReleases } from './directory';

const releaseDates = (slug: string) => allReleases.filter(({ entry }) => entry.project.slug === slug).map(({ release }) => new Date(release.publishedAt));

/** The creator site's Person, by the same @id, so both sites describe one person. */
export const PERSON_ID = `${CREATOR_SITE}/#sammy`;
export const WEBSITE_ID = `${SITE}/#website`;

export const absolute = (path: string) => new URL(path, SITE).href;

/** The page's social card (src/lib/social-card.mjs), made by tools/build-brand-images.mjs. */
export const socialCard = (path: string, title: string) => ({ src: cardPath(path), width: CARD.width, height: CARD.height, alt: `${title}: social card for ${SITE_NAME}` });

/** foulfoxhacks.dev's own logo, Sammy's winking fox (tools/build-brand-images.mjs). */
export const SITE_LOGO = { src: '/brand/logo-512.webp', width: 512, height: 512 };

export function personNode() {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: AUTHOR,
    alternateName: [HANDLE, 'Sammy Belcastro', 'AKASammyThePuppy', 'Sammy The Puppy', 'Sammy The Foxxo'],
    url: `${CREATOR_SITE}/`,
    image: { '@type': 'ImageObject', url: `${CREATOR_SITE}/assets/images/site-logo-512.webp`, width: 512, height: 512 },
    description: PERSON_DESCRIPTION,
    sameAs: [`${SITE}/`, ...SOCIAL_LINKS.filter((link) => link.rel === 'me').map((link) => link.href)]
  };
}

export function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: `${SITE}/`,
    name: SITE_NAME,
    alternateName: [`${HANDLE}.dev`, 'FoulFoxHacks'],
    image: { '@type': 'ImageObject', url: absolute(SITE_LOGO.src), width: SITE_LOGO.width, height: SITE_LOGO.height },
    inLanguage: 'en-US',
    publisher: { '@id': PERSON_ID },
    author: { '@id': PERSON_ID }
  };
}

/** Breadcrumb trail for a page, Home first. Each step is [name, path]. */
export function breadcrumbNode(trail: ReadonlyArray<readonly [string, string]>) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [['Home', '/'] as const, ...trail].map(([name, path], index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: absolute(path)
    }))
  };
}

export interface Route {
  path: string;
  lastmod: Date;
  /** Shown in llms.txt. */
  title: string;
}

/**
 * Every indexable route with its last-modified date. The sitemap, llms.txt and the built-site
 * checks all read this list, so a page cannot be added without being listed, or listed without
 * existing.
 */
export async function indexableRoutes(): Promise<Route[]> {
  const [posts, changes, studies] = await Promise.all([published('blog'), published('changelog'), getCollection('case-studies')]);
  const latest = (dates: Date[]) => new Date(Math.max(...dates.map((date) => date.getTime())));
  const reviewed = new Date(`${PROJECT_REVIEW_DATE}T12:00:00Z`);
  const about = new Date(`${ABOUT_UPDATED}T12:00:00Z`);
  const changeDates = changes.map(entryModified);
  const postDates = posts.map(entryModified);

  const routes: Route[] = [
    { path: '/', title: 'Home', lastmod: latest([reviewed, about, ...changeDates, ...postDates]) },
    { path: '/about/', title: 'About', lastmod: about },
    { path: '/tools/', title: 'Projects', lastmod: latest([reviewed, ...allReleases.map(({ release }) => new Date(release.publishedAt))]) },
    ...projects.map((tool) => ({ path: `/tools/${tool.slug}/`, title: tool.name, lastmod: latest([new Date(`${tool.reviewed}T12:00:00Z`), ...releaseDates(tool.slug)]) })),
    { path: '/releases/', title: 'Releases', lastmod: latest([reviewed, ...allReleases.map(({ release }) => new Date(release.publishedAt))]) },
    { path: '/contribute/', title: 'Contribute', lastmod: new Date(`${GITHUB_POLLED}T12:00:00Z`) },
    { path: '/case-studies/', title: 'Case studies', lastmod: latest(studies.map((study) => study.data.updated)) },
    ...studies.map((study) => ({ path: `/case-studies/${study.data.slug}/`, title: study.data.title, lastmod: study.data.updated })),
    { path: '/changelog/', title: 'Changelog', lastmod: latest(changeDates) },
    { path: '/privacy/', title: 'Privacy policy', lastmod: new Date(`${POLICY_EFFECTIVE}T12:00:00Z`) },
    { path: '/terms/', title: 'Terms of service', lastmod: new Date(`${POLICY_EFFECTIVE}T12:00:00Z`) },
    ...changes.map((entry) => ({ path: entryPath('changelog', entry), title: entry.data.title, lastmod: entryModified(entry) }))
  ];
  // The blog index is indexable once it has a published post or a reading list; an empty one is
  // kept out of search. Its date moves with the posts and with the day the feeds were last read.
  if (posts.length || READING_ITEMS.length) {
    const read = READING_ITEMS.length ? [new Date(`${READING_POLLED}T12:00:00Z`)] : [];
    routes.push({ path: '/blog/', title: 'Blog', lastmod: latest([...postDates, ...read]) });
    routes.push(...posts.map((entry) => ({ path: entryPath('blog', entry), title: entry.data.title, lastmod: entryModified(entry) })));
  }
  return routes;
}
