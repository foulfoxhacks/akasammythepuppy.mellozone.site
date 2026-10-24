import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const entrySchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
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

const changelog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/changelog' }),
  schema: entrySchema
});

export const collections = { blog, changelog };
