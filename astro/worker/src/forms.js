// Forms and the inbox (admin/README.md, phase 6).
//
// - Form definitions live in D1 (`forms`) and are made on the console's Forms page. The site
//   Worker takes submissions for an enabled form at POST /api/forms/<slug> (formsRequest, below):
//   same origin only, a size limit, a honeypot field, a per-visitor rate limit (FORMS_LIMIT, keyed by
//   a hash: the address itself is never kept) and a per-form ceiling an hour. No form is on a public
//   page until Sammy puts one there; the console shows the markup to paste.
// - Every submission gets a spam score worked out the same way every time (scoreSubmission): links,
//   blocklisted words, domains and email addresses, the honeypot, a submit faster than a person
//   could, and content already sent. At or above the threshold it goes straight to spam.
// - The inbox (inboxItems) puts form submissions, guestbook messages waiting for approval and
//   reports in one list. Guestbook messages and reports keep their own storage; their inbox state is
//   kept in `inbox_states`, and they are scored when listed.
// - Retention (purgeExpired) runs daily on the site clock (site-jobs.js, inbox-retention) and on
//   demand from the console, through the backend, because reports are only this Worker's to delete.
//
// The console imports this module at build time, like redirects.js, so both sides check with the
// same code. Until migration 0011 is applied every read says so (MIGRATION) instead of failing.

import { visitorKey } from './turnstile.js';

export const MIGRATION = 'Waiting for migration 0011 (forms and inbox).';
export const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));

export const FIELD_TYPES = [
  {type: 'text', label: 'Short text'},
  {type: 'email', label: 'Email address'},
  {type: 'textarea', label: 'Long text'},
  {type: 'select', label: 'Choice from a list'},
  {type: 'checkbox', label: 'Checkbox'}
];
const TYPES = new Set(FIELD_TYPES.map((field) => field.type));

export const LIMITS = {
  name: 80,
  slug: 40,
  key: 40,
  label: 120,
  help: 300,
  fields: 20,
  options: 30,
  option: 100,
  submitLabel: 40,
  successPath: 200,
  rateLimit: 1000,
  // What one value may hold, by field type.
  text: 200,
  email: 254,
  textarea: 5000,
  // A whole submission, as sent.
  body: 32 * 1024,
  note: 200,
  blockValue: 120
};

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY = /^[a-z][a-z0-9_]*$/;
// Console paths under /admin/forms/ that a form's slug can't take.
export const RESERVED_SLUGS = new Set(['new', 'blocklists', 'settings']);
// Field names the endpoint reads for itself.
export const HONEYPOT = '_hp';
export const STARTED = '_started';
const RESERVED_KEYS = new Set([HONEYPOT, STARTED, '_csrf', 'token']);

export const SOURCES = [
  {id: 'forms', label: 'Form submissions'},
  {id: 'guestbook', label: 'Guestbook'},
  {id: 'reports', label: 'Reports'}
];
export const STATES = [
  {id: 'new', label: 'New'},
  {id: 'read', label: 'Read'},
  {id: 'archived', label: 'Archived'},
  {id: 'spam', label: 'Spam'}
];
const STATE_IDS = new Set(STATES.map((state) => state.id));
const SOURCE_IDS = new Set(SOURCES.map((source) => source.id));
export const validState = (state) => STATE_IDS.has(state);
export const validSource = (source) => SOURCE_IDS.has(source);

// ---------------------------------------------------------------------------- settings

/** Retention in days per source; 0 keeps for ever. Spam is form submissions marked spam. */
export const RETENTION = [
  {id: 'forms', label: 'Form submissions', help: 'Every form submission, whatever its state.'},
  {id: 'spam', label: 'Form submissions marked spam', help: 'Sooner than the rest, so spam doesn’t pile up.'},
  {id: 'guestbook', label: 'Guestbook messages marked spam or archived', help: 'Only messages still waiting for approval. Approved messages are never removed here.'},
  {id: 'reports', label: 'Reports marked spam or archived', help: 'Every report is also removed 12 months after it arrives.'}
];
export const DEFAULT_SETTINGS = {threshold: 5, retention: {forms: 365, spam: 30, guestbook: 30, reports: 90}};
export const MAX_RETENTION_DAYS = 3650;
export const MAX_THRESHOLD = 100;

const whole = (value, min, max) => {
  const text = String(value ?? '').trim();
  if (!/^\d{1,5}$/.test(text)) return null;
  const number = Number(text);
  return number >= min && number <= max ? number : null;
};

/** The settings as saved, over the defaults. A database without the table gives the defaults. */
export async function readInboxSettings(db) {
  const settings = structuredClone(DEFAULT_SETTINGS);
  let rows = [];
  try {
    rows = (await db.prepare('SELECT key, value FROM inbox_settings').all()).results ?? [];
  } catch (error) {
    if (!missingTable(error)) throw error;
    return {...settings, missing: true};
  }
  for (const row of rows) {
    let value;
    try { value = JSON.parse(row.value); } catch { continue; }
    if (row.key === 'threshold' && Number.isInteger(value) && value >= 1 && value <= MAX_THRESHOLD) settings.threshold = value;
    if (row.key === 'retention' && value && typeof value === 'object') {
      for (const {id} of RETENTION) {
        if (Number.isInteger(value[id]) && value[id] >= 0 && value[id] <= MAX_RETENTION_DAYS) settings.retention[id] = value[id];
      }
    }
  }
  return settings;
}

/** {value} for what the settings form sent, or {error, field}. */
export function checkInboxSettings(input) {
  const threshold = whole(input.threshold, 1, MAX_THRESHOLD);
  if (threshold === null) return {error: `The threshold is a whole number from 1 to ${MAX_THRESHOLD}.`, field: 'threshold'};
  const retention = {};
  for (const {id, label} of RETENTION) {
    const days = whole(input[`retention_${id}`], 0, MAX_RETENTION_DAYS);
    if (days === null) return {error: `${label}: give a number of days from 0 (keep) to ${MAX_RETENTION_DAYS}.`, field: `retention_${id}`};
    retention[id] = days;
  }
  return {value: {threshold, retention}};
}

export async function saveInboxSettings(db, value, now = new Date().toISOString()) {
  const put = (key, data) => db.prepare(`INSERT INTO inbox_settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(key, JSON.stringify(data), now).run();
  await put('threshold', value.threshold);
  await put('retention', value.retention);
}

// ---------------------------------------------------------------------------- blocklists

export const BLOCK_KINDS = [
  {id: 'word', label: 'Words and phrases', help: 'Matched as whole words, in any letter case.', points: 3},
  {id: 'domain', label: 'Domains', help: 'A link or email address on this domain or under it, like example.com.', points: 5},
  {id: 'email', label: 'Email addresses', help: 'One address, exactly.', points: 10}
];
const BLOCK_IDS = new Set(BLOCK_KINDS.map((kind) => kind.id));
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const DOMAIN = /^(?=.{3,120}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** {value: {kind, value, note}} for an entry, normalised, or {error, field}. */
export function checkBlock(input) {
  const kind = String(input.kind ?? '');
  if (!BLOCK_IDS.has(kind)) return {error: 'Pick words, domains or email addresses.', field: 'kind'};
  let value = String(input.value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const note = String(input.note ?? '').trim();
  if (note.length > LIMITS.note) return {error: `Keep the note under ${LIMITS.note} characters.`, field: 'note'};
  if (kind === 'domain') value = value.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/^@/, '');
  if (!value) return {error: 'Type something to block.', field: 'value'};
  if (value.length > LIMITS.blockValue) return {error: `Keep it under ${LIMITS.blockValue} characters.`, field: 'value'};
  if (kind === 'word' && value.length < 2) return {error: 'A blocked word needs at least two characters.', field: 'value'};
  if (kind === 'domain' && !DOMAIN.test(value)) return {error: 'That isn’t a domain. Write it like example.com.', field: 'value'};
  if (kind === 'email' && !EMAIL.test(value)) return {error: 'That isn’t an email address.', field: 'value'};
  return {value: {kind, value, note}};
}

export async function listBlocklist(db) {
  return (await db.prepare('SELECT id, kind, value, note, created_at FROM inbox_blocklist ORDER BY kind, value').all()).results ?? [];
}

/** The blocklist grouped for scoring. Empty lists when the table isn't there yet. */
export async function readBlocklist(db) {
  const lists = {word: [], domain: [], email: []};
  try {
    for (const row of await listBlocklist(db)) lists[row.kind]?.push(row.value);
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return lists;
}

/** Adds an entry. Returns false when it was already there. */
export async function addBlock(db, {kind, value, note}, now = new Date().toISOString()) {
  const result = await db.prepare('INSERT INTO inbox_blocklist (kind, value, note, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(kind, value) DO NOTHING')
    .bind(kind, value, note, now).run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function removeBlock(db, id) {
  const row = await db.prepare('SELECT id, kind, value FROM inbox_blocklist WHERE id = ?').bind(id).first();
  if (!row) return null;
  await db.prepare('DELETE FROM inbox_blocklist WHERE id = ?').bind(id).run();
  return row;
}

// ---------------------------------------------------------------------------- spam scoring

export const SPAM_POINTS = {link: 1, maxLinks: 5, honeypot: 10, fast: 4, repeated: 4};
export const MIN_SECONDS = 3;

const LINK = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+/gi;
const EMAIL_IN_TEXT = /[^\s@<>"',;:()[\]]+@[^\s@<>"',;:()[\]]+\.[a-z]{2,63}/gi;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function hostOf(link) {
  try {
    return new URL(/^www\./i.test(link) ? `https://${link}` : link).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

const onDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`);

/**
 * The spam score of one message and the reasons for it, the same every time for the same input.
 * `texts` are the values a person typed, `emails` the email fields, `honeypot` the hidden field,
 * `startedAt`/`receivedAt` milliseconds (startedAt only when the page sent it), `repeated` whether
 * the same content was already received. Returns {score, reasons: [{code, label, points}]}.
 */
export function scoreSubmission({texts = [], emails = [], honeypot = '', startedAt = null, receivedAt = Date.now(), repeated = false}, blocklist = {}) {
  const reasons = [];
  const add = (code, label, points) => reasons.push({code, label, points});
  const text = texts.filter((value) => typeof value === 'string').join('\n');
  const lower = text.toLowerCase();

  const links = text.match(LINK) ?? [];
  if (links.length) {
    add('links', `${links.length} ${links.length === 1 ? 'link' : 'links'}`, Math.min(links.length, SPAM_POINTS.maxLinks) * SPAM_POINTS.link);
  }

  const words = [...new Set(blocklist.word ?? [])].filter((word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(word)}($|[^\\p{L}\\p{N}])`, 'u').test(lower));
  for (const word of words) add('word', `Blocked word “${word}”`, BLOCK_KINDS[0].points);

  const addresses = [...new Set([...emails, ...(text.match(EMAIL_IN_TEXT) ?? [])].map((value) => String(value).trim().toLowerCase()).filter(Boolean))];
  const hosts = new Set([
    ...links.map(hostOf).filter(Boolean),
    ...addresses.map((address) => address.split('@').pop())
  ]);
  const domains = [...new Set(blocklist.domain ?? [])].filter((domain) => [...hosts].some((host) => onDomain(host, domain)));
  for (const domain of domains) add('domain', `Blocked domain ${domain}`, BLOCK_KINDS[1].points);

  const blockedEmails = new Set(blocklist.email ?? []);
  for (const address of addresses.filter((value) => blockedEmails.has(value))) add('email', `Blocked email address ${address}`, BLOCK_KINDS[2].points);

  if (typeof honeypot === 'string' && honeypot.trim()) add('honeypot', 'The hidden field was filled in', SPAM_POINTS.honeypot);
  if (Number.isFinite(startedAt) && startedAt <= receivedAt && receivedAt - startedAt < MIN_SECONDS * 1000) {
    add('fast', `Sent ${((receivedAt - startedAt) / 1000).toFixed(1)} seconds after the form was shown`, SPAM_POINTS.fast);
  }
  if (repeated) add('repeated', 'The same content was sent before', SPAM_POINTS.repeated);

  return {score: reasons.reduce((sum, reason) => sum + reason.points, 0), reasons};
}

/** SHA-256 of the values, trimmed and in lower case, so a resend with other spacing still matches. */
export async function contentHash(values) {
  const text = values.map((value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('\u0000');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------- form definitions

const clean = (value) => String(value ?? '').trim();

/**
 * The field rows of the form editor, read from a getter over the posted form. Rows with no key and
 * no label are blank and skipped; a row marked for removal is left out.
 */
export function fieldsFromRows(get, rows) {
  const fields = [];
  for (let index = 0; index < rows; index += 1) {
    const value = (name) => clean(get(`field_${index}_${name}`));
    if (get(`field_${index}_remove`) === '1') continue;
    if (!value('key') && !value('label')) continue;
    fields.push({
      key: value('key'),
      label: value('label'),
      type: value('type') || 'text',
      required: get(`field_${index}_required`) === '1',
      help: value('help'),
      options: value('options').split(/\r?\n/).map((option) => option.trim()).filter(Boolean),
      order: Number.parseInt(value('order'), 10)
    });
  }
  // Stable: rows keep their place unless an order number moves them.
  return fields
    .map((field, index) => ({field, rank: Number.isFinite(field.order) ? field.order : index + 1, index}))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({field: {order, ...field}}) => field);
}

/** {value} for a form definition, normalised, or {error, field}. `existing` are the saved forms. */
export function checkForm(input, {existing = [], id = null} = {}) {
  const name = clean(input.name);
  const slug = clean(input.slug).toLowerCase();
  const submitLabel = clean(input.submitLabel);
  const successPath = clean(input.successPath);
  const rateText = clean(input.rateLimit) || '30';
  if (!name) return {error: 'Give the form a name.', field: 'name'};
  if (name.length > LIMITS.name) return {error: `Keep the name under ${LIMITS.name} characters.`, field: 'name'};
  if (!SLUG.test(slug) || slug.length > LIMITS.slug) return {error: `The address name uses lower-case letters, numbers and single hyphens, up to ${LIMITS.slug} characters.`, field: 'slug'};
  if (RESERVED_SLUGS.has(slug)) return {error: `“${slug}” is a console page. Pick another address name.`, field: 'slug'};
  if (existing.some((form) => form.slug === slug && form.id !== id)) return {error: `Another form already uses “${slug}”.`, field: 'slug'};
  if (submitLabel.length > LIMITS.submitLabel) return {error: `Keep the button label under ${LIMITS.submitLabel} characters.`, field: 'submitLabel'};
  if (successPath && (!/^\/(?!\/)[^\s<>"'\\]*$/.test(successPath) || successPath.length > LIMITS.successPath)) {
    return {error: 'The page after sending is a path on this site, like /thanks/, or empty.', field: 'successPath'};
  }
  const rateLimit = whole(rateText, 1, LIMITS.rateLimit);
  if (rateLimit === null) return {error: `The hourly limit is a whole number from 1 to ${LIMITS.rateLimit}.`, field: 'rateLimit'};

  const fields = Array.isArray(input.fields) ? input.fields : [];
  if (fields.length === 0) return {error: 'Add at least one field.', field: 'fields'};
  if (fields.length > LIMITS.fields) return {error: `A form can have up to ${LIMITS.fields} fields.`, field: 'fields'};
  const keys = new Set();
  const out = [];
  for (const [index, field] of fields.entries()) {
    const where = `Field ${index + 1}`;
    const key = clean(field.key);
    const label = clean(field.label);
    const help = clean(field.help);
    const type = clean(field.type);
    if (!KEY.test(key) || key.length > LIMITS.key) return {error: `${where}: the field name starts with a letter and uses lower-case letters, numbers and underscores.`, field: 'fields'};
    if (RESERVED_KEYS.has(key)) return {error: `${where}: “${key}” is used by the form itself.`, field: 'fields'};
    if (keys.has(key)) return {error: `${where}: two fields are called “${key}”.`, field: 'fields'};
    keys.add(key);
    if (!label || label.length > LIMITS.label) return {error: `${where}: give it a label, under ${LIMITS.label} characters.`, field: 'fields'};
    if (!TYPES.has(type)) return {error: `${where}: pick a type.`, field: 'fields'};
    if (help.length > LIMITS.help) return {error: `${where}: keep the help text under ${LIMITS.help} characters.`, field: 'fields'};
    let options = [];
    if (type === 'select') {
      options = [...new Set((field.options ?? []).map(clean).filter(Boolean))];
      if (options.length < 2) return {error: `${where}: a choice from a list needs at least two options, one per line.`, field: 'fields'};
      if (options.length > LIMITS.options) return {error: `${where}: up to ${LIMITS.options} options.`, field: 'fields'};
      if (options.some((option) => option.length > LIMITS.option)) return {error: `${where}: keep each option under ${LIMITS.option} characters.`, field: 'fields'};
    }
    out.push({key, label, type, required: Boolean(field.required), help, options});
  }
  return {value: {name, slug, submitLabel, successPath, rateLimit, enabled: Boolean(input.enabled), fields: out}};
}

const parseFields = (text) => {
  try {
    const fields = JSON.parse(text);
    return Array.isArray(fields) ? fields : [];
  } catch {
    return [];
  }
};
const formRow = (row) => row && {
  id: row.id,
  slug: row.slug,
  name: row.name,
  fields: parseFields(row.fields),
  enabled: Boolean(row.enabled),
  submitLabel: row.submit_label,
  successPath: row.success_path,
  rateLimit: row.rate_limit,
  createdAt: row.created_at,
  updatedAt: row.updated_at
};
const FORM_COLUMNS = 'id, slug, name, fields, enabled, submit_label, success_path, rate_limit, created_at, updated_at';

export async function listForms(db) {
  return ((await db.prepare(`SELECT ${FORM_COLUMNS} FROM forms ORDER BY name COLLATE NOCASE, id`).all()).results ?? []).map(formRow);
}

export async function getForm(db, slug) {
  return formRow(await db.prepare(`SELECT ${FORM_COLUMNS} FROM forms WHERE slug = ?`).bind(slug).first());
}

/** Saves a checked definition; returns its id. */
export async function saveForm(db, value, id = null, now = new Date().toISOString()) {
  const values = [value.slug, value.name, JSON.stringify(value.fields), value.enabled ? 1 : 0, value.submitLabel, value.successPath, value.rateLimit];
  if (id) {
    await db.prepare(`UPDATE forms SET slug = ?, name = ?, fields = ?, enabled = ?, submit_label = ?, success_path = ?, rate_limit = ?, updated_at = ? WHERE id = ?`)
      .bind(...values, now, id).run();
    // Submissions keep the address name they arrived under, so the inbox filter follows a rename.
    await db.prepare('UPDATE form_submissions SET form_slug = ? WHERE form_id = ?').bind(value.slug, id).run();
    return id;
  }
  await db.prepare(`INSERT INTO forms (slug, name, fields, enabled, submit_label, success_path, rate_limit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(...values, now, now).run();
  return (await db.prepare('SELECT id FROM forms WHERE slug = ?').bind(value.slug).first())?.id ?? null;
}

export async function setFormEnabled(db, id, on, now = new Date().toISOString()) {
  await db.prepare('UPDATE forms SET enabled = ?, updated_at = ? WHERE id = ?').bind(on ? 1 : 0, now, id).run();
}

/** Deletes a form and every submission it received. Returns how many submissions went with it. */
export async function deleteForm(db, id) {
  const removed = await db.prepare('DELETE FROM form_submissions WHERE form_id = ?').bind(id).run();
  await db.prepare('DELETE FROM forms WHERE id = ?').bind(id).run();
  return removed.meta?.changes ?? 0;
}

const escapeHtml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/**
 * The HTML to paste into a page for this form. Plain markup with the site's own field names; the
 * honeypot is hidden with the site's `sr-only` class, and `_started` is left for a page
 * script to fill with Date.now() when the form is shown (without it, no time is checked).
 */
export function embedMarkup(form) {
  const id = (key) => `form-${form.slug}-${key}`;
  const lines = [`<form method="post" action="/api/forms/${form.slug}">`];
  for (const field of form.fields) {
    const required = field.required ? ' required' : '';
    const help = field.help ? ` aria-describedby="${id(field.key)}-help"` : '';
    const max = field.type === 'textarea' ? LIMITS.textarea : field.type === 'email' ? LIMITS.email : LIMITS.text;
    lines.push('  <p>');
    if (field.type === 'checkbox') {
      lines.push(`    <label><input type="checkbox" name="${field.key}" value="1"${required}${help}> ${escapeHtml(field.label)}</label>`);
    } else {
      lines.push(`    <label for="${id(field.key)}">${escapeHtml(field.label)}</label>`);
      if (field.type === 'textarea') lines.push(`    <textarea id="${id(field.key)}" name="${field.key}" maxlength="${max}"${required}${help}></textarea>`);
      else if (field.type === 'select') {
        lines.push(`    <select id="${id(field.key)}" name="${field.key}"${required}${help}>`);
        lines.push('      <option value=""></option>');
        for (const option of field.options) lines.push(`      <option>${escapeHtml(option)}</option>`);
        lines.push('    </select>');
      } else lines.push(`    <input id="${id(field.key)}" type="${field.type}" name="${field.key}" maxlength="${max}"${field.type === 'email' ? ' autocomplete="email"' : ''}${required}${help}>`);
    }
    if (field.help) lines.push(`    <small id="${id(field.key)}-help">${escapeHtml(field.help)}</small>`);
    lines.push('  </p>');
  }
  lines.push(`  <p class="sr-only" aria-hidden="true"><label>Leave this empty <input type="text" name="${HONEYPOT}" tabindex="-1" autocomplete="off"></label></p>`);
  lines.push(`  <input type="hidden" name="${STARTED}" value="">`);
  lines.push(`  <button type="submit">${escapeHtml(form.submitLabel || 'Send')}</button>`);
  lines.push('</form>');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------- submissions

/** {values} for what a visitor sent, checked against the definition, or {invalid: [keys]}. */
export function readSubmission(form, body) {
  const values = {};
  const invalid = [];
  for (const field of form.fields) {
    const raw = body?.[field.key];
    if (field.type === 'checkbox') {
      const on = raw === true || raw === '1' || raw === 'on' || raw === 'true';
      if (field.required && !on) invalid.push(field.key);
      values[field.key] = on;
      continue;
    }
    const value = typeof raw === 'string' ? raw.trim() : typeof raw === 'number' ? String(raw) : '';
    const max = LIMITS[field.type] ?? LIMITS.text;
    if (!value) {
      if (field.required) invalid.push(field.key);
      values[field.key] = '';
      continue;
    }
    if (value.length > max) invalid.push(field.key);
    else if (field.type === 'email' && !EMAIL.test(value)) invalid.push(field.key);
    else if (field.type === 'select' && !field.options.includes(value)) invalid.push(field.key);
    values[field.key] = value.slice(0, max);
  }
  return invalid.length ? {invalid} : {values};
}

const answerHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow'
};
const answer = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {status, headers: {...answerHeaders, ...extra}});

async function readBody(request, raw) {
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  if (type.includes('application/json')) {
    const body = JSON.parse(raw);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  }
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  return undefined;
}

/** Whether this content already arrived for this form within the last 30 days. */
async function seenBefore(db, formId, hash, now) {
  const since = new Date(now - 30 * 86400000).toISOString();
  const row = await db.prepare('SELECT 1 AS seen FROM form_submissions WHERE form_id = ? AND content_hash = ? AND received_at >= ? LIMIT 1').bind(formId, hash, since).first();
  return Boolean(row);
}

/** Saves one submission, scored. Returns {id, state, score}. Shared by the endpoint and the tests. */
export async function storeSubmission(db, form, values, {honeypot = '', startedAt = null, now = Date.now(), blocklist, threshold} = {}) {
  const texts = form.fields.filter((field) => field.type !== 'checkbox').map((field) => values[field.key] ?? '');
  const emails = form.fields.filter((field) => field.type === 'email').map((field) => values[field.key]).filter(Boolean);
  const hash = await contentHash(texts);
  const repeated = texts.some(Boolean) && await seenBefore(db, form.id, hash, now);
  const {score, reasons} = scoreSubmission({texts, emails, honeypot, startedAt, receivedAt: now, repeated}, blocklist);
  const state = score >= threshold ? 'spam' : 'new';
  const id = crypto.randomUUID();
  const at = new Date(now).toISOString();
  await db.prepare(`INSERT INTO form_submissions (id, form_id, form_slug, data, received_at, state, spam_score, spam_reasons, content_hash, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, form.id, form.slug, JSON.stringify(values), at, state, score, JSON.stringify(reasons), hash, at).run();
  return {id, state, score};
}

const wantsJson = (request) => /application\/json/i.test(request.headers.get('content-type') ?? '') || /application\/json/i.test(request.headers.get('accept') ?? '');

async function handleSubmission(request, env, slug, now) {
  if (request.method !== 'POST') return answer({error: 'method_not_allowed'}, 405, {allow: 'POST'});
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return answer({error: 'wrong_origin'}, 403);
  if (!SLUG.test(slug) || slug.length > LIMITS.slug) return answer({error: 'not_found'}, 404);
  const db = env.SITE_DB;

  // Per visitor and form. The key is a hash: the address itself is never stored or logged.
  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const {success} = (await env.FORMS_LIMIT?.limit({key: await visitorKey(`${slug}\n${ip}`)})) ?? {success: true};
  if (!success) return answer({error: 'too_many_submissions'}, 429, {'retry-after': '60'});

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > LIMITS.body) return answer({error: 'too_large'}, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > LIMITS.body) return answer({error: 'too_large'}, 413);
  let body;
  try {
    body = await readBody(request, raw);
  } catch {
    return answer({error: 'not_readable'}, 400);
  }
  if (body === undefined) return answer({error: 'unsupported_type'}, 415);
  if (body === null) return answer({error: 'not_readable'}, 400);

  let form;
  try {
    form = await getForm(db, slug);
  } catch (error) {
    if (missingTable(error)) return answer({error: 'unavailable'}, 503);
    throw error;
  }
  if (!form || !form.enabled) return answer({error: 'not_found'}, 404);

  // The form's own ceiling, from everyone together.
  const since = new Date(now - 3600000).toISOString();
  const recent = await db.prepare('SELECT COUNT(*) AS total FROM form_submissions WHERE form_id = ? AND received_at >= ?').bind(form.id, since).first();
  if ((recent?.total ?? 0) >= form.rateLimit) return answer({error: 'too_many_submissions'}, 429, {'retry-after': '600'});

  const {values, invalid} = readSubmission(form, body);
  if (invalid) return answer({error: 'invalid', fields: invalid}, 400);

  const startedAt = Number.parseInt(String(body[STARTED] ?? ''), 10);
  const [blocklist, settings] = await Promise.all([readBlocklist(db), readInboxSettings(db)]);
  await storeSubmission(db, form, values, {
    honeypot: typeof body[HONEYPOT] === 'string' ? body[HONEYPOT] : '',
    startedAt: Number.isFinite(startedAt) ? startedAt : null,
    now,
    blocklist,
    threshold: settings.threshold
  });
  // A bot that filled the honeypot is answered like anyone else, so it learns nothing.
  if (!wantsJson(request) && form.successPath) return new Response(null, {status: 303, headers: {location: form.successPath, 'cache-control': 'no-store'}});
  return answer({ok: true});
}

/** POST /api/forms/<slug>, from worker.js. */
export async function formsRequest(request, env, slug, now = Date.now()) {
  if (!env.SITE_DB) return answer({error: 'unavailable'}, 503);
  try {
    return await handleSubmission(request, env, slug, now);
  } catch {
    // Nothing the visitor sent reaches a log.
    return answer({error: 'unavailable'}, 503);
  }
}

// ---------------------------------------------------------------------------- the inbox

const submissionRow = (row) => {
  let data = {};
  let reasons = [];
  try { data = JSON.parse(row.data) ?? {}; } catch {}
  try { reasons = JSON.parse(row.spam_reasons) ?? []; } catch {}
  return {id: row.id, formId: row.form_id, formSlug: row.form_slug, data, receivedAt: row.received_at, state: row.state, score: row.spam_score, reasons};
};

/** Form submissions, newest first, filtered in SQL. {missing: true} before migration 0011. */
export async function listSubmissions(db, {form = null, state = null, from = null, to = null, limit = 200} = {}) {
  const where = [];
  const args = [];
  if (form) { where.push('form_slug = ?'); args.push(form); }
  if (state) { where.push('state = ?'); args.push(state); }
  if (from) { where.push('received_at >= ?'); args.push(from); }
  if (to) { where.push('received_at < ?'); args.push(to); }
  try {
    const {results} = await db.prepare(`SELECT id, form_id, form_slug, data, received_at, state, spam_score, spam_reasons FROM form_submissions
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY received_at DESC LIMIT ?`).bind(...args, limit).all();
    return {rows: (results ?? []).map(submissionRow), missing: false};
  } catch (error) {
    if (missingTable(error)) return {rows: [], missing: true};
    throw error;
  }
}

export async function getSubmission(db, id) {
  const row = await db.prepare('SELECT id, form_id, form_slug, data, received_at, state, spam_score, spam_reasons FROM form_submissions WHERE id = ?').bind(id).first();
  return row ? submissionRow(row) : null;
}

export async function deleteSubmission(db, id) {
  return ((await db.prepare('DELETE FROM form_submissions WHERE id = ?').bind(id).run()).meta?.changes ?? 0) > 0;
}

/** How many form submissions are new, for the sidebar badge. 0 before migration 0011. */
export async function countNewSubmissions(db) {
  try {
    return (await db.prepare("SELECT COUNT(*) AS total FROM form_submissions WHERE state = 'new'").first())?.total ?? 0;
  } catch (error) {
    if (missingTable(error)) return 0;
    throw error;
  }
}

/** Saved states of guestbook messages and reports, as a Map of `source:id` to state. */
export async function readInboxStates(db) {
  try {
    const {results} = await db.prepare('SELECT source, item_id, state FROM inbox_states').all();
    return new Map((results ?? []).map((row) => [`${row.source}:${row.item_id}`, row.state]));
  } catch (error) {
    if (missingTable(error)) return new Map();
    throw error;
  }
}

const GUESTBOOK_ID = /^[0-9a-f-]{36}$/;
const REPORT_HANDLE = /^\d{13}:[0-9a-f-]{36}$/;
const SUBMISSION_ID = /^[0-9a-f-]{36}$/;
const ID_CHECK = {forms: SUBMISSION_ID, guestbook: GUESTBOOK_ID, reports: REPORT_HANDLE};

/** Splits `source:id` keys from the bulk form into valid items. Anything malformed is dropped. */
export function parseItemKeys(keys) {
  const items = [];
  const seen = new Set();
  for (const key of keys) {
    const text = String(key ?? '');
    const at = text.indexOf(':');
    const source = text.slice(0, at);
    const id = text.slice(at + 1);
    if (at < 1 || !validSource(source) || !ID_CHECK[source].test(id) || seen.has(text)) continue;
    seen.add(text);
    items.push({source, id});
  }
  return items.slice(0, 500);
}

/** Sets the state of several items at once. Returns how many changed. */
export async function markItems(db, items, state, now = new Date().toISOString()) {
  if (!validState(state)) return 0;
  let changed = 0;
  for (const {source, id} of items) {
    if (source === 'forms') {
      changed += (await db.prepare('UPDATE form_submissions SET state = ?, updated_at = ? WHERE id = ?').bind(state, now, id).run()).meta?.changes ?? 0;
    } else {
      changed += (await db.prepare(`INSERT INTO inbox_states (source, item_id, state, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(source, item_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`).bind(source, id, state, now).run()).meta?.changes ?? 0;
    }
  }
  return changed;
}

/** When a report arrived, from its handle (report.js counts down from 9999999999999). */
export const reportTime = (handle) => {
  const number = Number(String(handle).slice(0, 13));
  return Number.isFinite(number) ? new Date(9999999999999 - number).toISOString() : null;
};

/**
 * Form submissions, guestbook messages waiting for approval and reports as one list, newest first.
 * Guestbook messages and reports are scored here, with the same rules and blocklist as forms; one
 * with no saved state is spam at or above the threshold, and new otherwise.
 */
export function inboxItems({submissions = [], guestbook = [], reports = [], states = new Map(), blocklist = {}, threshold = DEFAULT_SETTINGS.threshold, forms = [], topics = {}}) {
  const formNames = new Map(forms.map((form) => [form.slug, form.name]));
  const items = [];
  for (const row of submissions) {
    const form = forms.find((item) => item.slug === row.formSlug);
    const first = (form?.fields ?? []).find((field) => field.type !== 'checkbox' && row.data[field.key]);
    const texts = Object.values(row.data).filter((value) => typeof value === 'string' && value);
    items.push({
      source: 'forms', id: row.id, key: `forms:${row.id}`, at: row.receivedAt,
      title: formNames.get(row.formSlug) ?? row.formSlug,
      preview: (first ? row.data[first.key] : texts[0] ?? '').slice(0, 160),
      state: row.state, score: row.score, reasons: row.reasons, saved: true, raw: row
    });
  }
  const counts = (texts) => {
    const seen = new Map();
    for (const text of texts) {
      const key = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    return (text) => (seen.get(String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ')) ?? 0) > 1;
  };
  const waiting = guestbook.filter((entry) => entry.status === 'pending');
  const guestbookRepeated = counts(waiting.map((entry) => entry.message));
  for (const entry of waiting) {
    const scored = scoreSubmission({texts: [entry.name, entry.message], repeated: guestbookRepeated(entry.message)}, blocklist);
    const saved = states.get(`guestbook:${entry.id}`);
    items.push({
      source: 'guestbook', id: entry.id, key: `guestbook:${entry.id}`, at: entry.date,
      title: entry.name, preview: String(entry.message ?? '').slice(0, 160),
      state: saved ?? (scored.score >= threshold ? 'spam' : 'new'), ...scored, saved: Boolean(saved), raw: entry
    });
  }
  const readable = reports.filter((report) => !report.unreadable);
  const reportRepeated = counts(readable.map((report) => report.details));
  for (const report of reports) {
    const scored = report.unreadable ? {score: 0, reasons: []} : scoreSubmission({
      texts: [report.link, report.when, report.details], emails: report.email ? [report.email] : [], repeated: reportRepeated(report.details)
    }, blocklist);
    const saved = states.get(`reports:${report.handle}`);
    items.push({
      source: 'reports', id: report.handle, key: `reports:${report.handle}`, at: report.receivedAt ?? reportTime(report.handle),
      title: report.unreadable ? 'A report that can’t be opened' : topics[report.topic] ?? report.topic,
      preview: String(report.details ?? '').slice(0, 160),
      state: saved ?? (scored.score >= threshold ? 'spam' : 'new'), ...scored, saved: Boolean(saved), raw: report
    });
  }
  return items.sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The inbox filters from the address, each checked; anything else is ignored. */
export function readInboxFilters(params) {
  const source = params.get('source');
  const state = params.get('state');
  const from = params.get('from');
  const to = params.get('to');
  const form = params.get('form');
  return {
    source: validSource(source) ? source : null,
    state: validState(state) ? state : null,
    from: DAY.test(from ?? '') ? from : null,
    to: DAY.test(to ?? '') ? to : null,
    form: SLUG.test(form ?? '') ? form : null
  };
}

/** Applies the filters. Dates are whole days, UTC; `to` includes its day. With no state, spam is left out. */
export function filterInbox(items, {source = null, state = null, from = null, to = null, form = null} = {}) {
  const end = to ? new Date(Date.parse(`${to}T00:00:00Z`) + 86400000).toISOString() : null;
  return items.filter((item) => (!source || item.source === source)
    && (state ? item.state === state : item.state !== 'spam' && item.state !== 'archived')
    && (!form || (item.source === 'forms' && item.raw.formSlug === form))
    && (!from || String(item.at ?? '') >= `${from}T00:00:00`)
    && (!end || String(item.at ?? '') < end));
}

// ---------------------------------------------------------------------------- retention

const cutoff = (now, days) => (days > 0 ? new Date(now - days * 86400000).toISOString() : null);

/**
 * What is due to go, per source, without removing anything; or, with `apply`, removes it. Reports
 * live in REPORTS, so this runs in the site Worker. Approved guestbook messages are never touched.
 * Returns {forms, spam, guestbook, reports} counts, or {missing: true} before migration 0011.
 */
export async function purgeExpired(env, now = Date.now(), {apply = false} = {}) {
  const db = env.SITE_DB;
  let settings;
  try {
    await db.prepare('SELECT 1 FROM form_submissions LIMIT 1').all();
    settings = await readInboxSettings(db);
  } catch (error) {
    if (missingTable(error)) return {missing: true};
    throw error;
  }
  if (settings.missing) return {missing: true};
  const {retention} = settings;
  const counted = {forms: 0, spam: 0, guestbook: 0, reports: 0};

  const run = async (countSql, deleteSql, args) => {
    if (!apply) return (await db.prepare(countSql).bind(...args).first())?.total ?? 0;
    return (await db.prepare(deleteSql).bind(...args).run()).meta?.changes ?? 0;
  };

  const spamBefore = cutoff(now, retention.spam);
  if (spamBefore) {
    counted.spam = await run("SELECT COUNT(*) AS total FROM form_submissions WHERE state = 'spam' AND received_at < ?",
      "DELETE FROM form_submissions WHERE state = 'spam' AND received_at < ?", [spamBefore]);
  }
  const formsBefore = cutoff(now, retention.forms);
  if (formsBefore) {
    // Spam has its own period when one is set, so it isn't counted twice.
    const notSpam = spamBefore ? " AND state != 'spam'" : '';
    counted.forms = await run(`SELECT COUNT(*) AS total FROM form_submissions WHERE received_at < ?${notSpam}`,
      `DELETE FROM form_submissions WHERE received_at < ?${notSpam}`, [formsBefore]);
  }

  const guestbookBefore = cutoff(now, retention.guestbook);
  if (guestbookBefore) {
    const marked = `SELECT item_id FROM inbox_states WHERE source = 'guestbook' AND state IN ('spam', 'archived')`;
    counted.guestbook = await run(`SELECT COUNT(*) AS total FROM guestbook WHERE status = 'pending' AND created_at < ? AND id IN (${marked})`,
      `DELETE FROM guestbook WHERE status = 'pending' AND created_at < ? AND id IN (${marked})`, [guestbookBefore]);
  }
  if (apply) await db.prepare("DELETE FROM inbox_states WHERE source = 'guestbook' AND item_id NOT IN (SELECT id FROM guestbook)").run();

  const reportsBefore = cutoff(now, retention.reports);
  if (reportsBefore) {
    const {results} = await db.prepare("SELECT item_id FROM inbox_states WHERE source = 'reports' AND state IN ('spam', 'archived')").all();
    const due = (results ?? []).map((row) => row.item_id).filter((handle) => REPORT_HANDLE.test(handle) && (reportTime(handle) ?? '') < reportsBefore);
    counted.reports = due.length;
    if (apply && due.length) {
      if (env.REPORTS) {
        for (const handle of due) {
          await env.REPORTS.delete(`report:${handle}`);
          await db.prepare("DELETE FROM inbox_states WHERE source = 'reports' AND item_id = ?").bind(handle).run();
        }
      } else {
        counted.reports = 0;
      }
    }
  }
  return counted;
}

const total = (counts) => counts.forms + counts.spam + counts.guestbook + counts.reports;

/** The inbox-retention site job. Returns one line for the System page. */
export async function runInboxRetention(env, now = Date.now()) {
  if (!env.SITE_DB) return 'Waiting for the SITE_DB binding.';
  const counts = await purgeExpired(env, now, {apply: true});
  if (counts.missing) return MIGRATION;
  if (!total(counts)) return 'Nothing past its retention.';
  return `Removed ${counts.forms + counts.spam} form ${counts.forms + counts.spam === 1 ? 'submission' : 'submissions'} (${counts.spam} spam), ${counts.guestbook} guestbook ${counts.guestbook === 1 ? 'message' : 'messages'} and ${counts.reports} ${counts.reports === 1 ? 'report' : 'reports'}.`;
}

/**
 * The console's backend operations for the inbox (admin-connections.js, backendRequest):
 * GET /inbox/retention says what is due to go; POST /inbox/purge removes it. Null for other paths.
 */
export async function inboxBackend(env, path, isPost) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});
  if (path !== '/inbox/retention' && path !== '/inbox/purge') return null;
  if (!env.SITE_DB) return json({error: 'no_database'}, 503);
  if (path === '/inbox/retention' && !isPost) {
    const counts = await purgeExpired(env, Date.now());
    return counts.missing ? json({error: 'migration', message: MIGRATION}, 503) : json({due: counts, reportsBinding: Boolean(env.REPORTS)});
  }
  if (path === '/inbox/purge' && isPost) {
    const counts = await purgeExpired(env, Date.now(), {apply: true});
    return counts.missing ? json({error: 'migration', message: MIGRATION}, 503) : json({ok: true, removed: counts});
  }
  return json({error: 'method_not_allowed'}, 405);
}
