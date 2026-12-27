// Performance budgets for the built site (docs/performance/PERFORMANCE_BUDGETS.md). Each limit sits
// about 25–30% above what the site measured on 2026-12-26, so normal growth passes and a real
// regression (a framework added to every page, an unpruned stylesheet, a blocking script, an image
// without its size) fails the build's checks with the page and the figure.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

export const BUDGETS = {
  htmlBytes: 150 * 1024, // largest page measured: 113 KB (/ru/work/)
  cssGzipBytes: 22 * 1024, // largest stylesheet set a page loads, gzipped: 16.1 KB
  scriptGzipBytes: 20 * 1024, // scripts a page names directly, gzipped: 13.9 KB at most
  scripts: 6, // script tags with a src on one page: 5 at most
  imageBytes: 1100 * 1024 // largest single image a page names; the largest served is 174 KB
};

async function htmlFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'admin') files.push(...await htmlFiles(full)); }
    else if (entry.name.endsWith('.html')) files.push(full);
  }
  return files;
}

const sizes = new Map();
async function gzipped(href) {
  const file = path.join(dist, href.split(/[?#]/)[0]);
  if (!file.startsWith(dist)) return 0;
  if (!sizes.has(file)) sizes.set(file, await fs.readFile(file).then((bytes) => gzipSync(bytes, { level: 9 }).length, () => 0));
  return sizes.get(file);
}

const pages = [];
for (const file of await htmlFiles(dist)) pages.push({ route: `/${path.relative(dist, file).replaceAll(path.sep, '/').replace(/index\.html$/, '')}`, html: await fs.readFile(file, 'utf8') });

test('there are pages to measure', () => assert.ok(pages.length > 200, `only ${pages.length} pages in dist/`));

test('no page is heavier than the budget, in HTML, CSS or scripts', async () => {
  const over = [];
  for (const { route, html } of pages) {
    const bytes = Buffer.byteLength(html);
    if (bytes > BUDGETS.htmlBytes) over.push(`${route}: ${bytes} bytes of HTML, over ${BUDGETS.htmlBytes}`);
    const sheets = new Set([...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag).filter((tag) => /rel=["']?stylesheet/i.test(tag)).map((tag) => tag.match(/href=["']([^"']+)/)?.[1]).filter((href) => href?.startsWith('/')));
    let css = 0;
    for (const href of sheets) css += await gzipped(href);
    if (css > BUDGETS.cssGzipBytes) over.push(`${route}: ${css} bytes of CSS gzipped, over ${BUDGETS.cssGzipBytes}`);
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)/gi)].map((match) => match[1]);
    if (scripts.length > BUDGETS.scripts) over.push(`${route}: ${scripts.length} scripts, over ${BUDGETS.scripts}`);
    let js = 0;
    for (const src of scripts.filter((src) => src.startsWith('/'))) js += await gzipped(src);
    if (js > BUDGETS.scriptGzipBytes) over.push(`${route}: ${js} bytes of script gzipped, over ${BUDGETS.scriptGzipBytes}`);
  }
  assert.deepEqual(over, []);
});

// The one outside script on first load: the furry webring's widget on /buttons/, disclosed in the
// privacy policy. Anything else from another site belongs behind consent or a click.
const OUTSIDE_SCRIPTS = new Map([['/buttons/', ['https://furryring.neocities.org/onionring-variables.js', 'https://furryring.neocities.org/onionring-widget.js']]]);

test('scripts never block rendering, and none come from another site', () => {
  const problems = [];
  for (const { route, html } of pages) {
    for (const [tag] of html.matchAll(/<script\b[^>]*\bsrc=[^>]*>/gi)) {
      const src = tag.match(/src=["']([^"']+)/)?.[1] ?? '';
      if (!src.startsWith('/') && !OUTSIDE_SCRIPTS.get(route)?.includes(src)) problems.push(`${route}: ${src} is loaded from another site`);
      if (!/\b(defer|async)\b|type=["']module["']/i.test(tag)) problems.push(`${route}: ${src} blocks rendering`);
    }
  }
  assert.deepEqual(problems, []);
});

test('every image has its size, so nothing shifts while it loads, and none is oversized', async () => {
  const problems = [];
  for (const { route, html } of pages) {
    for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
      if (!/\bwidth=/.test(tag) || !/\bheight=/.test(tag)) problems.push(`${route}: ${tag.slice(0, 120)} has no width and height`);
      const src = tag.match(/\bsrc=["'](\/[^"']+)/)?.[1];
      if (src) {
        const bytes = await fs.stat(path.join(dist, src.split(/[?#]/)[0])).then((stat) => stat.size, () => 0);
        if (bytes > BUDGETS.imageBytes) problems.push(`${route}: ${src} is ${bytes} bytes, over ${BUDGETS.imageBytes}`);
      }
    }
  }
  assert.deepEqual([...new Set(problems)], []);
});

test('home responsive images are local, match preload selection, and stay below the previous transfer sizes', async () => {
  const html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
  const mobile = '/assets/images/scene-hero-portrait-opt-600.webp';
  const desktop = '/assets/images/sammy-hero-opt-1800.webp';
  for (const src of [mobile, desktop]) {
    assert.ok([...html.matchAll(/<link\b[^>]*>/gi)].some(([tag]) => tag.includes('preload') && tag.includes(src)), `preload: ${src}`);
    assert.ok([...html.matchAll(/<source\b[^>]*>/gi)].some(([tag]) => tag.includes(src)), `picture: ${src}`);
  }
  for (const [src, budget] of [
    [mobile, 60000], [desktop, 95000],
    ['/assets/images/scene-about-opt-420.webp', 40000],
    ['/assets/images/scene-about-opt-600.webp', 60000],
    ['/assets/images/scene-about-opt-756.webp', 86000]
  ]) {
    const bytes = (await fs.stat(path.join(dist, src))).size;
    assert.ok(bytes > 0 && bytes <= budget, `${src}: ${bytes} bytes, limit ${budget}`);
    assert.ok(html.includes(src), `missing source ${src}`);
  }
});
