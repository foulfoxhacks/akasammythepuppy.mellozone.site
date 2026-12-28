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

test('home responsive AVIF preloads match the picture sources and WebP fallbacks remain', async () => {
  const html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
  const hero = html.match(/<picture\b[^>]*class=["'][^"']*hero-backdrop[^"']*["'][^>]*>[\s\S]*?<\/picture>/i)?.[0];
  assert.ok(hero, 'hero picture exists');
  const attribute = (tag, name) => tag.match(new RegExp('\\b'+name+'=["\\\']([^"\\\']+)','i'))?.[1];
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]).filter(tag=>tag.includes('rel="preload"')&&tag.includes('image/avif'));
  assert.equal(links.length, 2, 'one AVIF preload for each mutually exclusive media range');
  for (const link of links) {
    const src = [...hero.matchAll(/<source\b[^>]*>/gi)].map(m=>m[0]).find(tag => attribute(tag,'media')===attribute(link,'media') && attribute(tag,'type')==='image/avif');
    assert.ok(src);
    assert.equal(attribute(src,'srcset'), attribute(link,'imagesrcset'));
    assert.equal(attribute(src,'sizes'), attribute(link,'imagesizes'));
  }
  assert.ok(![...html.matchAll(/<link\b[^>]*>/gi)].some(([tag])=>tag.includes('preload')&&tag.includes('image/webp')&&tag.includes('hero')), 'no duplicate hero WebP preload');
  for (const [src, budget] of [
    ['scene-hero-portrait-opt-600.webp', 60000], ['sammy-hero-opt-1800.webp', 95000],
    ['scene-about-opt-420.webp', 40000], ['scene-about-opt-600.webp', 60000], ['scene-about-opt-756.webp', 86000],
    ['scene-hero-portrait-cwv-450.avif', 26000], ['scene-hero-portrait-cwv-520.avif', 30000], ['scene-hero-portrait-cwv-600.avif', 37000],
    ['sammy-hero-cwv-1536.avif', 49000], ['sammy-hero-cwv-1800.avif', 60000], ['scene-about-cwv-420.avif', 32000], ['scene-about-cwv-480.avif', 31000],
    ['scene-about-cwv-600.avif', 44000], ['scene-about-cwv-756.avif', 56000],
    ['scene-live-cwv-600.avif', 35000], ['scene-community-cwv-600.avif', 32000]
  ]) {
    const bytes = (await fs.stat(path.join(dist, 'assets/images', src))).size;
    assert.ok(bytes > 0 && bytes <= budget, src + ': ' + bytes + ' bytes, limit ' + budget);
    assert.ok(html.includes(src), 'missing source ' + src);
  }
  const { default: sharp } = await import('sharp');
  for (const [,src,width,descriptor] of html.matchAll(/(\/assets\/images\/[a-z0-9-]+-cwv-(\d+)\.(?:avif|webp))\s+(\d+)w/g)) {
    const { width: actual } = await sharp(path.join(dist, src)).metadata();
    assert.equal(actual, Number(width), src);
    assert.equal(actual, Number(descriptor), src + ' descriptor');
  }
});

test('Web Vitals bundle is local and public content has a consent-aware analytics loader', async () => {
  const vendor = path.join(dist,'assets/vendor/web-vitals/6.2.3/web-vitals.js');
  assert.ok((await fs.stat(vendor)).size < 14000);
  assert.ok((await fs.stat(path.join(path.dirname(vendor),'LICENSE'))).size > 0);
  for (const { route, html } of pages.filter(p=>/data-cookie-choices\b/i.test(p.html)&&/rel=["']canonical["']/i.test(p.html)&&!p.route.startsWith('/404'))) {
    const scripts = [...html.matchAll(/<script\b[^>]*src=["'][^"']*site-analytics[^>]*>/gi)];
    assert.equal(scripts.length,1,route+' analytics loader');
  }
  const article = pages.find(p=>p.route==='/blog/life-update-after-streaming/');
  assert.ok(article?.html.includes('data-vitals-only="true"'), 'existing untracked article uses metrics-only loader');
  assert.ok(!pages.find(p=>p.route==='/404/')?.html.includes('data-vitals-only'), 'error/restricted shell excluded');
});

