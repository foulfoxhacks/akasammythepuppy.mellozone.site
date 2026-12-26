// Page Studio (2026-12-26): the console's block editor for the pages written as HTML in
// src/page-source/. A block is an outermost <section> inside <main>. Blocks can be moved among the
// sections beside them, removed, duplicated, added from a template, and edited as text or as HTML.
//
// Shared by the console (admin/src/pages/admin/content/pages/) and the site Worker's backend, which
// checks a page again with checkPage() before committing it with the session's GitHub key. The
// build is not run before Workers Builds deploys a push, so these checks are what stands between a
// console edit and the live site:
//   - nothing outside the blocks changes: the head, the page header with its H1, the site chrome
//     markers, anything in <main> between sections;
//   - a new or changed block uses only the tags and attributes below: no script, style, iframe,
//     form, inline style or event handler, and links only to this site, https, mailto or an anchor;
//   - the page keeps exactly one H1, unique ids, and every aria-labelledby / #anchor resolves;
//   - no template placeholder is left unwritten (AGENTS.md rule 3: Sammy writes his own copy).
// Translations are keyed by English sentence (tools/i18n.mjs), so a moved block keeps them and new
// text shows in English until it is translated.

export const PAGE_DIR = 'astro/src/page-source';

// The pages the studio edits. The legal pages (privacy, terms, COPPA, GDPR, do-not-share) are left
// out: their wording is quoted elsewhere (dev/src/lib/legal.ts) and changes there go through review.
export const PAGES = [
  {id: 'home', route: '/', label: 'Home'},
  {id: 'about', route: '/about/', label: 'About'},
  {id: 'work', route: '/work/', label: 'Work'},
  {id: 'community', route: '/community/', label: 'Community'},
  {id: 'schedule', route: '/schedule/', label: 'Schedule'},
  {id: 'live', route: '/live/', label: 'Live'},
  {id: 'connect', route: '/connect/', label: 'Connect'},
  {id: 'blog', route: '/blog/', label: 'Blog'},
  {id: 'changelog', route: '/changelog/', label: 'Changelog'},
  {id: 'now', route: '/now/', label: 'Now'},
  {id: 'press', route: '/press/', label: 'Press'},
  {id: 'trust', route: '/trust/', label: 'Trust'},
  {id: 'guestbook', route: '/guestbook/', label: 'Guestbook'},
  {id: 'avatars', route: '/avatars/', label: 'Avatars'},
  {id: 'buttons', route: '/buttons/', label: 'Buttons'},
  {id: 'report', route: '/report/', label: 'Report'},
  {id: 'conduct', route: '/conduct/', label: 'Code of conduct'},
  {id: 'stream-rules', route: '/stream-rules/', label: 'Stream rules'},
  {id: 'mellozone-safety', route: '/mellozone/safety/', label: 'Mello Zone safety'},
  {id: 'responsible-ai', route: '/trust/responsible-ai/', label: 'Responsible AI'}
];
export const pageById = (id) => PAGES.find((page) => page.id === id) ?? null;
export const pagePath = (id) => `${PAGE_DIR}/${id}.html`;
export const isPagePath = (path) => PAGES.some((page) => pagePath(page.id) === path);

// ---------------------------------------------------------------------------- parsing

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'=<>/`]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;

/** Every tag in `html` with its offsets: {name, close, selfClose, start, end, attrs}. Comments are skipped. */
export function tags(html) {
  const out = [];
  TAG.lastIndex = 0;
  let match;
  while ((match = TAG.exec(html))) {
    if (match[0].startsWith('<!--')) continue;
    const name = match[2].toLowerCase();
    const tag = {name, close: match[1] === '/', selfClose: match[4] === '/' || VOID.has(name), start: match.index, end: TAG.lastIndex, attrs: match[3] ?? ''};
    out.push(tag);
    if (!tag.close && RAW_TEXT.has(name)) {
      const closeAt = html.toLowerCase().indexOf(`</${name}`, TAG.lastIndex);
      if (closeAt < 0) break;
      TAG.lastIndex = closeAt;
    }
  }
  return out;
}

/** [{name, value}] of a tag's attribute text. */
export function attributes(text) {
  const out = [];
  const pattern = /([^\s"'=<>/`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(text))) out.push({name: match[1].toLowerCase(), value: match[2] ?? match[3] ?? match[4] ?? ''});
  return out;
}
const attr = (text, name) => attributes(text).find((item) => item.name === name)?.value ?? null;

/** Elements as {name, start, end, openEnd, closeStart, depth, parent, attrs}, or {error} if the tags don't balance. */
export function elements(html) {
  const stack = [];
  const out = [];
  for (const tag of tags(html)) {
    if (tag.close) {
      if (VOID.has(tag.name)) continue;
      const open = stack.pop();
      if (!open || open.name !== tag.name) return {error: `A </${tag.name}> doesn’t match ${open ? `<${open.name}>` : 'anything'}.`};
      open.closeStart = tag.start;
      open.end = tag.end;
      continue;
    }
    const element = {name: tag.name, start: tag.start, openEnd: tag.end, end: tag.end, closeStart: tag.end, depth: stack.length, parent: stack.at(-1) ?? null, attrs: tag.attrs};
    out.push(element);
    if (!tag.selfClose) stack.push(element);
  }
  if (stack.length) return {error: `<${stack.at(-1).name}> is never closed.`};
  return {list: out};
}

const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** The page's <main> and its blocks (outermost <section>s), or {error}. */
export function readPage(html) {
  const parsed = elements(html);
  if (parsed.error) return {error: parsed.error};
  const main = parsed.list.find((element) => element.name === 'main');
  if (!main) return {error: 'The page has no <main>.'};
  const inside = (element, outer) => element.start > outer.start && element.end <= outer.end;
  const sections = parsed.list.filter((element) => element.name === 'section' && inside(element, main));
  const outermost = sections.filter((section) => !sections.some((other) => other !== section && inside(section, other)));
  const blocks = outermost.map((section, index) => {
    const blockHtml = html.slice(section.start, section.end);
    const heading = blockHtml.match(/<h([2-6])\b[^>]*>([\s\S]*?)<\/h\1>/i);
    const labelledBy = attr(section.attrs, 'aria-labelledby');
    return {
      index, start: section.start, end: section.end, group: section.parent ? section.parent.start : -1,
      id: labelledBy ?? attr(section.attrs, 'id') ?? `block-${index + 1}`,
      className: attr(section.attrs, 'class') ?? '',
      heading: heading ? textOf(heading[2]) : null,
      locked: lockReason(blockHtml),
      excerpt: textOf(blockHtml.replace(/<h[1-6]\b[\s\S]*?<\/h[1-6]>/gi, ' ')).slice(0, 180),
      html: blockHtml
    };
  });
  return {main, blocks};
}

// Styling variants of the flow layout, not script hooks (src/styles/site-flow.css).
const STYLE_DATA = new Set(['data-cols', 'data-tone', 'data-variant', 'data-shape', 'data-media']);
// Ids other build steps read from a page's sections (src/pages/media-kit.astro reads the press bio).
export const LOCKED_IDS = new Set(['quick-bio-copy']);

/**
 * Why a block can only be moved, or null. A block with a form or another interactive element, a
 * marker comment that a tool rewrites (update-live-status.mjs), an attribute a script looks for, or
 * an id another build step reads would break that part if it were edited or taken out here.
 */
export function lockReason(blockHtml) {
  if (/<!--/.test(blockHtml)) return 'It carries markers that the site’s tools update.';
  const found = tags(blockHtml).filter((tag) => !tag.close);
  const other = found.find((tag) => !BLOCK_TAGS.has(tag.name));
  if (other) return `It has a <${other.name}>, which this editor doesn’t edit.`;
  for (const tag of found) {
    for (const {name, value} of attributes(tag.attrs)) {
      if (name.startsWith('data-') && !STYLE_DATA.has(name)) return 'It has parts the page’s scripts use.';
      if (name.startsWith('on') || name === 'style') return 'It has inline styling or script, which this editor doesn’t edit.';
      if (name === 'id' && LOCKED_IDS.has(value)) return 'Another part of the site reads text from it.';
    }
  }
  // Anything else the block checks would refuse: a block that can be edited always passes them.
  const problem = checkBlock(blockHtml)[0];
  return problem ? `It has markup this editor doesn’t edit (${problem})` : null;
}

// ---------------------------------------------------------------------------- operations
// Each takes the page and returns {html} or {error}; none of them touches anything but blocks.

const splice = (html, start, end, insert) => html.slice(0, start) + insert + html.slice(end);
const blockAt = (page, index) => page.blocks?.[Number(index)] ?? null;

/** Swaps a block with the next or previous block among the sections beside it. */
export function moveBlock(html, index, direction) {
  const page = readPage(html);
  if (page.error) return page;
  const block = blockAt(page, index);
  if (!block) return {error: 'That section wasn’t found. Reload the page.'};
  const siblings = page.blocks.filter((item) => item.group === block.group);
  const at = siblings.indexOf(block);
  const other = siblings[direction === 'up' ? at - 1 : at + 1];
  if (!other) return {error: direction === 'up' ? 'That section is already first in its group.' : 'That section is already last in its group.'};
  const [first, second] = block.start < other.start ? [block, other] : [other, block];
  return {html: html.slice(0, first.start) + second.html + html.slice(first.end, second.start) + first.html + html.slice(second.end)};
}

/** Takes a block out, with the line break after it. */
export function removeBlock(html, index) {
  const page = readPage(html);
  if (page.error) return page;
  const block = blockAt(page, index);
  if (!block) return {error: 'That section wasn’t found. Reload the page.'};
  if (page.blocks.length === 1) return {error: 'A page keeps at least one section.'};
  if (block.locked) return {error: `That section can be moved but not removed. ${block.locked}`};
  const end = html[block.end] === '\n' ? block.end + 1 : block.end;
  return {html: splice(html, block.start, end, '')};
}

/** The HTML with each id already on the page (and what points at it) given a numbered suffix. */
function withFreshIds(blockHtml, taken) {
  const ids = [...blockHtml.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  let out = blockHtml;
  for (const id of ids) {
    if (!taken.has(id)) { taken.add(id); continue; }
    let n = 2;
    while (taken.has(`${id}-${n}`)) n += 1;
    const fresh = `${id}-${n}`;
    taken.add(fresh);
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(\\s(?:id|aria-labelledby|aria-describedby|for)=")${escaped}(")`, 'g'), `$1${fresh}$2`)
      .replace(new RegExp(`(href="#)${escaped}(")`, 'g'), `$1${fresh}$2`);
  }
  return out;
}
const idsIn = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));

/** A copy of a block right after it, with fresh ids. */
export function duplicateBlock(html, index) {
  const page = readPage(html);
  if (page.error) return page;
  const block = blockAt(page, index);
  if (!block) return {error: 'That section wasn’t found. Reload the page.'};
  if (block.locked) return {error: `That section can’t be copied. ${block.locked}`};
  return {html: splice(html, block.end, block.end, `\n${withFreshIds(block.html, idsIn(html))}`)};
}

/** Puts a new block after block `after` (-1: before the first block), with fresh ids. */
export function insertBlock(html, after, blockHtml) {
  const page = readPage(html);
  if (page.error) return page;
  if (!page.blocks.length) return {error: 'This page has no sections to add beside.'};
  const checked = checkBlock(blockHtml);
  if (checked.length) return {error: checked[0]};
  const fresh = withFreshIds(blockHtml.trim(), idsIn(html));
  const anchor = Number(after) < 0 ? page.blocks[0] : blockAt(page, after);
  if (!anchor) return {error: 'That section wasn’t found. Reload the page.'};
  return Number(after) < 0 ? {html: splice(html, anchor.start, anchor.start, `${fresh}\n`)} : {html: splice(html, anchor.end, anchor.end, `\n${fresh}`)};
}

/** Replaces a block's HTML (the HTML editor), after the block checks. */
export function replaceBlock(html, index, blockHtml) {
  const page = readPage(html);
  if (page.error) return page;
  const block = blockAt(page, index);
  if (!block) return {error: 'That section wasn’t found. Reload the page.'};
  if (block.locked) return {error: `That section can be moved but not edited here. ${block.locked}`};
  const trimmed = String(blockHtml ?? '').trim();
  const checked = checkBlock(trimmed);
  if (checked.length) return {error: checked[0], errors: checked};
  return {html: splice(html, block.start, block.end, trimmed)};
}

// ---------------------------------------------------------------------------- text fields

const TEXT_TAGS = new Set(['h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'figcaption', 'blockquote', 'dt', 'dd', 'summary', 'a', 'small', 'strong', 'span', 'td', 'th']);
const BLOCK_CHILDREN = /<(?:p|div|ul|ol|li|section|article|aside|figure|h[1-6]|blockquote|table|dl|details|header|footer|nav|picture|img|svg)\b/i;

/** The editable text of a block: each element that holds text and no block-level children. */
export function textFields(blockHtml) {
  const parsed = elements(blockHtml);
  if (parsed.error) return [];
  const fields = [];
  for (const element of parsed.list) {
    if (!TEXT_TAGS.has(element.name) || element.closeStart <= element.openEnd) continue;
    const inner = blockHtml.slice(element.openEnd, element.closeStart);
    if (!inner.trim() || BLOCK_CHILDREN.test(inner)) continue;
    // An inline element whose parent is already a field is edited as part of that field.
    if (fields.some((field) => element.start >= field.openEnd && element.end <= field.closeStart)) continue;
    fields.push({n: fields.length, tag: element.name, inner: inner.trim(), openEnd: element.openEnd, closeStart: element.closeStart});
  }
  return fields;
}

/** The block with its text fields replaced (by n), each checked as inline HTML first. */
export function applyTextFields(blockHtml, values) {
  const fields = textFields(blockHtml);
  const errors = [];
  let out = blockHtml;
  for (const field of [...fields].reverse()) {
    if (!Object.hasOwn(values, field.n)) continue;
    const value = String(values[field.n] ?? '').trim();
    if (value === field.inner) continue;
    if (!value) { errors.push(`Text ${field.n + 1} (${field.tag}) is empty. Remove the section instead, or write something.`); continue; }
    const problems = checkInline(value);
    if (problems.length) { errors.push(`Text ${field.n + 1} (${field.tag}): ${problems[0]}`); continue; }
    out = out.slice(0, field.openEnd) + value + out.slice(field.closeStart);
  }
  return errors.length ? {error: errors[0], errors} : {html: out};
}

// ---------------------------------------------------------------------------- checks

const BLOCK_TAGS = new Set(['section', 'div', 'p', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'strong', 'em', 'b', 'i', 'br', 'span', 'code', 'small', 'figure', 'figcaption', 'img', 'picture', 'source', 'blockquote', 'aside', 'header', 'footer', 'article', 'nav', 'dl', 'dt', 'dd', 'hr', 'time', 'abbr', 'mark', 'details', 'summary', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption', 'cite', 'q', 'sup', 'sub', 'kbd', 'wbr', 'pre',
  // Decorative icons: drawing elements only, never foreignObject, script or an outside <use>.
  'svg', 'path', 'g', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'title', 'desc', 'defs', 'symbol', 'use']);
const INLINE_TAGS = new Set(['a', 'strong', 'em', 'b', 'i', 'br', 'span', 'code', 'small', 'abbr', 'mark', 'time', 'cite', 'q', 'sup', 'sub', 'kbd', 'wbr']);
const ATTRS = new Set(['class', 'id', 'href', 'src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading', 'decoding', 'title', 'role', 'rel', 'target', 'datetime', 'lang', 'translate', 'hidden', 'open', 'type', 'media', 'scope', 'colspan', 'rowspan', 'cite', 'fetchpriority', 'download', 'tabindex',
  'viewbox', 'xmlns', 'focusable', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'transform', 'preserveaspectratio', 'opacity']);
export const PLACEHOLDER = /\[(?:Write|Add|Link)[^\]]*\]/;

const safeUrl = (value, {image = false} = {}) => {
  const url = value.trim();
  if (/^(?:javascript|data|vbscript|file):/i.test(url.replace(/[\s\u0000-\u001f]/g, ''))) return false;
  if (image) return url.startsWith('/') && !url.startsWith('//') || url.startsWith('https://');
  return (url.startsWith('/') && !url.startsWith('//')) || url.startsWith('#') || url.startsWith('https://') || url.startsWith('mailto:');
};

function checkTags(html, allowed) {
  const problems = [];
  if (/<!--/.test(html)) problems.push('Comments aren’t allowed in a section.');
  for (const tag of tags(html)) {
    if (tag.close) continue;
    if (!allowed.has(tag.name)) { problems.push(`<${tag.name}> isn’t allowed here.`); continue; }
    for (const {name, value} of attributes(tag.attrs)) {
      if (name.startsWith('on')) problems.push(`Event handlers (${name}) aren’t allowed.`);
      else if (name === 'style') problems.push('Inline styles aren’t allowed: use the site’s classes.');
      else if (!ATTRS.has(name) && !name.startsWith('aria-') && !name.startsWith('data-')) problems.push(`The ${name} attribute isn’t allowed.`);
      else if (name === 'href' && tag.name === 'use' && !value.startsWith('#')) problems.push('An icon can only use a symbol on the same page.');
      else if (name === 'href' && !safeUrl(value)) problems.push(`The link “${value.slice(0, 60)}” isn’t allowed: use a path on this site, https, mailto or #anchor.`);
      else if ((name === 'src' || name === 'srcset') && !value.split(',').every((part) => safeUrl(part.trim().split(/\s+/)[0] ?? '', {image: true}))) problems.push(`The image “${value.slice(0, 60)}” isn’t allowed: use an image on this site or https.`);
      else if (name === 'target' && value !== '_blank') problems.push('target can only be _blank.');
    }
  }
  if (/<\s*(?:script|style|iframe)/i.test(html)) problems.push('Scripts, styles and frames aren’t allowed.');
  return [...new Set(problems)];
}

/** Problems with inline HTML for a text field (links, bold and the like only). */
export function checkInline(html) {
  const problems = checkTags(html, INLINE_TAGS);
  const parsed = elements(`<p>${html}</p>`);
  if (parsed.error) problems.unshift(parsed.error);
  if (/[<>]/.test(html.replace(/<[^>]*>/g, ''))) problems.push('A stray < or > : write &lt; or &gt;.');
  return problems;
}

/** Problems with one block's HTML: one balanced <section>, allowed tags and attributes, no H1. */
export function checkBlock(blockHtml) {
  const html = String(blockHtml ?? '').trim();
  const parsed = elements(html);
  if (parsed.error) return [parsed.error];
  const top = parsed.list.filter((element) => element.depth === 0);
  if (top.length !== 1 || top[0].name !== 'section' || top[0].start !== 0 || top[0].end !== html.length) return ['A block is exactly one <section>…</section>, with nothing around it.'];
  const h1 = parsed.list.some((element) => element.name === 'h1') ? ['A section can’t have an H1: the page keeps its one H1 in its header.'] : [];
  return [...h1, ...checkTags(html, BLOCK_TAGS).filter((problem) => !h1.length || problem !== '<h1> isn’t allowed here.')];
}

/**
 * Everything that must hold before a page is published. `original` is the page as it is on main,
 * `edited` the page to commit. Returns a list of problems; empty means it can be committed.
 */
export function checkPage(original, edited, {anchors = []} = {}) {
  const before = readPage(original);
  if (before.error) return [`The page on main can’t be read: ${before.error}`];
  const after = readPage(edited);
  if (after.error) return [after.error];
  const problems = [];
  // 1. Outside the blocks nothing changes.
  const frame = (html, page) => { let out = ''; let at = 0; for (const block of page.blocks) { out += html.slice(at, block.start); at = block.end; } return (out + html.slice(at)).replace(/\s+/g, ' '); };
  if (frame(original, before) !== frame(edited, after)) problems.push('Something outside the sections changed (the page head, header or the markup between sections). Only sections can be edited here.');
  if (!after.blocks.length) problems.push('A page keeps at least one section.');
  // 2. Locked blocks stay exactly as they are; every other block that isn't one of the page's own,
  // unchanged, passes the block checks.
  const editedBlocks = new Set(after.blocks.map((block) => block.html));
  for (const block of before.blocks) {
    if (block.locked && !editedBlocks.has(block.html)) problems.push(`“${block.heading ?? block.id}” was changed or removed, but it can only be moved. ${block.locked}`);
  }
  const originals = new Set(before.blocks.map((block) => block.html));
  for (const block of after.blocks) {
    if (originals.has(block.html)) continue;
    for (const problem of checkBlock(block.html)) problems.push(`${block.heading ?? `Section ${block.index + 1}`}: ${problem}`);
    if (PLACEHOLDER.test(block.html)) problems.push(`${block.heading ?? `Section ${block.index + 1}`}: there’s still a placeholder to write (${block.html.match(PLACEHOLDER)[0]}).`);
  }
  // 3. One H1; unique ids; every reference resolves.
  const mainHtml = edited.slice(after.main.start, after.main.end);
  const h1s = (edited.match(/<h1[\s>]/gi) ?? []).length;
  if (h1s !== 1) problems.push(`The page must have exactly one H1; it would have ${h1s}.`);
  const ids = [...edited.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  if (duplicates.length) problems.push(`These ids are used twice: ${duplicates.slice(0, 5).join(', ')}.`);
  const known = new Set(ids);
  for (const match of mainHtml.matchAll(/\saria-(?:labelledby|describedby)="([^"]+)"/g)) {
    for (const id of match[1].split(/\s+/)) if (!known.has(id)) problems.push(`aria-labelledby points at “${id}”, which isn’t on the page.`);
  }
  for (const match of mainHtml.matchAll(/href="#([^"]+)"/g)) if (!known.has(match[1])) problems.push(`A link points at #${match[1]}, which isn’t on the page.`);
  // 4. Anchors other pages link to (src/data/page-anchors.json) stay.
  for (const id of anchors) if (idsIn(original).has(id) && !known.has(id)) problems.push(`Other pages link to #${id}, so the section that holds it has to stay.`);
  return [...new Set(problems)];
}

/** How the edited page differs from main, in words, for the commit message and the console. */
export function describeChanges(original, edited) {
  const before = readPage(original);
  const after = readPage(edited);
  if (before.error || after.error) return [];
  const name = (block) => block.heading ?? block.id;
  const beforeIds = before.blocks.map((block) => block.id);
  const afterIds = after.blocks.map((block) => block.id);
  const lines = [];
  for (const block of after.blocks) if (!beforeIds.includes(block.id)) lines.push(`Added “${name(block)}”`);
  for (const block of before.blocks) if (!afterIds.includes(block.id)) lines.push(`Removed “${name(block)}”`);
  for (const block of after.blocks) {
    const old = before.blocks.find((item) => item.id === block.id);
    if (old && old.html !== block.html) lines.push(`Edited “${name(block)}”`);
  }
  const kept = afterIds.filter((id) => beforeIds.includes(id));
  if (kept.join('|') !== beforeIds.filter((id) => afterIds.includes(id)).join('|')) lines.push('Reordered sections');
  return lines;
}

// ---------------------------------------------------------------------------- templates
// New blocks in the site's shared flow layout (src/styles/site-flow.css). The bracketed text is a
// placeholder the page can't be published with, so Sammy writes every word himself.

export const TEMPLATES = [
  {id: 'text', label: 'Text: heading and paragraphs', html: () => `<section class="flow-section" aria-labelledby="new-section">
<div class="flow-shell">
<div class="flow-section-head"><p class="flow-eyebrow">[Write a short label]</p><h2 id="new-section">[Write the heading]</h2></div>
<p>[Write the first paragraph]</p>
<p>[Write the second paragraph]</p>
</div>
</section>`},
  {id: 'text-buttons', label: 'Text with buttons', html: () => `<section class="flow-section" aria-labelledby="new-section">
<div class="flow-shell">
<div class="flow-section-head"><p class="flow-eyebrow">[Write a short label]</p><h2 id="new-section">[Write the heading]</h2><p>[Write one or two sentences]</p></div>
<div class="button-row"><a class="button" href="/">[Write the first button]</a><a class="button" href="/">[Write the second button]</a></div>
</div>
</section>`},
  {id: 'cards', label: 'Three cards', html: () => `<section class="flow-section" aria-labelledby="new-section">
<div class="flow-shell">
<div class="flow-section-head"><p class="flow-eyebrow">[Write a short label]</p><h2 id="new-section">[Write the heading]</h2></div>
<div class="flow-grid" data-cols="3">
<article class="flow-card"><h3>[Write a card title]</h3><p>[Write the card text]</p></article>
<article class="flow-card"><h3>[Write a card title]</h3><p>[Write the card text]</p></article>
<article class="flow-card"><h3>[Write a card title]</h3><p>[Write the card text]</p></article>
</div>
</div>
</section>`},
  {id: 'quote', label: 'Quote or callout', html: () => `<section class="flow-section" data-tone="tint" aria-labelledby="new-section">
<div class="flow-shell">
<h2 id="new-section">[Write the heading]</h2>
<blockquote><p>[Write the quote or note]</p></blockquote>
</div>
</section>`}
];
export const templateById = (id) => TEMPLATES.find((template) => template.id === id) ?? null;
