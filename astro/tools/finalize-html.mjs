#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const XFN_ME_URLS = new Set([
  'https://www.twitch.tv/akasammythepuppy',
  'https://kick.com/akasammythepuppy',
  'https://www.youtube.com/@akasammythepuppy',
  'https://www.tiktok.com/@akasammythepuppy',
  'https://www.tiktok.com/@alphapupsammy',
  'https://www.instagram.com/akasammythepuppy',
  'https://bsky.app/profile/akasammythepuppy.me',
  'https://x.com/akasammythepuppy',
  'https://www.facebook.com/akasammythepuppy',
  'https://www.reddit.com/user/LuvzFurrz01998',
  'https://vrchat.com/home/user/usr_bd9e07ff-9706-42ca-9715-1cb5a76e3c72',
  'https://steamcommunity.com/id/akasammythepuppy',
  'https://profile.playstation.com/itscutiesammyowo',
  'https://github.com/foulfoxhacks',
  'https://www.linkedin.com/in/foulfoxhacks',
  'https://open.spotify.com/user/2z4kruowiuhpf3w0vvhmhdpoz'
]);

const attrValue = (attrs, name) => attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] || '';
const normalizeText = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/[↗←→]+$/u, '')
  .trim()
  .slice(0, 180);
const escapeAttribute = (value) => String(value).replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/"/g, '&quot;');
const addAttribute = (tag, name, value) => tag.replace(/\s*\/?>$/, (ending) => ` ${name}="${escapeAttribute(value)}"${ending}`);
const setAttribute = (tag, name, value) => {
  const matcher = new RegExp(`\\s${name}=["'][^"']*["']`, 'i');
  return matcher.test(tag) ? tag.replace(matcher, ` ${name}="${escapeAttribute(value)}"`) : addAttribute(tag, name, value);
};
const mergeRel = (tag, ...values) => {
  const current = attrValue(tag, 'rel').split(/\s+/).filter(Boolean);
  const merged = [...new Set([...current, ...values])];
  return setAttribute(tag, 'rel', merged.join(' '));
};
const normalizedProfileUrl = (value) => {
  try {
    const url = new URL(value);
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/$/, '');
    return url.href.replace(/\/$/, '');
  } catch {
    return '';
  }
};

function finalizeDocument(document) {
  const protectedBlocks = [];
  let html = document.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (block) => {
    const token = `___SAMMY_PROTECTED_${protectedBlocks.length}___`;
    protectedBlocks.push(block);
    return token;
  });

  html = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (full, attrs, inner) => {
    const href = attrValue(attrs, 'href');
    const image = inner.match(/<img\b[^>]*>/i)?.[0] || '';
    const accessibleText = normalizeText(attrValue(attrs, 'aria-label') || inner) || normalizeText(attrValue(image, 'alt'));
    const title = normalizeText(attrValue(attrs, 'title') || accessibleText || attrValue(image, 'alt')) || href;
    if (!title) throw new Error('anchor has no usable title source');
    let tag = `<a${attrs}>`;
    if (!attrValue(tag, 'title')) tag = addAttribute(tag, 'title', title);
    if (!accessibleText && !attrValue(tag, 'aria-label')) tag = addAttribute(tag, 'aria-label', title);
    if (XFN_ME_URLS.has(normalizedProfileUrl(href))) tag = mergeRel(tag, 'me');
    if (attrValue(tag, 'target').toLowerCase() === '_blank') tag = mergeRel(tag, 'noopener', 'noreferrer');
    return `${tag}${inner}</a>`;
  });

  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\btitle=["']/i.test(tag) || /\baria-hidden=["']true["']/i.test(tag)) return tag;
    const alt = normalizeText(attrValue(tag, 'alt'));
    return alt ? addAttribute(tag, 'title', alt) : tag;
  });

  return html.replace(/___SAMMY_PROTECTED_(\d+)___/g, (_, index) => protectedBlocks[Number(index)]);
}

async function htmlFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await htmlFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(full);
  }
  return files;
}

const files = await htmlFiles(DIST);
for (const file of files) {
  const original = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, finalizeDocument(original), 'utf8');
}
console.log(`[html-finalize] ${files.length} HTML document(s)`);
