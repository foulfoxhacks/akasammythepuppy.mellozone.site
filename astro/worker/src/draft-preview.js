// Signed draft previews (admin/README.md, phase 3): a link that shows an unpublished draft to
// someone without a console sign-in, until it expires or is revoked.
//
// - The console asks the site Worker for a link (backend POST /content/preview). The site Worker
//   reads the draft from GitHub with the session's own key, keeps a snapshot of it in D1
//   (draft_previews, migration 0014) and signs `<id>.<expiry>` with HMAC-SHA256 and
//   DRAFT_PREVIEW_KEY (a Worker secret, or saved on the Keys page; read with readKey). The
//   signature is never stored, so the table alone can't make a working link.
// - /preview/draft/<id>.<expiry>.<signature> is answered here: the signature, the expiry, the row
//   and its revocation are all checked. Every answer, a refusal included, is `noindex`, private and
//   never cached, with a policy that allows no script at all.
// - Without DRAFT_PREVIEW_KEY no link is made and no link is accepted.
//
// The Markdown is rendered by a deliberately small renderer that escapes everything first: raw
// HTML in a draft is shown as text, and links are kept only to http(s), mailto, # and site paths.

import { readKey } from './admin-keys.js';

export const PREVIEW_PATH = '/preview/draft/';
export const KEY_NAME = 'DRAFT_PREVIEW_KEY';
export const HOURS = [1, 24, 72, 168];
export const MAX_HOURS = 168;
const TOKEN = /^([0-9a-f]{32})\.(\d{10})\.([A-Za-z0-9_-]{43})$/;
const encoder = new TextEncoder();

const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - text.length % 4) % 4)), (c) => c.charCodeAt(0));
const signed = (id, exp) => encoder.encode(`draft-preview:v1:${id}:${exp}`);

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

/** The signing key, or '' when previews are off. A key shorter than 32 characters is refused. */
export async function previewKey(env) {
  const key = await readKey(env, KEY_NAME);
  return key.length >= 32 ? key : '';
}

/** `<id>.<expiry>.<signature>` for a preview row. `exp` is in seconds. */
export async function signPreview(secret, id, exp) {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), signed(id, exp));
  return `${id}.${exp}.${base64url(signature)}`;
}

/**
 * Checks a token's form, signature and expiry. Returns {id, exp} or {error}: `malformed`,
 * `signature` or `expired`. The signature is checked before the expiry, so an expired link tells
 * nothing to someone who forged it.
 */
export async function verifyPreview(secret, token, now = Date.now()) {
  const match = TOKEN.exec(String(token ?? ''));
  if (!match) return {error: 'malformed'};
  const [, id, exp, signature] = match;
  let bytes;
  try { bytes = fromBase64url(signature); } catch { return {error: 'malformed'}; }
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, signed(id, Number(exp)));
  if (!ok) return {error: 'signature'};
  if (Number(exp) * 1000 <= now) return {error: 'expired'};
  return {id, exp: Number(exp)};
}

const randomId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * Stores a draft's snapshot and returns its signed path. `entry` is {title, summary, body};
 * `hours` one of HOURS. Removes previews that expired more than a day ago while it is there.
 */
export async function createPreview(env, {file, collection, entry, actor, hours, now = Date.now()}) {
  const secret = await previewKey(env);
  if (!secret) return {error: 'no_key'};
  if (!env.SITE_DB) return {error: 'no_database'};
  const span = HOURS.includes(Number(hours)) ? Number(hours) : 24;
  const exp = Math.floor(now / 1000) + span * 3600;
  const id = randomId();
  const at = new Date(now).toISOString();
  try {
    await env.SITE_DB.prepare('DELETE FROM draft_previews WHERE expires_at < ?').bind(new Date(now - 86_400_000).toISOString()).run();
    await env.SITE_DB.prepare(`INSERT INTO draft_previews (id, file, collection, title, summary, body, created_by, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, file, collection, String(entry.title ?? '').slice(0, 300), String(entry.summary ?? '').slice(0, 600), String(entry.body ?? '').slice(0, 200_000), actor, at, new Date(exp * 1000).toISOString())
      .run();
  } catch (error) {
    if (/no such table/i.test(String(error?.message))) return {error: 'no_table'};
    throw error;
  }
  return {id, path: `${PREVIEW_PATH}${await signPreview(secret, id, exp)}`, expiresAt: new Date(exp * 1000).toISOString()};
}

// ---------------------------------------------------------------------------- rendering

const escapeHtml = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

/** A link target kept as written, or null: http(s), mailto, an anchor, or a path on this site. */
export function safeHref(value) {
  const href = String(value ?? '').trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(href) || /^mailto:[^\s"'<>]+$/i.test(href)) return href;
  if (/^#[A-Za-z0-9_-]*$/.test(href)) return href;
  if (/^\/(?!\/)[A-Za-z0-9\-._~/%#?=&]*$/.test(href)) return href;
  return null;
}

/** Inline Markdown on already-escaped text: code, links, images, bold and emphasis. */
function inline(text) {
  const codes = [];
  let out = escapeHtml(text).replace(/`([^`]+)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  // The URL was escaped with the rest, so it is unescaped to check it and escaped again to write it.
  const unescape = (value) => value.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt, src) => {
    const href = safeHref(unescape(src));
    return href && !href.startsWith('mailto:') ? `<img alt="${alt}" src="${escapeHtml(href)}" loading="lazy">` : alt;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label, target) => {
    const href = safeHref(unescape(target));
    return href ? `<a href="${escapeHtml(href)}" rel="noopener nofollow">${label}</a>` : label;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>');
  return out.replace(/\u0000(\d+)\u0000/g, (_, index) => codes[Number(index)]);
}

/** A draft's Markdown as HTML. Everything is escaped first; no raw HTML passes through. */
export function renderMarkdown(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let paragraph = [];
  let list = null;
  let quote = [];
  const flushParagraph = () => { if (paragraph.length) html.push(`<p>${inline(paragraph.join(' '))}</p>`); paragraph = []; };
  const flushList = () => { if (list) html.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${list.tag}>`); list = null; };
  const flushQuote = () => { if (quote.length) html.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`); quote = []; };
  const flush = () => { flushParagraph(); flushList(); flushQuote(); };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      flush();
      const code = [];
      while (++index < lines.length && !lines[index].trim().startsWith(fence[1])) code.push(lines[index]);
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      // The page's title is its only h1, so a stray "# " heading is shown one level down.
      const level = Math.max(2, heading[1].length);
      html.push(`<h${level}>${inline(heading[2].replace(/\s+#+\s*$/, ''))}</h${level}>`);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); html.push('<hr>'); continue; }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushParagraph(); flushQuote();
      const tag = bullet ? 'ul' : 'ol';
      if (list && list.tag !== tag) flushList();
      list ??= {tag, items: []};
      list.items.push((bullet ?? numbered)[1]);
      continue;
    }
    const quoted = line.match(/^\s*>\s?(.*)$/);
    if (quoted) { flushParagraph(); flushList(); quote.push(quoted[1]); continue; }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += ` ${line.trim()}`; continue; }
    flushList(); flushQuote();
    paragraph.push(line.trim());
  }
  flush();
  return html.join('\n');
}

const STYLE = 'body{font:17px/1.6 system-ui,sans-serif;max-width:44rem;margin:0 auto;padding:1.5rem;background:#120f0c;color:#f7f3ea}'
  + 'a{color:#efba65}.banner{border:1px solid #efba65;border-radius:.5rem;padding:.75rem 1rem;margin-bottom:2rem;font-size:.9rem}'
  + 'pre{overflow:auto;background:#221d18;padding:1rem;border-radius:.5rem}code{font-family:ui-monospace,monospace}'
  + 'img{max-width:100%;height:auto}blockquote{border-left:3px solid #efba65;margin-left:0;padding-left:1rem;color:#d8d0c2}'
  + '.summary{font-size:1.15rem;color:#d8d0c2}';

async function sha256Base64(text) {
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))));
}

/** The headers every preview answer carries, a refusal included. */
export async function previewHeaders() {
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, no-store, max-age=0',
    'x-robots-tag': 'noindex, nofollow, noarchive',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'content-security-policy': `default-src 'none'; style-src 'sha256-${await sha256Base64(STYLE)}'; img-src 'self' https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    vary: '*'
  };
}

function documentFor(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<meta name="robots" content="noindex, nofollow, noarchive"><meta name="referrer" content="no-referrer">`
    + `<title>${escapeHtml(title)} · Draft preview</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}

async function refusal(status, title, text) {
  return new Response(documentFor(title, `<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></main>`), {status, headers: await previewHeaders()});
}

/** The answer for GET or HEAD /preview/draft/<token>. */
export async function draftPreviewRequest(request, env, now = Date.now()) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const response = await refusal(405, 'Not allowed', 'Previews can only be read.');
    response.headers.set('allow', 'GET, HEAD');
    return response;
  }
  const secret = await previewKey(env);
  if (!secret) return refusal(503, 'Previews are off', 'Draft previews aren’t set up on this site.');
  const token = new URL(request.url).pathname.slice(PREVIEW_PATH.length).replace(/\/$/, '');
  const checked = await verifyPreview(secret, token, now);
  if (checked.error === 'expired') return refusal(410, 'This preview has expired', 'Ask for a new link.');
  if (checked.error) return refusal(404, 'Preview not found', 'This link isn’t a working preview.');
  let row = null;
  try {
    row = await env.SITE_DB?.prepare('SELECT id, collection, title, summary, body, expires_at, revoked_at FROM draft_previews WHERE id = ?').bind(checked.id).first();
  } catch {
    row = null;
  }
  if (!row || Date.parse(row.expires_at) !== checked.exp * 1000) return refusal(404, 'Preview not found', 'This link isn’t a working preview.');
  if (row.revoked_at) return refusal(410, 'This preview was withdrawn', 'Ask for a new link.');
  const expires = new Date(checked.exp * 1000).toUTCString();
  const body = `<p class="banner" role="note">Draft preview. This ${row.collection === 'changelog' ? 'changelog entry' : 'post'} isn’t published, may change, and this link stops working on ${escapeHtml(expires)}. Please don’t share it.</p>`
    + `<main><article><h1>${escapeHtml(row.title)}</h1>${row.summary ? `<p class="summary">${escapeHtml(row.summary)}</p>` : ''}${renderMarkdown(row.body)}</article></main>`;
  return new Response(request.method === 'HEAD' ? null : documentFor(row.title, body), {status: 200, headers: await previewHeaders()});
}
