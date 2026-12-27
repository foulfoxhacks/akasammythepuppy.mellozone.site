#!/usr/bin/env node
// Writes the build number into every built page's footer.
//
// It runs after translation, because a number that changes on every build cannot be a catalog key.
// Cloudflare and GitHub each say which commit they are building; a local build asks git.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PLACEHOLDER = '<span data-build translate="no">dev</span>';

export function buildNumber(env = process.env, now = new Date()) {
  let commit = env.WORKERS_CI_COMMIT_SHA || env.GITHUB_SHA || '';
  if (!commit) {
    try {
      commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      commit = 'local';
    }
  }
  return `${now.toISOString().slice(0, 10).replaceAll('-', '.')}-${commit.slice(0, 7)}`;
}

export const stamp = (html, number) => html.replaceAll(PLACEHOLDER, `<span data-build translate="no">${number}</span>`);

async function main() {
  const number = buildNumber();
  let pages = 0;
  const walk = async (directory) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.name.endsWith('.html')) {
        const html = await fs.readFile(file, 'utf8');
        if (html.includes(PLACEHOLDER)) {
          await fs.writeFile(file, stamp(html, number));
          pages += 1;
        }
      }
    }
  };
  await walk('dist');
  // The actual build instant, not today's date per crawler request.
  await fs.mkdir('dist/assets/data', {recursive:true});
  await fs.writeFile('dist/assets/data/build-validators.json', JSON.stringify({lastModified: new Date().toUTCString()}));
  console.log(`[build] ${number} stamped on ${pages} page(s)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
