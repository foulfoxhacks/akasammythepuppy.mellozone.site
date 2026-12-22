// The reading list on /blog/: entries from public feeds (src/data/feed-items.json, written by
// tools/sync-feeds.mjs) joined to their sources, topics and the projects each source matters to.
// The build only reads the file; it never fetches a feed.
import config from '../data/feed-sources.json';
import feed from '../data/feed-items.json';
import { projects } from './shared';

type SourceConfig = (typeof config.sources)[number];
export type ReadingSource = SourceConfig & { ok: boolean; lastSuccess?: string; problem?: string; related: Array<{ slug: string; name: string }> };
export type ReadingItem = { source: ReadingSource; title: string; url: string; date: string };

/** The day the feeds were last read, as the poller recorded it. */
export const READING_POLLED = feed.polledAt;

const projectName = new Map(projects.map((project) => [project.slug, project.name]));

export const READING_SOURCES: ReadingSource[] = config.sources.map((source) => {
  const status = feed.sources.find((row) => row.id === source.id);
  return {
    ...source,
    ok: status?.ok ?? false,
    lastSuccess: status?.lastSuccess,
    problem: status?.problem,
    // Only projects that are on this site; a slug without a record is left out, not guessed.
    related: source.projects.flatMap((slug) => (projectName.has(slug) ? [{ slug, name: projectName.get(slug)! }] : []))
  };
});

const sourceById = new Map(READING_SOURCES.map((source) => [source.id, source]));

export const READING_ITEMS: ReadingItem[] = feed.items.flatMap((item) => {
  const source = sourceById.get(item.source);
  return source ? [{ ...item, source }] : [];
});

/** Each topic with its entries, newest first, in the order the topics are listed. */
export const READING_TOPICS = config.topics
  .map((topic) => ({
    ...topic,
    items: READING_ITEMS.filter((item) => item.source.topic === topic.id),
    sources: READING_SOURCES.filter((source) => source.topic === topic.id)
  }))
  .filter((topic) => topic.items.length > 0);
