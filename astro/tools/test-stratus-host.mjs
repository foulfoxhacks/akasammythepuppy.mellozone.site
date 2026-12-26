// Stratus Social is answered by this Worker on its own host (worker/src/stratus-host.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/worker.js';
import { collectorBinding, stratusEnv, STRATUS_HOST } from '../worker/src/stratus-host.js';

const assets = {fetch: async (request) => new URL(request.url).pathname === '/stratus-logo.png'
  ? new Response('png', {headers: {'content-type': 'image/png'}}) : new Response('missing', {status: 404})};
const env = {ASSETS: assets, SITE_ORIGIN: 'https://akasammythepuppy.me'};
const ctx = {waitUntil() {}, passThroughOnException() {}};
const get = (path) => worker.fetch(new Request(`https://${STRATUS_HOST}${path}`), env, ctx);

test('the Stratus host gets Stratus pages and headers, not the creator site', async () => {
  const health = await get('/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).service, 'stratus-social');
  const platforms = await get('/v1/platforms');
  assert.equal(platforms.status, 200);
  assert.equal(platforms.headers.get('access-control-allow-origin'), '*');
  const docs = await get('/docs/');
  assert.equal(docs.status, 200);
  assert.match(await docs.text(), /Stratus Social/);
  assert.match(docs.headers.get('x-robots-tag'), /^index, follow/);
  assert.equal((await get('/docs')).status, 308);
  const logo = await get('/stratus-logo.png');
  assert.equal(logo.headers.get('content-type'), 'image/png');
});

test('the collector binding only reaches /health and /v1/* of the collector', async () => {
  const collector = collectorBinding({});
  assert.equal((await collector.fetch(new Request('https://creator-social.internal/api/social-poller/collector/admin'))).status, 404);
  assert.equal((await collector.fetch(new Request('https://creator-social.internal/other/v1/x'))).status, 404);
  const limited = stratusEnv({ASSETS: assets});
  assert.equal((await limited.STRATUS_READ_LIMIT.limit({key: 'x'})).success, true);
});

test('Stratus paths are not answered on the creator host', async () => {
  const response = await worker.fetch(new Request('https://akasammythepuppy.me/v1/platforms'), env, ctx);
  const body = await response.text();
  assert.doesNotMatch(body, /"platforms"/);
  assert.notEqual(response.headers.get('access-control-allow-origin'), '*');
});
