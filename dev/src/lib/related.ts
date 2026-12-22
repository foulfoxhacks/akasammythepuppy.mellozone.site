// What to read next. Every suggestion is chosen at build time from what the site already has, so it
// is plain HTML and the same for every visitor: no tracking decides it.
import { type Entry, type EntryCollection, entryPath, published } from './content';
import { READING_ITEMS, type ReadingItem } from './reading';

export type Suggestion = { entry: Entry; collection: EntryCollection };

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9.+-]{2,}/g) ?? []);
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that', 'into', 'site', 'foulfoxhacks.dev']);

function overlap(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const word of a) if (!STOP.has(word) && b.has(word)) shared += 1;
  return shared;
}

const entryWords = (entry: Entry) => words([...entry.data.keywords, entry.data.title].join(' '));

/**
 * Up to `limit` posts and changelog entries for the end of an entry: those of the same series first,
 * then by keywords and title words in common, newest first among equals. When nothing shares a
 * word, the newest entries fill the list, so a reader always has somewhere to go.
 */
export async function readNext(current: Entry, collection: EntryCollection, limit = 3): Promise<Suggestion[]> {
  const [posts, changes] = await Promise.all([published('blog'), published('changelog')]);
  const here = entryPath(collection, current);
  const mine = entryWords(current);
  const series = current.data.series;
  const candidates: Suggestion[] = [
    ...posts.map((entry) => ({ entry, collection: 'blog' as const })),
    ...changes.map((entry) => ({ entry, collection: 'changelog' as const }))
  ].filter((candidate) => entryPath(candidate.collection, candidate.entry) !== here);
  const scored = candidates.map((candidate) => ({
    candidate,
    score: (series && candidate.entry.data.series === series ? 100 : 0) + (candidate.collection === 'blog' ? 1 : 0) + overlap(mine, entryWords(candidate.entry)) * 3
  }));
  scored.sort((a, b) => b.score - a.score || b.candidate.entry.data.date.getTime() - a.candidate.entry.data.date.getTime());
  return scored.slice(0, limit).map(({ candidate }) => candidate);
}

/** The other entries of a series, oldest first, for the series list at the top of an entry. */
export async function seriesOf(current: Entry, collection: EntryCollection): Promise<Suggestion[]> {
  const series = current.data.series;
  if (!series) return [];
  const entries = await published(collection);
  return entries
    .filter((entry) => entry.data.series === series)
    .sort((a, b) => a.data.date.getTime() - b.data.date.getTime())
    .map((entry) => ({ entry, collection }));
}

/** Reading-list entries whose source matters to a project on this site, newest first. */
export const readingForProject = (slug: string, limit = 3): ReadingItem[] =>
  READING_ITEMS.filter((item) => item.source.related.some((project) => project.slug === slug)).slice(0, limit);

/**
 * Reading-list entries that share words with an entry's keywords and title, or whose source is
 * named in them; the newest entries fill any gap. One entry per source, so the row is varied.
 */
export function readingForEntry(current: Entry, limit = 3): ReadingItem[] {
  const mine = entryWords(current);
  const scored = READING_ITEMS.map((item) => ({
    item,
    score: overlap(mine, words(`${item.title} ${item.source.name}`)) + (mine.has(item.source.name.toLowerCase()) ? 2 : 0)
  }));
  scored.sort((a, b) => b.score - a.score || b.item.date.localeCompare(a.item.date));
  const seen = new Set<string>();
  const chosen: ReadingItem[] = [];
  for (const { item } of scored) {
    if (seen.has(item.source.id)) continue;
    seen.add(item.source.id);
    chosen.push(item);
    if (chosen.length === limit) break;
  }
  return chosen;
}

/**
 * A varied feed, newest first: each source's newest entry, then each one's next, and so on, so no
 * one busy feed fills the row. For the sideways rows on the home page and the blog.
 */
export function feedMix(limit = 12, items: ReadingItem[] = READING_ITEMS): ReadingItem[] {
  const bySource = new Map<string, ReadingItem[]>();
  for (const item of items) bySource.set(item.source.id, [...(bySource.get(item.source.id) ?? []), item]);
  const rounds: ReadingItem[][] = [];
  for (const entries of bySource.values()) entries.forEach((item, index) => (rounds[index] ??= []).push(item));
  return rounds.flatMap((round) => round.sort((a, b) => b.date.localeCompare(a.date))).slice(0, limit);
}

/** The newest entry of each topic, newest first: a varied row for the home page. */
export function latestAcrossTopics(limit = 3): ReadingItem[] {
  const seen = new Set<string>();
  const chosen: ReadingItem[] = [];
  for (const item of READING_ITEMS) {
    if (seen.has(item.source.topic)) continue;
    seen.add(item.source.topic);
    chosen.push(item);
    if (chosen.length === limit) break;
  }
  return chosen;
}
