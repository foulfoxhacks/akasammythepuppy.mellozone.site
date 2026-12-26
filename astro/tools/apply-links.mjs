#!/usr/bin/env node
// Applies the platform links registry (src/data/links.json, worker/src/link-registry.js) to the
// built site: every address Sammy has changed in the console is rewritten wherever it appears in
// dist/, in pages, structured data, Markdown mirrors, feeds and scripts. Runs in postbuild after the
// translations are applied and before scripts are fingerprinted and hashed into the CSP, so the
// rewritten files are the ones that get named and hashed. With nothing changed it reads no files.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLinks, changedLinks } from '../worker/src/link-registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = /\.(?:html|md|txt|json|xml|js|mjs|webmanifest|css)$/;

async function* walk(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (TEXT.test(entry.name)) yield full;
  }
}

export async function applyLinksToBuild({ registry, dist = path.join(ROOT, 'dist') } = {}) {
  const changed = changedLinks(registry ?? JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/links.json'), 'utf8')));
  if (!changed.length) return { changed: 0, files: 0, replacements: 0 };
  let files = 0;
  let replacements = 0;
  for await (const file of walk(dist)) {
    const before = await fs.readFile(file, 'utf8');
    const { text, count } = applyLinks(before, changed);
    if (!count) continue;
    await fs.writeFile(file, text);
    files += 1;
    replacements += count;
  }
  return { changed: changed.length, files, replacements };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await applyLinksToBuild();
  console.log(result.changed ? `[links] ${result.changed} changed address(es): ${result.replacements} replacement(s) in ${result.files} file(s)` : '[links] no address has changed');
}
