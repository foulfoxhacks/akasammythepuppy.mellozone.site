// Checks the things that keep the site working and indexable: every local reference resolves,
// nothing loads from an unexpected host, no page needs an inline script (the policy in
// site/_headers would block it), each page carries its search metadata, and no placeholder ID is
// left for Workers Builds to deploy.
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
// The two outside scripts AGENTS.md rule 21 allows. Every page loads the Cloudflare Web Analytics
// beacon, exactly once and with a real site token. Google AdSense loads on AD_PAGES only, and each
// of those has its own policy block in _headers.
const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const BEACON_TAG = /<script defer src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js" data-cf-beacon='\{"token": "[0-9a-f]{32}"\}'><\/script>/;
const BEACON_SOURCES = { 'script-src': 'https://static.cloudflareinsights.com', 'connect-src': 'https://cloudflareinsights.com' };
const AD_PAGES = new Map([['arcade.html', '/arcade']]);
const ADSENSE_LOADER = /^https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=(ca-pub-\d{16})$/;
const GOOGLE_AD_SOURCES = new Set(['https://*.googlesyndication.com', 'https://*.googletagservices.com', 'https://*.googleadservices.com', 'https://*.doubleclick.net', 'https://*.google.com', 'https://*.google', 'https://*.gstatic.com']);
const failures = [];
let checked = 0;

function resolves(from, reference, label) {
  checked += 1;
  const clean = reference.split('?')[0];
  // Internal links use clean URLs, so `about` means about.html.
  if (!existsSync(join(from, clean)) && !existsSync(join(from, `${clean}.html`))) failures.push(`${label}: missing ${reference}`);
}

// The ad page carries Google's loader once, async, and one slot with the same publisher ID and a
// real ad unit, filled by js/ads.js. Returns the publisher ID the loader may use.
function checkAds(page, html) {
  const loaders = [...html.matchAll(/<script\b[^>]*\bsrc="(https:\/\/pagead2\.googlesyndication\.com[^"]*)"[^>]*>/g)];
  const slots = [...html.matchAll(/<ins class="adsbygoogle"[^>]*>/g)].map(([tag]) => tag);
  const client = ADSENSE_LOADER.exec(loaders[0]?.[1] ?? '')?.[1];
  if (loaders.length !== 1 || !client || !/\basync\b/.test(loaders[0][0])) failures.push(`${page}: needs one async AdSense loader with a real publisher ID`);
  if (slots.length !== 1) failures.push(`${page}: expected one ad slot, found ${slots.length}`);
  else if (!slots[0].includes(`data-ad-client="${client}"`) || !/data-ad-slot="\d{6,12}"/.test(slots[0])) failures.push(`${page}: the ad slot needs the loader's publisher ID and a real ad unit`);
  if (!html.includes('<script src="js/ads.js"></script>')) failures.push(`${page}: does not load js/ads.js`);
  return client;
}

// AD_PAGES may carry ads; these are the ones that do, so only their paths may widen the policy.
const adPathsInUse = new Set();
const pages = readdirSync(site).filter((file) => extname(file) === '.html');
for (const page of pages) {
  const name = page.replace('.html', '');
  const html = readFileSync(join(site, page), 'utf8');

  if (/<script(?![^>]*\b(?:src=|type="application\/ld\+json"))/.test(html)) failures.push(`${page}: inline script`);
  if (/\son[a-z]+=["']/.test(html)) failures.push(`${page}: inline event handler`);
  const placeholders = [...new Set(html.match(/[A-Z_]*PLACEHOLDER[A-Z_]*/g) ?? [])];
  if (placeholders.length) failures.push(`${page}: fill in ${placeholders.join(', ')}`);
  if ((html.match(/cloudflareinsights/g) ?? []).length !== 1 || !BEACON_TAG.test(html)) failures.push(`${page}: needs exactly one Web Analytics beacon with a real token`);
  const hasAds = /adsbygoogle|googlesyndication|js\/ads\.js/.test(html);
  if (hasAds && !AD_PAGES.has(page)) failures.push(`${page}: ads are only allowed on ${[...AD_PAGES.keys()].join(', ')}`);
  if (hasAds && AD_PAGES.has(page)) adPathsInUse.add(AD_PAGES.get(page));
  const adClient = hasAds && AD_PAGES.has(page) ? checkAds(page, html) : null;
  for (const [tag, tagName] of html.matchAll(/<([a-z]+)\b[^>]*>/g)) {
    const url = /\b(?:src|href)="([^"#]*)"/.exec(tag)?.[1];
    if (!url || /^(mailto:|data:|\/$)/.test(url)) continue;
    if (/^https?:/.test(url)) {
      // Links and these <link> relations only name an address. Anything else would fetch from it.
      const names = tagName === 'a' || /rel="(canonical|author|publisher|image_src)"|itemprop=/.test(tag);
      const allowed = tagName === 'script' && (url === BEACON || (adClient && ADSENSE_LOADER.exec(url)?.[1] === adClient));
      if (!names && !allowed) failures.push(`${page}: loads from another host: ${url}`);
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

// Splits _headers into path blocks and checks the outside sources each policy names. Every policy
// that pages use allows the beacon. Google's ad hosts appear only in the blocks for AD_PAGES that
// carry an ad, which replace the site-wide policy and still allow no inline or eval'd script and no
// other host.
const blocks = new Map();
let blockPath = null;
for (const line of policy.split(/\r?\n/)) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (!/^\s/.test(line)) blocks.set((blockPath = line.trim()), []);
  else blocks.get(blockPath).push(line.trim());
}
const adPaths = adPathsInUse;
for (const [path, lines] of blocks) {
  const header = lines.find((line) => line.startsWith('Content-Security-Policy:'));
  if (!header || path === '/embed/*') continue; // the widget other sites frame loads nothing outside
  const csp = new Map(header.slice('Content-Security-Policy:'.length).split(';').map((part) => part.trim().split(/\s+/)).map(([directive, ...sources]) => [directive, sources]));
  for (const [directive, source] of Object.entries(BEACON_SOURCES)) {
    if (!csp.get(directive)?.includes(source)) failures.push(`_headers ${path}: ${directive} is missing ${source}`);
  }
  if (csp.get('frame-ancestors')?.join(' ') !== "'self'") failures.push(`_headers ${path}: frame-ancestors must stay 'self'`);
  const google = [...csp.values()].flat().filter((source) => /google|doubleclick|gstatic/.test(source));
  if (!adPaths.has(path)) {
    if (google.length) failures.push(`_headers ${path}: Google ad hosts are only allowed for a page that carries an ad (${[...AD_PAGES.values()].join(', ')})`);
    if (csp.get('script-src')?.join(' ') !== "'self' https://static.cloudflareinsights.com") failures.push(`_headers ${path}: script-src may add only the Web Analytics beacon`);
    continue;
  }
  if (!lines.includes('! Content-Security-Policy')) failures.push(`_headers ${path}: must detach the site-wide policy before replacing it`);
  for (const [directive, sources] of csp) {
    for (const source of sources) {
      const keyword = ["'self'", "'none'"].includes(source) || (source === "'unsafe-inline'" && directive === 'style-src') || (source === 'data:' && directive === 'img-src');
      if (!keyword && !GOOGLE_AD_SOURCES.has(source) && BEACON_SOURCES[directive] !== source) failures.push(`_headers ${path}: ${directive} allows ${source}`);
    }
  }
}
for (const [page, path] of AD_PAGES) {
  if (adPathsInUse.has(path) && !blocks.has(path)) failures.push(`_headers: ${page} has ads but no ${path} policy block`);
}
for (const script of readdirSync(join(site, 'js'))) {
  if (script === 'ads.js') continue;
  if (/adsbygoogle|googlesyndication/.test(readFileSync(join(site, 'js', script), 'utf8'))) failures.push(`${script}: only js/ads.js may touch the ad slot`);
}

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
