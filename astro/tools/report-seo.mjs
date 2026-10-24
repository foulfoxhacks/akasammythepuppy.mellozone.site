#!/usr/bin/env node
// Per-route search inventory for the built site.
//
// audit.py enforces the things that must never be wrong: one H1, a self-canonical, index/follow,
// sitemap coverage. This report covers the things that are judgement rather than pass/fail —
// title and description length against what search results actually show, main-content word
// count, how many internal links point at a page, and which topical keywords each route claims.
// It is a reading tool for deciding where to expand coverage, not a gate.
//
//   node tools/report-seo.mjs           # table plus flagged routes
//   node tools/report-seo.mjs --json    # full inventory
//
// Requires a current build in dist/.

import fs from 'node:fs/promises';
import path from 'node:path';
import { htmlFiles } from './optimize-delivery.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

// Google truncates around these widths in practice; they are guidance, not limits.
const TITLE_MAX = 62;
const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 165;
// Below this, a page is unlikely to answer a query on its own.
const THIN_CONTENT_WORDS = 200;

const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1] ?? '';
const decode = (value) => value
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const textOf = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export async function seoInventory() {
  const pages = (await htmlFiles(dist)).filter((file) => path.basename(file) === 'index.html');
  const rows = [];
  for (const file of pages) {
    const html = await fs.readFile(file, 'utf8');
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
    const metaContent = (key, kind = 'name') => {
      const tag = metas.find((candidate) => attribute(candidate, kind).toLowerCase() === key);
      return tag ? decode(attribute(tag, 'content')) : '';
    };
    const main = html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? '';
    rows.push({
      route: `/${path.relative(dist, file).replaceAll(path.sep, '/').replace(/index\.html$/, '')}`,
      title: decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''),
      description: metaContent('description'),
      robots: metaContent('robots'),
      canonical: attribute(html.match(/<link[^>]*rel="canonical"[^>]*>/i)?.[0] ?? '', 'href'),
      keywords: metaContent('keywords').split(',').map((value) => value.trim()).filter(Boolean),
      headings: [...html.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((match) => `h${match[1]}`),
      words: textOf(main).split(' ').filter(Boolean).length,
      // Matches internal directory URLs including the bare home link, href="/".
      outbound: [...new Set([...html.matchAll(/href="(\/(?:[^"#?]*\/)?)"/g)].map((match) => match[1]))],
      schemaTypes: [...new Set([...html.matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map((match) => match[1]))]
    });
  }

  const inbound = Object.fromEntries(rows.map((row) => [row.route, 0]));
  for (const row of rows) {
    for (const link of row.outbound) {
      if (link !== row.route && link in inbound) inbound[link] += 1;
    }
  }

  for (const row of rows) {
    row.inbound = inbound[row.route];
    row.flags = [];
    if (row.title.length > TITLE_MAX) row.flags.push(`title ${row.title.length} chars, truncates in results`);
    if (!row.description) row.flags.push('no meta description');
    else if (row.description.length > DESCRIPTION_MAX) row.flags.push(`description ${row.description.length} chars, truncates in results`);
    else if (row.description.length < DESCRIPTION_MIN) row.flags.push(`description ${row.description.length} chars, shorter than the space results give it`);
    if (row.headings.filter((h) => h === 'h1').length !== 1) row.flags.push(`${row.headings.filter((h) => h === 'h1').length} H1 elements`);
    if (row.canonical && !row.canonical.endsWith(row.route)) row.flags.push(`canonical points elsewhere: ${row.canonical}`);
    if (row.words < THIN_CONTENT_WORDS) row.flags.push(`${row.words} words of main content, thin for an indexed page`);
    if (row.inbound === 0) row.flags.push('no internal links point here');
    if (!/\bindex\b/.test(row.robots)) row.flags.push(`robots: ${row.robots || 'absent'}`);
  }

  return rows.sort((a, b) => a.route.localeCompare(b.route));
}

const rows = await seoInventory();

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log('route                                              title  desc  words  in  out  flags');
  for (const row of rows) {
    console.log(
      `${row.route.slice(0, 50).padEnd(50)} ${String(row.title.length).padStart(5)} ${String(row.description.length).padStart(5)} ` +
      `${String(row.words).padStart(6)} ${String(row.inbound).padStart(3)} ${String(row.outbound.length).padStart(4)}  ${row.flags.length || ''}`
    );
  }
  const flagged = rows.filter((row) => row.flags.length);
  console.log(`\n${rows.length} indexed route(s); ${flagged.length} with something to look at`);
  for (const row of flagged) {
    console.log(`\n${row.route}`);
    for (const flag of row.flags) console.log(`  - ${flag}`);
  }
  const keywordUse = new Map();
  for (const row of rows) for (const keyword of row.keywords) keywordUse.set(keyword, (keywordUse.get(keyword) ?? 0) + 1);
  const shared = [...keywordUse.entries()].filter(([, count]) => count > 3).sort((a, b) => b[1] - a[1]);
  if (shared.length) {
    console.log('\nKeywords claimed by more than three routes (candidates for one page to own):');
    for (const [keyword, count] of shared) console.log(`  ${String(count).padStart(3)}  ${keyword}`);
  }
}
