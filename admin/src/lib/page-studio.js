// Page Studio in the console (pages/admin/content/pages/). The block model and every check are the
// creator site's own (astro/worker/src/page-blocks.js). A draft is kept in ADMIN_GRANTS until it is
// published or discarded: the page as it was on main when the draft began (base, sha) and the
// edited page (html). Publishing goes through the site Worker, which checks it against main again.
import {
  TEMPLATES, applyTextFields, checkPage, describeChanges, duplicateBlock, insertBlock, moveBlock, pageById, readPage,
  removeBlock, replaceBlock, templateById
} from '../../../astro/worker/src/page-blocks.js';
import anchors from '../../../astro/src/data/page-anchors.json';

export const draftKey = (id) => `studio:page-draft:${id}`;
const DRAFT_TTL = 30 * 86400;

export async function readDraft(kv, id) {
  try { return JSON.parse(await kv.get(draftKey(id))) ?? null; } catch { return null; }
}
export const saveDraft = (kv, id, draft) => kv.put(draftKey(id), JSON.stringify({...draft, updatedAt: new Date().toISOString()}), {expirationTtl: DRAFT_TTL});
export const discardDraft = (kv, id) => kv.delete(draftKey(id));
export const pageAnchors = (id) => anchors[id] ?? [];

/** What a draft would change, and why it can't be published yet. */
export function draftState(draft, id) {
  if (!draft) return {changes: [], problems: []};
  return {changes: describeChanges(draft.base, draft.html), problems: draft.html === draft.base ? [] : checkPage(draft.base, draft.html, {anchors: pageAnchors(id)})};
}

/**
 * One edit to the draft's page, from the editor's form: {html} or {error}. The block's id is sent
 * with its index, so a form from before another change can't edit the wrong section.
 */
export function applyEdit(html, form) {
  const action = String(form.get('do') ?? '');
  const index = Number(form.get('index'));
  const page = readPage(html);
  if (page.error) return {error: page.error};
  if (['move', 'remove', 'duplicate', 'text', 'html'].includes(action)) {
    const block = page.blocks[index];
    if (!block || block.id !== String(form.get('block') ?? '')) return {error: 'The page changed since that form was drawn. Reload and try again.'};
  }
  if (action === 'move') return moveBlock(html, index, form.get('dir') === 'up' ? 'up' : 'down');
  if (action === 'remove') return removeBlock(html, index);
  if (action === 'duplicate') return duplicateBlock(html, index);
  if (action === 'add') {
    const template = templateById(String(form.get('template') ?? ''));
    if (!template) return {error: 'Choose what kind of section to add.'};
    return insertBlock(html, Number(form.get('after') ?? -1), template.html());
  }
  if (action === 'text') {
    const block = page.blocks[index];
    if (block.locked) return {error: `That section can be moved but not edited here. ${block.locked}`};
    const values = {};
    for (const [key, value] of form.entries()) { const match = key.match(/^t(\d+)$/); if (match) values[Number(match[1])] = String(value); }
    const edited = applyTextFields(block.html, values);
    return edited.error ? edited : replaceBlock(html, index, edited.html);
  }
  if (action === 'html') return replaceBlock(html, index, String(form.get('html') ?? ''));
  return {error: 'That change wasn’t recognised.'};
}

export { TEMPLATES, pageById, readPage };
