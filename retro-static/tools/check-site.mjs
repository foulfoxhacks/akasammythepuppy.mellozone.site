// Checks the things that keep the site working and indexable: every local reference resolves,
// nothing loads from an unexpected host, no page needs an inline script (the policy in
// site/_headers would block it), and each page carries its search metadata.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const ORIGIN = 'https://retro.akasammythepuppy.me';
// Pages that deliberately stay out of search, and the one whose canonical is the home page.
const NOINDEX = new Set(['secret', '404']);
const CANONICAL_HOME = new Set(['index', 'home']);
// Only these scripts talk to the network. Everything live.js reaches must also be in the policy,
// and community.js stays on this site's own /api/*, which needs 'self'.
const NETWORK_SCRIPTS = new Set(['live.js', 'community.js']);
const LIVE_HOSTS = ['https://api.lanyard.rest', 'wss://api.lanyard.rest', 'https://foulfoxhacks.dev'];
const failures = [];
let checked = 0;

function resolves(from, reference, label) {
  checked += 1;
  const clean = reference.split('?')[0];
  // Internal links use clean URLs, so `about` means about.html.
  if (!existsSync(join(from, clean)) && !existsSync(join(from, `${clean}.html`))) failures.push(`${label}: missing ${reference}`);
}

const pages = readdirSync(site).filter((file) => extname(file) === '.html');
for (const page of pages) {
  const name = page.replace('.html', '');
  const html = readFileSync(join(site, page), 'utf8');

  if (/<script(?![^>]*\b(?:src=|type="application\/ld\+json"))/.test(html)) failures.push(`${page}: inline script`);
  if (/\son[a-z]+=["']/.test(html)) failures.push(`${page}: inline event handler`);
  for (const [tag, tagName] of html.matchAll(/<([a-z]+)\b[^>]*>/g)) {
    const url = /\b(?:src|href)="([^"#]*)"/.exec(tag)?.[1];
    if (!url || /^(mailto:|data:|\/$)/.test(url)) continue;
    if (/^https?:/.test(url)) {
      // Links and these <link> relations only name an address. Anything else would fetch from it.
      const names = tagName === 'a' || /rel="(canonical|author|publisher|image_src)"|itemprop=/.test(tag);
      if (!names) failures.push(`${page}: loads from another host: ${url}`);
      continue;
    }
    if (/^\//.test(url)) continue;
    resolves(site, url, page);
  }

  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt="[^"]/.test(tag)) failures.push(`${page}: image with no alt text: ${tag.slice(0, 60)}`);
  }

  const h1s = (html.match(/<h1\b/g) ?? []).length;
  if (h1s !== 1) failures.push(`${page}: expected one <h1>, found ${h1s}`);
  if (!/<title>[^<]{10,}<\/title>/.test(html)) failures.push(`${page}: title missing or too short`);
  if (!/<meta name="description" content="[^"]{40,}"/.test(html)) failures.push(`${page}: description missing or too short`);

  if (NOINDEX.has(name)) {
    if (!/<meta name="robots" content="noindex/.test(html)) failures.push(`${page}: should be noindex`);
    continue;
  }
  if (!/<meta name="robots" content="index, follow/.test(html)) failures.push(`${page}: not marked indexable`);
  const canonical = `${ORIGIN}/${CANONICAL_HOME.has(name) ? '' : name}`;
  if (!html.includes(`<link rel="canonical" href="${canonical}">`)) failures.push(`${page}: canonical is not ${canonical}`);
  for (const property of ['og:title', 'og:description', 'og:image', 'og:url']) {
    if (!html.includes(`property="${property}"`)) failures.push(`${page}: missing ${property}`);
  }
  if (!html.includes('name="twitter:card"')) failures.push(`${page}: missing twitter:card`);
  const ld = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)?.[1];
  try { JSON.parse(ld); } catch { failures.push(`${page}: structured data is missing or not valid JSON`); }
}

const sitemap = readFileSync(join(site, 'sitemap.xml'), 'utf8');
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
for (const page of pages) {
  const name = page.replace('.html', '');
  if (NOINDEX.has(name) || name === 'home') {
    if (listed.includes(`${ORIGIN}/${name}`)) failures.push(`sitemap.xml: should not list ${name}`);
  } else if (!listed.includes(`${ORIGIN}/${name === 'index' ? '' : name}`)) {
    failures.push(`sitemap.xml: missing ${name}`);
  }
}
if (!readFileSync(join(site, 'robots.txt'), 'utf8').includes(`Sitemap: ${ORIGIN}/sitemap.xml`)) failures.push('robots.txt: no Sitemap line');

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
  if (!NETWORK_SCRIPTS.has(script) && /\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(js)) failures.push(`${script}: network call outside ${[...NETWORK_SCRIPTS].join(' and ')}`);
  if (script === 'community.js' && /\b(?:https?|wss?):/.test(js)) failures.push(`${script}: reaches another host`);
  if (/location\.(replace|assign|href\s*=)/.test(js)) failures.push(`${script}: JavaScript redirect would hide pages from search`);
}

const policy = readFileSync(join(site, '_headers'), 'utf8');
for (const host of LIVE_HOSTS) {
  if (!policy.includes(host)) failures.push(`_headers: connect-src is missing ${host}`);
}
if (!/connect-src[^;]*'self'/.test(policy)) failures.push("_headers: connect-src is missing 'self'");

const shell = readFileSync(join(site, 'js', 'den.js'), 'utf8');
const list = /var PAGES = \[([^\]]+)\]/.exec(shell)[1].match(/'[^']+'/g).map((name) => name.slice(1, -1));
for (const name of list) resolves(site, `${name}.html`, 'PAGES in den.js');
for (const required of ['index.html', '404.html', '_headers', 'robots.txt', 'sitemap.xml', 'img/social-card.png']) resolves(site, required, 'site root');

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n${failures.length} problem(s) in ${checked} references.`);
  process.exit(1);
}
console.log(`${pages.length} pages, ${checked} local references, ${listed.length} sitemap URLs: PASS`);
