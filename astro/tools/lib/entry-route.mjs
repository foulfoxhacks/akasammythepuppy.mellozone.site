// The public address of a blog or changelog entry, from its source file.
//
// Entry files are named YYYY-MM-DD-name.md, but a page is built at the entry's `slug`
// (src/pages/blog/[...slug].astro, src/pages/changelog/[...slug].astro), so the file name alone
// gives an address that doesn't exist. This follows tools/generate-sitemap.mjs.

import path from 'node:path';
import matter from '@foulfoxhacks/ametherian-frontmatter';

const slugify = (value) => String(value || '').trim().toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

/** `/section/slug/` for an entry's Markdown, or null for a draft, which has no page. */
export function entryRoute(section, fileName, source) {
  const {data} = matter(source, {dates: 'date'});
  if (data.draft === true) return null;
  const slug = slugify(data.slug || path.basename(fileName, '.md'));
  return slug ? `/${section}/${slug}/` : null;
}
