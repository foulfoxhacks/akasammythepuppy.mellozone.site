import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withSentry, createTransport } from '@sentry/cloudflare';
import { sentryOptions } from '../worker/src/sentry.js';

// The privacy policy says what a Worker error report holds (/privacy/, Hosting and security):
// what failed, the page address, and the user agent and time zone, never the IP address, cookies,
// other request headers, the query string or the body. These tests send real reports through a
// capturing transport, with every request timed, and hold both the error report and the timing
// span against that promise.
const ENV = { SENTRY_DSN: 'https://public@o0.ingest.us.sentry.io/1', SENTRY_TRACES_SAMPLE_RATE: '1' };
const SECRETS = ['secret-query', 'secret-cookie', '203.0.113.7', 'secret-header', 'secret-body'];
const visitorRequest = (method) => new Request('https://akasammythepuppy.me/about/?ref=secret-query', {
  method,
  ...(method === 'POST' ? { body: 'secret-body' } : {}),
  headers: {
    cookie: 'cc_cookie=secret-cookie',
    'cf-connecting-ip': '203.0.113.7',
    'x-forwarded-for': '203.0.113.7',
    'x-custom': 'secret-header',
    'user-agent': 'TestAgent/1.0',
    'content-type': 'text/plain'
  }
});
const failing = async () => { throw new Error('test failure in the Worker'); };
const succeeding = async () => new Response('ok');

// One capture for the whole file. The SDK keeps a client per isolate, and with several clients in
// one process, which client's transport receives a report depends on timing. A shared capture
// holds a report whichever client sends it.
const sent = [];
const transport = (options) => createTransport(options, async (request) => {
  sent.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body));
  return { statusCode: 200 };
});

// Runs one request through the wrapped handler and returns everything sent to Sentry. A report can
// reach the transport a moment after its flush is queued, so this waits for `awaited` if given.
async function report(env, fetch, awaited) {
  delete globalThis.__SENTRY_CLOUDFLARE_CLIENT__;
  sent.length = 0;
  const handler = withSentry((workerEnv) => ({ ...sentryOptions(workerEnv), transport }), { fetch });
  const pending = [];
  const ctx = { waitUntil: (promise) => pending.push(promise), passThroughOnException() {} };
  const outcome = handler.fetch(visitorRequest(fetch === failing ? 'POST' : 'GET'), env, ctx);
  if (fetch === failing) await assert.rejects(outcome, /test failure in the Worker/, 'the error still fails the request');
  else assert.equal(await (await outcome).text(), 'ok', 'the response is unchanged');
  // A span ends once its response body has been read, and its flush is queued with waitUntil.
  for (let settled = 0; settled < pending.length;) settled = (await Promise.all(pending)).length;
  for (const deadline = Date.now() + 5000; awaited && !awaited.test(sent.join('\n')) && Date.now() < deadline;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return sent.join('\n');
}

// First, so that no report from another test can still be on its way.
test('nothing is reported without SENTRY_DSN', async () => {
  assert.equal(await report({}, failing), '');
  assert.equal(await report({}, succeeding), '');
});

test('a Worker error report keeps the error and page address, and nothing identifying', async () => {
  const body = await report(ENV, failing, /"type":"event"/);
  assert.match(body, /"type":"event"/);
  assert.match(body, /test failure in the Worker/);
  assert.match(body, /akasammythepuppy\.me\/about\//);
  for (const secret of SECRETS) assert.ok(!body.includes(secret), `an error report must not contain ${secret}`);
});

// The SDK sends timing as a streamed span or as a transaction, and CI has seen both from the same
// commit. The two lay the address out differently and carry the same promise.
test('a timed request keeps the page address and user agent, and nothing identifying', async () => {
  const body = await report(ENV, succeeding, /"type":"(?:span|transaction)"/);
  assert.match(body, /"type":"(?:span|transaction)"/);
  assert.match(body, /"url\.full":(?:\{"value":)?"https:\/\/akasammythepuppy\.me\/about\/"/, 'the address loses its query string');
  assert.match(body, /TestAgent\/1\.0/, 'the policy discloses the user agent the SDK always adds');
  for (const secret of SECRETS) assert.ok(!body.includes(secret), `a timing report must not contain ${secret}`);
});

test('browsers load the pinned reporter only after Analytics consent, and may send to its origin', async () => {
  const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const { devDependencies } = JSON.parse(await read('package.json'));
  const analytics = await read('public/assets/js/site-analytics.js');
  const library = `/assets/vendor/sentry/${devDependencies['@sentry/browser']}/sentry.min.js`;
  assert.ok(analytics.includes(`const SENTRY_LIBRARY = '${library}';`), 'site-analytics.js loads the pinned @sentry/browser build');
  assert.ok((await read(`public${library}`)).length > 0, 'run tools/build-sentry-browser.mjs after changing @sentry/browser');
  await read(`public${library.replace('sentry.min.js', 'LICENSE')}`);
  const loader = analytics.slice(analytics.indexOf('const loadAnalytics'), analytics.indexOf('const loadMeta'));
  assert.match(loader, /if \(!allowed\('analytics'\)/, 'Analytics providers load only after consent');
  assert.ok(analytics.includes("const METRICOOL_PIXEL_URL = 'https://tracker.metricool.com/c3po.jpg?hash=d3632bf973602757368f50d6bce70b94';"), 'the supplied Metricool pixel URL is pinned');
  assert.match(analytics, /const CONSENT_REVISION = 4;/, 'adding a tracking provider requires fresh consent');
  assert.ok(loader.includes('const metricoolPixel = new Image(1, 1);') && loader.includes('metricoolPixel.src = METRICOOL_PIXEL_URL;'), 'Metricool is fetched only inside the Analytics-consent loader');
  assert.match(loader, /sentry\.src = SENTRY_LIBRARY/);
  for (const off of ['userInfo: false', 'cookies: false', 'httpHeaders: { request: false, response: false }', 'httpBodies: []', 'urlQueryParams: false']) {
    assert.ok(loader.includes(off), `the browser reporter keeps ${off}`);
  }
  const dsn = analytics.match(/const SENTRY_DSN = '([^']+)'/)[1];
  assert.ok((await read('wrangler.jsonc')).includes(`"SENTRY_DSN": "${dsn}"`), 'the browser and the Worker report to one project');
  const policy = await read('worker/src/content-security-policy.js');
  assert.match(policy, /"img-src 'self' data: blob: https:"/, 'the image-only Metricool pixel is covered by the existing HTTPS image policy');
  assert.match(policy.match(/connect-src[^`]*/)[0], new RegExp(` ${new URL(dsn).origin.replace(/\./g, '\\.')}( |$)`));
});

test('production binds the DSN and local previews blank it', async () => {
  const wrangler = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const scripts = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).scripts;
  assert.match(wrangler, /"SENTRY_DSN": "https:\/\/[0-9a-f]+@o\d+\.ingest\.us\.sentry\.io\/\d+"/);
  assert.match(wrangler, /"compatibility_flags": \["nodejs_compat"\]/, 'the SDK needs AsyncLocalStorage');
  assert.match(scripts.preview, /--var SENTRY_DSN:$/, 'npm run preview must never report to Sentry');
  assert.match(scripts.preview, /--route "localhost\/\*" --route "127\.0\.0\.1\/\*"/, 'preview keeps its route overrides');
});
