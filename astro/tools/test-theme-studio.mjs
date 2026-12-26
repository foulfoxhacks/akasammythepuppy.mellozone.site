// Theme Studio (worker/src/theme-studio.js, tools/theme-tokens.mjs): the token list matches the
// shipped stylesheets, contrast is WCAG's, and nothing that fails a pair can be saved or shipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { CONTEXTS, PAIRS, THEMES, checkTheme, cleanOverrides, contrastRatio, parseColor, scopeOfSelector, serializeTheme, toHex } from '../worker/src/theme-studio.js';
import { MANIFEST, OVERRIDES, applyOverrides, buildManifest, collectTokens, manifestText, readOverrides } from './theme-tokens.mjs';

const manifest = JSON.parse(await fs.readFile(new URL(`../${MANIFEST}`, import.meta.url), 'utf8'));

test('the token manifest is current with the shipped stylesheets', async () => {
  assert.equal(manifestText(await buildManifest()), manifestText(manifest), 'run: node tools/theme-tokens.mjs --manifest');
  for (const theme of THEMES) {
    for (const token of ['--bg-deep', '--text', '--muted', '.inner-page --text', '--display-accent']) assert.ok(manifest.themes[theme.id][token], `${theme.id} ${token}`);
  }
});

test('the saved colours file is clean and every designed pair passes', async () => {
  const saved = await readOverrides();
  const text = await fs.readFile(new URL(`../${OVERRIDES}`, import.meta.url), 'utf8');
  assert.equal(serializeTheme(saved), text, 'theme-tokens.json is in the form the studio saves');
  const { errors, pairs } = checkTheme(manifest, saved);
  assert.deepEqual(errors, []);
  assert.ok(pairs.length >= 50);
  assert.deepEqual(pairs.filter((pair) => !pair.ok).map((pair) => `${pair.theme}${pair.context} ${pair.fg}/${pair.bg} ${pair.ratio}`), []);
});

test('colours parse, and contrast matches WCAG’s published ratios', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('rgba(255, 200, 87, .26)'), { r: 255, g: 200, b: 87, a: 0.26 });
  assert.deepEqual(parseColor('rgb(10 20 30 / 50%)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.equal(parseColor('url(x)'), null);
  assert.equal(parseColor('var(--x)'), null);
  assert.equal(toHex({ r: 255, g: 0, b: 16, a: 1 }), '#ff0010');
  assert.equal(contrastRatio('#000', '#fff'), 21);
  assert.equal(contrastRatio('#777', '#fff'), 4.47, 'the classic just-failing grey');
  assert.equal(contrastRatio('#767676', '#fff'), 4.54);
  assert.equal(contrastRatio('#fff', 'rgba(0,0,0,.5)'), null, 'no ratio against a see-through background');
  assert.ok(PAIRS.every((pair) => pair.min === 4.5 || pair.min === 3));
});

test('a change that fails a pair, an unknown token or a non-colour is refused with a reason', () => {
  const failing = checkTheme(manifest, { dark: { '--text': '#1a1a1a' } });
  assert.equal(failing.errors.length > 0, true);
  assert.match(failing.errors[0], /Dark \(the design\): Body text on the page would be 1\.\d+:1 \(--text on --bg-deep\); it needs 4\.5:1\./);
  const inner = checkTheme(manifest, { light: { '.inner-page --text': '#ffffff' } });
  assert.match(inner.errors.join(' '), /Light, inner pages: Body text/);
  assert.match(checkTheme(manifest, { dark: { '--nope': '#fff' } }).errors[0], /--nope isn’t a colour in the dark theme/);
  assert.match(checkTheme(manifest, { dark: { '--text': 'red; background: url(x)' } }).errors.join(' '), /isn’t a colour/);
  assert.match(checkTheme(manifest, { sepia: {} }).errors[0], /isn’t a theme/);
  const fine = checkTheme(manifest, { dark: { '--text': '#ffffff' } });
  assert.deepEqual(fine.errors, []);
  assert.ok(fine.pairs.some((pair) => pair.changed && pair.fg === '--text'));
  assert.deepEqual(cleanOverrides({ dark: { '--text': 'not a colour', '--muted': '#ABC' }, $comment: 'x' }), { dark: { '--muted': '#aabbcc' }, light: {}, contrast: {} });
});

test('the build applies saved colours only to their theme and context, and leaves shared rules alone', () => {
  assert.deepEqual(scopeOfSelector(':root'), { theme: 'dark', context: '' });
  assert.deepEqual(scopeOfSelector(':root[data-theme=light] .inner-page'), { theme: 'light', context: '.inner-page' });
  assert.deepEqual(scopeOfSelector('.inner-page'), { theme: 'dark', context: '.inner-page' });
  assert.equal(scopeOfSelector('.card'), null);
  assert.equal(CONTEXTS.length, 2);
  const css = ':root{--text:#fbf9ff;--line:rgba(255,255,255,.14)}:root[data-theme=light]{--text:#111}.inner-page{--text:#eee}:root,.x{--text:#000}@media print{:root{--text:#000}}';
  const { css: out, changed } = applyOverrides(css, { dark: { '--text': '#ffffff', '.inner-page --text': '#f0f0f0' }, light: {}, contrast: {} });
  assert.equal(changed, 2);
  assert.match(out, /^:root\{--text:#ffffff;--line:rgba\(255,255,255,\.14\)\}/);
  assert.match(out, /:root\[data-theme=light\]\{--text:#111\}/, 'other themes untouched');
  assert.match(out, /\.inner-page\{--text:#f0f0f0\}/);
  assert.match(out, /:root,\.x\{--text:#000\}/, 'a shared rule is left alone');
  assert.match(out, /@media print\{:root\{--text:#000\}\}/, 'print rules are left alone');
  assert.equal(applyOverrides(css, { dark: {}, light: {}, contrast: {} }).css, css, 'no saved colours, byte-identical');
  assert.deepEqual(collectTokens([css]).dark, { '--line': 'rgba(255,255,255,.14)', '--text': '#fbf9ff', '.inner-page --text': '#eee' });
});
