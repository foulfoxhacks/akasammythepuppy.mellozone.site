// Reading RSS 2.0 and Atom feeds for the reading list on /blog/ (tools/sync-feeds.mjs).
//
// Feeds are untrusted input. Nothing here evaluates markup: an entry is cut out of a bounded
// document, and only its title, address and date are kept, as plain text, then checked with
// ametherian-schema. An entry without a valid https address or a date is dropped, never guessed.
// No article text is kept: the reading list links to the source, which is the source's own page.
// The one thing kept besides the title, address and date is the article's banner image, which
// Sammy approved on 2026-12-22: tools/sync-feeds.mjs copies it onto the site, so a visitor's browser
// never asks the source for it.

import { array, literal, number, object, string } from '@foulfoxhacks/ametherian-schema';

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
      /**
       * `sitemap` for a blog with no feed: `feed` is its sitemap, and each post page under
       * `pathPrefix` gives its title, date and banner from its own share tags.
       */
      format: literal('feed', 'sitemap').optional(),
      pathPrefix: string({ pattern: /^\/[\w\/-]*$/, max: 100 }).optional(),
      /** Kept however old its entries are: a community's guides stay worth reading. */
      evergreen: literal(true, false).optional(),
      /**
       * Each entry's whole article is copied onto its page here (tools/lib/article.mjs). Only for
       * Mello Zone's own blogs, approved by Sammy on 2026-12-22; never for anyone else's.
       */
      fullText: literal(true, false).optional(),
      projects: array(string({ pattern: ID }), { max: 12 })
    }),
    { min: 1, max: 60 }
  )
});

export const Item = object({
  source: string({ pattern: ID }),
  title: string({ min: 1, max: MAX_TITLE }),
  url: string({ pattern: /^https:\/\/\S+$/, max: 2048 }),
  date: string({ pattern: ISO_DAY }),
  /** The banner's address at the source, while syncing only; never written to the file. */
  banner: string({ pattern: /^https:\/\/\S+$/, max: 2048 }).optional(),
  /** The banner as copied onto this site, under /reading/, with its size. */
  image: string({ pattern: /^\/reading\/[a-f0-9]{16}\.webp$/ }).optional(),
  imageWidth: number({ min: 1, max: 4000 }).optional(),
  imageHeight: number({ min: 1, max: 4000 }).optional()
});

/** The articles of the `fullText` sources, by address, written next to the items by the sync. */
export const ArticlesFile = object({
  polledAt: string({ pattern: ISO_DAY }),
  about: string({ min: 1, max: 400 }),
  articles: array(
    object({
      url: string({ pattern: /^https:\/\/\S+$/, max: 2048 }),
      html: string({ min: 1, max: 200000 }),
      words: number({ min: 0, max: 100000 })
    }),
    { max: 200 }
  )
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

const httpsUrl = (raw, base) => {
  if (!raw) return null;
  try {
    const url = new URL(decode(raw.trim()), base);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

/**
 * An entry's banner, as the feed names it: a Media RSS image, an image enclosure, or else the first
 * image in its summary or content. Only the address is read; nothing of the summary is kept.
 */
export function bannerOf(block, base) {
  const attrValue = (attrs, name) => {
    const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"|\\b${name}\\s*=\\s*'([^']*)'`, 'i'));
    return match ? (match[1] ?? match[2]) : '';
  };
  for (const [, attrs] of block.matchAll(/<media:(?:content|thumbnail)\b([^>]*)>/gi)) {
    const medium = attrValue(attrs, 'medium');
    const type = attrValue(attrs, 'type');
    if ((medium && medium !== 'image') || (type && !type.startsWith('image/'))) continue;
    const url = httpsUrl(attrValue(attrs, 'url'), base);
    if (url) return url;
  }
  for (const [, attrs] of block.matchAll(/<enclosure\b([^>]*)>/gi)) {
    if (!attrValue(attrs, 'type').startsWith('image/')) continue;
    const url = httpsUrl(attrValue(attrs, 'url'), base);
    if (url) return url;
  }
  const body = decode(field(block, ['content:encoded', 'content', 'description', 'summary']).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  const img = body.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i);
  return img ? httpsUrl(img[1], base) : null;
}

/** The page's own share image (Open Graph, then Twitter), from the <head> of an article page. */
export function shareImageOf(html, base) {
  const head = String(html).slice(0, 400_000).split(/<\/head>/i)[0];
  for (const key of ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']) {
    for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
      const named = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (named !== key) continue;
      const url = httpsUrl(tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1] ?? '', base);
      if (url) return url;
    }
  }
  return null;
}

function day(block) {
  const raw = text(field(block, ['pubDate', 'published', 'updated', 'dc:date']));
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10);
}

export const MAX_SITEMAP_PAGES = 6;

/**
 * The post pages a sitemap lists for a source: https addresses on the source's own host, under its
 * `pathPrefix` (and not the prefix itself), newest first by lastmod, at most MAX_SITEMAP_PAGES.
 */
export function parseSitemap(xml, source) {
  if (typeof xml !== 'string' || xml.length > MAX_FEED_BYTES) return [];
  const host = new URL(source.site).host;
  const prefix = (source.pathPrefix ?? '/').replace(/\/?$/, '/');
  const pages = [];
  for (const [block] of xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    const loc = httpsUrl(text(field(block, ['loc'])), source.site);
    if (!loc) continue;
    const url = new URL(loc);
    if (url.host !== host || !url.pathname.startsWith(prefix) || url.pathname.length <= prefix.length) continue;
    const lastmod = Date.parse(text(field(block, ['lastmod'])));
    pages.push({ url: loc, lastmod: Number.isNaN(lastmod) ? null : new Date(lastmod).toISOString().slice(0, 10) });
  }
  return pages.sort((a, b) => (b.lastmod ?? '').localeCompare(a.lastmod ?? '')).slice(0, MAX_SITEMAP_PAGES);
}

/** One post page as an item: its share title, its publication date (else the sitemap's) and its share image. */
export function pageItem(html, page, source) {
  const head = String(html).slice(0, 400_000).split(/<\/head>/i)[0];
  const metaOf = (key) => {
    for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
      const named = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (named === key) return text(tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i)?.slice(1).find(Boolean) ?? '');
    }
    return '';
  };
  let title = metaOf('og:title') || text(field(head, ['title']));
  const published = Date.parse(metaOf('article:published_time'));
  const date = Number.isNaN(published) ? page.lastmod : new Date(published).toISOString().slice(0, 10);
  if (!title || !date) return null;
  if (title.length > MAX_TITLE) title = `${title.slice(0, MAX_TITLE - 1).trimEnd()}…`;
  const banner = shareImageOf(html, page.url);
  const checked = Item.safeParse({ source: source.id, title, url: page.url, date, ...(banner ? { banner } : {}) });
  return checked.ok ? checked.value : null;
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
    const banner = bannerOf(block, url);
    const checked = Item.safeParse({ source: source.id, title, url, date, ...(banner ? { banner } : {}) });
    if (checked.ok) items.push(checked.value);
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * The reading list from each source's entries: entries newer than `maxAgeDays` before `today`,
 * at most `perSource` from each source (`perRelease` from a release feed, which can publish several
 * builds a day), one entry per address, newest first.
 */
export function selectItems(bySource, { today, perSource = 4, perRelease = 2, kinds = new Map(), evergreen = new Set(), maxAgeDays = 120 }) {
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - maxAgeDays * 86400000).toISOString().slice(0, 10);
  const seen = new Set();
  const chosen = [];
  for (const [id, items] of bySource) {
    const limit = kinds.get(id) === 'releases' ? perRelease : perSource;
    let kept = 0;
    for (const item of items) {
      if (kept >= limit) break;
      if ((item.date < oldest && !evergreen.has(id)) || item.date > today || seen.has(item.url)) continue;
      seen.add(item.url);
      chosen.push(item);
      kept += 1;
    }
  }
  return chosen.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
