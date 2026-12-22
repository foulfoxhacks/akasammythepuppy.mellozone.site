#!/usr/bin/env node
// Builds foulfoxhacks.dev's logo, icons and social cards from Sammy's art.
//
// The master is src/assets/brand/foulfoxhacks-art.webp, which Sammy supplied: the winking fox on
// black. The logo and app icons use the whole bust; the 32 px tab icon crops to the face, which is
// all a tab can show. This logo is the developer site's own; akasammythepuppy.me keeps its art.
//
// Social cards: one 1200 x 630 card per page that has its own (src/lib/social-card.mjs decides
// which), drawn with the site's fonts and colours from the built page's own title and description,
// so a card never says anything the page does not. Output is committed: build the site, then run
// this after changing the art, a page's title or description, or adding a page.
//
// Usage, from dev/:  npm run build && npm run brand   (needs Chrome, for the card layout)

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { CARD, cardKey } from '../src/lib/social-card.mjs';

const root = path.resolve(import.meta.dirname, '..');
const master = path.join(root, 'src/assets/brand/foulfoxhacks-art.webp');
const brand = path.join(root, 'public/brand');
const cards = path.join(root, 'public/og');
const dist = path.join(root, 'dist');
const FACE = { left: 170, top: 150, width: 900, height: 900 };

await fs.mkdir(brand, { recursive: true });
await fs.mkdir(cards, { recursive: true });

// ---------- Logo and icons ----------
const whole = (size) => sharp(master).resize(size, size, { kernel: 'lanczos3' });
const outputs = [
  ['logo-96.webp', whole(96).webp({ quality: 86 })],
  ['logo-192.webp', whole(192).webp({ quality: 84 })],
  ['logo-512.webp', whole(512).webp({ quality: 82 })],
  ['icon-192.png', whole(192).png({ compressionLevel: 9, palette: true })],
  ['icon-512.png', whole(512).png({ compressionLevel: 9, palette: true })],
  ['apple-touch-icon.png', whole(180).png({ compressionLevel: 9, palette: true })],
  ['favicon-32.png', sharp(master).extract(FACE).resize(32, 32, { kernel: 'lanczos3' }).png({ compressionLevel: 9 })]
];
for (const [name, image] of outputs) {
  await image.toFile(path.join(brand, name));
  console.log(`brand/${name}`);
}

// ---------- Social cards ----------
async function pages(dir) {
  const found = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await pages(full)));
    else if (entry.name === 'index.html') found.push(full);
  }
  return found;
}

const decode = (text) =>
  text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const meta = (html, property) => decode(html.match(new RegExp(`<meta content="([^"]*)" (?:property|name)="${property}"`))?.[1] ?? '');
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

try {
  await fs.access(dist);
} catch {
  console.error('No dist/: run npm run build first, then this again for the cards.');
  process.exit(1);
}

// One page per card: the page whose own path names the card (the section index for shared cards).
const byKey = new Map();
for (const file of await pages(dist)) {
  const route = `/${path.relative(dist, path.dirname(file)).split(path.sep).join('/')}/`.replace(/^\/\.?\/$/, '/').replace(/\/+/g, '/');
  const html = await fs.readFile(file, 'utf8');
  if (route.startsWith('/404')) continue;
  const key = cardKey(route);
  const own = route === '/' ? key === 'home' : route.split('/').filter(Boolean).join('-') === key || route === `/${key}/`;
  if (!own && byKey.has(key)) continue;
  byKey.set(key, { route, title: meta(html, 'og:title'), description: meta(html, 'og:description') });
}

const font = (file) => pathToFileURL(path.join(root, 'node_modules', file)).href;
const logo = pathToFileURL(path.join(brand, 'logo-512.webp')).href;
const css = `
@font-face { font-family: Archivo; src: url('${font('@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2')}') format('woff2-variations'); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Source Serif 4'; src: url('${font('@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2')}') format('woff2-variations'); font-weight: 200 900; }
@font-face { font-family: 'JetBrains Mono'; src: url('${font('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2')}') format('woff2'); }
* { margin: 0; box-sizing: border-box; }
body { width: ${CARD.width}px; height: ${CARD.height}px; background: #0a0b0d; color: #e8e4dc; display: grid; grid-template-columns: 330px 1fr; gap: 64px; align-items: center; padding: 0 72px; }
.logo { width: 330px; height: 330px; border-radius: 50%; border: 2px solid #3d434b; }
.text { display: grid; gap: 22px; }
.site { font-family: 'JetBrains Mono', monospace; font-size: 24px; color: #8b929a; letter-spacing: 0.02em; }
.site b { color: #de9466; font-weight: 400; }
h1 { font-family: Archivo, sans-serif; font-weight: 640; font-stretch: 78%; font-size: 76px; line-height: 0.98; letter-spacing: -0.02em; }
h1.long { font-size: 60px; }
p { font-family: 'Source Serif 4', serif; font-size: 27px; line-height: 1.35; color: #b4bac1; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: CARD.width, height: CARD.height } });
const expected = new Set();
for (const [key, { title, description }] of [...byKey].sort()) {
  // A search title's suffix (" | Sammy", " | foulfoxhacks.dev") is for search results, not the card.
  const heading = title.replace(/\s+\|\s+[^|]+$/, '');
  const html = `<!doctype html><html><head><style>${css}</style></head><body><img class="logo" src="${logo}" alt=""><div class="text"><div class="site"><b>foulfoxhacks</b>.dev</div><h1 class="${heading.length > 42 ? 'long' : ''}">${escape(heading)}</h1><p>${escape(description)}</p></div></body></html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(cards, `${key}.jpg`));
  expected.add(`${key}.jpg`);
  console.log(`og/${key}.jpg  ${heading}`);
}
await browser.close();

// Cards for pages that no longer exist are removed.
for (const name of await fs.readdir(cards)) {
  if (name.endsWith('.jpg') && !expected.has(name)) {
    await fs.rm(path.join(cards, name));
    console.log(`removed og/${name}`);
  }
}
