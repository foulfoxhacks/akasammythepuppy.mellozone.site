// Reading RSS 2.0 and Atom feeds for the reading list on /blog/ (tools/sync-feeds.mjs).
//
// Feeds are untrusted input. Nothing here evaluates markup: an entry is cut out of a bounded
// document, and only its title, address and date are kept, as plain text, then checked with
// ametherian-schema. An entry without a valid https address or a date is dropped, never guessed.
// No article text is kept: the reading list links to the source, which is the source's own page.

import { array, literal, object, string } from '@foulfoxhacks/ametherian-schema';

export const MAX_FEED_BYTES = 3 * 1024 * 1024;
export const MAX_TITLE = 160;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9-]+$/;

export const SourcesFile = object({
  about: string({ min: 1 }),
  topics: array(object({ id: string({ pattern: ID }), title: string({ min: 1, max: 60 }) }), { min: 1, max: 12 }),
  sources: array(
    object({
      id: string({ pattern: ID }),
      name: string({ min: 1, max: 60 }),
      site: string({ pattern: /^https:\/\/\S+$/ }),
      feed: string({ pattern: /^https:\/\/\S+$/ }),
      topic: string({ pattern: ID }),
      kind: literal('articles', 'releases'),
      /** A release feed keeps stable releases only, unless the project ships mostly as betas. */
      prereleases: literal(true, false).optional(),
      /** For a broad feed: only entries whose title matches this pattern (case-insensitive). */
      include: string({ min: 1, max: 200 }).optional(),
      projects: array(string({ pattern: ID }), { max: 12 })
    }),
    { min: 1, max: 60 }
  )
});

export const Item = object({
  source: string({ pattern: ID }),
  title: string({ min: 1, max: MAX_TITLE }),
  url: string({ pattern: /^https:\/\/\S+$/, max: 2048 }),
  date: string({ pattern: ISO_DAY })
});

export const ItemsFile = object({
  polledAt: string({ pattern: ISO_DAY }),
  about: string({ min: 1 }),
  sources: array(
    object({
      id: string({ pattern: ID }),
      ok: literal(true, false),
      lastSuccess: string({ pattern: ISO_DAY }).optional(),
      problem: string({ max: 200 }).optional()
    }),
    { max: 60 }
  ),
  items: array(Item, { max: 600 })
});

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

/** Text of a feed field: CDATA unwrapped, tags removed, entities decoded, whitespace collapsed. */
export function text(raw = '') {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Tags are removed after the first decode too, since some feeds escape HTML inside a title.
  const once = decode(unwrapped.replace(/<[^>]*>/g, ' '));
  return decode(once.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function decode(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const field = (block, names) => {
  for (const name of names) {
    const match = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
    if (match) return match[1];
  }
  return '';
};

/** An entry's address: Atom's alternate (or first) link, RSS's <link>, or a permalink guid. */
function link(block, base) {
  const atomLinks = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]).filter((attrs) => /\bhref\s*=/.test(attrs));
  const attrsOf = (attrs, name) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"|\\b${name}\\s*=\\s*'([^']*)'`, 'i'));
  const alternate = atomLinks.find((attrs) => !attrsOf(attrs, 'rel') || /alternate/i.test(attrsOf(attrs, 'rel')[1] ?? attrsOf(attrs, 'rel')[2]));
  const candidates = [];
  if (alternate) {
    const href = attrsOf(alternate, 'href');
    candidates.push(href[1] ?? href[2]);
  }
  candidates.push(text(field(block, ['link'])));
  const guid = block.match(/<guid\b([^>]*)>([\s\S]*?)<\/guid>/i);
  if (guid && !/isPermaLink\s*=\s*"false"/i.test(guid[1])) candidates.push(text(guid[2]));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(decode(candidate.trim()), base);
      if (url.protocol === 'https:') return url.toString();
    } catch {
      // Not an address; try the next candidate.
    }
  }
  return null;
}

function day(block) {
  const raw = text(field(block, ['pubDate', 'published', 'updated', 'dc:date']));
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10);
}

/** A title that is only a version or tag ("v1.2.3", "r188", "gui-v1.2.0"), with no name. */
const BARE_VERSION = /^(?:[a-z]+-)?v?r?\d[\w.+-]*$/i;
const PRERELEASE = /\b(alpha|beta|rc\d*|pre|preview|nightly|canary)\b/i;

/**
 * The entries of one feed, newest first, as validated items. A release feed keeps stable releases
 * only (unless the source sets `prereleases`), and a bare version ("v1.2.3") is prefixed with the source's name.
 */
export function parseFeed(xml, source) {
  if (typeof xml !== 'string' || xml.length > MAX_FEED_BYTES) return [];
  const include = source.include ? new RegExp(source.include, 'i') : null;
  const items = [];
  for (const match of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = match[0];
    let title = text(field(block, ['title']));
    const url = link(block, source.site);
    const date = day(block);
    if (!title || !url || !date) continue;
    if (include && !include.test(title)) continue;
    if (source.kind === 'releases') {
      if (!source.prereleases && PRERELEASE.test(title)) continue;
      if (BARE_VERSION.test(title)) title = `${source.name} ${title}`;
    }
    if (title.length > MAX_TITLE) title = `${title.slice(0, MAX_TITLE - 1).trimEnd()}…`;
    const checked = Item.safeParse({ source: source.id, title, url, date });
    if (checked.ok) items.push(checked.value);
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * The reading list from each source's entries: entries newer than `maxAgeDays` before `today`,
 * at most `perSource` from each source (`perRelease` from a release feed, which can publish several
 * builds a day), one entry per address, newest first.
 */
export function selectItems(bySource, { today, perSource = 4, perRelease = 2, kinds = new Map(), maxAgeDays = 120 }) {
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - maxAgeDays * 86400000).toISOString().slice(0, 10);
  const seen = new Set();
  const chosen = [];
  for (const [id, items] of bySource) {
    const limit = kinds.get(id) === 'releases' ? perRelease : perSource;
    let kept = 0;
    for (const item of items) {
      if (kept >= limit) break;
      if (item.date < oldest || item.date > today || seen.has(item.url)) continue;
      seen.add(item.url);
      chosen.push(item);
      kept += 1;
    }
  }
  return chosen.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
