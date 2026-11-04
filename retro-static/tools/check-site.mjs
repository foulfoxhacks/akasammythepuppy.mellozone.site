// Checks that the site is still self-contained: every local reference resolves, nothing loads from
// another host, and no page needs an inline script, which the policy in site/_headers would block.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const failures = [];
let checked = 0;

function resolves(from, reference, label) {
  checked += 1;
  if (!existsSync(join(from, reference))) failures.push(`${label}: missing ${reference}`);
}

const pages = readdirSync(site).filter((file) => extname(file) === '.html');
for (const page of pages) {
  const html = readFileSync(join(site, page), 'utf8');
  if (/<script(?![^>]*\bsrc=)/.test(html)) failures.push(`${page}: inline script`);
  if (/\son[a-z]+=["']/.test(html)) failures.push(`${page}: inline event handler`);
  for (const [tag, name] of html.matchAll(/<([a-z]+)\b[^>]*>/g)) {
    const url = /\b(?:src|href)="([^"#]*)"/.exec(tag)?.[1];
    if (!url || /^(mailto:|data:|\/$)/.test(url)) continue;
    if (/^https?:/.test(url)) {
      // Links and the canonical tag only name an address. Anything else would fetch from it.
      if (name !== 'a' && !/rel="canonical"/.test(tag)) failures.push(`${page}: loads from another host: ${url}`);
      continue;
    }
    resolves(site, url, page);
  }
}

for (const sheet of readdirSync(join(site, 'css'))) {
  const css = readFileSync(join(site, 'css', sheet), 'utf8');
  for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) {
    resolves(join(site, 'css'), url.replace(/['"]/g, ''), sheet);
  }
}

for (const script of readdirSync(join(site, 'js'))) {
  const path = join(site, 'js', script);
  execFileSync(process.execPath, ['--check', path]);
  const js = readFileSync(path, 'utf8');
  for (const [reference] of js.matchAll(/img\/[a-z0-9-]+\.(?:gif|png)/g)) resolves(site, reference, script);
  if (/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(js)) failures.push(`${script}: network call`);
}

const shell = readFileSync(join(site, 'js', 'den.js'), 'utf8');
const list = /var PAGES = \[([^\]]+)\]/.exec(shell)[1].match(/'[^']+'/g).map((name) => name.slice(1, -1));
for (const name of list) resolves(site, `${name}.html`, 'PAGES in den.js');
for (const required of ['index.html', '404.html', '_headers', 'robots.txt']) resolves(site, required, 'site root');

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n${failures.length} problem(s) in ${checked} references.`);
  process.exit(1);
}
console.log(`${pages.length} pages, ${checked} local references: PASS`);
