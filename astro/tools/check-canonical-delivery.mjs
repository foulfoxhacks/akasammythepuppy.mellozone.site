#!/usr/bin/env node
// Read-only post-deployment check. DNS/redirect rules live at Cloudflare, not in dist/.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { toolFetch } from './lib/http.mjs';

const SITE = 'https://akasammythepuppy.me';
const XML = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

export function assertIndexable(url, response, html) {
  assert.equal(response.status, 200, `${url}: canonical page must return 200`);
  assert.match(response.headers.get('content-type') || '', /text\/html/i);
  assert.equal(response.headers.get('x-robots-tag'), INDEX, `${url}: conflicting or missing X-Robots-Tag`);
  const metadata = new Map();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
      .map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4]]));
    const name = (attrs.name || '').toLowerCase();
    if (['robots', 'googlebot', 'bingbot'].includes(name)) {
      assert.ok(!metadata.has(name), `${url}: duplicate ${name} meta tags`);
      metadata.set(name, attrs.content);
    }
  }
  for (const name of ['robots', 'googlebot', 'bingbot']) {
    assert.equal(metadata.get(name), INDEX, `${url}: conflicting or missing ${name} meta tag`);
  }
}

const DISCOVERY_ENDPOINTS = ['/robots.txt', '/sitemap.xml', '/video-sitemap.xml', '/llms.txt', '/profile.json', '/.well-known/security.txt'];

export function assertRedirect(source, status, location) {
  assert.ok([301, 308].includes(status), `${source}: expected a permanent redirect, got ${status}`);
  const target = new URL(source);
  target.protocol = 'https:';
  target.host = new URL(SITE).host;
  target.port = '';
  assert.equal(location, target.href, `${source}: redirect must preserve path and query at the canonical origin`);
}

async function get(url, agent = 'Sammy-Canonical-Delivery-Check/1.0') {
  return toolFetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: { 'user-agent': agent }
  });
}

async function main() {
  const sitemap = await readFile(new URL('../dist/sitemap.xml', import.meta.url), 'utf8');
  assert.ok(sitemap.includes(XML), 'Build the site before running this check.');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.ok(urls.length >= 9, 'Missing canonical route inventory');
  assert.equal(new Set(urls).size, urls.length, 'Duplicate sitemap URLs');
  const failures = [];
  const check = async (label, run) => {
    try { await run(); console.log(`PASS ${label}`); }
    catch (error) {
      const message = `${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`;
      failures.push(`${label}: ${message}`);
      console.error(`FAIL ${label}: ${message}`);
    }
  };

  // Sequential and bounded: this is a small deployment smoke check, not a load test.
  for (const url of urls) {
    assert.equal(new URL(url).origin, SITE, 'Only canonical first-party sitemap URLs may be requested');
    // User-agent checks detect differential delivery; they do not impersonate
    // verified crawler IPs or prove the search engine has indexed a URL.
    for (const agent of ['Sammy-Canonical-Delivery-Check/1.0', 'Googlebot', 'bingbot']) {
      await check(`${url} (${agent})`, async () => {
        const response = await get(url, agent);
        assertIndexable(url, response, await response.text());
      });
    }
  }

  const paths = ['/', '/work/?source=canonical-check&value=a%2Fb', '/assets/images/site-logo-96.webp', '/robots.txt'];
  for (const origin of ['http://akasammythepuppy.me', 'http://www.akasammythepuppy.me', 'https://www.akasammythepuppy.me']) {
    for (const pathname of paths) {
      const url = `${origin}${pathname}`;
      await check(url, async () => {
        const response = await get(url);
        try { assertRedirect(url, response.status, response.headers.get('location')); }
        finally { await response.body?.cancel(); }
      });
    }
  }

  for (const pathname of DISCOVERY_ENDPOINTS) {
    await check(pathname, async () => {
      const response = await get(`${SITE}${pathname}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', pathname.endsWith('.xml') ? /xml/i : pathname.endsWith('.json') ? /application\/ld\+json/i : /text\/plain/i);
      const body = await response.text();
      assert.ok(body.trim(), 'Discovery endpoint must not be empty');
      if (pathname === '/robots.txt') {
        const supplied = await readFile(new URL('../public/robots.txt', import.meta.url), 'utf8');
        assert.equal(body.replaceAll('\r\n', '\n'), supplied.replaceAll('\r\n', '\n'), 'Live robots.txt must match supplied crawler policy');
      }
    });
  }
  if (failures.length) throw new Error(`${failures.length} live delivery check(s) failed.`);
  console.log(`Canonical delivery passed: ${urls.length} pages × 3 user agents with matching HTML/HTTP robots, 12 redirects, and ${DISCOVERY_ENDPOINTS.length} discovery endpoints.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
