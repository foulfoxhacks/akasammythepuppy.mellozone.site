// SEO checks shared by the build report (tools/admin-report.mjs), the link checker
// (seo-links.js) and the admin console's SEO pages and editor panel (admin/, imported at build
// time). Plain functions over strings, with no Node or Worker imports, so the console's browser
// script can use the same rules for its live counters and quality signals.
//
// What is checked:
// - structured data: the JSON-LD types this site generates (WebSite, Person, WebPage and its
//   kinds, BlogPosting and Article, BreadcrumbList, ImageObject), each against the properties
//   search engines require of it, with a plain reason for every failure;
// - a page's or an entry's heading order, images without alt text, and its links;
// - a share image's size and shape against what Open Graph and X cards show well;
// - an entry's quality signals: description, length, duplicates, alt text and headings.

export const SITE = 'https://akasammythepuppy.me';
// The same limits as src/content.config.ts and worker/src/entries.js.
export const SEARCH_TITLE_MAX = 60;
export const DESCRIPTION_MIN = 50;
export const DESCRIPTION_MAX = 160;
// Below this many words an entry is flagged as thin. Changelog entries are short by nature.
export const MIN_WORDS = {blog: 300, changelog: 80};
// Open Graph's recommended card is 1200 × 630 (1.91:1); X's large card is at least 300 × 157 and
// at most 5 MB.
export const SHARE_IMAGE = {width: 1200, height: 630, minWidth: 300, minHeight: 157, ratio: 1.91, maxBytes: 5 * 1024 * 1024, warnBytes: 1024 * 1024};

const decode = (text) => String(text ?? '')
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const attribute = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decode(match[1] ?? match[2] ?? match[3] ?? '') : null;
};
const typesOf = (node) => (Array.isArray(node?.['@type']) ? node['@type'] : node?.['@type'] ? [node['@type']] : []).map(String);

// ---------------------------------------------------------------------------- structured data

/** Every JSON-LD block in a page: {data} when it parses, {error} when it doesn't. */
export function jsonLdBlocks(html) {
  return [...String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => {
    try {
      return {data: JSON.parse(match[1])};
    } catch (error) {
      return {error: `A JSON-LD block doesn’t parse: ${String(error?.message ?? error).slice(0, 120)}`};
    }
  });
}

/** Every typed node in the blocks, top level and nested, with the graph's ids for references. */
function collectNodes(blocks) {
  const nodes = [];
  const ids = new Map();
  const visit = (node, nested) => {
    if (Array.isArray(node)) return node.forEach((item) => visit(item, nested));
    if (!node || typeof node !== 'object') return;
    if (typesOf(node).length) {
      nodes.push({node, nested});
      if (typeof node['@id'] === 'string' && !ids.has(node['@id'])) ids.set(node['@id'], node);
    }
    for (const [key, value] of Object.entries(node)) if (key !== '@context') visit(value, true);
  };
  for (const block of blocks) if (block.data) visit(Array.isArray(block.data?.['@graph']) ? block.data['@graph'] : block.data, false);
  return {nodes, ids};
}

const present = (value) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);
const isUrl = (value) => typeof value === 'string' && /^https?:\/\/[^\s]+$/.test(value);
// A property given as a reference ({"@id": ...}) counts when the graph has that node.
const resolves = (value, ids) => {
  if (!present(value)) return false;
  if (Array.isArray(value)) return value.some((item) => resolves(item, ids));
  if (value && typeof value === 'object' && Object.keys(value).length === 1 && typeof value['@id'] === 'string') return ids.has(value['@id']);
  return true;
};
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value));

// What each type this site uses must and should carry. `problems` fail the node; `warnings` don't.
const RULES = {
  WebSite(node, ids, problems, warnings) {
    if (!present(node.name)) problems.push('No name');
    if (!isUrl(node.url)) problems.push('No url');
    if (!resolves(node.publisher, ids)) warnings.push('No publisher');
  },
  Person(node, ids, problems, warnings) {
    if (!present(node.name)) problems.push('No name');
    if (!isUrl(node.url) && !present(node.sameAs)) warnings.push('No url or sameAs to identify the person');
  },
  Organization(node, ids, problems) {
    if (!present(node.name)) problems.push('No name');
  },
  WebPage(node, ids, problems, warnings) {
    if (!isUrl(node.url)) problems.push('No url');
    if (!present(node.name)) problems.push('No name');
    if (!present(node.description)) warnings.push('No description');
    if (!resolves(node.isPartOf, ids)) warnings.push('Not linked to the WebSite (isPartOf)');
  },
  Article(node, ids, problems, warnings) {
    if (!present(node.headline)) problems.push('No headline');
    else if (String(node.headline).length > 110) warnings.push(`Headline is ${String(node.headline).length} characters; Google shows up to 110`);
    if (!isDate(node.datePublished)) problems.push('No valid datePublished');
    if (present(node.dateModified) && !isDate(node.dateModified)) problems.push('dateModified isn’t a date');
    if (!present(node.dateModified)) warnings.push('No dateModified');
    if (!resolves(node.author, ids)) problems.push('No author, or its @id isn’t in the graph');
    if (!resolves(node.image, ids)) problems.push('No image, or its @id isn’t in the graph');
    if (!resolves(node.publisher, ids)) warnings.push('No publisher');
    if (!resolves(node.mainEntityOfPage, ids)) warnings.push('No mainEntityOfPage');
  },
  BreadcrumbList(node, ids, problems) {
    const items = Array.isArray(node.itemListElement) ? node.itemListElement : [];
    if (!items.length) { problems.push('No itemListElement'); return; }
    items.forEach((item, index) => {
      const at = `Item ${index + 1}`;
      if (Number(item?.position) !== index + 1) problems.push(`${at} has position ${item?.position ?? 'missing'}, expected ${index + 1}`);
      if (!present(item?.name) && !present(item?.item?.name)) problems.push(`${at} has no name`);
      const target = typeof item?.item === 'object' ? item.item?.['@id'] ?? item.item?.url : item?.item;
      if (index < items.length - 1 && !isUrl(target)) problems.push(`${at} has no item URL`);
    });
  },
  ImageObject(node, ids, problems, warnings) {
    if (!isUrl(node.url) && !isUrl(node.contentUrl)) problems.push('No url or contentUrl');
    if (!present(node.width) || !present(node.height)) warnings.push('No width and height');
  }
};
const RULE_FOR = {
  WebSite: 'WebSite', Person: 'Person', Organization: 'Organization',
  WebPage: 'WebPage', ProfilePage: 'WebPage', CollectionPage: 'WebPage', AboutPage: 'WebPage', ContactPage: 'WebPage', Blog: 'WebPage',
  Article: 'Article', BlogPosting: 'Article', NewsArticle: 'Article', TechArticle: 'Article',
  BreadcrumbList: 'BreadcrumbList', ImageObject: 'ImageObject'
};
export const CHECKED_TYPES = Object.keys(RULE_FOR);

/**
 * Checks a page's structured data. Returns {ok, errors, warnings, types, nodes}: every top-level
 * node of a checked type (and nested ones that carry an @id or are images), each with `status`
 * pass, warn or fail and the reasons. A block that doesn't parse fails the page.
 */
export function checkStructuredData(blocks) {
  const {nodes, ids} = collectNodes(blocks);
  const results = [];
  const types = new Set();
  for (const {node, nested} of nodes) {
    for (const type of typesOf(node)) types.add(type);
    const type = typesOf(node).find((name) => RULE_FOR[name]);
    if (!type) continue;
    // A nested node is checked when it stands alone (has an @id) or is an image; a nested
    // ListItem's own fields are checked by its BreadcrumbList.
    if (nested && typeof node['@id'] !== 'string' && type !== 'ImageObject') continue;
    const problems = [];
    const warnings = [];
    RULES[RULE_FOR[type]](node, ids, problems, warnings);
    results.push({type, id: typeof node['@id'] === 'string' ? node['@id'] : null, status: problems.length ? 'fail' : warnings.length ? 'warn' : 'pass', problems, warnings});
  }
  const parseErrors = blocks.filter((block) => block.error).map((block) => block.error);
  if (parseErrors.length) results.unshift({type: 'JSON-LD', id: null, status: 'fail', problems: parseErrors, warnings: []});
  if (!blocks.length) results.push({type: 'JSON-LD', id: null, status: 'fail', problems: ['No structured data on the page'], warnings: []});
  const errors = results.filter((item) => item.status === 'fail').length;
  return {ok: errors === 0, errors, warnings: results.filter((item) => item.status === 'warn').length, types: [...types].sort(), nodes: results};
}

/** What an entry's page needs that the page itself may lack: an article node, breadcrumbs and an image. */
export function expectedTypesMissing(check, {article = true} = {}) {
  const has = (rule) => check.nodes.some((node) => RULE_FOR[node.type] === rule);
  const missing = [];
  if (!has('WebSite')) missing.push('WebSite');
  if (!has('Person')) missing.push('Person');
  if (article && !has('Article')) missing.push('BlogPosting or Article');
  if (!has('BreadcrumbList')) missing.push('BreadcrumbList');
  if (!has('ImageObject')) missing.push('ImageObject');
  return missing;
}

// ---------------------------------------------------------------------------- page markup

/** Heading levels in order, and what is wrong with them: not one h1, or a level skipped. */
export function headingOutline(html) {
  const levels = [...String(html).matchAll(/<h([1-6])\b/gi)].map((match) => Number(match[1]));
  return {levels, problems: headingProblems(levels)};
}

export function headingProblems(levels, {expectH1 = true} = {}) {
  const problems = [];
  const h1 = levels.filter((level) => level === 1).length;
  if (expectH1 && h1 !== 1) problems.push(h1 === 0 ? 'No main heading (h1)' : `${h1} main headings (h1)`);
  if (!expectH1 && h1) problems.push('A “# ” heading: the title is already the main heading');
  let previous = expectH1 ? 0 : 1;
  for (const level of levels) {
    const skipped = level - previous - 1;
    if (skipped > 0 && previous > 0) problems.push(`Heading level ${level} follows level ${previous}, skipping ${skipped} ${skipped === 1 ? 'level' : 'levels'}`);
    previous = level;
  }
  return [...new Set(problems)];
}

/** Images in the page: how many, and the sources of those with no alt attribute at all. */
export function imageAlts(html) {
  const images = [...String(html).matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]);
  const missing = images.filter((tag) => attribute(tag, 'alt') === null).map((tag) => attribute(tag, 'src') ?? '(no src)');
  return {count: images.length, missingAlt: missing.length, missing: missing.slice(0, 10)};
}

// Paths the site Worker answers itself, not the built files, so a link checker can't read them
// from the assets and leaves them alone.
export const WORKER_PATHS = [/^\/api\//, /^\/admin(?:\/|$)/, /^\/_admin\//, /^\/cdn-cgi\//];
export const workerPath = (path) => WORKER_PATHS.some((pattern) => pattern.test(path));

/**
 * The links in a page: internal ones as paths (no query or fragment), external http(s) addresses
 * as given (no fragment), each once, with the first link text found. mailto:, tel:, javascript:
 * and fragment-only links are ignored.
 */
export function pageLinks(html, pageUrl = SITE) {
  const internal = new Map();
  const external = new Map();
  const origin = new URL(SITE).origin;
  const add = (raw, text) => {
    const href = decode(raw).trim();
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript|data|sms):/i.test(href)) return;
    let url;
    try { url = new URL(href, pageUrl); } catch { return; }
    if (!/^https?:$/.test(url.protocol)) return;
    const label = String(text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (url.origin === origin) {
      const path = decodeURI(url.pathname);
      if (!internal.has(path)) internal.set(path, label);
    } else {
      url.hash = '';
      const address = url.href;
      if (!external.has(address)) external.set(address, label);
    }
  };
  for (const match of String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attribute(` ${match[1]}`, 'href');
    if (href !== null) add(href, decode(match[2]));
  }
  for (const match of String(html).matchAll(/<img\b[^>]*>/gi)) {
    const src = attribute(match[0], 'src');
    if (src !== null) add(src, attribute(match[0], 'alt') ?? '');
  }
  return {
    internal: [...internal].map(([path, text]) => ({path, text})),
    external: [...external].map(([url, text]) => ({url, text}))
  };
}

// ---------------------------------------------------------------------------- Markdown entries

/** Headings, images and length of an entry's Markdown body, outside fenced code. */
export function markdownSignals(body) {
  const levels = [];
  const missingAlt = [];
  let images = 0;
  let fenced = false;
  const prose = [];
  for (const line of String(body ?? '').replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const heading = line.match(/^(#{1,6})\s+\S/);
    if (heading) levels.push(heading[1].length);
    for (const image of line.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)) {
      images += 1;
      if (!image[1].trim()) missingAlt.push(image[2]);
    }
    for (const tag of line.matchAll(/<img\b[^>]*>/gi)) {
      images += 1;
      const alt = attribute(tag[0], 'alt');
      if (alt === null || !alt.trim()) missingAlt.push(attribute(tag[0], 'src') ?? '(no src)');
    }
    prose.push(line);
  }
  const text = prose.join(' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const words = text.split(/\s+/).filter((word) => /\w/.test(word)).length;
  return {words, levels, headingProblems: headingProblems(levels, {expectH1: false}), images, missingAlt};
}

const normalise = (text) => String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The quality signals for each entry: [{file, signals: [{id, tone, text}], score}] in the same
 * order. An entry is {file, collection, title, searchTitle, summary, description, words,
 * headingProblems, missingAlt, image, imageAlt, draft}. Duplicates compare the search title (or
 * title) and the search description (or summary) across all entries given.
 */
export function qualitySignals(entries) {
  const count = (key) => {
    const seen = new Map();
    for (const entry of entries) {
      const value = normalise(key(entry));
      if (value) seen.set(value, (seen.get(value) ?? 0) + 1);
    }
    return seen;
  };
  const searchTitle = (entry) => entry.searchTitle || entry.title;
  const searchDescription = (entry) => entry.description || entry.summary;
  const titles = count(searchTitle);
  const descriptions = count(searchDescription);
  return entries.map((entry) => {
    const signals = [];
    const add = (id, tone, text) => signals.push({id, tone, text});
    const description = searchDescription(entry) ?? '';
    const title = searchTitle(entry) ?? '';
    if (!entry.description && !entry.summary) add('no-description', 'bad', 'No description or summary');
    else if (!entry.description && description.length > DESCRIPTION_MAX) add('no-description', 'bad', `No description, and the summary is ${description.length} characters, so search results cut it off`);
    else if (!entry.description) add('summary-as-description', 'info', 'No description of its own; search results use the summary');
    if (description && description.length < DESCRIPTION_MIN) add('short-description', 'warn', `Search description is only ${description.length} characters`);
    if (description.length > DESCRIPTION_MAX && entry.description) add('long-description', 'bad', `Description is ${description.length} characters`);
    if (title.length > SEARCH_TITLE_MAX) add('long-title', 'bad', `Search title is ${title.length} characters`);
    const minimum = MIN_WORDS[entry.collection] ?? MIN_WORDS.blog;
    if (Number.isFinite(entry.words) && entry.words < minimum) add('thin', 'warn', `Only ${entry.words} words (under ${minimum} for a ${entry.collection === 'changelog' ? 'changelog entry' : 'post'})`);
    if ((titles.get(normalise(title)) ?? 0) > 1) add('duplicate-title', 'bad', 'Same search title as another entry');
    if (description && (descriptions.get(normalise(description)) ?? 0) > 1) add('duplicate-description', 'bad', 'Same search description as another entry');
    const missingAlt = entry.missingAlt ?? [];
    if (missingAlt.length) add('missing-alt', 'bad', `${missingAlt.length} ${missingAlt.length === 1 ? 'image has' : 'images have'} no alt text`);
    if (entry.image && !entry.imageAlt) add('missing-alt', 'bad', 'The share image has no alt text');
    for (const problem of entry.headingProblems ?? []) add('heading-order', 'warn', problem);
    const weight = {bad: 3, warn: 1, info: 0};
    return {file: entry.file, signals, score: signals.reduce((total, signal) => total + weight[signal.tone], 0)};
  });
}

// ---------------------------------------------------------------------------- share images

/** What a share image's size and weight mean for Open Graph and X cards: [{tone, text}]. */
export function shareImageChecks({width, height, bytes} = {}) {
  const checks = [];
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && h > 0)) return [{tone: 'bad', text: 'Its size is unknown, so cards can’t reserve space for it'}];
  if (w < SHARE_IMAGE.minWidth || h < SHARE_IMAGE.minHeight) checks.push({tone: 'bad', text: `${w} × ${h} is below X’s 300 × 157 minimum for a large card`});
  else if (w < SHARE_IMAGE.width || h < SHARE_IMAGE.height) checks.push({tone: 'warn', text: `${w} × ${h} is under the recommended 1200 × 630, so large cards may show it blurred or small`});
  else checks.push({tone: 'ok', text: `${w} × ${h} meets the recommended 1200 × 630`});
  const ratio = w / h;
  if (Math.abs(ratio - SHARE_IMAGE.ratio) <= 0.1) checks.push({tone: 'ok', text: `Shape ${ratio.toFixed(2)}:1 fits Open Graph and X cards`});
  else if (ratio >= 1.5 && ratio <= 2.2) checks.push({tone: 'warn', text: `Shape ${ratio.toFixed(2)}:1 is a little off 1.91:1, so cards crop its edges`});
  else checks.push({tone: 'bad', text: `Shape ${ratio.toFixed(2)}:1 is far from 1.91:1, so cards crop it heavily`});
  if (Number.isFinite(Number(bytes)) && Number(bytes) > 0) {
    const size = Number(bytes);
    const label = size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.round(size / 1024)} KB`;
    if (size > SHARE_IMAGE.maxBytes) checks.push({tone: 'bad', text: `${label} is over X’s 5 MB limit`});
    else if (size > SHARE_IMAGE.warnBytes) checks.push({tone: 'warn', text: `${label} is heavy; under 1 MB loads faster in apps`});
    else checks.push({tone: 'ok', text: `${label}`});
  }
  return checks;
}

/** A share image path the content schema accepts (src/content.config.ts: under /assets/images/). */
export const SHARE_IMAGE_PATH = /^\/assets\/images\/[A-Za-z0-9][A-Za-z0-9/_.-]*\.(?:jpe?g|png|webp)$/;
export const validShareImagePath = (value) => SHARE_IMAGE_PATH.test(String(value ?? '')) && !String(value).includes('..');

// ---------------------------------------------------------------------------- previews

/** Text as a search result or card shows it: cut at a word near `max`, with an ellipsis. */
export function clip(text, max) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

export const AUTHOR = 'Sammy The Femboy Puppy';
/** An entry's <title>, built as src/components/ArticlePage.astro builds it. */
export function entryPageTitle(title, searchTitle = '') {
  const shown = String(searchTitle || title || '').trim();
  const suffix = shown.length > 30 ? ' | Sammy' : ` | ${AUTHOR}`;
  return shown.length + suffix.length <= SEARCH_TITLE_MAX ? shown + suffix : shown;
}

/** The breadcrumb-style address Google shows above a result. */
export const displayUrl = (url) => {
  try {
    const parsed = new URL(url);
    return [parsed.hostname, ...parsed.pathname.split('/').filter(Boolean)].join(' › ');
  } catch {
    return String(url ?? '');
  }
};
