import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from '../worker/src/worker.js';
import { CONSENT_REVISION } from '../worker/src/consent.js';

const SITE = 'https://akasammythepuppy.me';
// The cookie bar's record of a visitor who allowed marketing; the Worker forwards nothing without it.
const consentCookie = (categories, revision = CONSENT_REVISION) => `cc_cookie=${encodeURIComponent(JSON.stringify({ categories, revision }))}`;
const CONSENT = consentCookie(['necessary', 'analytics', 'marketing']);

function request(body, headers = {}) {
  return new Request(`${SITE}/api/meta/events`, {
    method: 'POST',
    headers: {
      origin: SITE,
      'content-type': 'application/json',
      'user-agent': 'worker-regression-test',
      cookie: CONSENT,
      ...headers
    },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
}

async function expectStatus(responsePromise, status) {
  const response = await responsePromise;
  assert.equal(response.status, status);
  return response;
}

const env = {
  ASSETS: {
    fetch: async (assetRequest) => {
      const pathname = new URL(assetRequest.url).pathname;
      if (pathname.endsWith('.css')) {
        return new Response('body{}', {
          headers: {
            'content-type': 'text/css',
            'cache-control': 'public, max-age=31536000, immutable'
          }
        });
      }
      return new Response('<!doctype html>', {
        status: pathname === '/missing/' ? 404 : 200,
        headers: { 'content-type': 'text/html' }
      });
    }
  }
};

const httpsRedirect = await worker.fetch(
  new Request('http://akasammythepuppy.me/about/?source=header-test'),
  env
);
assert.equal(httpsRedirect.status, 308);
assert.equal(
  httpsRedirect.headers.get('location'),
  'https://akasammythepuppy.me/about/?source=header-test'
);

const localDevelopmentPage = await worker.fetch(new Request('http://127.0.0.1:8787/about/'), env);
assert.equal(localDevelopmentPage.status, 200);

await expectStatus(worker.fetch(new Request(`${SITE}/api/meta/events`), env), 405);
const collector = await worker.fetch(new Request(`${SITE}/api/social-poller/collector/health`), {
  ...env,
  READ_LIMIT: {limit: async () => ({success: true})}
});
assert.equal(collector.status, 200);
assert.deepEqual(await collector.json(), {service: 'social-poller', version: '0.2.0', status: 'ok'});
await expectStatus(worker.fetch(request('{}', { origin: 'https://example.com' }), env), 403);
await expectStatus(worker.fetch(request('{}', { 'content-type': 'text/plain' }), env), 415);
await expectStatus(worker.fetch(request('{}', { dnt: '1' }), env), 204);
await expectStatus(worker.fetch(request('x'.repeat(12001)), env), 413);
await expectStatus(worker.fetch(request('{'), env), 400);

const eventTime = Math.floor(Date.now() / 1000);
const event = {
  event_name: 'ViewContent',
  event_time: eventTime,
  event_id: 'vc_worker_test_1234',
  event_source_url: `${SITE}/work/?fbclid=test-click-id`,
  custom_data: {
    content_name: 'Work',
    unsupported_private_field: 'must-not-pass'
  }
};

// Without marketing consent nothing is forwarded, whatever else the request carries.
for (const cookie of ['', consentCookie(['necessary', 'analytics']), consentCookie(['necessary', 'marketing'], CONSENT_REVISION + 1), 'cc_cookie=not-json']) {
  const refused = await worker.fetch(request(event, { cookie }), { ...env, META_CAPI_ACCESS_TOKEN: 'unit-test-secret' });
  assert.equal(refused.status, 204, cookie || 'no cookie');
  assert.equal(refused.headers.get('x-capi-status'), 'no-consent', cookie || 'no cookie');
}
// The browser script and the Worker read the same consent revision.
assert.match(await readFile(new URL('../public/assets/js/site-analytics.js', import.meta.url), 'utf8'), new RegExp(`CONSENT_REVISION = ${CONSENT_REVISION};`));

const unconfigured = await worker.fetch(request(event), env);
assert.equal(unconfigured.status, 204);
assert.equal(unconfigured.headers.get('x-capi-status'), 'not-configured');
assert.equal(unconfigured.headers.get('cache-control'), 'private, no-cache, max-age=0, must-revalidate');

let capturedPayload;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  assert.match(String(url), /^https:\/\/graph\.facebook\.com\/v25\.0\/1366628518782776\/events\?/);
  assert.match(String(url), /access_token=unit-test-secret/);
  capturedPayload = JSON.parse(init.body);
  return new Response(null, { status: 200 });
};
try {
  const response = await worker.fetch(request(event, {
    cookie: `_fbp=fb.1.123.test; ${CONSENT}`,
    referer: `${SITE}/`,
    'CF-Connecting-IP': '203.0.113.10'
  }), { ...env, META_CAPI_ACCESS_TOKEN: 'unit-test-secret' });
  assert.equal(response.status, 204);
} finally {
  globalThis.fetch = realFetch;
}

const sent = capturedPayload.data[0];
assert.equal(sent.event_name, event.event_name);
assert.equal(sent.event_id, event.event_id);
assert.equal(sent.action_source, 'website');
assert.equal(sent.event_source_url, event.event_source_url);
assert.equal(sent.referrer_url, `${SITE}/`);
assert.equal(sent.user_data.fbp, 'fb.1.123.test');
assert.match(sent.user_data.fbc, /^fb\.1\.[0-9]+\.test-click-id$/);
assert.equal(sent.custom_data.content_name, 'Work');
assert.equal('unsupported_private_field' in sent.custom_data, false);

let logged = '';
const realError = console.error;
console.error = value => { logged += String(value); };
globalThis.fetch = async () => new Response(JSON.stringify({
  error: {
    message: 'private@example.com must never be logged',
    type: 'OAuthException',
    code: 190,
    error_subcode: 463
  }
}), { status: 400, headers: { 'content-type': 'application/json' } });
try {
  await expectStatus(worker.fetch(request(event), { ...env, META_CAPI_ACCESS_TOKEN: 'unit-test-secret' }), 502);
} finally {
  globalThis.fetch = realFetch;
  console.error = realError;
}
assert.match(logged, /"code":190/);
assert.doesNotMatch(logged, /private@example\.com/);

const page = await worker.fetch(new Request(`${SITE}/about/`), env);
assert.equal(page.status, 200);
const csp = page.headers.get('content-security-policy');
assert.match(csp, /object-src 'none'/);
assert.match(csp, /frame-ancestors 'self'/);
assert.match(csp, /script-src 'self' 'sha256-/);
const scriptPolicy = csp.split(';').find(value => value.trim().startsWith('script-src'));
assert.doesNotMatch(scriptPolicy, /unsafe-inline|unsafe-eval|\*/);
assert.doesNotMatch(csp, /furryring|unsafe-hashes/, 'only the buttons page may run the webring widget');
// Cloudflare's edge injects a bot-detection script into every HTML page and copies the nonce from
// this header onto it; without one the browser refused it on every page. One fresh nonce per page
// response, in script-src only, and none on files that are not pages.
const withoutNonce = (policy) => policy.replace(/ 'nonce-[^']+'/, '');
const nonceOf = (policy) => (policy.match(/'nonce-([A-Za-z0-9+/=]+)'/) || [])[1];
assert.match(nonceOf(scriptPolicy) || '', /^[A-Za-z0-9+/]{22}==$/, 'a page carries a 128-bit nonce in script-src');
assert.equal(csp.match(/'nonce-/g).length, 1, 'the nonce appears once, in script-src');
const secondPage = await worker.fetch(new Request(`${SITE}/about/`), env);
assert.notEqual(nonceOf(secondPage.headers.get('content-security-policy')), nonceOf(csp), 'each page response gets its own nonce');
const stylesheetPolicy = (await worker.fetch(new Request(`${SITE}/assets/css/site.css`), env)).headers.get('content-security-policy') || '';
assert.doesNotMatch(stylesheetPolicy, /'nonce-/, 'files that are not pages carry no nonce');
// The Ko-fi and Discord panels in the corners of every page are frames from ko-fi.com and
// WidgetBot, and only frames: neither runs a script on the site itself.
const framePolicy = csp.split(';').find(value => value.trim().startsWith('frame-src'));
assert.match(framePolicy, / https:\/\/ko-fi\.com(?: |$)/, 'every page may frame the Ko-fi panel');
assert.match(framePolicy, / https:\/\/e\.widgetbot\.io(?: |$)/, 'every page may frame the Discord chat panel');
assert.doesNotMatch(scriptPolicy, /ko-fi|widgetbot/, 'the corner panels run no script on the site itself');
assert.doesNotMatch(framePolicy, /twitch/, 'only the live page may frame Twitch');
assert.doesNotMatch(csp, /googlesyndication|doubleclick/, 'only blog and changelog pages may load ads');
for (const route of ['/blog/', '/changelog/admin-suite/']) {
  const adPolicy = (await worker.fetch(new Request(`${SITE}${route}`), env)).headers.get('content-security-policy');
  for (const directive of ['script-src', 'frame-src', 'connect-src']) {
    assert.match(adPolicy.split(';').find(value => value.trim().startsWith(directive)), / https:\/\/\*\.googlesyndication\.com/, `${route} ${directive} allows AdSense`);
  }
  assert.doesNotMatch(adPolicy, /unsafe-inline'[^;]*script|'unsafe-eval'/, `${route} stays without unsafe script sources`);
}
// The Twitch player and chat on /live/, in every language, are frames from Twitch and nothing more.
for (const route of ['/live/', '/es/live/', '/zh-cn/live/']) {
  const livePolicy = (await worker.fetch(new Request(`${SITE}${route}`), env)).headers.get('content-security-policy');
  const liveFrames = livePolicy.split(';').find(value => value.trim().startsWith('frame-src'));
  assert.match(liveFrames, / https:\/\/player\.twitch\.tv https:\/\/www\.twitch\.tv/, `${route} may frame the Twitch player and chat`);
  assert.equal(withoutNonce(livePolicy.split(';').find(value => value.trim().startsWith('script-src'))), withoutNonce(scriptPolicy), `${route} runs no extra scripts`);
}
// The Discord panel is on every page, so /community/ gets the same policy as any other page.
for (const route of ['/community/', '/de/community/']) {
  const communityPolicy = (await worker.fetch(new Request(`${SITE}${route}`), env)).headers.get('content-security-policy');
  const communityFrames = communityPolicy.split(';').find(value => value.trim().startsWith('frame-src'));
  assert.match(communityFrames, / https:\/\/e\.widgetbot\.io/, `${route} may frame the Discord chat panel`);
  assert.equal(withoutNonce(communityPolicy.split(';').find(value => value.trim().startsWith('script-src'))), withoutNonce(scriptPolicy), `${route} runs no extra scripts`);
}

const buttonsPage = await worker.fetch(new Request(`${SITE}/buttons/`), env);
assert.equal(buttonsPage.status, 200);
const buttonsScriptPolicy = buttonsPage.headers.get('content-security-policy').split(';').find(value => value.trim().startsWith('script-src'));
assert.match(buttonsScriptPolicy, /https:\/\/furryring\.neocities\.org/);
assert.doesNotMatch(buttonsScriptPolicy, /unsafe-inline|unsafe-eval|\*/);
assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
assert.equal(page.headers.get('strict-transport-security'), 'max-age=63072000; includeSubDomains; preload');
assert.equal(page.headers.get('cache-control'), 'public, no-cache, max-age=0, must-revalidate');
assert.doesNotMatch(page.headers.get('cache-control'), /no-store/);
assert.equal(page.headers.get('vary'), 'Accept-Encoding');
assert.equal(page.headers.get('x-robots-tag'), 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');

const articlePage = await worker.fetch(new Request(`${SITE}/changelog/creator-site-foundation/`), env);
assert.equal(articlePage.status, 200);
assert.equal(articlePage.headers.get('x-robots-tag'), 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');

// Public archive pages remain live but are not independently indexed.
for (const route of ['/social/posts/', '/changelog/crawler-report/', '/social/videos/video-2026-12-16/']) {
  for (const method of ['GET', 'HEAD']) {
    const fake = {ASSETS: {fetch: async () => new Response(method === 'HEAD' ? null : '<html></html>', {headers:{'content-type':'text/html'}})}};
    const served = await worker.fetch(new Request(SITE + route, {method}), fake);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('x-robots-tag'), 'noindex, follow', route);
    const cached = {ASSETS: {fetch: async () => new Response(null, {status:304, headers:{etag:'"cached"', 'x-robots-tag':'index, follow'}})}};
    const revalidated = await worker.fetch(new Request(SITE + route, {method, headers:{'if-none-match':'"cached"'}}), cached);
    assert.equal(revalidated.status, 304);
    assert.equal(revalidated.headers.get('x-robots-tag'), 'noindex, follow', route);
  }
}

// Use the actual release inventory so a new canonical page cannot silently
// miss the Worker's indexable-path policy. Query strings must not change it.
const sitemap = await readFile(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
const unknownProject = await worker.fetch(new Request('https://akasammythepuppy.me/projects/not-a-published-project/'), env);
assert.equal(unknownProject.headers.get('x-robots-tag'), 'noindex, follow', 'Unknown project paths must not receive index directives');
// A translated page is noindex until its language is marked indexed in src/i18n/locales.mjs.
{
  const { LOCALES } = await import('../src/i18n/locales.mjs');
  for (const locale of LOCALES) {
    const translated = await worker.fetch(new Request(`https://akasammythepuppy.me${locale.prefix}/about/`), env);
    const expected = locale.status === 'indexed' ? page.headers.get('x-robots-tag') : 'noindex, follow';
    assert.equal(translated.headers.get('x-robots-tag'), expected, `${locale.prefix}/about/ (${locale.status})`);
  }
}
const published = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.ok(published.length >= 9);
for (const url of published) {
  for (const query of ['', '?source=regression']) {
    const result = await worker.fetch(new Request(url + query), env);
    assert.equal(result.headers.get('x-robots-tag'), page.headers.get('x-robots-tag'), url + query);
  }
  const failedAsset = { ASSETS: { fetch: async () => new Response('Not found', {status:404,headers:{'content-type':'text/html'}}) } };
  const missing = await worker.fetch(new Request(url), failedAsset);
  assert.equal(missing.headers.get('x-robots-tag'), 'noindex, follow', 'Missing canonical asset must not become a soft 404');
  for (const method of ['GET', 'HEAD']) for (const withContentType of [true, false]) {
    const cachedHeaders = { etag: '"published-revision"', 'x-robots-tag':'noindex, follow,noindex, follow' };
    if (withContentType) cachedHeaders['content-type'] = 'text/html';
    const revalidation = { ASSETS: { fetch: async () => new Response(null, {status:304,headers:cachedHeaders}) } };
    const cached = await worker.fetch(new Request(url + '?source=cached', {method,headers:{'if-none-match':'"published-revision"'}}), revalidation);
    assert.equal(cached.status, 304);
    assert.equal(cached.body, null);
    assert.equal(cached.headers.get('etag'), '"published-revision"');
    assert.equal(cached.headers.get('x-robots-tag'), page.headers.get('x-robots-tag'), `${method} ${url}: revalidation must retain indexability, even without Content-Type`);
  }
}

const missingPage = await worker.fetch(new Request(`${SITE}/missing/`), env);
assert.equal(missingPage.status, 404);
assert.equal(missingPage.headers.get('x-robots-tag'), 'noindex, follow');

const staticAsset = await worker.fetch(new Request(`${SITE}/assets/css/site-v18.min.css`), env);
assert.equal(staticAsset.status, 200);
assert.equal(staticAsset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
assert.equal(staticAsset.headers.get('x-robots-tag'), null);
assert.equal(staticAsset.headers.get('content-security-policy'), null);

// A moved address answers 301 with its replacement in every form an old link could take, keeps
// the query string, and never reaches the asset layer where it would be a 404.
for (const form of [
  '/blog/2026-10-24-life-update-after-moving/',
  '/blog/2026-10-24-life-update-after-moving',
  '/blog/2026-10-24-life-update-after-moving/index.html'
]) {
  const moved = await worker.fetch(new Request(`${SITE}${form}`), env);
  assert.equal(moved.status, 301, form);
  assert.equal(moved.headers.get('location'), `${SITE}/blog/life-update-after-streaming/`, form);
}
const movedWithQuery = await worker.fetch(new Request(`${SITE}/blog/2026-10-24-life-update-after-moving/?utm_source=discord`), env);
assert.equal(movedWithQuery.headers.get('location'), `${SITE}/blog/life-update-after-streaming/?utm_source=discord`);
const movedOverHttp = await worker.fetch(new Request('http://akasammythepuppy.me/blog/2026-10-24-life-update-after-moving/'), env);
assert.equal(movedOverHttp.status, 308, 'HTTPS is enforced before the move, so the 301 always names an https address');
const replacement = await worker.fetch(new Request(`${SITE}/blog/life-update-after-streaming/`), env);
assert.equal(replacement.status, 200);

console.log('Worker regression tests passed.');
