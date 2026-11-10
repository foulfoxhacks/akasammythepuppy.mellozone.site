// Blog posts and changelog entries as the admin panel edits them: reading a Markdown file's
// frontmatter, checking an edit against the same rules the build and release audit apply, and
// writing the file back.
//
// The rules mirror src/content.config.ts and tools/audit.py, so a post published from the panel
// builds and passes the audit: 3 to 12 keywords, a search title of 60 characters or less, a
// description of 160 or less, and no "# " heading in the body, because the title is the page's
// only H1. Frontmatter the panel doesn't edit, such as an image, is kept exactly as written.

export const COLLECTIONS = {blog: 'Blog post', changelog: 'Changelog entry'};
export const LIMITS = {title: 200, searchTitle: 60, summary: 500, description: 160, keyword: 60, slug: 80, body: 200_000};
const EDITED = ['title', 'searchTitle', 'summary', 'description', 'date', 'updated', 'slug', 'draft', 'keywords'];

function unquote(value) {
  const trimmed = value.trim();
  if (/^".*"$/.test(trimmed)) {
    try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
  }
  if (/^'.*'$/.test(trimmed)) return trimmed.slice(1, -1).replaceAll("''", "'");
  return trimmed;
}

// An inline list, like keywords: ["a", "b"]. JSON when it is JSON, otherwise split on commas.
function inlineList(value) {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {}
  return value.trim().slice(1, -1).split(',').map(unquote).filter(Boolean);
}

/**
 * Just enough YAML for this site's frontmatter: plain keys, quoted strings and lists.
 * Returns {data, body, raw}, where raw holds each key's original lines so keys the panel doesn't
 * edit can be written back untouched.
 */
export function frontmatter(text) {
  const normalized = String(text).replace(/\r\n/g, '\n');
  const block = normalized.match(/^---\n([\s\S]*?)\n---\n?/);
  const data = {};
  const raw = new Map();
  if (!block) return {data, body: normalized, raw};
  let current = null;
  for (const line of block[1].split('\n')) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && current) {
      if (Array.isArray(data[current])) data[current].push(unquote(item[1]));
      raw.get(current).push(line);
      continue;
    }
    const pair = line.match(/^([A-Za-z][\w]*):\s*(.*)$/);
    if (!pair) {
      if (current) raw.get(current).push(line);
      continue;
    }
    const [, key, value] = pair;
    current = key;
    raw.set(key, [line]);
    data[key] = value === '' ? [] : value === 'true' ? true : value === 'false' ? false : /^\[.*\]$/.test(value.trim()) ? inlineList(value) : unquote(value);
  }
  return {data, body: normalized.slice(block[0].length).replace(/^\n/, ''), raw};
}

const quote = (value) => JSON.stringify(String(value));
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
export const slugify = (value) => oneLine(value).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.slug).replace(/-+$/, '');

/** The editable fields of a file, for the form. */
export function entryFields(text) {
  const {data, body} = frontmatter(text);
  const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').slice(0, 10));
  return {
    title: String(data.title ?? ''),
    searchTitle: String(data.searchTitle ?? ''),
    summary: String(data.summary ?? ''),
    description: String(data.description ?? ''),
    date: day(data.date),
    updated: data.updated ? day(data.updated) : '',
    slug: String(data.slug ?? ''),
    draft: data.draft === true,
    keywords: Array.isArray(data.keywords) ? data.keywords.join('\n') : '',
    body
  };
}

/** Lines starting a "# " heading, outside fenced code. */
function mainHeadings(body) {
  let fenced = false;
  const found = [];
  body.split('\n').forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && /^#\s/.test(line)) found.push(index + 1);
  });
  return found;
}

/**
 * Checks a submitted form. Returns {value} ready to write, or {errors} keyed by field with what to
 * fix. `isNew` allows choosing the address; an existing post keeps its own.
 */
export function readEntryForm(form, {collection, isNew}) {
  const get = (name) => String(form.get(name) ?? '');
  const value = {
    title: oneLine(get('title')),
    searchTitle: oneLine(get('searchTitle')),
    summary: oneLine(get('summary')),
    description: oneLine(get('description')),
    date: get('date').trim(),
    updated: get('updated').trim(),
    slug: isNew ? (oneLine(get('slug')) || slugify(get('title'))) : oneLine(get('slug')),
    draft: get('draft') === '1',
    keywords: [...new Set(get('keywords').split(/[\n,]/).map(oneLine).filter(Boolean))],
    body: get('body').replace(/\r\n/g, '\n').replace(/\s+$/, '') + '\n',
    source: /^https?:\/\/[^\s"'<>]+$/.test(get('source').trim()) ? get('source').trim() : '',
    permission: get('permission') === '1'
  };
  const errors = {};
  if (!value.title) errors.title = 'Give it a title.';
  else if (value.title.length > LIMITS.title) errors.title = `Keep the title to ${LIMITS.title} characters.`;
  if (value.searchTitle.length > LIMITS.searchTitle) errors.searchTitle = `Search titles are cut off after about ${LIMITS.searchTitle} characters. This one is ${value.searchTitle.length}.`;
  if (!value.summary) errors.summary = 'Write a one- or two-sentence summary.';
  else if (value.summary.length > LIMITS.summary) errors.summary = `Keep the summary to ${LIMITS.summary} characters.`;
  if (value.description.length > LIMITS.description) errors.description = `Search descriptions are cut off after about ${LIMITS.description} characters. This one is ${value.description.length}.`;
  if (collection === 'changelog') {
    if (!value.searchTitle && value.title.length > LIMITS.searchTitle) errors.searchTitle = `The title is ${value.title.length} characters, so give a search title of ${LIMITS.searchTitle} or less.`;
    if (!value.description && value.summary.length > LIMITS.description) errors.description = `The summary is ${value.summary.length} characters, so give a description of ${LIMITS.description} or less.`;
  }
  if (!isDay(value.date)) errors.date = 'Pick the date it was published.';
  if (value.updated && !isDay(value.updated)) errors.updated = 'Pick a real date, or leave it empty.';
  else if (value.updated && isDay(value.date) && value.updated < value.date) errors.updated = 'The update can’t be before the post.';
  if (value.keywords.length < 3 || value.keywords.length > 12) errors.keywords = `Give 3 to 12 keywords, one per line. There ${value.keywords.length === 1 ? 'is 1' : `are ${value.keywords.length}`}.`;
  else if (value.keywords.some((keyword) => keyword.length > LIMITS.keyword)) errors.keywords = `Keep each keyword to ${LIMITS.keyword} characters.`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) || value.slug.length > LIMITS.slug) errors.slug = 'Use lowercase letters, numbers and hyphens, like back-to-streaming.';
  if (value.source && !value.permission) errors.permission = 'Confirm you wrote this post, or have permission to republish it in full.';
  if (!value.body.trim()) errors.body = 'The post is empty.';
  else if (value.body.length > LIMITS.body) errors.body = 'The post is too long to publish from here.';
  else {
    const headings = mainHeadings(value.body);
    if (headings.length) errors.body = `Line ${headings[0]} starts with “# ”, a second main heading. Use “## ” for headings: the title is the page’s only main heading.`;
  }
  return Object.keys(errors).length ? {errors, value} : {value};
}

/** The Markdown file for `value`, keeping any frontmatter the panel doesn't edit from `previous`. */
export function serializeEntry(value, previous = '') {
  const {raw} = frontmatter(previous);
  const lines = [`title: ${quote(value.title)}`];
  if (value.searchTitle) lines.push(`searchTitle: ${quote(value.searchTitle)}`);
  lines.push(`summary: ${quote(value.summary)}`);
  if (value.description) lines.push(`description: ${quote(value.description)}`);
  lines.push(`date: ${value.date}`);
  if (value.updated) lines.push(`updated: ${quote(value.updated)}`);
  if (value.slug) lines.push(`slug: ${value.slug}`);
  if (value.draft) lines.push('draft: true');
  lines.push('keywords:', ...value.keywords.map((keyword) => `  - ${quote(keyword)}`));
  for (const [key, original] of raw) if (!EDITED.includes(key)) lines.push(...original);
  return `---\n${lines.join('\n')}\n---\n\n${value.body}`;
}

/** The file a new entry is written to. */
export const newEntryFile = (collection, value) => `${collection}/${value.date}-${value.slug}.md`;
