#!/usr/bin/env node
// Merges numbered translation batches into src/i18n/messages/<code>.json.
//
// Drafting works from a numbered list of src/i18n/source.en.json. Each batch is a text file of
// "<index><TAB><translation>" lines, which keeps tags readable while drafting; this maps every index
// back to its exact English sentence, checks the translation carries the same tags, and writes the
// language file keyed by the English. Special keys (the footer's "Language" label, the note on
// translated legal pages, the live label) come from a "<code>-special.tsv" file as
// "<key><TAB><translation>".
//
//   node tools/i18n-merge.mjs <batch-directory> <code>...

import fs from 'node:fs/promises';
import path from 'node:path';
import { SOURCE_FILE, messagesFile, tagsOf } from './i18n.mjs';

const [directory, ...codes] = process.argv.slice(2);
if (!directory || !codes.length) {
  console.error('usage: node tools/i18n-merge.mjs <batch-directory> <code>...');
  process.exit(1);
}
const keys = Object.keys(JSON.parse(await fs.readFile(SOURCE_FILE, 'utf8')));
const files = await fs.readdir(directory);
let failed = false;

for (const code of codes) {
  const catalog = {};
  const problems = [];
  for (const file of files.filter((name) => name.startsWith(`${code}-`) && name.endsWith('.tsv')).sort()) {
    const special = file === `${code}-special.tsv`;
    const lines = (await fs.readFile(path.join(directory, file), 'utf8')).split(/\r?\n/).filter((line) => line.trim());
    for (const line of lines) {
      const tab = line.indexOf('\t');
      if (tab < 0) { problems.push(`${file}: no tab in "${line.slice(0, 40)}"`); continue; }
      const id = line.slice(0, tab);
      const translation = line.slice(tab + 1).trim();
      if (special) { catalog[id] = translation; continue; }
      const key = keys[Number(id)];
      if (!/^\d+$/.test(id) || key === undefined) { problems.push(`${file}: unknown index ${id}`); continue; }
      if (key in catalog) problems.push(`${file}: index ${id} translated twice`);
      if (JSON.stringify(tagsOf(translation)) !== JSON.stringify(tagsOf(key))) {
        problems.push(`${file}: index ${id} tags differ\n    en: ${key.slice(0, 160)}\n    ${code}: ${translation.slice(0, 160)}`);
        continue;
      }
      catalog[key] = translation;
    }
  }
  // Source order, then the special keys, so the file reads like the site.
  const ordered = Object.fromEntries([
    ...keys.filter((key) => key in catalog).map((key) => [key, catalog[key]]),
    ...Object.entries(catalog).filter(([key]) => !keys.includes(key))
  ]);
  await fs.mkdir(path.dirname(messagesFile(code)), { recursive: true });
  await fs.writeFile(messagesFile(code), `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');
  const covered = keys.filter((key) => key in catalog).length;
  console.log(`[i18n-merge] ${code}: ${covered}/${keys.length} sentences${problems.length ? `, ${problems.length} problem(s)` : ''}`);
  if (problems.length) { failed = true; console.error(problems.join('\n')); }
}
if (failed) process.exit(1);
