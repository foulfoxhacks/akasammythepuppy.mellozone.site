// Blog posts and changelog entries as the admin panel edits them: reading a Markdown file's
// frontmatter, checking an edit against the same rules the build and release audit apply, and
// writing the file back.
//
// The rules mirror src/content.config.ts and tools/audit.py, so a post published from the panel
// builds and passes the audit: 3 to 12 keywords, a search title of 60 characters or less, a
// description of 160 or less, and no "# " heading in the body, because the title is the page's
// only H1. Frontmatter the panel doesn't edit, such as an image, is kept exactly as written.
//
// A post can be scheduled: it stays a draft with `publishAt`, the time it goes live, written as
// New York time with its offset (2026-11-20T09:00:00-05:00). The site's own clock publishes it once
// that time has passed by removing both lines (site-jobs.js, scheduled-publishing.js), with
// tools/publish-scheduled.mjs in GitHub Actions as an hourly fallback. Only a draft may carry publishAt (src/content.config.ts and tools/audit_schedule.py).

import taxonomy from '../../src/data/taxonomy.json' with { type: 'json' };
import { validShareImagePath } from './seo-checks.js';
export const categoriesFor = (collection) => taxonomy.filter((item) => item.collection === collection);
export const categoryFor = (collection, id) => categoriesFor(collection).find((item) => item.id === id);

export const COLLECTIONS = {blog: 'Blog post', changelog: 'Changelog entry'};
export const LIMITS = {title: 200, searchTitle: 60, summary: 500, description: 160, keyword: 60, slug: 80, body: 200_000, imageAlt: 200, imageSide: 10_000};
const EDITED = ['title', 'searchTitle', 'summary', 'description', 'date', 'updated', 'slug', 'draft', 'publishAt', 'keywords'];
// The share image and its alt text and size (src/content.config.ts: all four or none). Only edited
// when the form sends `image`, so a caller that doesn't know about them keeps them as written.
const IMAGE_FIELDS = ['image', 'imageAlt', 'imageWidth', 'imageHeight'];

// ---------------------------------------------------------------------------- scheduled publishing

export const TIME_ZONE = 'America/New_York';
/** A stored publishAt: a date and time with its offset. The schema and the audit use the same rule. */
export const PUBLISH_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::00)?$/;
const zoneParts = new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});

/** New York's offset from UTC at an instant, in minutes: -300 in winter, -240 in summer. */
function zoneOffset(ms) {
  const parts = Object.fromEntries(zoneParts.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

const pad = (number) => String(number).padStart(2, '0');

/** An instant as New York time with its offset, the way publishAt is stored: 2026-11-20T09:00:00-05:00. */
export function newYorkStamp(ms) {
  const offset = zoneOffset(ms);
  const local = new Date(ms + offset * 60000).toISOString().slice(0, 19);
  return `${local}${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

/**
 * The editor's date and time field ("2026-11-20T09:00", New York time) as a stored publishAt, or
 * null when it isn't a real date and time. On the night the clocks change, an hour that doesn't
 * exist moves forward and an hour that happens twice is the first one.
 */
export function publishAtFromLocal(local) {
  const match = LOCAL_TIME.exec(String(local ?? '').trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  if (new Date(wall).toISOString().slice(0, 16) !== `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`) return null;
  const guess = wall - zoneOffset(wall) * 60000;
  const offset = zoneOffset(guess);
  const other = wall - offset * 60000;
  // When the offset at the guess differs, the other reading is right if it keeps that offset; if it
  // doesn't, the time falls in the hour the clocks skip, and the guess is the hour after it.
  return newYorkStamp(offset === zoneOffset(wall) || zoneOffset(other) !== offset ? guess : other);
}

/** A stored publishAt as the editor's field shows it, in New York time: "2026-11-20T09:00". */
export function publishAtToLocal(value) {
  const ms = PUBLISH_AT.test(String(value ?? '')) ? Date.parse(value) : Number.NaN;
  return Number.isNaN(ms) ? '' : newYorkStamp(ms).slice(0, 16);
}

/** A publishAt in words, for messages: "Nov 20, 2026, 9:00 AM". */
export const describePublishAt = (value) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short'})
  .format(new Date(value)).replace(/\s/g, ' ');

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
    ...(data.category ? {category: String(data.category)} : {}),
    title: String(data.title ?? ''),
    searchTitle: String(data.searchTitle ?? ''),
    summary: String(data.summary ?? ''),
    description: String(data.description ?? ''),
    date: day(data.date),
    updated: data.updated ? day(data.updated) : '',
    slug: String(data.slug ?? ''),
    draft: data.draft === true,
    publishAt: data.draft === true ? publishAtToLocal(data.publishAt) : '',
    keywords: Array.isArray(data.keywords) ? data.keywords.join('\n') : '',
    image: typeof data.image === 'string' ? data.image : '',
    imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : '',
    imageWidth: data.imageWidth ? String(data.imageWidth) : '',
    imageHeight: data.imageHeight ? String(data.imageHeight) : '',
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
 *
 * A "Publish at" time schedules the post: it is kept a draft until then, and its published date
 * becomes that day in New York, so the post isn't dated the day it was written.
 */
export function readEntryForm(form, {collection, isNew, now = Date.now()}) {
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
    permission: get('permission') === '1',
    publishAt: ''
  };
  const errors = {};
  const category = get('category');
  if (category) {
    if (!categoryFor(collection, category)) errors.category = 'Choose a category from this collection.';
    else value.category = category;
  }
  if (!category && form.get('category') != null) value.category = '';
  if (form.get('image') != null) {
    const image = get('image').trim();
    if (!image) Object.assign(value, {image: '', imageAlt: '', imageWidth: '', imageHeight: ''});
    else {
      const side = (name) => (/^\d{1,5}$/.test(get(name).trim()) ? Number(get(name).trim()) : 0);
      Object.assign(value, {image, imageAlt: oneLine(get('imageAlt')), imageWidth: side('imageWidth'), imageHeight: side('imageHeight')});
      if (!validShareImagePath(image)) errors.image = 'Choose a JPEG, PNG or WebP image under /assets/images/.';
      else if (!(value.imageWidth > 0 && value.imageWidth <= LIMITS.imageSide && value.imageHeight > 0 && value.imageHeight <= LIMITS.imageSide)) errors.image = 'The image’s size is unknown. Choose it from the list again.';
      if (!value.imageAlt) errors.imageAlt = 'Describe the share image for people who can’t see it.';
      else if (value.imageAlt.length > LIMITS.imageAlt) errors.imageAlt = `Keep the alt text to ${LIMITS.imageAlt} characters.`;
    }
  }
  const publishAt = get('publishAt').trim();
  if (publishAt) {
    const stamp = publishAtFromLocal(publishAt);
    if (!stamp) errors.publishAt = 'Pick a date and time, or leave it empty.';
    else if (Date.parse(stamp) <= now) errors.publishAt = 'Pick a time in the future, or leave it empty to publish now.';
    else {
      value.publishAt = stamp;
      value.draft = true;
      value.date = stamp.slice(0, 10);
    }
  }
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
  if (value.draft && value.publishAt) lines.push(`publishAt: ${quote(value.publishAt)}`);
  if (value.category) lines.push(`category: ${quote(value.category)}`);
  lines.push('keywords:', ...value.keywords.map((keyword) => `  - ${quote(keyword)}`));
  const imageEdited = Object.hasOwn(value, 'image');
  if (imageEdited && value.image) {
    lines.push(`image: ${quote(value.image)}`, `imageAlt: ${quote(value.imageAlt)}`, `imageWidth: ${Number(value.imageWidth)}`, `imageHeight: ${Number(value.imageHeight)}`);
  }
  for (const [key, original] of raw) {
    if (EDITED.includes(key) || (key === 'category' && Object.hasOwn(value, 'category')) || (imageEdited && IMAGE_FIELDS.includes(key))) continue;
    lines.push(...original);
  }
  return `---\n${lines.join('\n')}\n---\n\n${value.body}`;
}

/** The file a new entry is written to. */
export const newEntryFile = (collection, value) => `${collection}/${value.date}-${value.slug}.md`;
