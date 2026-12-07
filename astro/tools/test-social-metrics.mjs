// The media kit endpoint and the site-clock job that fills it (worker/src/social-metrics.js),
// which replaced the social-poller Worker and its SOCIAL_POLLER binding.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {COMMIT_AFTER_MS, MEDIA_KIT_KEY, MEDIA_KIT_PATH, commitDaily, mediaKit, refreshMediaKit, refreshSocialMetrics, validSnapshot, withCounters} from '../worker/src/social-metrics.js';
import {SITE_JOBS} from '../worker/src/site-jobs.js';
import {TWITCH_ID} from '../worker/src/public-counters.js';

const date = new Date().toISOString();
const body = () => ({version: 1, generatedAt: date, platforms: Object.fromEntries(['instagram', 'tiktok', 'youtube', 'twitch', 'bluesky', 'x', 'github'].map((id) => [id, {metrics: {followers: {value: 0, sampledAt: date, current: true}}}]))});
const store = (initial = {}) => {
  const data = {...initial};
  return {data, get: async (key) => data[key] ?? null, put: async (key, value) => { data[key] = value; }};
};
const assets = (snapshot = body()) => ({fetch: async (request) => {
  assert.equal(new URL(request.url).pathname, '/assets/data/media-kit.json');
  return snapshot ? Response.json(snapshot) : new Response(null, {status: 404});
}});
const request = new Request('https://akasammythepuppy.me/api/social-poller/media-kit?url=https://untrusted.example', {headers: {authorization: 'private', cookie: 'private'}});

test('the endpoint serves the stored snapshot and says so', async () => {
  const response = await mediaKit(request, {FEEDS: store({[MEDIA_KIT_KEY]: JSON.stringify(body())}), ASSETS: assets()});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-metrics-source'), 'site');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  assert.deepEqual(await response.json(), body());
});

test('a missing, malformed or future snapshot falls back to the packaged one', async () => {
  for (const stored of [undefined, '{', JSON.stringify({version: 0}), JSON.stringify({...body(), generatedAt: '2100-01-01'})]) {
    const response = await mediaKit(request, {FEEDS: store(stored ? {[MEDIA_KIT_KEY]: stored} : {}), ASSETS: assets()});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-metrics-source'), 'saved-snapshot');
    assert.deepEqual(await response.json(), body());
  }
});

test('the endpoint supports HEAD, refuses writes, and fails plainly when both sources fail', async () => {
  assert.equal((await mediaKit(new Request(request.url, {method: 'POST'}), {})).status, 405);
  const head = await mediaKit(new Request(request.url, {method: 'HEAD'}), {FEEDS: store(), ASSETS: assets()});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await mediaKit(request, {FEEDS: store(), ASSETS: assets(null)})).status, 503);
});

test('values the page must not publish are refused or stripped', () => {
  const negative = body();
  negative.platforms.github.metrics.followers.value = -1;
  assert.throws(() => validSnapshot(negative), /snapshot_invalid/);
  const extra = body();
  extra.platforms.linkedin = {metrics: {}};
  extra.platforms.facebook = {metrics: {likes: {value: 3}}};
  const clean = validSnapshot(extra);
  assert.equal(clean.platforms.linkedin, undefined);
  assert.equal(clean.platforms.facebook.metrics.likes, undefined);
});

test('live Twitch counters are added when the counters are on, marked as third-party', async () => {
  const sent = [];
  const COUNTER_FETCH = async (url, init) => {
    sent.push({url: String(url), headers: new Headers(init?.headers)});
    if (String(url).includes('fxtwitter')) return new Response(null, {status: 503});
    return new Response(String(url).includes('followcount') ? '42' : `${TWITCH_ID} is offline`, {headers: {'content-type': 'text/plain'}});
  };
  const response = await mediaKit(request, {FEEDS: store({[MEDIA_KIT_KEY]: JSON.stringify(body())}), ASSETS: assets(), COUNTER_FETCH});
  const data = await response.json();
  assert.equal(data.platforms.twitch.metrics.followers.value, 42);
  assert.equal(data.platforms.twitch.metrics.viewers.value, 0);
  assert.equal(data.platforms.twitch.metrics.followers.source.kind, 'third_party_api');
  assert.equal(data.platforms.x.metrics.followers.value, 0, 'a failed X check leaves the stored value');
  assert.ok(sent.every((call) => !call.headers.get('cookie') && !call.headers.get('authorization')), 'nothing from the visitor is forwarded');
});

test('a stored counter that is newer and current is not replaced', () => {
  const data = body();
  const later = new Date(Date.now() + 1000).toISOString();
  data.platforms.twitch.metrics.followers = {value: 9, sampledAt: later, current: true};
  withCounters(data, 'twitch', {checkedAt: date, metrics: {followers: {value: 5, observedAt: date, source: {kind: 'third_party_api', url: 'https://decapi.me'}}}});
  assert.equal(data.platforms.twitch.metrics.followers.value, 9);
});

test('the hourly job is on the site clock and alternates its two halves', async () => {
  assert.deepEqual(SITE_JOBS.find((job) => job.name === 'social-metrics')?.everyMinutes, 60);
  assert.equal(SITE_JOBS.find((job) => job.name === 'social-poller-fast')?.everyMinutes, 5);
  assert.equal(SITE_JOBS.find((job) => job.name === 'social-poller-history')?.everyMinutes, 60);
  assert.equal(SITE_JOBS.find((job) => job.name === 'stratus-handoff-retention')?.everyMinutes, 15);
  assert.equal(await refreshSocialMetrics({}, Date.now()), 'No FEEDS storage on this Worker.');
});

test('a totals run stores a dated snapshot, keeps old numbers on failure, and leaks no token', async () => {
  const previous = body();
  previous.platforms.bluesky.metrics.followers = {value: 50, sampledAt: '2026-11-01T00:00:00.000Z', current: true};
  const feeds = store({[MEDIA_KIT_KEY]: JSON.stringify(previous)});
  const fetcher = async (url) => {
    if (String(url).includes('api.github.com/users/foulfoxhacks/repos')) return Response.json([]);
    if (String(url).includes('api.github.com')) return Response.json({login: 'foulfoxhacks', followers: 7, following: 1, public_repos: 0});
    return Response.json({error: 'down'}, {status: 500});
  };
  const now = Date.parse('2026-12-02T10:00:00.000Z');
  const line = await refreshMediaKit({FEEDS: feeds}, now, {fetcher, tokens: {instagram: 'PRIVATE'}, settings: {}});
  const saved = JSON.parse(feeds.data[MEDIA_KIT_KEY]);
  assert.equal(saved.polledAt, '2026-12-02');
  assert.equal(saved.generatedAt, new Date(now).toISOString());
  assert.equal(saved.platforms.github.metrics.followers.value, 7);
  assert.deepEqual(saved.platforms.bluesky.metrics.followers, {value: 50, sampledAt: '2026-11-01T00:00:00.000Z', current: false}, 'a failed refresh keeps the dated number, no longer current');
  assert.match(line, /GitHub App/);
  assert.doesNotMatch(feeds.data[MEDIA_KIT_KEY] + line, /PRIVATE/);
});

test('the daily commit writes the durable snapshot only when the committed one is old', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const now = Date.parse('2026-12-02T10:00:00.000Z');
  const committed = [];
  const answer = (committedAt) => async (url, init) => {
    const target = String(url);
    if (target.endsWith('/installation')) return Response.json({id: 1});
    if (target.endsWith('/access_tokens')) return Response.json({token: 'ghs_test', expires_at: new Date(now + 3600000).toISOString()});
    if (target.includes('/repositories/')) return Response.json({full_name: 'owner/site'});
    const query = JSON.parse(init.body);
    if (query.query.startsWith('mutation')) { committed.push(query.variables.input); return Response.json({data: {createCommitOnBranch: {commit: {oid: 'abcdef1234'}}}}); }
    return Response.json({data: {repository: {ref: {target: {oid: 'head'}}, file: {text: JSON.stringify({generatedAt: new Date(committedAt).toISOString()})}}}});
  };
  const {generateKeyPairSync} = await import('node:crypto');
  const pem = generateKeyPairSync('rsa', {modulusLength: 2048}).privateKey.export({type: 'pkcs8', format: 'pem'});
  const env = {GITHUB_APP_ID: '12345', GITHUB_APP_PRIVATE_KEY: pem};
  const snapshot = {...body(), polledAt: '2026-12-02'};
  snapshot.platforms.youtube.metrics.followers.value = 900;
  globalThis.fetch = answer(now - 3600000);
  assert.equal(await commitDaily(env, snapshot, now), 'Committed copy is recent.');
  globalThis.fetch = answer(now - COMMIT_AFTER_MS);
  assert.match(await commitDaily(env, snapshot, now), /Committed abcdef1/);
  assert.equal(committed.length, 1);
  assert.equal(committed[0].fileChanges.additions[0].path, MEDIA_KIT_PATH);
  const written = JSON.parse(Buffer.from(committed[0].fileChanges.additions[0].contents, 'base64').toString('utf8'));
  assert.equal(written.polledAt, '2026-12-02');
  assert.equal(written.platforms.youtube.metrics.followers.value, null, 'YouTube statistics never reach Git');
});
