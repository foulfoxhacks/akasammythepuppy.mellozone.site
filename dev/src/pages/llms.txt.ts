import type { APIRoute } from 'astro';
import { HANDLE, PERSON_DESCRIPTION, SITE_NAME, WORK_INTRO } from '../lib/profile';
import { AUTHOR, CREATOR_SITE, projects } from '../lib/shared';
import { absolute, indexableRoutes } from '../lib/seo';
import { OTHER_REPOSITORIES } from '../lib/about';

// llms.txt (https://llmstxt.org): a plain summary of the site for language-model readers, beside
// robots.txt and the sitemap, as the creator site publishes one.
export const GET: APIRoute = async () => {
  const routes = await indexableRoutes();
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> ${AUTHOR} (${HANDLE}) — ${PERSON_DESCRIPTION} ${WORK_INTRO}`,
    '',
    `This is the developer side of ${AUTHOR}. The canonical creator site is ${CREATOR_SITE}/, and both describe the same person.`,
    '',
    '## Pages',
    '',
    ...routes.map((route) => `- [${route.title}](${absolute(route.path)})`),
    '',
    '## Reviewed projects',
    '',
    ...projects.map((project) => `- [${project.name}](${project.repository}): ${project.summary} Full write-up: ${CREATOR_SITE}/projects/${project.slug}/`),
    '',
    '## Other public repositories',
    '',
    ...OTHER_REPOSITORIES.map((repo) => `- [${repo.name}](${repo.url})${repo.fork ? ' (fork)' : ''}${repo.description ? `: ${repo.description}` : ''}`),
    ''
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
