// The menu builder (admin/README.md, phase 5b): the site header and footer navigation as data.
//
// src/data/site-menu.json is the navigation; src/lib/site-chrome.ts is still the only place that
// renders it (AGENTS.md rule 11). The console keeps a working copy in D1 (site_menu_drafts,
// migration 0014) and publishing commits the file through the site Worker with the session's own
// GitHub key, which rebuilds the site like any other commit.
//
// checkMenu is the one rule for what may be saved or committed, used by the console, the site
// Worker and tools/test-site-menu.mjs (which also holds the committed file to it):
//   - every canonical route of AGENTS.md rule 4 stays reachable from the header or the footer;
//   - every link on this site is a page the site serves (site-paths.js), written as its canonical
//     path; any other link is https;
//   - labels are short plain text; no list is empty, overlong or repeats an address;
//   - Privacy and Terms stay beside the copyright line.

import committed from '../../src/data/site-menu.json' with { type: 'json' };
import { SITE_ORIGIN, isIndexablePath } from './site-paths.js';

export const MENU_FILE = 'astro/src/data/site-menu.json';
export const CANONICAL_ROUTES = ['/', '/about/', '/work/', '/community/', '/schedule/', '/live/', '/connect/', '/blog/', '/changelog/'];
export const REQUIRED_LEGAL = ['/privacy/', '/terms/'];
export const MENU_LIMITS = {label: 40, primary: 9, footerGroups: 4, groupLinks: 12, legal: 6};
export const SECTIONS = {primary: 'Header', footer: 'Footer', legal: 'Beside the copyright line'};
export const NOTE = committed.note;

/** The menu committed in this build. */
export const committedMenu = () => structuredClone({primary: committed.primary, split: committed.split, footer: committed.footer, legal: committed.legal});

const cleanLabel = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Why a link can't be used, or null. */
export function linkProblem(href) {
  const value = String(href ?? '').trim();
  if (!value) return 'An address is needed.';
  if (value.startsWith('/')) {
    if (value.startsWith('//') || !/^\/(?:[a-z0-9-]+\/)*$/.test(value)) return `${value} isn’t a page address. Write it like /about/, with the slashes.`;
    if (!isIndexablePath(value)) return `${value} isn’t a page this site serves.`;
    return null;
  }
  let url;
  try { url = new URL(value); } catch { return `${value} isn’t an address.`; }
  if (url.protocol !== 'https:' || url.username || url.password) return `${value} must be an https address.`;
  if (url.origin === SITE_ORIGIN) return `Write ${value} as a path on this site, like ${url.pathname}.`;
  if (/[<>"'\s]/.test(value)) return `${value} isn’t an address.`;
  return null;
}

/**
 * Checks a menu. Returns {menu} cleaned, or {errors}: plain sentences, each naming its section.
 * The shape is {primary: [{href, label}], split, footer: [[{href, label}]], legal: [{href, label}]}.
 */
export function checkMenu(input) {
  const errors = [];
  const list = (value) => (Array.isArray(value) ? value : []);
  const clean = (items, section) => list(items).map((item, index) => {
    const label = cleanLabel(item?.label);
    const href = String(item?.href ?? '').trim();
    const where = `${section}, link ${index + 1}`;
    if (!label) errors.push(`${where}: a label is needed.`);
    else if (label.length > MENU_LIMITS.label) errors.push(`${where}: keep the label to ${MENU_LIMITS.label} characters.`);
    else if (/[<>"`]/.test(label)) errors.push(`${where}: leave < > " and \` out of the label.`);
    const problem = linkProblem(href);
    if (problem) errors.push(`${where}: ${problem}`);
    return {href, label};
  });
  const noRepeats = (items, section) => {
    const seen = new Set();
    for (const {href} of items) {
      if (href && seen.has(href)) errors.push(`${section}: ${href} is listed twice.`);
      seen.add(href);
    }
  };

  const primary = clean(input?.primary, SECTIONS.primary);
  if (!primary.length) errors.push('Header: at least one link is needed.');
  if (primary.length > MENU_LIMITS.primary) errors.push(`Header: up to ${MENU_LIMITS.primary} links fit.`);
  noRepeats(primary, SECTIONS.primary);
  const split = Number(input?.split);
  if (!Number.isInteger(split) || split < 0 || split > primary.length) errors.push(`Header: the split must be a whole number from 0 to ${primary.length}.`);

  const groups = list(input?.footer);
  const footer = groups.map((group, index) => clean(group, `${SECTIONS.footer} column ${index + 1}`)).filter((group) => group.length);
  if (!footer.length) errors.push('Footer: at least one column of links is needed.');
  if (footer.length > MENU_LIMITS.footerGroups) errors.push(`Footer: up to ${MENU_LIMITS.footerGroups} columns.`);
  footer.forEach((group, index) => { if (group.length > MENU_LIMITS.groupLinks) errors.push(`Footer column ${index + 1}: up to ${MENU_LIMITS.groupLinks} links.`); });
  noRepeats(footer.flat(), SECTIONS.footer);

  const legal = clean(input?.legal, SECTIONS.legal);
  if (legal.length > MENU_LIMITS.legal) errors.push(`${SECTIONS.legal}: up to ${MENU_LIMITS.legal} links.`);
  noRepeats(legal, SECTIONS.legal);
  for (const path of REQUIRED_LEGAL) if (!legal.some((item) => item.href === path)) errors.push(`${SECTIONS.legal}: ${path} must stay here.`);

  const reachable = new Set([...primary, ...footer.flat()].map((item) => item.href));
  const dropped = CANONICAL_ROUTES.filter((path) => !reachable.has(path));
  if (dropped.length) errors.push(`${dropped.join(', ')} ${dropped.length === 1 ? 'is a canonical page and must stay' : 'are canonical pages and must stay'} in the header or the footer.`);

  return errors.length ? {errors: [...new Set(errors)]} : {menu: {primary, split, footer, legal}};
}

/** The file's text for a checked menu: the committed note, then the menu, two-space JSON. */
export const serializeMenu = (menu) => `${JSON.stringify({note: NOTE, ...menu}, null, 2)}\n`;

/** The same menu, ignoring formatting: for "has the draft changed since it was published?". */
export const sameMenu = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------- the console's form

/**
 * The menu from the builder's form. Each link is a row of fields named `<section>.<n>.href`,
 * `.label`, `.order` and `.remove`; footer rows add `.column`. Rows with neither address nor label
 * are left out, and rows are sorted by their order number, then by where they were.
 */
export function menuFromForm(form) {
  const get = (name) => String(form.get(name) ?? '');
  const rowsOf = (section, count) => Array.from({length: count}, (_, index) => ({
    index,
    href: get(`${section}.${index}.href`).trim(),
    label: get(`${section}.${index}.label`),
    order: Number(get(`${section}.${index}.order`)),
    column: Number(get(`${section}.${index}.column`)) || 1,
    remove: get(`${section}.${index}.remove`) === '1'
  })).filter((row) => !row.remove && (row.href || row.label.trim()))
    .sort((a, b) => (Number.isFinite(a.order) ? a.order : 999) - (Number.isFinite(b.order) ? b.order : 999) || a.index - b.index);
  const count = (section) => Math.min(Math.max(Number(get(`${section}.count`)) || 0, 0), 60);
  const link = ({href, label}) => ({href, label});
  const footerRows = rowsOf('footer', count('footer'));
  const columns = Math.min(Math.max(...footerRows.map((row) => row.column), 1), MENU_LIMITS.footerGroups + 1);
  return {
    primary: rowsOf('primary', count('primary')).map(link),
    split: Number(get('split')),
    footer: Array.from({length: columns}, (_, index) => footerRows.filter((row) => Math.min(row.column, columns) === index + 1).map(link)),
    legal: rowsOf('legal', count('legal')).map(link)
  };
}

// ---------------------------------------------------------------------------- the working copy

const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));

/** The working copy, or null when there is none. {missing: true} until migration 0014 is applied. */
export async function readMenuDraft(db) {
  if (!db) return {missing: true, draft: null};
  try {
    const row = await db.prepare('SELECT menu, updated_by, updated_at, published_at, published_commit FROM site_menu_drafts WHERE id = ?').bind('main').first();
    if (!row) return {missing: false, draft: null};
    let menu = null;
    try { menu = JSON.parse(row.menu); } catch {}
    return {missing: false, draft: menu ? {...row, menu} : null};
  } catch (error) {
    if (missingTable(error)) return {missing: true, draft: null};
    throw error;
  }
}

/** Saves a checked menu as the working copy. */
export async function saveMenuDraft(db, menu, actor, now = new Date()) {
  await db.prepare(`INSERT INTO site_menu_drafts (id, menu, updated_by, updated_at) VALUES ('main', ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET menu = excluded.menu, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
    .bind(JSON.stringify(menu), actor, now.toISOString()).run();
}

/** Records that the working copy was committed. */
export async function markMenuPublished(db, commit, now = new Date()) {
  await db.prepare('UPDATE site_menu_drafts SET published_at = ?, published_commit = ? WHERE id = ?').bind(now.toISOString(), commit ?? null, 'main').run();
}

export async function discardMenuDraft(db) {
  await db.prepare('DELETE FROM site_menu_drafts WHERE id = ?').bind('main').run();
}
