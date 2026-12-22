import records from '../data/projects.json';

// The most recent source review across the projects: the hub states it, and each project page
// states its own.
export const PROJECT_REVIEW_DATE = records.map(project => project.reviewed).sort().at(-1) as string;
// Each guide lives on Sammy's developer site; /projects/ here is the bridge to them.
export const projectUrl = (slug: string) => `https://foulfoxhacks.dev/tools/${slug}/`;
export const sourceLink = (project: typeof records[number], file = 'README.md') => `${project.repository}/blob/${project.commit}/${file}`;
// Project images are named for the day they were captured; the first five were captured
// September 7, 2026, and a later project records its own date as imageDate.
export const projects = records.map(project => ({
  ...project,
  image: `/assets/images/projects/${project.slug}-${(project as { imageDate?: string }).imageDate ?? '20260907'}.webp`,
  imageWidth: (project as { imageWidth?: number }).imageWidth ?? (project.slug === 'tikcord' ? 731 : 1440),
  imageHeight: (project as { imageHeight?: number }).imageHeight ?? (project.slug === 'tikcord' ? 496 : project.slug === 'pearconnect' ? 955 : 1000),
}));
export type Project = typeof projects[number];
