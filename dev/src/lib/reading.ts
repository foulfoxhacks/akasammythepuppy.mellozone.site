// The reading list on /blog/: entries from public feeds (src/data/feed-items.json, written by
// tools/sync-feeds.mjs) joined to their sources, topics and the projects each source matters to.
// The build only reads the file; it never fetches a feed.
import config from '../data/feed-sources.json';
import feed from '../data/feed-items.json';
import { projects } from './shared';

type SourceConfig = (typeof config.sources)[number];
export type ReadingSource = SourceConfig & { ok: boolean; lastSuccess?: string; problem?: string; related: Array<{ slug: string; name: string }> };
export type ReadingItem = {
  source: ReadingSource;
  title: string;
  url: string;
  date: string;
  /** Its page on this site, /blog/<slug>/. */
  slug: string;
  path: string;
  /** The article's banner, copied onto this site by the sync (tools/lib/banners.mjs). */
  banner?: { src: string; width: number; height: number };
};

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

const slugify = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/, '');

// Each entry's page address comes from its title; a title two sources share takes its source's id.
const taken = new Set<string>();
export const READING_ITEMS: ReadingItem[] = feed.items.flatMap((raw) => {
  const item = raw as typeof raw & { image?: string; imageWidth?: number; imageHeight?: number };
  const source = sourceById.get(item.source);
  if (!source) return [];
  let slug = slugify(item.title) || source.id;
  // Addresses that are only digits belong to the blog's pages (/blog/2/).
  if (/^\d+$/.test(slug)) slug = `${source.id}-${slug}`;
  if (taken.has(slug)) slug = `${source.id}-${slug}`.slice(0, 90);
  const base = slug;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  taken.add(slug);
  const banner = item.image && item.imageWidth && item.imageHeight ? { src: item.image, width: item.imageWidth, height: item.imageHeight } : undefined;
  return [{ source, title: item.title, url: item.url, date: item.date, slug, path: `/blog/${slug}/`, banner }];
});

/** Each topic with its entries, newest first, in the order the topics are listed. */
export const READING_TOPICS = config.topics
  .map((topic) => ({
    ...topic,
    items: READING_ITEMS.filter((item) => item.source.topic === topic.id),
    sources: READING_SOURCES.filter((source) => source.topic === topic.id)
  }))
  .filter((topic) => topic.items.length > 0);
