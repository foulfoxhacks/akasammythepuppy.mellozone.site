#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { transform } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const generated = path.join(dist, 'assets/css/pages');
const wordTokens = (text) => text.match(/[A-Za-z_][\w-]*/g) || [];

// Keep runtime states as well as authored classes. This is conservative, not a
// browser coverage purge: below-fold, responsive and interaction styles survive.
// Island bundles in dist/_astro count as runtime too: the Discord presence card
// only sets .status-pill.online / .offline once it is running in the browser.
const runtimeTokens = new Set();
const scriptsIn = async (directory) => (await fs.readdir(directory).catch(() => []))
  .filter((entry) => entry.endsWith('.js'))
  .map((entry) => path.join(directory, entry));
for (const file of [...await scriptsIn(path.join(root, 'public/assets/js')), ...await scriptsIn(path.join(dist, '_astro'))]) {
  for (const token of wordTokens(await fs.readFile(file, 'utf8'))) runtimeTokens.add(token);
}

export function documentTokens(html) {
  const tokens = new Set(runtimeTokens);
  for (const match of html.matchAll(/\b(?:class|id)\s*=\s*(["'])(.*?)\1/gs)) {
    for (const token of match[2].split(/\s+/)) tokens.add(token);
  }
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const token of wordTokens(match[1])) tokens.add(token);
  }
  return tokens;
}

export function canMatch(selector, tokens) {
  // Theme and display rules are scoped to attributes the head script puts on <html>
  // (":root[data-theme=light] .card"), which no page carries at build time. Judge them by the
  // selector they scope, so a page keeps only the theme rules for elements it has.
  const scoped = selector.trim().replace(/^(?::root|html)((?:\[[^\]]*\])+)(\.js)?\s*/, '');
  if (scoped !== selector.trim()) {
    if (!scoped) return true;
    selector = scoped;
  }
  // Functional pseudos (:not/:is/:has/etc.), escapes and attribute selectors
  // have richer logic. Retain them rather than making an unsafe inference.
  if (/[([\\]/.test(selector)) return true;
  return [...selector.matchAll(/[.#]([A-Za-z_][\w-]*)/g)].every((match) => tokens.has(match[1]));
}

export function prune(css, href, tokens) {
  const tree = postcss.parse(css);
  tree.walkRules((rule) => {
    const selectors = rule.selectors.filter((selector) => canMatch(selector, tokens));
    if (selectors.length) rule.selectors = selectors;
    else rule.remove();
  });
  tree.walkAtRules((rule) => {
    if (rule.nodes && !rule.nodes.length) rule.remove();
  });
  // The output lives one directory deeper. Preserve original asset resolution.
  tree.walkDecls((decl) => {
    decl.value = decl.value.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (match, quote, url) => {
      if (/^(?:[a-z]+:|\/|#)/i.test(url)) return match;
      const resolved = new URL(url, `https://local.invalid${href}`);
      return `url("${resolved.pathname}${resolved.search}${resolved.hash}")`;
    });
  });
  return tree.toString();
}

// The light and high-contrast themes (tools/derive-theme-css.mjs) are about 900 override rules,
// written as ":root[data-theme=light] .card {...}". In the page bundle every element was matched
// against them on every style recalculation, and they were about half its bytes, although a
// visitor on the default dark theme never uses them: profiling /work/ on a quiet CPU showed style
// recalculation about 40% cheaper with them gone. So each page's theme rules are split into one
// sheet per theme, named on the bundle's <link> as data-theme-light and data-theme-contrast, and
// the display script in the head (src/lib/display-preferences.ts) adds the sheet for the theme in
// use, right after the bundle, so the cascade order is the one the rules had inside it.
export const THEMES = ['light', 'contrast'];

export function splitThemes(css) {
  const base = postcss.parse(css);
  const themes = Object.fromEntries(THEMES.map((theme) => [theme, postcss.root()]));
  const scoped = Object.fromEntries(THEMES.map((theme) => [theme, new RegExp(String.raw`^\s*(?::root|html)\[data-theme=(["']?)${theme}\1\]`)]));
  base.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    let selectors = rule.selectors;
    for (const theme of THEMES) {
      const mine = selectors.filter((selector) => scoped[theme].test(selector));
      if (!mine.length) continue;
      // Keep the rule's @media/@supports wrappers around its copy.
      let node = rule.clone({ selectors: mine });
      for (let parent = rule.parent; parent && parent.type === 'atrule'; parent = parent.parent) {
        node = parent.clone({ nodes: [] }).append(node);
      }
      themes[theme].append(node);
      selectors = selectors.filter((selector) => !scoped[theme].test(selector));
    }
    if (!selectors.length) rule.remove();
    else if (selectors.length !== rule.selectors.length) rule.selectors = selectors;
  });
  let removed = true;
  while (removed) {
    removed = false;
    base.walkAtRules((rule) => {
      if (rule.nodes && !rule.nodes.length) { rule.remove(); removed = true; }
    });
  }
  return { base: base.toString(), themes: Object.fromEntries(THEMES.map((theme) => [theme, themes[theme].toString()])) };
}

// Pruning depends only on which of a sheet's selectors can match the page, and pages built from
// one template (a page in its seven languages, the video watch pages) give the same answer. So each
// sheet's selectors are read once, a page's answer becomes a signature, and the pruned, minified
// sheet is reused for every page with the same signature. The output is byte-for-byte what pruning
// each page on its own gave; the build profile (tools/profile-build.mjs) measured this step at
// about 25 of the build's 39 seconds before the cache.
const sheetSelectors = new Map();
async function selectorsOf(input) {
  if (!sheetSelectors.has(input)) {
    const css = await fs.readFile(input, 'utf8');
    const selectors = new Set();
    postcss.parse(css).walkRules((rule) => { for (const selector of rule.selectors) selectors.add(selector); });
    sheetSelectors.set(input, { css, selectors: [...selectors] });
  }
  return sheetSelectors.get(input);
}
const prunedSheets = new Map();
const mergedSheets = new Map();
export const cacheStats = { pruneHits: 0, pruneMisses: 0, mergeHits: 0, mergeMisses: 0 };

const minifyCss = async (css) => (await transform(css, { loader: 'css', minify: true, target: 'es2022', legalComments: 'none' })).code;

async function writeHashed(code) {
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
  const outputHref = `/assets/css/pages/${hash}.css`;
  await fs.writeFile(path.join(dist, outputHref), code);
  return outputHref;
}

export async function htmlFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await htmlFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(full);
  }
  return files;
}

async function main() {
  await fs.mkdir(generated, { recursive: true });
  const report = [];
  for (const file of await htmlFiles(dist)) {
    let html = await fs.readFile(file, 'utf8');
    const tokens = documentTokens(html);
    const links = [...html.matchAll(/<link\b[^>]*>/gi)].filter(([tag]) => /\brel=["']stylesheet["']/i.test(tag));
    let before = 0;
    let after = 0;
    // Each stylesheet is pruned separately, then the results are concatenated into one request in
    // the original link order. 27 of the site's pages linked two purged stylesheets and /work/
    // linked three; every one of them is render-blocking, and Lighthouse put the cost of the extra
    // two on /work/ at about 150 ms. Concatenating in link order preserves the cascade exactly.
    //
    // A `media` attribute would change what the sheet applies to, so a media-scoped stylesheet is
    // kept as its own request rather than merged into the unscoped bundle.
    const mergeable = [];
    const standalone = [];
    for (const [tag] of links) {
      const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
      if (!href?.startsWith('/assets/css/') || href.startsWith('/assets/css/pages/')) continue;
      const input = path.resolve(dist, `.${href.split('?')[0]}`);
      if (!input.startsWith(`${dist}${path.sep}`)) throw new Error(`Unsafe stylesheet: ${href}`);
      const { css, selectors } = await selectorsOf(input);
      const key = `${href}\n${selectors.map((selector) => (canMatch(selector, tokens) ? 1 : 0)).join('')}`;
      let code = prunedSheets.get(key);
      if (code === undefined) {
        cacheStats.pruneMisses += 1;
        ({ code } = await transform(prune(css, href, tokens), { loader: 'css', minify: true, target: 'es2022', legalComments: 'none' }));
        prunedSheets.set(key, code);
      } else cacheStats.pruneHits += 1;
      before += Buffer.byteLength(css);
      after += Buffer.byteLength(code);
      (/\bmedia=["']/i.test(tag) ? standalone : mergeable).push({ tag, href, code });
    }

    for (const { tag, href, code } of standalone) {
      const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
      const outputHref = `/assets/css/pages/${hash}.css`;
      await fs.writeFile(path.join(dist, outputHref), code);
      html = html.replace(tag, tag.replace(href, outputHref));
    }

    if (mergeable.length) {
      const joined = mergeable.map((sheet) => sheet.code).join('');
      let merged = mergedSheets.get(joined);
      if (!merged) {
        cacheStats.mergeMisses += 1;
        const split = splitThemes(joined);
        const outputHref = await writeHashed(await minifyCss(split.base));
        let themeAttributes = '';
        for (const theme of THEMES) {
          const code = await minifyCss(split.themes[theme]);
          if (code.trim()) themeAttributes += ` data-theme-${theme}="${await writeHashed(code)}"`;
        }
        merged = { outputHref, themeAttributes };
        mergedSheets.set(joined, merged);
      } else cacheStats.mergeHits += 1;
      const { outputHref, themeAttributes } = merged;
      // The first link keeps its position in the head, so the cascade order relative to any
      // inline <style> that follows is unchanged. The rest are dropped.
      const [first, ...rest] = mergeable;
      html = html.replace(first.tag, first.tag.replace(first.href, outputHref).replace(/\s*\/?>$/, `${themeAttributes}/>`));
      for (const sheet of rest) html = html.replace(sheet.tag, '');
    }

    if (!before) continue;
    await fs.writeFile(file, html);
    const route = `/${path.relative(dist, file).replaceAll(path.sep, '/').replace(/index\.html$/, '')}`;
    report.push({ route, before, after, saved: before - after });
    console.log(`[delivery] ${route}: ${before} -> ${after} CSS bytes`);
  }
  await fs.mkdir(path.join(root, '.astro'), { recursive: true });
  await fs.writeFile(path.join(root, '.astro/delivery-report.json'), JSON.stringify(report, null, 2));
  console.log(`[delivery] ${report.length} pages; pruned sheets reused ${cacheStats.pruneHits} times, built ${cacheStats.pruneMisses}; merged bundles reused ${cacheStats.mergeHits} times, built ${cacheStats.mergeMisses}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
