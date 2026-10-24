// Custom-property bookkeeping for the stylesheets.
//
// Two defects this exists to catch:
//
//   1. A `var(--x)` with no definition and no fallback. The declaration is invalid at
//      computed-value time and silently dropped, so a colour or size just does not apply.
//      `color: var(--muted-2)` sat in site-v18.css this way; nothing failed.
//
//   2. A token defined and never referenced — dead design tokens, the same accumulation the
//      dead-CSS report catches for rules.
//
// Usage MUST be found by scanning raw text for `var(--name)`, not by walking a parsed AST.
// css-tree keeps custom-property values as Raw tokens, so `--zone: var(--blue)` does not expose
// `var()` as a function node, and an AST walk reports --blue as unused. It is not: an earlier
// pass removed it on that evidence and had to be reverted.

import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

export const SHEETS = [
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

// Scripts may read or set a token at runtime; those count as references.
const SCRIPTS = ['public/assets/js/site-v18.js', 'public/assets/js/site-motion.js', 'public/assets/js/site-analytics.js'];

// Tokens kept deliberately even with no current reference. Each needs a reason.
export const KEEP_UNREFERENCED = new Set([]);

export async function tokenReport() {
  const defined = new Map();
  const referenced = new Map();

  for (const sheet of SHEETS) {
    // Comments are stripped first: a comment that mentions var(--x) is not a reference, and a
    // commented-out declaration is not a definition.
    const css = (await fs.readFile(path.join(root, sheet), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
    const lines = css.split('\n');
    lines.forEach((line, index) => {
      // matchAll, not match: several of these stylesheets are authored on single long lines, and
      // a single match records only the first definition on the line.
      for (const definition of line.matchAll(/(?:^|[{;])\s*(--[A-Za-z0-9_-]+)\s*:/g)) {
        if (!defined.has(definition[1])) defined.set(definition[1], []);
        defined.get(definition[1]).push({ sheet, line: index + 1 });
      }
      for (const use of line.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*(,)?/g)) {
        if (!referenced.has(use[1])) referenced.set(use[1], []);
        referenced.get(use[1]).push({ sheet, line: index + 1, hasFallback: Boolean(use[2]) });
      }
    });
  }

  for (const script of SCRIPTS) {
    const source = await fs.readFile(path.join(root, script), 'utf8').catch(() => '');
    for (const use of source.matchAll(/['"`](--[A-Za-z0-9_-]+)['"`]/g)) {
      if (!referenced.has(use[1])) referenced.set(use[1], []);
      referenced.get(use[1]).push({ sheet: script, line: 0, hasFallback: true });
    }
  }

  const undefinedTokens = [...referenced.entries()]
    .filter(([name]) => !defined.has(name))
    .map(([name, uses]) => ({ name, uses, withoutFallback: uses.filter((use) => !use.hasFallback) }))
    .filter((entry) => entry.withoutFallback.length > 0);

  const unreferenced = [...defined.keys()]
    .filter((name) => !referenced.has(name) && !KEEP_UNREFERENCED.has(name))
    .map((name) => ({ name, definitions: defined.get(name) }));

  return { defined: defined.size, referenced: referenced.size, undefinedTokens, unreferenced };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const report = await tokenReport();
  console.log(`[css-tokens] ${report.defined} defined, ${report.referenced} referenced`);
  for (const entry of report.undefinedTokens) {
    console.log(`  UNDEFINED ${entry.name} — ${entry.withoutFallback.length} use(s) with no fallback`);
    for (const use of entry.withoutFallback) console.log(`      ${use.sheet}:${use.line}`);
  }
  for (const entry of report.unreferenced) {
    console.log(`  UNREFERENCED ${entry.name} — defined at ${entry.definitions.map((d) => `${d.sheet}:${d.line}`).join(', ')}`);
  }
  if (report.undefinedTokens.length || report.unreferenced.length) process.exitCode = 1;
}
