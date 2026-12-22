// Starts a blog post as a draft, checked against the same rules the build applies
// (src/content.config.ts), so a post cannot be started in a shape that would fail the build.
//
//   npm run new:post -- --title "Title" --summary "One or two sentences..." --keywords "VRChat,Unity"
//                       [--description "Search snippet, at most 160 characters"] [--series "Series name"]
//
// The file is written to src/content/blog/<date>-<slug>.md with draft: true. Drafts show in
// `npm run dev` only; delete the draft line to publish.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    title: { type: 'string' },
    summary: { type: 'string' },
    description: { type: 'string' },
    keywords: { type: 'string' },
    series: { type: 'string' },
    date: { type: 'string' }
  }
});

const problems = [];
const title = values.title?.trim() ?? '';
const summary = values.summary?.trim() ?? '';
const description = values.description?.trim();
const keywords = (values.keywords ?? '').split(',').map((word) => word.trim()).filter(Boolean);
const date = values.date ?? new Date().toISOString().slice(0, 10);

if (title.length < 1 || title.length > 90) problems.push('--title is required, at most 90 characters.');
if (title.length + ' | foulfoxhacks.dev'.length > 70) problems.push(`--title makes a page title of ${title.length + 18} characters; keep it under 53 so the page title fits in 70.`);
if (summary.length < 50 || summary.length > 320) problems.push(`--summary must be 50 to 320 characters (it is ${summary.length}).`);
if (description !== undefined && (description.length < 50 || description.length > 160)) problems.push(`--description must be 50 to 160 characters (it is ${description.length}).`);
if (!description && summary.length > 160) problems.push('--summary is longer than a search result shows: add --description of at most 160 characters.');
if (keywords.length < 1 || keywords.length > 12) problems.push('--keywords needs one to twelve, separated by commas.');
if (values.series !== undefined && (values.series.length < 3 || values.series.length > 60)) problems.push('--series must be 3 to 60 characters.');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) problems.push('--date must look like 2026-12-22.');

const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
if (title && !slug) problems.push('--title needs some letters or numbers for its address.');
const file = new URL(`../src/content/blog/${date}-${slug}.md`, import.meta.url);
if (slug && existsSync(file)) problems.push(`A post already exists at src/content/blog/${date}-${slug}.md.`);

if (problems.length) {
  console.error(`Not written:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const quote = (text) => JSON.stringify(text);
const lines = [
  '---',
  `title: ${quote(title)}`,
  `summary: ${quote(summary)}`,
  ...(description ? [`description: ${quote(description)}`] : []),
  `date: ${date}`,
  `slug: ${slug}`,
  ...(values.series ? [`series: ${quote(values.series.trim())}`] : []),
  '# Drafts show in `npm run dev` only. Delete the next line to publish.',
  'draft: true',
  'keywords:',
  ...keywords.map((word) => `  - ${quote(word)}`),
  '---',
  '',
  ''
];
await writeFile(file, lines.join('\n'), { flag: 'wx' });
console.log(`Wrote src/content/blog/${date}-${slug}.md (a draft). Write the post below the frontmatter; sections start with "## ".`);
