import records from '../data/projects.json';

export const PROJECT_REVIEW_DATE = '2026-09-07';
export const projectPath = (slug: string) => `/projects/${slug}/`;
export const sourceLink = (project: typeof records[number], file = 'README.md') => `${project.repository}/blob/${project.commit}/${file}`;
export const projects = records.map(project => ({
  ...project,
  image: `/assets/images/projects/${project.slug}-20260907.webp`,
  imageWidth: project.slug === 'tikcord' ? 731 : 1440,
  imageHeight: project.slug === 'tikcord' ? 496 : project.slug === 'pearconnect' ? 955 : 1000,
}));
export type Project = typeof projects[number];
