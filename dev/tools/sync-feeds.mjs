// Refreshes src/data/feed-items.json, the reading list on /blog/, from the public feeds listed in
// src/data/feed-sources.json.
//
// The build never fetches a feed: it reads this file, so a build works offline and a feed outage
// cannot break the site. When a source fails, its last good entries stay and its row says what
// went wrong, so a broken feed is visible instead of silently emptying a section. Like every
// poller here, it always records polledAt (AGENTS.md, rule 13), and npm run check:freshness fails
// when the list is older than its budget. Each entry's banner is copied into public/reading/
// (tools/lib/banners.mjs); an entry whose banner cannot be copied keeps its stripes cover. For
// Mello Zone's own blogs, the whole article goes into src/data/feed-articles.json.
//
//   npm run sync:feeds

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { BANNER_DIR, copyBanner, removeStaleBanners } from './lib/banners.mjs';
import { toolFetch } from './lib/http.mjs';
import { articleBody } from './lib/article.mjs';
import { ArticlesFile, ItemsFile, MAX_FEED_BYTES, SourcesFile, pageItem, parseFeed, parseSitemap, selectItems } from './lib/feeds.mjs';

const SOURCES = new URL('../src/data/feed-sources.json', import.meta.url);
const OUTPUT = new URL('../src/data/feed-items.json', import.meta.url);
const ARTICLES = new URL('../src/data/feed-articles.json', import.meta.url);

const config = SourcesFile.parse(JSON.parse(await readFile(SOURCES, 'utf8')));
const topics = new Set(config.topics.map((topic) => topic.id));
for (const source of config.sources) {
  if (!topics.has(source.topic)) throw new Error(`${source.id}: unknown topic "${source.topic}"`);
}

let previous = { items: [], sources: [] };
try {
  previous = ItemsFile.parse(JSON.parse(await readFile(OUTPUT, 'utf8')));
} catch {
  // First run, or a file this version cannot read: start clean.
}

let previousArticles = { articles: [] };
try {
  previousArticles = ArticlesFile.parse(JSON.parse(await readFile(ARTICLES, 'utf8')));
} catch {
  // First run.
}

const today = new Date().toISOString().slice(0, 10);
const headers = { Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8', 'User-Agent': 'foulfoxhacks.dev reading list (+https://foulfoxhacks.dev/blog/)' };

/** A blog without a feed: each post page its sitemap lists, read for its share tags only. */
async function sitemapItems(xml, source) {
  const items = [];
  for (const page of parseSitemap(xml, source)) {
    try {
      const response = await toolFetch(page.url, { headers: { Accept: 'text/html', 'User-Agent': headers['User-Agent'] } });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      const html = await response.text();
      if (html.length > MAX_FEED_BYTES) throw new Error('page is larger than the limit');
      const item = pageItem(html, page, source);
      if (item) items.push(item);
    } catch (error) {
      console.warn(`${source.id}: skipped ${page.url} (${String(error?.message ?? error).slice(0, 120)})`);
    }
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

const bySource = new Map();
const status = [];
for (const source of config.sources) {
  const before = previous.sources.find((row) => row.id === source.id);
  const keep = () => previous.items.filter((item) => item.source === source.id);
  try {
    const response = await toolFetch(source.feed, { headers });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    const xml = await response.text();
    if (xml.length > MAX_FEED_BYTES) throw new Error('feed is larger than the limit');
    const items = source.format === 'sitemap' ? await sitemapItems(xml, source) : parseFeed(xml, source);
    if (!items.length) throw new Error('no entry had a title, an https address and a date');
    bySource.set(source.id, items);
    status.push({ id: source.id, ok: true, lastSuccess: today });
    console.log(`${source.id}: ${items.length} entries`);
  } catch (error) {
    bySource.set(source.id, keep());
    const problem = String(error?.message ?? error).slice(0, 200);
    status.push({ id: source.id, ok: false, ...(before?.lastSuccess ? { lastSuccess: before.lastSuccess } : {}), problem });
    console.warn(`${source.id}: kept the last good entries (${problem})`);
  }
}

const chosen = selectItems(bySource, { today, perRelease: 1, kinds: new Map(config.sources.map((source) => [source.id, source.kind])), evergreen: new Set(config.sources.filter((source) => source.evergreen).map((source) => source.id)) });

// Banners, a few at a time. The source's address for the banner is not written to the file.
await mkdir(BANNER_DIR, { recursive: true });
const previousByUrl = new Map(previous.items.map((item) => [item.url, item]));
const items = new Array(chosen.length);
let next = 0;
let copied = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < chosen.length) {
      const index = next++;
      const { banner, ...item } = chosen[index];
      try {
        const image = await copyBanner({ ...item, banner }, previousByUrl.get(item.url));
        items[index] = image ? { ...item, ...image } : item;
        if (image) copied += 1;
      } catch (error) {
        items[index] = item;
        console.warn(`${item.source}: no banner for ${item.url} (${String(error?.message ?? error).slice(0, 120)})`);
      }
    }
  })
);
await removeStaleBanners(items);

// The whole article, for Mello Zone's own blogs only (feed-sources.json, fullText). An article that
// cannot be read this time keeps the copy from the last run; its page links out without one.
const fullText = new Set(config.sources.filter((source) => source.fullText).map((source) => source.id));
const articles = [];
for (const item of items.filter((row) => fullText.has(row.source))) {
  try {
    const response = await toolFetch(item.url, { headers: { Accept: 'text/html', 'User-Agent': headers['User-Agent'] } });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    const html = await response.text();
    if (html.length > MAX_FEED_BYTES) throw new Error('page is larger than the limit');
    const body = articleBody(html, item.url);
    if (!body) throw new Error('no <article> with enough text');
    articles.push({ url: item.url, ...body });
  } catch (error) {
    const kept = previousArticles.articles.find((row) => row.url === item.url);
    if (kept) articles.push(kept);
    console.warn(`${item.source}: ${kept ? 'kept the last copy of' : 'no article for'} ${item.url} (${String(error?.message ?? error).slice(0, 120)})`);
  }
}
await writeFile(
  ARTICLES,
  `${JSON.stringify(
    ArticlesFile.parse({
      polledAt: today,
      about: 'Written by tools/sync-feeds.mjs: the whole article of each entry from the sources marked fullText in feed-sources.json (Mello Zone only), rebuilt from an allowlist by tools/lib/article.mjs.',
      articles
    }),
    null,
    2
  )}\n`
);

const output = ItemsFile.parse({
  polledAt: today,
  about: 'Written by tools/sync-feeds.mjs from the feeds in feed-sources.json. Titles, addresses, dates and banner images only.',
  sources: status,
  items
});
await writeFile(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
const failed = status.filter((row) => !row.ok).length;
console.log(`${items.length} entries from ${status.length - failed} of ${status.length} sources, ${copied} with banners, ${articles.length} full articles; polledAt ${today}.`);
if (failed === status.length) {
  console.error('::error::Every feed failed; the reading list kept its previous entries.');
  process.exit(1);
}
