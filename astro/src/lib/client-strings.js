// Sentences that scripts write into a page after it loads.
//
// A translated page cannot rely on the build for these, because they are written in the browser.
// tools/i18n.mjs puts the page's language's versions, keyed by the English, into
// <script type="application/json" id="client-strings">; an English page has no table, so the
// English is used. public/assets/js/site-v18.js keeps its own copy of say(), since it is not
// bundled.

/** Fills {name} placeholders. */
export const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));

let table = null;

/** The page's version of an English sentence, with its placeholders filled. */
export function say(english, values = {}) {
  if (!table) {
    try {
      table = JSON.parse(globalThis.document?.getElementById('client-strings')?.textContent || '{}');
    } catch {
      table = {};
    }
  }
  return fill(table[english] || english, values);
}
