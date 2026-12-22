// The full text of an article, for the reading-list sources marked `fullText` in feed-sources.json.
// Only Mello Zone's own blogs carry that flag (approved by Sammy on 2026-12-22): every other
// source keeps its title, address, date and banner only, and its page links out to the article.
//
// The article is taken from the page's first <article> element and rebuilt from an allowlist:
// text structure (paragraphs, headings, lists, tables, quotes, emphasis, code) and links with an
// http(s) address. Every other element is dropped with its contents (scripts, styles, images,
// embeds, forms, buttons, navigation) or unwrapped (divs, spans, sections), and no attribute but a
// link's checked href survives, so nothing the source sends can run on this site or load from it.

/** Kept as they are, with no attributes; `a` keeps its href. */
const KEEP = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'b', 'i', 'code', 'pre', 'br', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a']);
/** Dropped with everything inside them. */
const DROP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'math', 'iframe', 'object', 'embed', 'video', 'audio', 'picture', 'img', 'figure', 'form', 'input', 'button', 'select', 'textarea', 'nav', 'aside', 'header', 'footer', 'h1', 'canvas', 'dialog']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'source', 'meta', 'link', 'wbr', 'area', 'col', 'embed', 'param', 'track']);
const RENAME = { h5: 'h4', h6: 'h4', b: 'strong', i: 'em' };

export const MAX_ARTICLE_CHARS = 200_000;

const decodeAttr = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const escapeAttr = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function safeHref(raw, base) {
  try {
    const url = new URL(decodeAttr(raw.trim()), base);
    // A jump to a heading on the source's own page would leave this site: keep its text only.
    if (url.hash && url.href.split('#')[0] === new URL(base).href.split('#')[0]) return null;
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Headings of an article's own contents list, which this site's "On this page" replaces. */
const CONTENTS_HEADING = /^(table of contents|contents|in this (article|guide|post)|on this page)$/i;

/** The article's own contents list (a heading such as "Table of Contents" and the list after it), removed. */
export function withoutContentsList(html) {
  const heading = /<(h2|h3|h4)>([\s\S]*?)<\/\1>\s*/g;
  for (let match = heading.exec(html); match; match = heading.exec(html)) {
    if (!CONTENTS_HEADING.test(match[2].replace(/<[^>]+>/g, '').trim())) continue;
    const after = match.index + match[0].length;
    const list = /^<(ul|ol)>/.exec(html.slice(after));
    if (!list) continue;
    const tag = new RegExp(`<\\/?${list[1]}>`, 'g');
    tag.lastIndex = after + list[0].length;
    let depth = 1;
    for (let found = tag.exec(html); found; found = tag.exec(html)) {
      depth += found[0][1] === '/' ? -1 : 1;
      if (depth === 0) return withoutContentsList(html.slice(0, match.index) + html.slice(found.index + found[0].length));
    }
  }
  return html;
}

/** The inside of the page's first <article>, or null when there is none. */
export function articleInner(html) {
  const open = /<article\b[^>]*>/i.exec(html);
  if (!open) return null;
  const start = open.index + open[0].length;
  // Find the matching close, counting nested articles.
  const tag = /<\/?article\b[^>]*>/gi;
  tag.lastIndex = start;
  let depth = 1;
  for (let match = tag.exec(html); match; match = tag.exec(html)) {
    depth += match[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index);
  }
  return null;
}

/**
 * The article rebuilt from the allowlist, with links made absolute against `pageUrl`, and its word
 * count. Null when the page has no <article> or too little text to be one.
 */
export function articleBody(html, pageUrl) {
  const inner = articleInner(html);
  if (inner == null || inner.length > MAX_ARTICLE_CHARS) return null;
  const source = inner.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const out = [];
  const stack = [];
  let dropping = null;
  let dropDepth = 0;
  const token = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [, closing, rawName, attrs, textPart] = match;
    if (textPart !== undefined || !rawName) {
      if (!dropping) out.push((textPart ?? '&lt;').replace(/>/g, '&gt;'));
      continue;
    }
    const lower = rawName.toLowerCase();
    if (dropping) {
      if (lower === dropping && !VOID.has(lower)) dropDepth += closing ? -1 : 1;
      if (dropDepth === 0) dropping = null;
      continue;
    }
    if (DROP.has(lower)) {
      const selfClosing = VOID.has(lower) || /\/\s*$/.test(attrs);
      if (!closing && !selfClosing) {
        dropping = lower;
        dropDepth = 1;
      }
      continue;
    }
    const name = RENAME[lower] ?? lower;
    if (!KEEP.has(name)) continue;
    if (VOID.has(name)) {
      if (!closing) out.push(`<${name}>`);
      continue;
    }
    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at === -1) continue;
      while (stack.length > at) out.push(`</${stack.pop()}>`);
      continue;
    }
    if (name === 'a') {
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = href ? safeHref(href[1] ?? href[2] ?? href[3], pageUrl) : null;
      out.push(url ? `<a href="${escapeAttr(url)}" rel="noopener">` : '<a>');
    } else out.push(`<${name}>`);
    stack.push(name);
  }
  while (stack.length) out.push(`</${stack.pop()}>`);
  const body = withoutContentsList(out.join(''))
    .replace(/<(p|li|h2|h3|h4|blockquote|strong|em|a)>\s*<\/\1>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const words = body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return words >= 80 ? { html: body, words } : null;
}
