import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {FEEDS, PROJECT_ROOT, PUBLIC_ROOT, assetPath, digest} from './feed-contract.mjs';
import {siteFetch} from './lib/http.mjs';
import {socialHomePlatforms} from '../src/lib/feed-render.js';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll("'", '&#39;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function visibleItems(name, data) {
  if (name === 'live') return [];
  assert.ok(Array.isArray(data.items) && data.items.length, `${name}: empty/missing feed`);
  return name === 'community' ? data.items.slice(0, 3)
    // The page renders the newest post of each platform in the home row (renderSocialHome), since
    // the page-flow rework of 2026-12-01; since 2026-12-05 that row holds only shown platforms.
    : socialHomePlatforms(data).map(platform => data.items.find(item => item.platform === platform)).filter(Boolean);
}
export function verifyRendered(name, data, html) {
  if (name === 'live') {
    assert.ok(html.includes(`data-live-state="${data.live?'live':'offline'}"`),'Live page status differs from its public snapshot');
    if(data.live) assert.ok(html.includes('BroadcastEvent') && html.includes('VideoObject'),'Live notifications require eligible broadcast markup');
  }
  for (const item of visibleItems(name, data)) {
    assert.ok(html.includes(`href="${escape(item.url)}"`), `${name}: missing initial-HTML article ${item.url}`);
    assert.ok(html.includes(escape(item.title || item.text)), `${name}: article title missing from initial HTML`);
  }
  if (name === 'community') assert.ok(html.includes('data-static-community-feed'), 'Community feed must be build-rendered');
  if (name === 'social') {
    // The label used to read "Feed refreshed <generatedAt>", and generatedAt only moves when the
    // content moves. A fortnight with no new posts and a poller that had stopped running printed
    // the same sentence, so the page reassured visitors about a pipeline that was dead.
    const label = html.match(/<p\b[^>]*\bdata-social-feed-updated(?:="")?[^>]*>([\s\S]*?)<\/p>/i)?.[1]?.trim() ?? null;
    assert.notEqual(label, null, 'social: the feed label paragraph is missing from the rendered page');
    assert.ok(!/refresh/i.test(label), `social: the feed label must not claim a refresh it cannot evidence ("${label}")`);
    if (data.items.some(item => item.published)) assert.match(label, /^Latest post /, 'social: the label must lead with when Sammy last posted');
    if (data.polledAt) assert.match(label, /feed checked /, 'social: a recorded poll must be shown as the date the feed was checked');
  }
}
export async function checkFeed(name, mode, {publicRoot = PUBLIC_ROOT, buildRoot = path.join(PROJECT_ROOT,'dist')} = {}) {
  const config = FEEDS[name];
  assert.ok(config, `Unknown feed ${name}`);
  const bytes = await fs.readFile(path.join(publicRoot, config.file));
  const data = JSON.parse(bytes);
  if (name === 'live') assert.equal(typeof data.live, 'boolean', 'Live status requires a boolean');
  else for (const item of visibleItems(name, data)) {
    assert.equal(new URL(item.url).protocol, 'https:', 'Feed links must use HTTPS');
    if (item.image) {
      await fs.access(assetPath(item.image, publicRoot));
      assert.ok(item.imageWidth > 0 && item.imageHeight > 0, 'Cached images require dimensions');
    }
  }
  if (mode === 'source' || mode === 'health') {
    const receipt = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT,'.astro/feed-checks',`${name}.json`), 'utf8'));
    assert.equal(receipt.sha256, digest(bytes), `${name}: poll did not check the current public source`);
    const age = Date.now() - Date.parse(receipt.checkedAt);
    assert.ok(age >= -60000 && age < 2 * 60 * 60 * 1000, `${name}: missing recent refresh evidence`);
    if (mode === 'health') {
      // Say what is degraded. "See the poll log" meant opening a workflow run that had already
      // scrolled past, so a source serving its cache week after week read as a one-line warning.
      const failing = Object.entries(data.sources || {})
        .filter(([, source]) => !source.ok || !source.configured)
        .map(([platform, source]) => `${platform}: ${source.error || (source.configured ? 'failed' : 'not configured')}`);
      assert.equal(receipt.healthy, true, `${name}: upstream refresh is degraded — ${[...failing, ...(receipt.concerns || [])].join('; ') || receipt.detail || 'see the poll log'}`);
    }
  }
  if (mode === 'built') {
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(buildRoot,config.file),'utf8')),data,`${name}: build contains a different snapshot`);
    verifyRendered(name,data,await fs.readFile(path.join(buildRoot,config.page,'index.html'),'utf8'));
    for (const item of visibleItems(name,data)) if(item.image) await fs.access(assetPath(item.image, buildRoot));
  }
  return {config,data};
}
// Node's fetch turned `cache: 'no-cache'` into this request header; ametherian-http keeps no cache,
// so the header is sent explicitly and the request on the wire is unchanged.
const NO_CACHE = Object.freeze({'cache-control':'max-age=0'});
export async function checkPublished(name, {origin = 'https://akasammythepuppy.me', waitMs = 240000} = {}) {
  const fetchSite = siteFetch(origin);
  const {config,data} = await checkFeed(name,'local');
  const deadline = Date.now() + waitMs;
  do {
    try {
      const response = await fetchSite(new URL(config.file,origin),{headers:NO_CACHE,signal:AbortSignal.timeout(15000)});
      assert.equal(response.status,200,`${name}: public feed status`);
      assert.deepEqual(await response.json(),data,`${name}: waiting for published snapshot`);
      const page = await fetchSite(new URL(config.page,origin),{headers:NO_CACHE,signal:AbortSignal.timeout(15000)});
      assert.equal(page.status,200,`${name}: public page status`);
      verifyRendered(name,data,await page.text());
      console.log(`[feed-check] ${name}: public data and initial HTML verified`);
      return;
    } catch(error) {
      if(Date.now() >= deadline) throw error;
      console.log(`[feed-check] ${name}: waiting for Cloudflare Git deployment`);
      await new Promise(resolve=>setTimeout(resolve,15000));
    }
  } while(true);
}
if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode='built',selection='all'] = process.argv.slice(2);
  assert.ok(['built','source','health','live'].includes(mode),'Unknown validation mode');
  for(const name of selection === 'all' ? Object.keys(FEEDS) : [selection]) {
    if(mode === 'live') await checkPublished(name);
    else {await checkFeed(name,mode);console.log(`[feed-check] ${name}: ${mode} passed`);}
  }
}
