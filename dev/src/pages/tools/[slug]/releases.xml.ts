import type { APIRoute } from 'astro';
import { atomFeed } from '../../../lib/atom';
import { directory, releaseFeedPath, type DirectoryEntry } from '../../../lib/directory';
import { toolPath } from '../../../lib/tools';

/** A release feed for each project whose repository GitHub answers for. */
export function getStaticPaths() {
  return directory.filter((entry) => entry.repo.available).map((entry) => ({ params: { slug: entry.project.slug }, props: { entry } }));
}

export const GET: APIRoute = ({ props }) => {
  const { entry } = props as { entry: DirectoryEntry };
  return atomFeed({
    title: `${entry.project.name} releases`,
    subtitle: `Releases of ${entry.project.name} as published on GitHub.`,
    path: releaseFeedPath(entry.project.slug),
    alternate: `${toolPath(entry.project.slug)}#releases`,
    items: entry.releases.map((release) => ({ entry, release }))
  });
};
