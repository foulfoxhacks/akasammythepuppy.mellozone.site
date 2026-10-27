// A font-family may only name families the visitor already has, unless the site actually loads one.
//
// Every stylesheet asked for `Inter` while nothing served it: no @font-face, no stylesheet link to
// a font host, no .woff2 anywhere in the repository. So Inter applied only to visitors who happened
// to have it installed locally and everyone else quietly got the next family in the stack. Measured
// in a browser, Inter sets about 6.8% narrower than the fallback and ran pages 239 to 896 pixels
// shorter — a layout difference, not a cosmetic one, and one nobody could see from the code.
//
// This check keeps the declared stack honest: name a webfont and you must ship it.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

const STYLESHEETS = [
  'src/styles/site-v18.css',
  'src/styles/site-home-v19.css',
  'src/styles/site-portfolio-v24.css',
  'src/styles/site-feed-v23.css',
  'src/styles/site-display.css',
  'public/assets/css/connect-v20.css',
  'public/assets/css/content-v1.css',
  'public/assets/css/media-kit.css',
  'public/assets/css/press.css',
  'public/assets/css/projects-v1.css'
];

// Families every platform resolves without downloading anything: the CSS generic families, the
// system keywords, and the platform UI faces the stack names explicitly.
const AVAILABLE_WITHOUT_LOADING = new Set([
  'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded',
  'system-ui', '-apple-system', 'blinkmacsystemfont',
  'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'math',
  'segoe ui', 'roboto', 'helvetica neue', 'helvetica', 'arial',
  'consolas', 'menlo', 'monaco', 'courier new', 'inherit', 'initial', 'unset', 'revert'
]);

const sources = await Promise.all(STYLESHEETS.map(async (sheet) => ({
  sheet,
  css: (await fs.readFile(path.join(root, sheet), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, ' ')
})));

test('the stylesheets were read', () => {
  assert.equal(sources.length, STYLESHEETS.length);
  assert.ok(sources.every((entry) => entry.css.length > 100));
});

test('no font-family names a family the site does not load', () => {
  const loaded = new Set();
  for (const { css } of sources) {
    for (const face of css.matchAll(/@font-face\s*\{[^}]*font-family\s*:\s*(['"]?)([^;'"]+)\1/g)) {
      loaded.add(face[2].trim().toLowerCase());
    }
  }

  const unserved = [];
  for (const { sheet, css } of sources) {
    for (const declaration of css.matchAll(/font-family\s*:\s*([^;}]+)/g)) {
      const line = css.slice(0, declaration.index).split('\n').length;
      for (const family of declaration[1].split(',')) {
        const name = family.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
        if (!name || name.startsWith('var(')) continue;
        if (AVAILABLE_WITHOUT_LOADING.has(name) || loaded.has(name)) continue;
        unserved.push(`${sheet}:${line} declares "${family.trim()}"`);
      }
    }
  }

  assert.deepEqual(
    unserved,
    [],
    `font families named but never loaded:\n  ${unserved.join('\n  ')}\n` +
    'Either ship the font (@font-face plus the file) or take it out of the stack. A family that is ' +
    'only installed on some machines means visitors see different layouts.'
  );
});

test('no stylesheet pulls a font from a third-party host', () => {
  const remote = [];
  for (const { sheet, css } of sources) {
    for (const match of css.matchAll(/@import\s+url\(([^)]*fonts?[^)]*)\)|src\s*:\s*url\(\s*['"]?(https?:\/\/[^)'"]+)/gi)) {
      remote.push(`${sheet}: ${(match[1] || match[2]).trim()}`);
    }
  }
  assert.deepEqual(remote, [], `remote font requests would add a third-party dependency:\n  ${remote.join('\n  ')}`);
});
