import type { APIRoute } from 'astro';
import { projects, sourceLink, type Project } from '../../lib/shared';
import { absolute } from '../../lib/seo';
import { releaseUrl, reviewedLabel, toolPath } from '../../lib/tools';

// A plain Markdown version of each tool page for language-model readers, linked from the page and
// llms.txt. The Worker marks these noindex: the HTML page stays the one search landing page.
export function getStaticPaths() {
  return projects.map((tool) => ({ params: { slug: tool.slug }, props: { tool } }));
}

export const GET: APIRoute = ({ props }) => {
  const tool = props.tool as Project;
  const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
  const text = [
    `# ${tool.name}`,
    '',
    `> ${tool.summary}`,
    '',
    `Canonical page: ${absolute(toolPath(tool.slug))}`,
    `Source: ${tool.repository}`,
    `Status: ${tool.status}`,
    `License: ${tool.license}`,
    `Languages: ${tool.languages.join(', ')}`,
    `Reviewed: ${reviewedLabel(tool)}, at commit ${tool.commit}`,
    '',
    '## What problem does it solve?',
    '',
    tool.problem,
    '',
    '## Status',
    '',
    tool.statusDetail,
    '',
    '## Features',
    '',
    list(tool.features),
    '',
    '## Before you install',
    '',
    list(tool.requirements),
    '',
    '## Install',
    '',
    tool.installIntro,
    '',
    '```sh',
    tool.install,
    '```',
    '',
    tool.installNote,
    '',
    '## Known limits',
    '',
    list(tool.limitations),
    '',
    '## Documentation',
    '',
    list(tool.docs.map((doc) => `[${doc.label}](${sourceLink(tool, doc.path)})`)),
    '',
    '## Releases',
    '',
    tool.releaseNote,
    '',
    releaseUrl(tool),
    ''
  ];
  return new Response(text.join('\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
};
