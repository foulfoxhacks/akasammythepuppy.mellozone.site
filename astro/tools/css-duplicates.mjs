#!/usr/bin/env node
// Finds declarations that are already overridden later in the same stylesheet by an identical
// selector, and can therefore never apply.
//
// site-v18.css grew in layers: a base release around line 400, a redesign around line 1000, and
// another around line 4400. Each layer re-declared selectors the earlier ones had already set, so
// the file states `.status-pill { padding: … }` twice with different values. The later one always
// wins, so the earlier declaration is not a fallback or an override — it is text that cannot
// affect any page, and reading the file gives a value that is not the one in effect.
//
// The rule applied here is the narrow, provable one. Two rule blocks with byte-identical selector
// text, in the same at-rule context, in the same file, have identical specificity, so source
// order decides: a property declared in both is dead in the earlier block. The one exception is
// importance — an earlier `!important` beats a later normal declaration, so that pair is left
// alone. Nothing is reordered and no block is merged, because only provably unreachable
// declarations are removed; what remains keeps its position in the cascade exactly.
//
//   node tools/css-duplicates.mjs           # report
//   node tools/css-duplicates.mjs --json
//   node tools/css-duplicates.mjs --write   # remove the dead declarations
//
// Run `npm run minify:assets` afterwards so the generated bundles match their sources again.

import fs from 'node:fs/promises';
import path from 'node:path';
import * as csstree from 'css-tree';

const root = path.resolve(import.meta.dirname, '..');

// Authored stylesheets: the four generated bundles come from src/styles, the rest are referenced
// by pages directly.
export async function stylesheetPaths() {
  const sources = (await fs.readdir(path.join(root, 'src/styles')))
    .filter((name) => name.endsWith('.css'))
    .map((name) => path.join('src/styles', name));
  const direct = (await fs.readdir(path.join(root, 'public/assets/css')))
    .filter((name) => name.endsWith('.css') && !name.endsWith('.min.css'))
    .map((name) => path.join('public/assets/css', name));
  return [...sources, ...direct].sort();
}

function analyse(css) {
  const ast = csstree.parse(css, {positions: true});
  const groups = new Map();

  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      // A selector list is compared as written: `.a, .b` is its own key and is never treated as
      // the same thing as a separate `.a` block, because their specificity against a given
      // element can differ.
      const selector = csstree.generate(node.prelude).replace(/\s+/g, ' ').trim();
      const context = this.atrule
        ? `@${this.atrule.name} ${this.atrule.prelude ? csstree.generate(this.atrule.prelude) : ''}`.trim()
        : '';
      const declarations = [];
      node.block.children.forEach((child) => {
        if (child.type !== 'Declaration') return;
        declarations.push({
          property: child.property.toLowerCase(),
          important: Boolean(child.important),
          line: child.loc.start.line,
          start: child.loc.start.offset,
          end: child.loc.end.offset
        });
      });
      const key = `${context}||${selector}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.set(key, [...groups.get(key), {
        selector,
        context,
        line: node.loc.start.line,
        start: node.loc.start.offset,
        end: node.loc.end.offset,
        blockStart: node.block.loc.start.offset,
        blockEnd: node.block.loc.end.offset,
        declarations
      }]);
    }
  });

  const dead = [];
  for (const blocks of groups.values()) {
    if (blocks.length < 2) continue;
    for (let index = 0; index < blocks.length - 1; index += 1) {
      for (const declaration of blocks[index].declarations) {
        // The last later declaration of this property is the one that decides.
        let winner = null;
        for (const later of blocks.slice(index + 1)) {
          const match = later.declarations.filter((candidate) => candidate.property === declaration.property).at(-1);
          if (match) winner = match;
        }
        if (!winner) continue;
        // An earlier !important beats a later normal declaration, so it still applies.
        if (declaration.important && !winner.important) continue;
        dead.push({
          selector: blocks[index].selector,
          context: blocks[index].context,
          property: declaration.property,
          line: declaration.line,
          overriddenAtLine: winner.line,
          start: declaration.start,
          end: declaration.end,
          block: blocks[index]
        });
      }
    }
  }
  return {dead, ruleCount: [...groups.values()].reduce((total, blocks) => total + blocks.length, 0)};
}

// Deletes the dead declarations in place. The first version of this rebuilt each affected block
// from its surviving declarations, which reformatted thirty blocks onto single lines and made the
// diff unreadable — a 337-line change for 67 deletions. It now removes only each dead
// declaration's own span, so every other byte of the file is untouched and the diff is exactly
// what was removed.
function rewrite(css, dead) {
  const byBlock = new Map();
  for (const entry of dead) {
    if (!byBlock.has(entry.block)) byBlock.set(entry.block, []);
    byBlock.get(entry.block).push(entry);
  }

  const edits = [];
  for (const [block, entries] of byBlock) {
    const removing = new Set(entries.map((entry) => `${entry.start}:${entry.end}`));
    const surviving = block.declarations.filter((declaration) => !removing.has(`${declaration.start}:${declaration.end}`));
    if (!surviving.length) {
      // Nothing left to say, so the rule itself goes.
      edits.push({start: block.start, end: block.end});
      continue;
    }
    for (const entry of entries) {
      let end = entry.end;
      while (/\s/.test(css[end])) end += 1;
      if (css[end] === ';') end += 1;
      // When the declaration was alone on its line, take the line with it rather than leaving a
      // blank one behind.
      let start = entry.start;
      const lineStart = css.lastIndexOf('\n', start - 1) + 1;
      const lineEnd = css.indexOf('\n', end);
      const before = css.slice(lineStart, start);
      const after = lineEnd < 0 ? '' : css.slice(end, lineEnd);
      if (!before.trim() && !after.trim() && lineEnd >= 0) {
        start = lineStart;
        end = lineEnd + 1;
      }
      edits.push({start, end});
    }
  }

  edits.sort((a, b) => b.start - a.start);
  let output = css;
  for (const edit of edits) output = output.slice(0, edit.start) + output.slice(edit.end);
  // Removing a whole rule can leave a run of blank lines; collapse those and nothing else.
  return output.replace(/\n[ \t]*\n[ \t]*\n+/g, '\n\n');
}

// The invariant the removal has to preserve: for every (at-rule context, selector, property),
// the declaration that wins is unchanged. Only losers are ever removed, so this map must be
// identical before and after — a deterministic check, unlike a browser snapshot of a page whose
// lazy images make its measured geometry vary between runs of identical bytes.
export function flattenCascade(css) {
  const ast = csstree.parse(css);
  const winner = new Map();
  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      const selector = csstree.generate(node.prelude).replace(/\s+/g, ' ').trim();
      const context = this.atrule
        ? `@${this.atrule.name} ${this.atrule.prelude ? csstree.generate(this.atrule.prelude) : ''}`.trim()
        : '';
      node.block.children.forEach((child) => {
        if (child.type !== 'Declaration') return;
        const key = `${context}||${selector}||${child.property.toLowerCase()}`;
        const previous = winner.get(key);
        // An existing !important is displaced only by another !important.
        if (previous?.important && !child.important) return;
        winner.set(key, {value: csstree.generate(child.value), important: Boolean(child.important)});
      });
    }
  });
  return new Map([...winner].map(([key, entry]) => [key, `${entry.value}${entry.important ? ' !important' : ''}`]));
}

export function cascadeDifferences(before, after) {
  const left = flattenCascade(before);
  const right = flattenCascade(after);
  const differences = [];
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    if (left.get(key) !== right.get(key)) differences.push({at: key, before: left.get(key) ?? '(absent)', after: right.get(key) ?? '(absent)'});
  }
  return differences;
}

export function removeOverridden(css) {
  const {dead} = analyse(css);
  return {css: dead.length ? rewrite(css, dead) : css, removed: dead.length};
}

export async function duplicateDeclarations() {
  const report = [];
  for (const file of await stylesheetPaths()) {
    const css = await fs.readFile(path.join(root, file), 'utf8');
    const {dead, ruleCount} = analyse(css);
    report.push({file, ruleCount, dead: dead.map(({block, ...rest}) => rest), raw: dead, css});
  }
  return report;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const report = await duplicateDeclarations();
  const total = report.reduce((sum, entry) => sum + entry.dead.length, 0);

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report.map(({raw, css, ...rest}) => rest), null, 2));
  } else {
    for (const entry of report) {
      if (!entry.dead.length) { console.log(`${entry.file}: ${entry.ruleCount} rules, nothing overridden`); continue; }
      console.log(`\n${entry.file}: ${entry.dead.length} overridden declaration(s) of ${entry.ruleCount} rules`);
      const bySelector = new Map();
      for (const item of entry.dead) {
        const key = `${item.context ? `${item.context} ` : ''}${item.selector}`;
        if (!bySelector.has(key)) bySelector.set(key, []);
        bySelector.get(key).push(item);
      }
      for (const [selector, items] of [...bySelector].sort((a, b) => b[1].length - a[1].length)) {
        console.log(`  ${selector.slice(0, 92)}`);
        console.log(`     line ${items[0].line} -> overridden at ${items[0].overriddenAtLine}: ${items.map((item) => item.property).join(', ').slice(0, 150)}`);
      }
    }
    console.log(`\n[css-duplicates] ${total} declaration(s) that cannot apply`);
  }

  if (process.argv.includes('--write') && total) {
    let removedBytes = 0;
    for (const entry of report) {
      if (!entry.raw.length) continue;
      const next = rewrite(entry.css, entry.raw);
      removedBytes += entry.css.length - next.length;
      await fs.writeFile(path.join(root, entry.file), next);
      console.log(`[css-duplicates] ${entry.file}: removed ${entry.raw.length} declaration(s)`);
    }
    console.log(`[css-duplicates] ${removedBytes} byte(s) removed from authored stylesheets; run npm run minify:assets`);
  }
}
