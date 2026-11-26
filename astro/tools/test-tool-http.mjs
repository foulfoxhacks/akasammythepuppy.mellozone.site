// The Node tools' shared outbound client (tools/lib/http.mjs, on ametherian-http).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { toolFetch, siteFetch, isLocalPreview, useFetchForTests } from './lib/http.mjs';

const root = path.resolve(import.meta.dirname);
// Tools that call outside services. Each must go through toolFetch, never the global fetch.
export const MIGRATED = ['submit-indexnow.mjs', 'notify-live-indexing.mjs', 'poll-social-feed.mjs', 'poll-mellozone-blog.mjs',
  'search-console-watch.mjs', 'google-service-account.mjs', 'sync-published-media-kit.mjs', 'capture-project-media.mjs', 'publish-social-poller.mjs',
  'update-live-status.mjs', 'update-schema-vocabulary.mjs'];

// Tools that check the site itself, in production or on the local preview. They use siteFetch(base).
export const SITE_CHECKS = ['check-canonical-delivery.mjs', 'check-feed-delivery.mjs', 'check-revalidation.mjs',
  'served-translations.mjs', 'test-lighthouse.mjs'];

test('every tool that calls an outside service uses the shared client', async () => {
  for (const file of [...MIGRATED, ...SITE_CHECKS]) {
    const source = await fs.readFile(path.join(root, file), 'utf8');
    assert.match(source, /from '\.\/lib\/http\.mjs'/, `${file} imports the shared client`);
    assert.doesNotMatch(source, /(?<![.\w])fetch\(/, `${file} still calls the global fetch`);
  }
});

test('the default policy refuses loopback, private and metadata addresses before connecting', async () => {
  for (const url of ['http://127.0.0.1:8787/', 'http://localhost/', 'http://10.0.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/']) {
    await assert.rejects(toolFetch(url), (error) => error.code === 'AMETHERIAN_DESTINATION_BLOCKED' && typeof error.message === 'string', url);
  }
});

test('the test hook answers in place of the network and restores the real client', async () => {
  const restore = useFetchForTests(async (input) => new Response(`stand-in for ${input}`));
  assert.equal(await (await toolFetch('https://example.invalid/x')).text(), 'stand-in for https://example.invalid/x');
  restore();
  await assert.rejects(toolFetch('http://127.0.0.1/'), { code: 'AMETHERIAN_DESTINATION_BLOCKED' });
});

test('siteFetch uses the public-only client for a public origin', async () => {
  assert.equal(siteFetch('https://akasammythepuppy.me'), toolFetch);
  assert.equal(isLocalPreview('https://akasammythepuppy.me/'), false);
  for (const base of ['http://localhost:8787', 'http://127.0.0.1:8787/', 'http://[::1]:8787']) assert.equal(isLocalPreview(base), true, base);
});

test('the preview client reaches loopback, and still refuses private and metadata addresses', async () => {
  const server = http.createServer((request, response) => response.end(`${request.method} ${request.url}`));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const fetchSite = siteFetch(base);
    assert.equal(await (await fetchSite(new URL('/sitemap.xml', base))).text(), 'GET /sitemap.xml');
    const head = await fetchSite(base + '/', { method: 'HEAD', redirect: 'manual' });
    assert.equal(head.status, 200);
    for (const url of ['http://10.0.0.1/', 'http://169.254.169.254/latest/meta-data/']) {
      await assert.rejects(fetchSite(url), { code: 'AMETHERIAN_DESTINATION_BLOCKED' }, url);
    }
  } finally { server.close(); }
});

test('checkPublished sends the cache-control header Node fetch derived from cache: no-cache', async () => {
  const { checkPublished } = await import('./check-feed-delivery.mjs');
  const seen = [];
  const restore = useFetchForTests(async (input, init) => { seen.push(new Headers(init?.headers).get('cache-control')); throw new Error('stop'); });
  try { await assert.rejects(checkPublished('community', { waitMs: 0 }), /stop/); }
  finally { restore(); }
  assert.deepEqual(seen, ['max-age=0']);
});
