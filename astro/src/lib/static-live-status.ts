import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { liveHeroAttributes } from './feed-render.js';

// Applies the packaged live status to the home hero at build time. The Worker applies the latest
// snapshot at request time with the same attribute changes (worker/src/feed-pages.js).

const statusPath = path.join(process.cwd(), 'public', 'assets', 'data', 'live-status.json');
const statusPromise = readFile(statusPath, 'utf8').then((source) => JSON.parse(source));

// The opening tag a selector from liveHeroAttributes names: '#home' or '[data-live-hero]'.
const openingTag = (selector: string) => selector.startsWith('#')
  ? new RegExp(`<[a-z]+\\b[^>]*\\bid="${selector.slice(1)}"[^>]*>`)
  : new RegExp(`<[a-z]+\\b[^>]*\\b${selector.slice(1, -1)}(?:="[^"]*")?[^>]*>`);

function setAttributes(tag: string, attributes: Record<string, string | null>) {
  let next = tag;
  for (const [name, value] of Object.entries(attributes)) {
    next = next.replace(new RegExp(`\\s${name}(?:="[^"]*")?(?=[\\s/>])`), '');
    if (value !== null) next = next.replace(/\s*(\/?>)$/, ` ${name}="${value}"$1`);
  }
  return next;
}

export async function injectStaticLiveStatus(source: string) {
  if (!source.includes('data-live-hero')) return source;
  const status = await statusPromise;
  let document = source;
  for (const [selector, attributes] of liveHeroAttributes(status)) {
    document = document.replace(openingTag(selector), (tag) => setAttributes(tag, attributes));
  }
  return document;
}
