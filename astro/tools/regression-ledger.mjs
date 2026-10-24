#!/usr/bin/env node
// Reads tools/regression-ledger.json and renders REGRESSION-LEDGER.md from it.
//
// REGRESSION-LOG.md is the narrative: what was investigated, what failed on the way, what was ruled
// out. The ledger is the enforceable part — one row per behaviour that must not break again, naming
// the check that holds it. tools/test-regression-ledger.mjs fails when a row names a check that does
// not exist or is not wired into the suite it claims, and when a guard test exists with no row.
//
//   node tools/regression-ledger.mjs           # print the ledger
//   node tools/regression-ledger.mjs --write   # regenerate REGRESSION-LEDGER.md

import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const LEDGER = path.join(root, 'tools', 'regression-ledger.json');
const MARKDOWN = path.join(root, 'REGRESSION-LEDGER.md');

export async function readLedger() {
  return JSON.parse(await fs.readFile(LEDGER, 'utf8'));
}

export async function suiteScripts() {
  const { scripts } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  return scripts;
}

export function render(ledger) {
  const bySuite = new Map();
  for (const entry of ledger.invariants) {
    if (!bySuite.has(entry.suite)) bySuite.set(entry.suite, []);
    bySuite.get(entry.suite).push(entry);
  }

  let markdown = '# Regression ledger\n\n';
  markdown += 'Generated from `tools/regression-ledger.json` by `node tools/regression-ledger.mjs --write`. Do not edit by hand.\n\n';
  markdown += 'Each row is a behaviour that broke, or could break silently, and the check that now holds it. ';
  markdown += '`tools/test-regression-ledger.mjs` fails if a row names a check that does not exist or is not wired into the suite it claims, ';
  markdown += 'and if a guard test exists in `tools/` with no row here. `REGRESSION-LOG.md` carries the narrative: the investigation, the ';
  markdown += 'wrong turns, and what was ruled out.\n\n';
  markdown += `${ledger.invariants.length} invariants across ${bySuite.size} suites.\n`;

  for (const [suite, entries] of [...bySuite.entries()].sort()) {
    markdown += `\n## ${suite}\n\n`;
    for (const entry of entries) {
      markdown += `### ${entry.id}\n\n`;
      markdown += `**Must hold:** ${entry.invariant}\n\n`;
      markdown += `**What went wrong:** ${entry.regression}\n\n`;
      markdown += `**Enforced by:** ${entry.enforcedBy.map((file) => `\`${file}\``).join(', ')}`;
      if (entry.alsoEnforcedBy?.length) markdown += `, plus ${entry.alsoEnforcedBy.map((item) => `\`${item}\``).join(', ')}`;
      markdown += `  \n**First recorded:** ${entry.firstSeen}\n\n`;
    }
  }
  return markdown;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const ledger = await readLedger();
  if (process.argv.includes('--write')) {
    await fs.writeFile(MARKDOWN, render(ledger));
    console.log(`[regression-ledger] REGRESSION-LEDGER.md written: ${ledger.invariants.length} invariant(s)`);
  } else {
    const scripts = await suiteScripts();
    console.log(`[regression-ledger] ${ledger.invariants.length} invariant(s)\n`);
    console.log('id                                suite              enforced by');
    for (const entry of ledger.invariants) {
      console.log(`${entry.id.padEnd(33)} ${entry.suite.padEnd(18)} ${entry.enforcedBy.join(', ')}`);
    }
    const suites = [...new Set(ledger.invariants.map((entry) => entry.suite))].filter((suite) => scripts[suite]);
    console.log(`\nsuites referenced that exist as npm scripts: ${suites.length}`);
  }
}
