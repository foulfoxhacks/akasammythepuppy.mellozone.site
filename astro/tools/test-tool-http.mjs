// The Node tools' shared outbound client (tools/lib/http.mjs, on ametherian-http).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { toolFetch, useFetchForTests } from './lib/http.mjs';

const root = path.resolve(import.meta.dirname);
// Tools that call outside services. Each must go through toolFetch, never the global fetch.
export const MIGRATED = ['submit-indexnow.mjs', 'notify-live-indexing.mjs', 'poll-social-feed.mjs', 'poll-mellozone-blog.mjs',
  'search-console-watch.mjs', 'google-service-account.mjs', 'sync-published-media-kit.mjs', 'capture-project-media.mjs', 'publish-social-poller.mjs',
  'update-live-status.mjs', 'update-schema-vocabulary.mjs'];

test('every tool that calls an outside service uses the shared client', async () => {
  for (const file of MIGRATED) {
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
