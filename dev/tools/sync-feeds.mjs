// Refreshes src/data/feed-items.json, the reading list on /blog/, from the public feeds listed in
// src/data/feed-sources.json.
//
// The build never fetches a feed: it reads this file, so a build works offline and a feed outage
// cannot break the site. When a source fails, its last good entries stay and its row says what
// went wrong, so a broken feed is visible instead of silently emptying a section. Like every
// poller here, it always records polledAt (AGENTS.md, rule 13), and npm run check:freshness fails
// when the list is older than its budget.
//
//   npm run sync:feeds

import { readFile, writeFile } from 'node:fs/promises';
import { toolFetch } from './lib/http.mjs';
import { ItemsFile, MAX_FEED_BYTES, SourcesFile, parseFeed, selectItems } from './lib/feeds.mjs';

const SOURCES = new URL('../src/data/feed-sources.json', import.meta.url);
const OUTPUT = new URL('../src/data/feed-items.json', import.meta.url);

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

const today = new Date().toISOString().slice(0, 10);
const headers = { Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8', 'User-Agent': 'foulfoxhacks.dev reading list (+https://foulfoxhacks.dev/blog/)' };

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
    const items = parseFeed(xml, source);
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

const items = selectItems(bySource, { today, perRelease: 1, kinds: new Map(config.sources.map((source) => [source.id, source.kind])) });
const output = ItemsFile.parse({
  polledAt: today,
  about: 'Written by tools/sync-feeds.mjs from the feeds in feed-sources.json. Titles, addresses and dates only.',
  sources: status,
  items
});
await writeFile(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
const failed = status.filter((row) => !row.ok).length;
console.log(`${items.length} entries from ${status.length - failed} of ${status.length} sources; polledAt ${today}.`);
if (failed === status.length) {
  console.error('::error::Every feed failed; the reading list kept its previous entries.');
  process.exit(1);
}
