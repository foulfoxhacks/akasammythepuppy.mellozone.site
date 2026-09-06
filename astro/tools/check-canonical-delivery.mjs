#!/usr/bin/env node
// Read-only post-deployment check. DNS/redirect rules live at Cloudflare, not in dist/.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const SITE = 'https://akasammythepuppy.me';
const XML = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

export function assertRedirect(source, status, location) {
  assert.ok([301, 308].includes(status), `${source}: expected a permanent redirect, got ${status}`);
  const target = new URL(source);
  target.protocol = 'https:';
  target.host = new URL(SITE).host;
  target.port = '';
  assert.equal(location, target.href, `${source}: redirect must preserve path and query at the canonical origin`);
}

async function get(url) {
  return fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: { 'user-agent': 'Sammy-Canonical-Delivery-Check/1.0' }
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
    await check(url, async () => {
      const response = await get(url);
      try {
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type') || '', /text\/html/i);
        assert.equal(response.headers.get('x-robots-tag'), INDEX);
      } finally { await response.body?.cancel(); }
    });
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

  for (const pathname of ['/robots.txt', '/sitemap.xml', '/video-sitemap.xml', '/llms.txt', '/.well-known/security.txt']) {
    await check(pathname, async () => {
      const response = await get(`${SITE}${pathname}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', pathname.endsWith('.xml') ? /xml/i : /text\/plain/i);
      assert.ok((await response.text()).trim(), 'Discovery endpoint must not be empty');
    });
  }
  if (failures.length) throw new Error(`${failures.length} live delivery check(s) failed.`);
  console.log(`Canonical delivery passed: ${urls.length} pages, 12 origin/path redirects, and 5 discovery endpoints.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
