import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The same entry shape as the creator site's blog and changelog (astro/src/content.config.ts), so
// an entry can move between the two sites without rewriting its frontmatter.
const entrySchema = z.object({
  title: z.string().min(1).max(90),
  summary: z.string().min(50).max(320),
  /** The search snippet. Required when the summary is longer than a result can show. */
  description: z.string().min(50).max(160).optional(),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  slug: z.string().regex(/^[a-z0-9-]+$/).optional(),
  draft: z.boolean().default(false),
  keywords: z.array(z.string().min(1)).min(1).max(12)
}).refine((data) => data.description || data.summary.length <= 160, {
  message: 'add a description of at most 160 characters; the summary is too long for a search result',
  path: ['description']
});

const blog = defineCollection({
  loader: glob({ pattern: '**/[^_]*.md', base: './src/content/blog' }),
  schema: entrySchema
});

const changelog = defineCollection({
  loader: glob({ pattern: '**/[^_]*.md', base: './src/content/changelog' }),
  schema: entrySchema
});

export const collections = { blog, changelog };
