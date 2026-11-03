// Feed snapshots rendered into pages by the Worker, tested in the real Workers runtime.
//
// HTMLRewriter exists only in workerd, so this bundles the Worker the way wrangler does and runs
// it in Miniflare (shipped with wrangler) against the built pages in dist/, with an in-memory
// FEEDS namespace. The asset stand-in answers conditional requests the way the real asset layer
// does, so a Worker that forwarded a browser's If-None-Match would be caught serving a stale 304.

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import {
  SOCIAL_PLATFORMS,
  escapeHtml,
  renderCommunityCards,
  renderSocialGroup,
  renderSocialHome,
  socialUpdatedLabel
} from '../src/lib/feed-render.js';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const SITE = 'https://akasammythepuppy.me';
const require = createRequire(import.meta.url);
const { Miniflare, Response: WorkerResponse, convertV4MiniflareOptions } = createRequire(require.resolve('wrangler'))('miniflare');

// The runtime settings come from wrangler.jsonc. With nodejs_compat, wrangler leaves node:*
// imports (the Sentry SDK's) to workerd, and so does this bundle.
const wrangler = await fs.readFile(path.join(root, 'wrangler.jsonc'), 'utf8');
const compatibilityDate = wrangler.match(/"compatibility_date": "([^"]+)"/)[1];
const compatibilityFlags = JSON.parse(wrangler.match(/"compatibility_flags": (\[[^\]]*\])/)?.[1] ?? '[]');
const bundle = await build({
  entryPoints: [path.join(root, 'worker/src/worker.js')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  conditions: ['workerd', 'worker', 'browser'],
  external: compatibilityFlags.includes('nodejs_compat') ? ['node:*'] : [],
  write: false,
  logLevel: 'silent'
});
const script = bundle.outputFiles[0].text;

const builtFile = (pathname) => path.join(dist, ...pathname.split('/').filter(Boolean), ...(pathname.endsWith('/') ? ['index.html'] : []));
const builtEtag = (body) => `"built-${createHash('sha1').update(body).digest('hex').slice(0, 12)}"`;
const builtPage = async (pathname) => fs.readFile(builtFile(pathname), 'utf8');
const packaged = {
  social: JSON.parse(await fs.readFile(path.join(dist, 'assets/data/social-feed.json'), 'utf8')),
  community: JSON.parse(await fs.readFile(path.join(dist, 'assets/data/mellozone-blog.json'), 'utf8'))
};

async function assets(request) {
  const { pathname } = new URL(request.url);
  let body;
  try {
    body = await fs.readFile(builtFile(pathname));
  } catch {
    return new WorkerResponse('not found', { status: 404, headers: { 'content-type': 'text/html' } });
  }
  const etag = builtEtag(body);
  if (request.headers.get('if-none-match') === etag) return new WorkerResponse(null, { status: 304, headers: { etag } });
  const type = pathname.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8';
  return new WorkerResponse(request.method === 'HEAD' ? null : body, { headers: { 'content-type': type, etag, 'content-length': String(body.length) } });
}

const running = [];
after(() => Promise.all(running.map((mf) => mf.dispose())));

async function worker(entries = {}) {
  // Miniflare 5 takes a new options shape; it converts the documented v4 one.
  const options = convertV4MiniflareOptions({
    modules: true,
    script,
    compatibilityDate,
    compatibilityFlags,
    kvNamespaces: ['FEEDS'],
    serviceBindings: { ASSETS: assets },
    bindings: { SITE_ORIGIN: SITE }
  });
  const mf = new Miniflare({ ...options, logRequests: false });
  running.push(mf);
  const kv = await mf.getKVNamespace('FEEDS');
  for (const [key, value] of Object.entries(entries)) await kv.put(key, typeof value === 'string' ? value : JSON.stringify(value));
  return (pathname, init) => mf.dispatchFetch(`${SITE}${pathname}`, init);
}

const fresh = (name, change = (s) => s) => change({ ...structuredClone(packaged[name]), generatedAt: new Date(Date.now() - 1000).toISOString() });
const retitled = (title) => fresh('social', (s) => {
  const index = s.items.findIndex((item) => item.platform === 'tiktok');
  s.items[index] = { ...s.items[index], title, text: title };
  return s;
});

const HOME_OPEN = '<div aria-live="polite" class="social-feed-grid" data-feed-limit="3" data-feed-mode="one-per-source" data-social-feed="">';
const groupOpen = (html, platform) => html.match(new RegExp(`<div[^>]*data-feed-platform="${platform}"[^>]*data-social-feed=""[^>]*>`))?.[0];
const COMMUNITY_OPEN = '<div aria-live="polite" class="community-blog-grid" data-mellozone-blog="" data-static-community-feed="true">';
const LABEL_OPEN = '<p class="feed-updated" data-social-feed-updated="">';

test('the shared renderer reproduces exactly what the build put in the pages', async () => {
  const home = await builtPage('/');
  const work = await builtPage('/work/');
  const community = await builtPage('/community/');
  assert.ok(home.includes(renderSocialHome(packaged.social)));
  for (const platform of SOCIAL_PLATFORMS) assert.ok(work.includes(renderSocialGroup(packaged.social, platform)), platform);
  assert.ok(community.includes(renderCommunityCards(packaged.community)));
});

test('with nothing in KV every page is the built page, byte for byte, with its own ETag', async () => {
  const get = await worker();
  for (const pathname of ['/', '/work/', '/community/', '/about/']) {
    const response = await get(pathname);
    const body = await response.text();
    assert.equal(response.status, 200, pathname);
    assert.equal(body, await builtPage(pathname), pathname);
    assert.equal(response.headers.get('etag'), builtEtag(Buffer.from(body)), pathname);
  }
});

test('a social snapshot in KV is rendered into the home and work pages, and nowhere else', async () => {
  const snapshot = retitled('Rendered by the Worker at request time');
  const get = await worker({ 'feed:social': snapshot });

  const home = await (await get('/')).text();
  assert.ok(home.includes(`${HOME_OPEN}${renderSocialHome(snapshot)}</div>`), 'home cards');
  assert.ok(home.includes('Rendered by the Worker at request time'));

  const work = await (await get('/work/')).text();
  for (const platform of SOCIAL_PLATFORMS) {
    const open = groupOpen(work, platform);
    assert.ok(open && work.includes(`${open}${renderSocialGroup(snapshot, platform)}</div>`), platform);
  }
  assert.ok(work.includes(`${LABEL_OPEN}${escapeHtml(socialUpdatedLabel(snapshot))}</p>`), 'updated label');

  for (const pathname of ['/community/', '/about/']) {
    assert.equal(await (await get(pathname)).text(), await builtPage(pathname), `${pathname} must be untouched`);
  }
});

test('a community snapshot, with images linked from Mello Zone, is rendered into the community page', async () => {
  const snapshot = fresh('community', (s) => ({ ...s, items: s.items.map((item) => ({ ...item, image: 'https://mellozone.site/images/post.webp' })) }));
  const get = await worker({ 'feed:community': snapshot });
  const page = await (await get('/community/')).text();
  assert.ok(page.includes(`${COMMUNITY_OPEN}${renderCommunityCards(snapshot)}</div>`));
  assert.ok(page.includes('src="https://mellozone.site/images/post.webp"'));
  assert.equal(await (await get('/')).text(), await builtPage('/'), 'the home page has no community feed');
});

const liveLink = (html) => html.match(/<a\b[^>]*\bdata-live-hero(?:="")?[^>]*>/)?.[0] ?? '';
const isHidden = (tag) => /\shidden(?:="")?(?=[\s/>])/.test(tag);

test('a live snapshot shows the hero LIVE link and marks the hero, in every language', async () => {
  const live = { live: true, platform: 'twitch', channel: 'akasammythepuppy', title: 'Test stream', updatedAt: new Date(Date.now() - 1000).toISOString() };
  assert.ok(isHidden(liveLink(await builtPage('/'))), 'the built home page has the LIVE link hidden');

  const get = await worker({ 'feed:live': live });
  for (const pathname of ['/', '/es/', '/ja/']) {
    const html = await (await get(pathname)).text();
    assert.match(html, /<section\b[^>]*\bid="home"[^>]*\bdata-live="twitch"/, `${pathname}: hero marked live`);
    assert.ok(liveLink(html) && !isHidden(liveLink(html)), `${pathname}: LIVE link shown`);
  }
  for (const pathname of ['/about/', '/work/']) {
    assert.equal(await (await get(pathname)).text(), await builtPage(pathname), `${pathname} must be untouched`);
  }

  const offline = await worker({ 'feed:live': { ...live, live: false } });
  const home = await (await offline('/')).text();
  assert.doesNotMatch(home, /data-live="twitch"/);
  assert.ok(isHidden(liveLink(home)), 'offline: LIVE link hidden');
});

test('a snapshot that fails validation leaves the page exactly as built', async () => {
  const insecure = retitled('Should never appear');
  insecure.items[0].url = 'http://insecure.example/';
  const get = await worker({ 'feed:social': insecure });
  const home = await (await get('/')).text();
  assert.equal(home, await builtPage('/'));
  assert.ok(!home.includes('Should never appear'));
});

test('the page ETag follows the snapshot, and a browser holding the built page is never sent a stale 304', async () => {
  const built = await builtPage('/');
  const oldEtag = builtEtag(Buffer.from(built));
  const getA = await worker({ 'feed:social': retitled('Snapshot A') });
  const getB = await worker({ 'feed:social': retitled('Snapshot B') });

  const a = await getA('/');
  const etagA = a.headers.get('etag');
  assert.match(etagA, /^"built-[0-9a-f]{12}-[0-9a-f]{32}"$/);
  assert.notEqual(etagA, (await getB('/')).headers.get('etag'), 'different snapshots, different ETags');
  assert.equal(a.headers.get('content-length'), null);
  assert.equal(a.headers.get('cache-control'), 'public, no-cache, max-age=0, must-revalidate');

  const revalidated = await getA('/', { headers: { 'if-none-match': etagA } });
  assert.equal(revalidated.status, 304);
  assert.equal(revalidated.headers.get('etag'), etagA);
  assert.match(revalidated.headers.get('x-robots-tag'), /^index, follow/, 'a 304 keeps the indexable robots policy');

  const stale = await getA('/', { headers: { 'if-none-match': oldEtag } });
  assert.equal(stale.status, 200, 'the built ETag must not revalidate a page that now shows a newer feed');
  assert.ok((await stale.text()).includes('Snapshot A'));
});

test('HEAD answers with the snapshot ETag and no body', async () => {
  const get = await worker({ 'feed:social': retitled('Head check') });
  const head = await get('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.match(head.headers.get('etag'), /-[0-9a-f]{32}"$/);
  assert.equal(await head.text(), '');
});
