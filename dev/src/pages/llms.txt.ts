import type { APIRoute } from 'astro';
import { ABOUT_ME, HANDLE, SITE_NAME } from '../lib/profile';
import { DEVELOPMENT_INTRO, OTHER_REPOSITORIES } from '../lib/about';
import { AUTHOR, CREATOR_SITE, projects } from '../lib/shared';
import { absolute, indexableRoutes } from '../lib/seo';
import { toolPath } from '../lib/tools';

// llms.txt (https://llmstxt.org): a plain summary of the site for language-model readers, beside
// robots.txt and the sitemap, as the creator site publishes one.
export const GET: APIRoute = async () => {
  const routes = await indexableRoutes();
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> ${AUTHOR} (${HANDLE}): ${ABOUT_ME} ${DEVELOPMENT_INTRO}`,
    '',
    `This is where Sammy's software lives: install guides, known limits and releases. Where a project's source is in another project's repository, or is private, its Source link says so on the project page. The creator site is ${CREATOR_SITE}/, and both describe the same person.`,
    '',
    '## Tools',
    '',
    ...projects.map((tool) => `- [${tool.name}](${absolute(toolPath(tool.slug))}): ${tool.summary} Markdown: ${absolute(`/tools/${tool.slug}.md`)} Source: ${tool.repository}`),
    '',
    '## Pages',
    '',
    ...routes.filter((route) => !route.path.startsWith('/tools/') || route.path === '/tools/').map((route) => `- [${route.title}](${absolute(route.path)})`),
    '',
    '## Other public repositories',
    '',
    ...OTHER_REPOSITORIES.map((repo) => `- [${repo.name}](${repo.url})${repo.fork ? ' (fork)' : ''}${repo.description ? `: ${repo.description}` : ''}`),
    ''
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
