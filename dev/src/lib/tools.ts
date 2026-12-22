// The developer tools, foulfoxhacks.dev's main job: this site is where the software lives, with its
// install steps, known limits and releases. The reviewed records stay in
// astro/src/data/projects.json, read through src/lib/shared.ts.

import { projects, sourceLink, type Project } from './shared';

export const toolPath = (slug: string) => `/tools/${slug}/`;

export const reviewedLabel = (tool: Project) =>
  new Date(`${tool.reviewed}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The tool's release notes: a tagged release, a changelog file, or its reviewed commit. */
export const releaseUrl = (tool: Project) =>
  ('releaseUrl' in tool && tool.releaseUrl) || ('releasePath' in tool && tool.releasePath ? sourceLink(tool, tool.releasePath as string) : `${tool.repository}/commits/${tool.commit}`);

export const relatedTools = (tool: Project) =>
  ((tool.related as string[] | undefined) ?? []).map((slug) => projects.find((candidate) => candidate.slug === slug)).filter((candidate): candidate is Project => Boolean(candidate));

/** Tools grouped by category, in record order, for the hub. */
export const toolsByCategory = () => {
  const groups = new Map<string, Project[]>();
  for (const tool of projects) groups.set(tool.category, [...(groups.get(tool.category) ?? []), tool]);
  return [...groups];
};

/** The status without its version: "Beta", "Released", "Source release". */
export const shortStatus = (tool: Project) => tool.status.split(' · ')[0];

/**
 * How a project is presented, chosen from its media rather than set by hand: an architecture or
 * integration diagram is shown as a drawing on its own plate, a small capture beside its text at
 * its real size, a full screenshot as a two-page spread.
 */
export type Presentation = 'drawing' | 'detail' | 'spread';
export const presentation = (tool: Project): Presentation =>
  /diagram/i.test(tool.mediaKind) ? 'drawing' : tool.imageWidth < 1000 ? 'detail' : 'spread';
