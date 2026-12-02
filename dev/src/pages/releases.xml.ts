import type { APIRoute } from 'astro';
import { atomFeed } from '../lib/atom';
import { SITE_NAME } from '../lib/profile';
import { SITE_RELEASE_FEED, allReleases } from '../lib/directory';

/** Every project's releases in one feed, newest first. */
export const GET: APIRoute = () =>
  atomFeed({
    title: `${SITE_NAME} releases`,
    subtitle: "Releases of Sammy's projects as published on GitHub.",
    path: SITE_RELEASE_FEED,
    alternate: '/releases/',
    items: allReleases.slice(0, 50)
  });
