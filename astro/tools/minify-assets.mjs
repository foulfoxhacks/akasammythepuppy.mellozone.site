#!/usr/bin/env node
// Generates the fingerprinted `.min.js` / `.min.css` bundles that the pages reference.
//
// Every `*.min.css` referenced by a page is generated here from a readable source in
// `src/styles/`. Before this, the minified stylesheets had no source in the repository at
// all: 162 KB of CSS could only be changed by editing minified text, which is why several
// redesign layers were left in place rather than removed. Edit `src/styles/*.css`; never
// edit `public/assets/css/*.min.css` by hand.
//
// Stylesheets that pages reference directly (connect-v20.css, media-kit.css, press.css,
// projects-v1.css, content-v1.css) are already source and are served as authored; the
// per-page purge in tools/optimize-delivery.mjs is what controls delivered size.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import { CHROME_BUNDLE, chromeBundle } from './derive-chrome-css.mjs';
import { DISPLAY_BUNDLE, displayBundle } from './derive-theme-css.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const JS_SOURCES = ['site-v18.js', 'site-motion.js', 'site-analytics.js', 'report-form.js', 'guestbook.js', 'live-alerts.js'];
const CSS_SOURCES = ['site-v18.css', 'site-home-v19.css', 'site-portfolio-v24.css', 'site-feed-v23.css'];

async function minify(inputPath, outputPath, loader) {
  const input = path.join(root, inputPath);
  const output = path.join(root, outputPath);
  const source = await fs.readFile(input, 'utf8');
  const result = await transform(source, {
    loader,
    minify: true,
    ...(loader === 'js' ? { format: 'iife' } : {}),
    target: 'es2022',
    legalComments: 'none'
  });
  await fs.writeFile(output, result.code, 'utf8');
  console.log(`[minify] ${path.relative(root, input)} -> ${path.relative(root, output)} (${source.length} -> ${result.code.length} bytes)`);
}

for (const filename of JS_SOURCES) {
  await minify(`public/assets/js/${filename}`, `public/assets/js/${filename.replace(/\.js$/, '.min.js')}`, 'js');
}
for (const filename of CSS_SOURCES) {
  await minify(`src/styles/${filename}`, `public/assets/css/${filename.replace(/\.css$/, '.min.css')}`, 'css');
}

// The header and footer styles, derived from site-v18.css so every page shares one design.
const chrome = await chromeBundle(await fs.readFile(path.join(root, 'src/styles/site-v18.css'), 'utf8'));
await fs.writeFile(path.join(root, CHROME_BUNDLE), chrome, 'utf8');
console.log(`[minify] src/styles/site-v18.css (header and footer) -> ${CHROME_BUNDLE} (${chrome.length} bytes)`);

// Display settings and the light and high-contrast themes derived from every stylesheet.
const display = await displayBundle(root);
await fs.writeFile(path.join(root, DISPLAY_BUNDLE), display, 'utf8');
console.log(`[minify] src/styles/site-display.css + derived themes -> ${DISPLAY_BUNDLE} (${display.length} bytes)`);
