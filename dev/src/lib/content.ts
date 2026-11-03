import { getCollection, type CollectionEntry } from 'astro:content';

export type EntryCollection = 'blog' | 'changelog';
export type Entry = CollectionEntry<EntryCollection>;

/** Same rule as the creator site: the frontmatter slug, otherwise the file name. */
export const entrySlug = (entry: Entry) => entry.data.slug || entry.id.replace(/\.md$/i, '');
export const entryPath = (collection: EntryCollection, entry: Entry) => `/${collection}/${entrySlug(entry)}/`;
export const entryModified = (entry: Entry) => entry.data.updated ?? entry.data.date;

/** Published entries, newest first. Drafts show only in `astro dev`, never in a build. */
export async function published<C extends EntryCollection>(collection: C) {
  const entries = await getCollection(collection, (entry) => import.meta.env.DEV || !entry.data.draft);
  return entries.sort((a, b) => b.data.date.getTime() - a.data.date.getTime()) as CollectionEntry<C>[];
}

export const formatDate = (date: Date, month: 'short' | 'long' = 'long') =>
  date.toLocaleDateString('en-US', { month, day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
