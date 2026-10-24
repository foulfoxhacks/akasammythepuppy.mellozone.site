#!/usr/bin/env node
// Reports stylesheet rules that no built page can match.
//
// The per-page purge in tools/optimize-delivery.mjs already keeps dead rules out of what
// visitors download, so unreachable CSS is invisible in Lighthouse and in the delivered
// bytes. It is still a maintenance cost: it is how superseded redesign layers survive in a
// stylesheet for months, and how the next change ends up guessing which layer is live.
//
// A rule counts as unreachable only when every class and id in every one of its selectors is
// absent from every built page AND from the site's JavaScript. Selectors containing
// attribute matchers, escapes or functional pseudo-classes are always treated as reachable,
// the same conservative rule the delivery purge uses.
//
//   node tools/report-dead-css.mjs            # human-readable report
//   node tools/report-dead-css.mjs --json     # machine-readable, for tests
//
// Requires a current build in dist/.

import fs from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import { documentTokens, canMatch, htmlFiles } from './optimize-delivery.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

// Deliberately kept even when unused: a screen-reader-only utility should be available to
// markup that needs it rather than reintroduced ad hoc. Anything else here needs a reason.
const KEEP_UNUSED = new Set([
  // A screen-reader-only utility should be available to markup that needs it rather than
  // reintroduced ad hoc.
  '.sr-only',
  // ArticlePage.astro renders .content-article-figure only for entries that declare an image,
  // and no published entry has one yet, so it never appears in a build. The class is written in
  // a template expression rather than authored markup, which is why the authored-source scan
  // below does not pick it up.
  '.content-article-figure',
  '.content-article-figure img',
  '.content-article-figure figcaption'
]);

const SHEETS = [
  'src/styles/site-v18.css',
  'src/styles/site-home-v19.css',
  'src/styles/site-portfolio-v24.css',
  'src/styles/site-feed-v23.css',
  'public/assets/css/connect-v20.css',
  'public/assets/css/content-v1.css',
  'public/assets/css/media-kit.css',
  'public/assets/css/press.css',
  'public/assets/css/projects-v1.css'
];

// Authored markup that the build can replace before it reaches dist/. The social feeds are the
// case that matters: injectStaticSocialFeeds swaps the authored fallback block for real cards
// whenever the cache has data, so .social-feed-fallback never appears in a normal build and is
// still the markup a visitor sees when a source is unavailable. Reading the authored sources as
// well as the built output keeps degraded-state styling from looking unreachable.
const AUTHORED = ['src/page-source', 'src/components'];

export async function reachableTokens() {
  const pages = await htmlFiles(dist).catch(() => {
    throw new Error('dist/ is missing or unreadable; run npm run build first');
  });
  if (!pages.length) throw new Error('dist/ contains no HTML documents; run npm run build first');
  const tokens = new Set();
  for (const file of pages) {
    for (const token of documentTokens(await fs.readFile(file, 'utf8'))) tokens.add(token);
  }
  let authored = 0;
  for (const dir of AUTHORED) {
    for (const entry of await fs.readdir(path.join(root, dir))) {
      if (!/\.(html|astro)$/.test(entry)) continue;
      authored += 1;
      for (const token of documentTokens(await fs.readFile(path.join(root, dir, entry), 'utf8'))) tokens.add(token);
    }
  }
  return { tokens, pages: pages.length, authored };
}

export async function deadCss() {
  const { tokens, pages } = await reachableTokens();
  const sheets = [];
  for (const sheet of SHEETS) {
    const css = await fs.readFile(path.join(root, sheet), 'utf8');
    const tree = postcss.parse(css);
    const dead = [];
    let rules = 0;
    tree.walkRules((rule) => {
      rules += 1;
      if (rule.selectors.some((selector) => canMatch(selector, tokens))) return;
      if (rule.selectors.some((selector) => KEEP_UNUSED.has(selector.trim()))) return;
      dead.push({ selector: rule.selector, bytes: rule.toString().length, line: rule.source?.start?.line ?? null });
    });
    sheets.push({ sheet, bytes: css.length, rules, dead, deadBytes: dead.reduce((sum, r) => sum + r.bytes, 0) });
  }
  return { pages, sheets };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const result = await deadCss();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`[dead-css] ${result.pages} built document(s) and ${result.authored} authored source(s) scanned\n`);
    console.log('stylesheet                              bytes   rules   dead   dead bytes');
    let totalDead = 0;
    let totalBytes = 0;
    for (const s of result.sheets) {
      totalDead += s.deadBytes;
      totalBytes += s.bytes;
      console.log(`${s.sheet.padEnd(38)} ${String(s.bytes).padStart(7)} ${String(s.rules).padStart(7)} ${String(s.dead.length).padStart(6)} ${String(s.deadBytes).padStart(12)}`);
    }
    console.log(`\n${totalDead} of ${totalBytes} CSS bytes (${(totalDead / totalBytes * 100).toFixed(1)}%) are unreachable from any built or authored document`);
    for (const s of result.sheets.filter((s) => s.dead.length)) {
      console.log(`\n${s.sheet}:`);
      for (const rule of s.dead) console.log(`  line ${String(rule.line).padStart(5)}  ${rule.selector.slice(0, 100)}`);
    }
  }
  if (result.sheets.some((s) => s.dead.length)) process.exitCode = 1;
}
