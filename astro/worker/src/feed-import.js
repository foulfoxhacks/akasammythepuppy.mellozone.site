// Importing posts from a feed into the admin panel's editor: RSS 2.0, Atom and JSON Feed.
//
// Workers have no XML parser, so this reads the few elements a feed's items use with patterns,
// handling CDATA and entities. An imported post is never published here: it opens in the editor,
// as Markdown, for Sammy to check, confirm it can be republished, and publish.

import { createFetch } from '@foulfoxhacks/ametherian-http/edge';

const MAX_BYTES = 2_000_000;
const FEED_TIMEOUT_MS = 10_000;
const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™'};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[name.toLowerCase()] ?? match;
  });
}

// An element's text: CDATA as written, anything else with its entities decoded.
function inner(block, name) {
  const match = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  if (!match) return '';
  const cdata = match[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decodeEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
}
const all = (block, name) => [...block.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'gi'))].map((match) => decodeEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim());
const attribute = (tag, name) => decodeEntities(tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '');
const stripTags = (html) => decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function item({title, link, date, summary, html, categories}) {
  const published = Date.parse(date ?? '');
  return {
    title: stripTags(title || '').slice(0, 300),
    link: /^https?:\/\//.test(link ?? '') ? link.trim() : '',
    date: Number.isFinite(published) ? new Date(published).toISOString() : null,
    summary: stripTags(summary || html || '').slice(0, 600),
    html: String(html || summary || ''),
    categories: [...new Set((categories ?? []).map((value) => stripTags(value)).filter(Boolean))].slice(0, 12)
  };
}

/** {title, items} from a feed's text, or {error}. */
export function parseFeed(text) {
  const body = String(text ?? '').trim();
  if (body.startsWith('{')) {
    let data;
    try { data = JSON.parse(body); } catch { return {error: 'That address returned JSON that isn’t a feed.'}; }
    if (!Array.isArray(data.items)) return {error: 'That JSON has no items, so it isn’t a JSON Feed.'};
    return {
      format: 'JSON Feed',
      title: stripTags(data.title ?? ''),
      items: data.items.map((entry) => item({
        title: entry.title, link: entry.url ?? entry.external_url, date: entry.date_published ?? entry.date_modified,
        summary: entry.summary, html: entry.content_html ?? (entry.content_text ? `<p>${String(entry.content_text).replace(/[<&]/g, (char) => (char === '<' ? '&lt;' : '&amp;')).replace(/\n{2,}/g, '</p><p>')}</p>` : ''),
        categories: entry.tags
      }))
    };
  }
  if (/<feed\b/i.test(body)) {
    const entries = [...body.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]);
    return {
      format: 'Atom',
      title: stripTags(inner(body.replace(/<entry\b[\s\S]*<\/entry>/gi, ''), 'title')),
      items: entries.map((entry) => {
        const links = [...entry.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
        const alternate = links.find((tag) => /rel\s*=\s*["']alternate["']/i.test(tag)) ?? links.find((tag) => !/rel\s*=/i.test(tag)) ?? '';
        return item({
          title: inner(entry, 'title'), link: attribute(alternate, 'href'),
          date: inner(entry, 'published') || inner(entry, 'updated'),
          summary: inner(entry, 'summary'), html: inner(entry, 'content'),
          categories: [...entry.matchAll(/<category\b[^>]*>/gi)].map((match) => attribute(match[0], 'term') || attribute(match[0], 'label'))
        });
      })
    };
  }
  if (/<rss\b|<channel\b|<rdf:RDF\b/i.test(body)) {
    const items = [...body.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((match) => match[1]);
    return {
      format: 'RSS',
      title: stripTags(inner(body.replace(/<item\b[\s\S]*<\/item>/gi, ''), 'title')),
      items: items.map((entry) => item({
        title: inner(entry, 'title'), link: inner(entry, 'link') || inner(entry, 'guid'),
        date: inner(entry, 'pubDate') || inner(entry, 'dc:date'),
        summary: inner(entry, 'description'), html: inner(entry, 'content:encoded') || inner(entry, 'description'),
        categories: all(entry, 'category')
      }))
    };
  }
  return {error: 'That address didn’t return an RSS, Atom or JSON feed.'};
}

/**
 * Fetches and parses a feed. Only https, a few seconds, and a couple of megabytes.
 *
 * The address is typed by whoever is signed in, so the request goes through ametherian-http's edge
 * client: the URL and every redirect hop are checked against its public-only destination policy,
 * and the body stops being read at MAX_BYTES instead of being read whole and measured afterwards.
 * The client is made per call, so it uses whichever fetch the runtime has at that moment.
 */
export async function fetchFeed(address) {
  let url;
  try { url = new URL(String(address ?? '').trim()); } catch { return {error: 'Enter the feed’s full address, starting with https://.'}; }
  if (url.protocol !== 'https:') return {error: 'Only https feeds can be imported.'};
  const guardedFetch = createFetch({timeoutMs: FEED_TIMEOUT_MS, maxResponseBytes: MAX_BYTES});
  const tooLarge = {error: 'That feed is too large to import from here.'};
  let response;
  try {
    response = await guardedFetch(url, {headers: {accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml, text/xml;q=0.9, */*;q=0.5', 'user-agent': 'akasammythepuppy-admin feed import'}, redirect: 'follow'});
  } catch (error) {
    if (error?.code === 'AMETHERIAN_LIMIT_EXCEEDED') return tooLarge;
    if (error?.code === 'AMETHERIAN_DESTINATION_BLOCKED') return {error: 'That address points somewhere a feed can’t be imported from.'};
    return {error: 'That feed couldn’t be reached. Check the address and try again.'};
  }
  if (!response.ok) return {error: `That feed answered HTTP ${response.status}.`};
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) return tooLarge;
  let text;
  try {
    text = await response.text();
  } catch (error) {
    return error?.code === 'AMETHERIAN_LIMIT_EXCEEDED' ? tooLarge : {error: 'That feed couldn’t be reached. Check the address and try again.'};
  }
  if (text.length > MAX_BYTES) return tooLarge;
  return {...parseFeed(text), url: url.href};
}

// ---------------------------------------------------------------------------- HTML to Markdown

const absolute = (href, base) => {
  try {
    const url = new URL(decodeEntities(href), base);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch { return ''; }
};

/**
 * A blog post's HTML as Markdown for the editor. Headings start at ## and keep their relative depth,
 * because the title is the page's only main heading. Scripts, styles, frames and forms are dropped, and only http(s) links
 * and images are kept.
 */
export function htmlToMarkdown(html, base = 'https://example.invalid/') {
  let text = String(html ?? '').replace(/\r\n/g, '\n');
  text = text.replace(/<(script|style|iframe|noscript|svg|form|object|embed|template)\b[\s\S]*?<\/\1>/gi, '');
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  const fences = [];
  text = text.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, code) => {
    fences.push('```\n' + decodeEntities(code.replace(/<[^>]*>/g, '')).replace(/\n+$/, '') + '\n```');
    return `\n\n\u0000${fences.length - 1}\u0000\n\n`;
  });
  // The shallowest heading in the article becomes ##, and the rest keep their depth below it, so the
  // outline steps down from the page's H1 without skipping a level (axe heading-order).
  const levels = [...text.matchAll(/<h([1-6])\b/gi)].map((match) => Number(match[1]));
  const shift = levels.length ? 2 - Math.min(...levels) : 0;
  text = text.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inside) => `\n\n${'#'.repeat(Math.min(Math.max(Number(level) + shift, 2), 6))} ${stripTags(inside)}\n\n`);
  text = text.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = absolute(attribute(tag, 'src'), base);
    return src ? `![${attribute(tag, 'alt').replace(/[[\]]/g, '')}](${src})` : '';
  });
  text = text.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attributes, inside) => {
    const href = absolute(attribute(`<a ${attributes}>`, 'href'), base);
    const label = inside.replace(/<[^>]*>/g, '').trim();
    return href && label ? `[${label}](${href})` : label;
  });
  text = text.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  text = text.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  text = text.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, code) => `\`${code.replace(/<[^>]*>/g, '')}\``);
  text = text.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inside) => `\n\n${stripBlocks(inside).split('\n').map((line) => `> ${line}`).join('\n')}\n\n`);
  text = text.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inside) => `\n\n${listItems(inside).map((line, index) => `${index + 1}. ${line}`).join('\n')}\n\n`);
  text = text.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_, inside) => `\n\n${listItems(inside).map((line) => `- ${line}`).join('\n')}\n\n`);
  text = text.replace(/<br\s*\/?>/gi, '  \n');
  text = text.replace(/<\/(p|div|section|article|figure|figcaption|header|footer|table|tr)>/gi, '\n\n');
  text = text.replace(/<hr\b[^>]*>/gi, '\n\n---\n\n');
  text = decodeEntities(text.replace(/<[^>]*>/g, ''));
  text = text.split('\n').map((line) => line.replace(/[ \t]+$/g, (space) => (space === '  ' ? space : ''))).join('\n');
  text = text.replace(/\u0000(\d+)\u0000/g, (_, index) => fences[Number(index)]);
  return text.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function stripBlocks(html) {
  return decodeEntities(html.replace(/<\/(p|div)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
}

function listItems(html) {
  return [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((match) => decodeEntities(match[1].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------- into the editor

const hostOf = (link) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** The editor's starting values for an imported post. */
export function importedEntry(item, {today, markdown}) {
  const day = item.date ? new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date(item.date)) : today;
  const long = item.date ? new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric'}).format(new Date(item.date)) : '';
  const host = hostOf(item.link);
  const credit = item.link ? `\n\n---\n\n*Originally published${host ? ` at [${host}](${item.link})` : ''}${long ? ` on ${long}` : ''}.*\n` : '';
  const summary = item.summary.length > 300 ? `${item.summary.slice(0, 297).replace(/\s+\S*$/, '')}…` : item.summary;
  return {
    title: item.title,
    searchTitle: '',
    summary,
    description: '',
    date: day,
    updated: '',
    slug: '',
    draft: false,
    keywords: item.categories.join('\n'),
    body: `${markdown.trim()}${credit}`,
    source: item.link
  };
}
