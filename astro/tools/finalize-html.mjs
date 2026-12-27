#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTrackingPixel } from './tracking-pixel.mjs';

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
  'https://x.com/akasammythepup',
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

  // Anchors get an accessible name, not a tooltip.
  //
  // This step used to add a `title` to every anchor. 1,316 of 1,360 of them repeated the visible
  // link text exactly: about 42 KB of duplicated strings across the build, a tooltip on every
  // link, and a second announcement for screen readers whose verbosity includes title. The HTML
  // specification discourages relying on `title`, and it is unreachable by keyboard and touch.
  // Authored titles are left alone; only the injected duplicates are gone.
  html = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (full, attrs, inner) => {
    const href = attrValue(attrs, 'href');
    const image = inner.match(/<img\b[^>]*>/i)?.[0] || '';
    const accessibleText = normalizeText(attrValue(attrs, 'aria-label') || inner) || normalizeText(attrValue(image, 'alt'));
    let tag = `<a${attrs}>`;
    if (!accessibleText && !attrValue(tag, 'aria-label')) {
      // An icon-only or empty link still needs a name. Prefer an authored title, then the image's
      // alt text, and fall back to the destination rather than shipping an unnamed link.
      const fallback = normalizeText(attrValue(attrs, 'title') || attrValue(image, 'alt')) || href;
      if (!fallback) throw new Error('anchor has no usable accessible name source');
      tag = addAttribute(tag, 'aria-label', fallback);
    }
    if (XFN_ME_URLS.has(normalizedProfileUrl(href))) tag = mergeRel(tag, 'me');
    if (attrValue(tag, 'target').toLowerCase() === '_blank') tag = mergeRel(tag, 'noopener', 'noreferrer');
    return `${tag}${inner}</a>`;
  });

  // Images keep their alt text and any authored title. A title copied from alt adds a tooltip and
  // nothing else, for the same reasons as the anchors above.
  html = html.replace(/<img\b[^>]*>/gi, (tag) => normalizeTrackingPixel(tag));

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
  // Previously untracked public pages opt into Web Vitals only, not Meta, ads, Clarity,
  // Metricool or Sentry. Keep the shared error/restricted shell and non-site HTML untracked.
  const publicPage = !/(^|[\\/])404(?:\.html|[\\/])/i.test(path.relative(DIST, file))
    && /data-cookie-choices\b/i.test(original) && /rel=["']canonical["']/i.test(original);
  const hasAnalytics = /<script\b[^>]*src=["'][^"']*site-analytics/i.test(original);
  const withVitals = publicPage && !hasAnalytics
    ? original.replace(/<\/head>/i, '<script defer src="/assets/js/site-analytics.min.js" data-vitals-only="true"></script></head>')
    : original;
  await fs.writeFile(file, finalizeDocument(withVitals), 'utf8');
}
console.log(`[html-finalize] ${files.length} HTML document(s)`);

