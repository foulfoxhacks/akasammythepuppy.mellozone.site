// The content workflow behind the console's library and editor (admin/README.md, phase 3): review
// states, saved views, editorial tags and bulk actions. Review states, views and tags live in D1
// (migration 0014); scheduling and publishing stay in the Markdown file itself (entries.js), so the
// build and the scheduled publisher never depend on the database.
//
// The pipeline is draft → in review → approved → scheduled or published. The first three are
// stored here, per file; the last two are read from the file's draft and publishAt. A file that is
// scheduled or on the site shows that, whatever its stored review state says.
//
// The console imports this module at build time and the site Worker uses it for bulk commits, so
// both check with the same code. It imports only entries.js.

import { entryFields, frontmatter, readEntryForm, serializeEntry } from './entries.js';

export const REVIEW_STATES = {draft: 'Draft', in_review: 'In review', approved: 'Approved'};
export const WORKFLOW_STATES = {...REVIEW_STATES, scheduled: 'Scheduled', published: 'Published', unbuilt: 'Not built'};
// Which review state may follow which. Approval is only from review, so nothing skips it.
export const TRANSITIONS = {
  draft: ['in_review'],
  in_review: ['approved', 'draft'],
  approved: ['in_review', 'draft']
};
export const NOTE_MAX = 300;
export const BULK_MAX = 25;

const CONTENT_PREFIX = 'astro/src/content/';
// A file as the editor names it: blog/2026-12-24-a-post.md (github-content.js, ENTRY_FILE).
export const ENTRY_PATH = /^(blog|changelog)\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
/** The build report's file (astro/src/content/blog/...) as the editor names it, or null. */
export const entryPath = (file) => {
  const path = String(file ?? '').startsWith(CONTENT_PREFIX) ? String(file).slice(CONTENT_PREFIX.length) : String(file ?? '');
  return ENTRY_PATH.test(path) ? path : null;
};

const oneLine = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Whether an error is D1 saying migration 0014 hasn't been applied. */
export const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));

async function rows(statement) {
  return (await statement.all()).results ?? [];
}

// ---------------------------------------------------------------------------- review states

/** Where an entry of the build report stands, given its stored review row (or none). */
export function workflowState(entry, review = null) {
  if (entry.draft) {
    if (entry.publishAt) return 'scheduled';
    return review?.state && Object.hasOwn(REVIEW_STATES, review.state) ? review.state : 'draft';
  }
  return entry.live ? 'published' : 'unbuilt';
}

/** Every stored review state, by file. {missing: true} until migration 0014 is applied. */
export async function reviewStates(db) {
  if (!db) return {missing: true, byFile: new Map()};
  try {
    const list = await rows(db.prepare('SELECT file, state, changed_by, changed_at, note FROM content_review'));
    return {missing: false, byFile: new Map(list.map((row) => [row.file, row]))};
  } catch (error) {
    if (missingTable(error)) return {missing: true, byFile: new Map()};
    throw error;
  }
}

export async function reviewOf(db, file) {
  try {
    return await db.prepare('SELECT file, state, changed_by, changed_at, note FROM content_review WHERE file = ?').bind(file).first() ?? null;
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
}

/** A file's review changes, newest first. */
export async function reviewHistory(db, file, limit = 20) {
  try {
    return await rows(db.prepare('SELECT from_state, to_state, actor, at, note FROM content_review_events WHERE file = ? ORDER BY id DESC LIMIT ?').bind(file, limit));
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

/** Whether a review state may move to another. */
export const canMove = (from, to) => (TRANSITIONS[from ?? 'draft'] ?? []).includes(to);

/**
 * Moves one draft to a review state, recording who and when. Returns {from, to} or {error}.
 * `force` skips the transition rule, for bulk changes the person has confirmed.
 */
export async function setReviewState(db, {file, state, actor, note = '', now = new Date(), force = false}) {
  if (!ENTRY_PATH.test(String(file ?? ''))) return {error: 'That isn’t a post or changelog file.'};
  if (!Object.hasOwn(REVIEW_STATES, state)) return {error: 'Choose draft, in review or approved.'};
  const current = await reviewOf(db, file);
  const from = current?.state ?? 'draft';
  if (from === state) return {error: `It is already ${REVIEW_STATES[state].toLowerCase()}.`};
  if (!force && !canMove(from, state)) return {error: `A post that is ${REVIEW_STATES[from].toLowerCase()} can’t go straight to ${REVIEW_STATES[state].toLowerCase()}.`};
  const at = now.toISOString();
  const text = oneLine(note, NOTE_MAX) || null;
  await db.prepare(`INSERT INTO content_review (file, state, changed_by, changed_at, note) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (file) DO UPDATE SET state = excluded.state, changed_by = excluded.changed_by, changed_at = excluded.changed_at, note = excluded.note`)
    .bind(file, state, actor, at, text).run();
  await db.prepare('INSERT INTO content_review_events (file, from_state, to_state, actor, at, note) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(file, current?.state ?? null, state, actor, at, text).run();
  return {from, to: state};
}

/** Forgets a file's review state and tags, after the file is deleted. */
export async function forgetFile(db, file) {
  await db.prepare('DELETE FROM content_review WHERE file = ?').bind(file).run();
  await db.prepare('DELETE FROM content_tags WHERE file = ?').bind(file).run();
}

// ---------------------------------------------------------------------------- saved views

export const VIEW_LIMITS = {name: 60, query: 400, perPerson: 30};

export async function listViews(db, login) {
  try {
    return {missing: false, views: await rows(db.prepare('SELECT id, name, query, created_at FROM content_views WHERE login = ? ORDER BY name COLLATE NOCASE').bind(login))};
  } catch (error) {
    if (missingTable(error)) return {missing: true, views: []};
    throw error;
  }
}

/**
 * Saves a named view of the library. `query` must already be the library's own cleaned query
 * string (admin/src/lib/library.js, filterQuery). A name used before is replaced.
 */
export async function saveView(db, login, {name, query, now = new Date()}) {
  const cleanName = oneLine(name, VIEW_LIMITS.name + 1);
  if (!cleanName) return {error: 'Give the view a name.'};
  if (cleanName.length > VIEW_LIMITS.name) return {error: `Keep the name to ${VIEW_LIMITS.name} characters.`};
  const text = String(query ?? '');
  if (text && (!text.startsWith('?') || text.length > VIEW_LIMITS.query || /[\s<>"']/.test(text))) return {error: 'That view can’t be saved.'};
  if (!text) return {error: 'Choose some filters first: a view with none is the whole library.'};
  const {views} = await listViews(db, login);
  if (views.length >= VIEW_LIMITS.perPerson && !views.some((view) => view.name.toLowerCase() === cleanName.toLowerCase())) {
    return {error: `Up to ${VIEW_LIMITS.perPerson} views. Delete one to save another.`};
  }
  await db.prepare(`INSERT INTO content_views (login, name, query, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (login, name) DO UPDATE SET query = excluded.query, created_at = excluded.created_at`)
    .bind(login, cleanName, text, now.toISOString()).run();
  return {name: cleanName, query: text};
}

export async function deleteView(db, login, id) {
  const row = await db.prepare('SELECT name FROM content_views WHERE id = ? AND login = ?').bind(Number(id) || 0, login).first();
  if (!row) return {error: 'That view no longer exists.'};
  await db.prepare('DELETE FROM content_views WHERE id = ? AND login = ?').bind(Number(id), login).run();
  return {name: row.name};
}

// ---------------------------------------------------------------------------- tags

export const TAG_LIMITS = {slug: 60, label: 60, description: 300, count: 200};
const TAG_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const tagSlug = (value) => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, TAG_LIMITS.slug).replace(/-+$/, '');

/** Every tag with how many files carry it. {missing: true} until migration 0014 is applied. */
export async function listTags(db) {
  if (!db) return {missing: true, tags: []};
  try {
    const tags = await rows(db.prepare(`SELECT t.slug, t.label, t.description, t.updated_at, COUNT(c.file) AS uses
      FROM taxonomy_tags t LEFT JOIN content_tags c ON c.tag = t.slug GROUP BY t.slug ORDER BY t.label COLLATE NOCASE`));
    return {missing: false, tags: tags.map((tag) => ({...tag, uses: Number(tag.uses)}))};
  } catch (error) {
    if (missingTable(error)) return {missing: true, tags: []};
    throw error;
  }
}

/** Checks a tag's fields. Returns {value} or {error, field}. */
export function checkTag(fields, {existing = [], slug: current = null} = {}) {
  const label = oneLine(fields.label, TAG_LIMITS.label + 1);
  const description = oneLine(fields.description, TAG_LIMITS.description + 1);
  const slug = oneLine(fields.slug, TAG_LIMITS.slug + 1) || tagSlug(label);
  if (!label) return {error: 'Give the tag a label.', field: 'label'};
  if (label.length > TAG_LIMITS.label) return {error: `Keep the label to ${TAG_LIMITS.label} characters.`, field: 'label'};
  if (/[<>]/.test(label)) return {error: 'Leave angle brackets out of the label.', field: 'label'};
  if (description.length > TAG_LIMITS.description) return {error: `Keep the description to ${TAG_LIMITS.description} characters.`, field: 'description'};
  if (!TAG_SLUG.test(slug) || slug.length > TAG_LIMITS.slug) return {error: 'Use lowercase letters, numbers and hyphens for the slug, like vrchat-worlds.', field: 'slug'};
  const others = existing.filter((tag) => tag.slug !== current);
  if (others.some((tag) => tag.label.toLowerCase() === label.toLowerCase())) return {error: 'Another tag already has that label.', field: 'label'};
  if (others.some((tag) => tag.slug === slug)) return {error: 'Another tag already has that slug.', field: 'slug'};
  if (!current && existing.length >= TAG_LIMITS.count) return {error: `Up to ${TAG_LIMITS.count} tags.`, field: 'label'};
  return {value: {slug, label, description}};
}

export async function createTag(db, value, now = new Date()) {
  const at = now.toISOString();
  await db.prepare('INSERT INTO taxonomy_tags (slug, label, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .bind(value.slug, value.label, value.description, at, at).run();
}

/** Renames a tag (label, description, and its slug, carrying every file with it). */
export async function updateTag(db, slug, value, now = new Date()) {
  await db.prepare('UPDATE taxonomy_tags SET slug = ?, label = ?, description = ?, updated_at = ? WHERE slug = ?')
    .bind(value.slug, value.label, value.description, now.toISOString(), slug).run();
  if (value.slug !== slug) await db.prepare('UPDATE content_tags SET tag = ? WHERE tag = ?').bind(value.slug, slug).run();
}

/** Moves every file from one tag to another, then removes the first. Returns how many moved. */
export async function mergeTags(db, from, into) {
  if (from === into) return {error: 'Choose two different tags.'};
  const both = await rows(db.prepare('SELECT slug FROM taxonomy_tags WHERE slug IN (?, ?)').bind(from, into));
  if (both.length !== 2) return {error: 'One of those tags no longer exists.'};
  const moving = await rows(db.prepare('SELECT file FROM content_tags WHERE tag = ?').bind(from));
  // A file with both keeps one row: the insert ignores it, then the old row goes.
  await db.prepare('INSERT OR IGNORE INTO content_tags (file, tag, added_by, added_at) SELECT file, ?, added_by, added_at FROM content_tags WHERE tag = ?').bind(into, from).run();
  await db.prepare('DELETE FROM content_tags WHERE tag = ?').bind(from).run();
  await db.prepare('DELETE FROM taxonomy_tags WHERE slug = ?').bind(from).run();
  return {moved: moving.length};
}

export async function deleteTag(db, slug) {
  const row = await db.prepare('SELECT label FROM taxonomy_tags WHERE slug = ?').bind(slug).first();
  if (!row) return {error: 'That tag no longer exists.'};
  const used = await db.prepare('SELECT COUNT(*) AS n FROM content_tags WHERE tag = ?').bind(slug).first();
  await db.prepare('DELETE FROM content_tags WHERE tag = ?').bind(slug).run();
  await db.prepare('DELETE FROM taxonomy_tags WHERE slug = ?').bind(slug).run();
  return {label: row.label, removedFrom: Number(used?.n ?? 0)};
}

/** Each file's tags, by file. */
export async function tagsByFile(db) {
  try {
    const list = await rows(db.prepare('SELECT file, tag FROM content_tags ORDER BY tag'));
    const map = new Map();
    for (const {file, tag} of list) map.set(file, [...(map.get(file) ?? []), tag]);
    return map;
  } catch (error) {
    if (missingTable(error)) return new Map();
    throw error;
  }
}

/** Adds or removes one tag on several files. Returns how many changed. */
export async function setTag(db, files, tag, {add, actor, now = new Date()}) {
  const exists = await db.prepare('SELECT slug FROM taxonomy_tags WHERE slug = ?').bind(tag).first();
  if (!exists) return {error: 'That tag no longer exists.'};
  let changed = 0;
  for (const file of files) {
    const result = add
      ? await db.prepare('INSERT OR IGNORE INTO content_tags (file, tag, added_by, added_at) VALUES (?, ?, ?, ?)').bind(file, tag, actor, now.toISOString()).run()
      : await db.prepare('DELETE FROM content_tags WHERE file = ? AND tag = ?').bind(file, tag).run();
    changed += Number(result?.meta?.changes ?? 0);
  }
  return {changed};
}

// ---------------------------------------------------------------------------- bulk actions

export const BULK_ACTIONS = {
  review: 'Change review state',
  schedule: 'Schedule',
  unschedule: 'Unschedule',
  'tag-add': 'Add a tag',
  'tag-remove': 'Remove a tag',
  'delete-drafts': 'Delete drafts'
};
// The actions that change files, so they commit to GitHub through the site Worker.
export const COMMITTING = new Set(['schedule', 'unschedule', 'delete-drafts']);

/**
 * Which of the chosen files an action applies to, and why the others are left alone. `entries`
 * are the build report's entries keyed by editor path; `reviews` the stored review states. Used for
 * the confirmation page and again, unchanged, when the action is applied.
 */
export function planBulk(action, files, {entries, reviews = new Map(), state = '', tag = ''} = {}) {
  const apply = [];
  const skipped = [];
  const unique = [...new Set(files)].slice(0, BULK_MAX);
  for (const file of unique) {
    const entry = entries.get(file);
    if (!entry) { skipped.push({file, reason: 'Not in the last build’s report.'}); continue; }
    const current = workflowState(entry, reviews.get(file));
    const skip = (reason) => skipped.push({file, title: entry.title, reason});
    if (action === 'review') {
      if (!Object.hasOwn(REVIEW_STATES, state)) skip('No review state chosen.');
      else if (!Object.hasOwn(REVIEW_STATES, current)) skip(`It is ${WORKFLOW_STATES[current].toLowerCase()}: review states are for drafts.`);
      else if (current === state) skip(`Already ${REVIEW_STATES[state].toLowerCase()}.`);
      else apply.push({file, title: entry.title, from: current});
    } else if (action === 'schedule') {
      if (current === 'approved') apply.push({file, title: entry.title, from: current});
      else skip(current === 'scheduled' ? 'Already scheduled. Unschedule it first to change the time.' : `Only approved drafts can be scheduled; it is ${WORKFLOW_STATES[current].toLowerCase()}.`);
    } else if (action === 'unschedule') {
      if (current === 'scheduled') apply.push({file, title: entry.title, from: current});
      else skip('It isn’t scheduled.');
    } else if (action === 'tag-add' || action === 'tag-remove') {
      if (!tag) skip('No tag chosen.');
      else apply.push({file, title: entry.title, from: current});
    } else if (action === 'delete-drafts') {
      if (entry.draft && !entry.publishAt) apply.push({file, title: entry.title, from: current});
      else skip(entry.draft ? 'It is scheduled. Unschedule it before deleting.' : 'It is on the site. Only drafts can be deleted here.');
    } else {
      skip('That action wasn’t recognised.');
    }
  }
  if (files.length > BULK_MAX) skipped.push({file: '', reason: `Only the first ${BULK_MAX} chosen entries are included.`});
  return {apply, skipped};
}

/**
 * A file's new text with its schedule set (`publishAt`, the stored New York stamp) or removed
 * (null), keeping everything else. Checked with the editor's own rules, so a scheduled file still
 * builds. Returns {text} or {error}.
 */
export function rescheduleText(text, {publishAt, collection, now = Date.now()}) {
  const {data} = frontmatter(text);
  if (data.draft !== true) return {error: 'It is on the site, so it isn’t a draft any more.'};
  const fields = entryFields(text);
  const values = {...fields, draft: '1', publishAt: publishAt ? publishAt.slice(0, 16) : ''};
  // Scheduling changes only the schedule: the share image fields are left out of the form, so the
  // editor's image check (entries.js) does not run and serializeEntry keeps them as written.
  const untouched = new Set(['image', 'imageAlt', 'imageWidth', 'imageHeight']);
  const form = {get: (name) => (untouched.has(name) || (name === 'category' && !Object.hasOwn(fields, 'category')) ? null : typeof values[name] === 'boolean' ? (values[name] ? '1' : '') : values[name] ?? '')};
  const {value, errors} = readEntryForm(form, {collection, isNew: false, now});
  if (errors) return {error: Object.values(errors)[0]};
  return {text: serializeEntry(value, text)};
}

/**
 * A file's text with its category moved from one id to another, changing only that line of the
 * frontmatter. Returns {text}, or {skip} when the file has another category (or none).
 */
export function recategorizeText(text, from, into) {
  const normalized = String(text).replace(/\r\n/g, '\n');
  const block = normalized.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!block || frontmatter(normalized).data.category !== from) return {skip: true};
  const head = block[1].replace(/^category:.*$/m, `category: ${JSON.stringify(into)}`);
  return {text: `---\n${head}\n---\n${normalized.slice(block[0].length)}`};
}

/** Sets one file's tags to exactly `slugs` (unknown slugs ignored). Returns what was added and removed. */
export async function setFileTags(db, file, slugs, {actor, now = new Date()}) {
  if (!ENTRY_PATH.test(String(file ?? ''))) return {error: 'That isn’t a post or changelog file.'};
  const known = new Set((await rows(db.prepare('SELECT slug FROM taxonomy_tags'))).map((row) => row.slug));
  const wanted = new Set(slugs.filter((slug) => known.has(slug)));
  const current = new Set((await rows(db.prepare('SELECT tag FROM content_tags WHERE file = ?').bind(file))).map((row) => row.tag));
  const added = [...wanted].filter((slug) => !current.has(slug));
  const removed = [...current].filter((slug) => !wanted.has(slug));
  for (const slug of added) await db.prepare('INSERT OR IGNORE INTO content_tags (file, tag, added_by, added_at) VALUES (?, ?, ?, ?)').bind(file, slug, actor, now.toISOString()).run();
  for (const slug of removed) await db.prepare('DELETE FROM content_tags WHERE file = ? AND tag = ?').bind(file, slug).run();
  return {added, removed};
}
