// Copies the images and fonts the dev site shares with the creator site from ../astro/public into
// public/assets/, before `astro dev` and `astro build`.
//
// The creator site stays the only place these files are kept. public/assets/ is generated and
// ignored by Git, so a logo or project screenshot is replaced in one place and both sites pick it up.

import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../../astro/public/assets/', import.meta.url);
const target = new URL('../public/assets/', import.meta.url);

const SHARED = [
  'images/site-logo-96.webp',
  'images/site-logo-192.webp',
  'images/site-logo-512.webp',
  'images/favicon.svg',
  'images/favicon-v8.png',
  'images/apple-touch-icon-v8.png',
  'images/social-card-v8.jpg',
  'images/projects',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-700-normal.woff2'
];

await rm(target, { recursive: true, force: true });
for (const path of SHARED) {
  const to = new URL(path, target);
  await mkdir(new URL('.', to), { recursive: true });
  await cp(new URL(path, source), to, { recursive: true });
}
console.log(`Copied ${SHARED.length} shared assets into ${fileURLToPath(target)}`);
