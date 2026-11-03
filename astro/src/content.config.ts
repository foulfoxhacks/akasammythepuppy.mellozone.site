import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Search results show about 60 characters of a title and 160 of a description. An entry whose
// title or summary is longer can give a shorter searchTitle or description for its <title> and
// meta description; the page itself still shows the full title and summary.
const SEARCH_TITLE_MAX = 60;
const DESCRIPTION_MAX = 160;

const entrySchema = z.object({
  title: z.string().min(1),
  searchTitle: z.string().min(1).max(SEARCH_TITLE_MAX).optional(),
  summary: z.string().min(1),
  description: z.string().min(1).max(DESCRIPTION_MAX).optional(),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  slug: z.string().optional(),
  draft: z.boolean().default(false),
  keywords: z.array(z.string().min(1)).min(1).max(12),
  image: z.string().startsWith('/assets/images/').optional(),
  imageAlt: z.string().min(1).optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional()
}).superRefine((data, context) => {
  const imageFields = [data.image, data.imageAlt, data.imageWidth, data.imageHeight];
  const supplied = imageFields.filter((value) => value !== undefined).length;
  if (supplied !== 0 && supplied !== imageFields.length) {
    context.addIssue({
      code: 'custom',
      message: 'image, imageAlt, imageWidth, and imageHeight must be supplied together'
    });
  }
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: entrySchema
});

// Changelog entries are written here, so each one must fit search results; blog posts keep the
// title and summary Sammy wrote.
const changelog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/changelog' }),
  schema: entrySchema.superRefine((data, context) => {
    if (!data.searchTitle && data.title.length > SEARCH_TITLE_MAX) {
      context.addIssue({ code: 'custom', message: `a title over ${SEARCH_TITLE_MAX} characters needs a searchTitle` });
    }
    if (!data.description && data.summary.length > DESCRIPTION_MAX) {
      context.addIssue({ code: 'custom', message: `a summary over ${DESCRIPTION_MAX} characters needs a description` });
    }
  })
});

export const collections = { blog, changelog };
