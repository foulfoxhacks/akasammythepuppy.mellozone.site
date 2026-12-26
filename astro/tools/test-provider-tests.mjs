// Offline tests for the Platform integrations Test button (worker/src/provider-tests.js). Every
// request goes to a stub that fails the test on any host the provider does not own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { latestChecks, recordChecks, runProviderTest, testProvider, testableProviders } from '../worker/src/provider-tests.js';

const root = path.resolve(import.meta.dirname, '..');
const NOW = Date.parse('2026-12-10T12:00:00.000Z');
const CANARY = 'canary-private-token-value';

function d1() {
  const db = new DatabaseSync(':memory:');
  return {
    raw: db,
    async batch(statements) { const results = []; for (const statement of statements) results.push(await statement.run()); return results; },
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({results: statement.all(...args)}),
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}
async function migratedDb() {
  const db = d1();
  db.raw.exec(await fs.readFile(path.join(root, 'migrations/0009_integration_checks.sql'), 'utf8'));
  return db;
}
const kv = () => ({get: async () => null, put: async () => {}, delete: async () => {}});

function stub(hosts, answer) {
  const seen = [];
  const fetcher = async (url, init = {}) => {
    const target = new URL(url);
    assert.ok(hosts.includes(target.host), `unexpected host ${target.host}`);
    assert.ok(init.signal, 'every request has a timeout');
    seen.push({url: target.href, headers: init.headers ?? {}});
    return answer(target, init);
  };
  return {fetcher, seen};
}
const jsonReply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

test('only implemented providers with an adapter can be tested', async () => {
  const ids = testableProviders();
  for (const id of ['tiktok', 'twitch', 'instagram', 'kick', 'youtube', 'bluesky', 'github', 'google', 'discord']) assert.ok(ids.includes(id), id);
  assert.ok(ids.includes('facebook'));
  assert.ok(!ids.includes('x') && !ids.includes('custom-oauth'));
  const { INTEGRATION_REGISTRY } = await import('../worker/src/integration-registry.js');
  assert.deepEqual(ids, INTEGRATION_REGISTRY.filter((provider) => provider.status === 'implemented').map((provider) => provider.id),
    'the console offers a Test button on every implemented provider (admin/src/lib/integrations.js), so each needs an adapter');
  assert.deepEqual(await testProvider({}, 'x'), {error: 'That integration has no test.'});
  assert.deepEqual(await testProvider({}, 'nope'), {error: 'That integration has no test.'});
});

test('a connection test checks credentials, grant, scopes and the account, sending the token only to the platform', async () => {
  const env = {TWITCH_CLIENT_ID: 'client-id-value', TWITCH_CLIENT_SECRET: CANARY, ADMIN_GRANTS: kv()};
  const {fetcher, seen} = stub(['api.twitch.tv'], () => jsonReply({data: [{login: 'akasammythepuppy'}]}));
  const grantFor = async () => ({grant: {accessToken: CANARY, scopes: ['moderator:read:followers'], expiresAt: '2026-12-10T16:00:00.000Z'}});
  const result = await testProvider(env, 'twitch', {now: NOW, fetcher, grantFor});
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.map((check) => `${check.id}:${check.status}`), ['credentials:pass', 'grant:pass', 'scopes:pass', 'identity:pass']);
  assert.match(result.checks[3].detail, /Signed in as akasammythepuppy/);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].headers.authorization, `Bearer ${CANARY}`);
  assert.equal(seen[0].headers['Client-Id'], 'client-id-value');
  assert.doesNotMatch(JSON.stringify(result), new RegExp(CANARY), 'no credential in the result');
});

test('a connection test reports a missing grant, a missing scope and the wrong account in plain words', async () => {
  const env = {TIKTOK_CLIENT_KEY: 'k', TIKTOK_CLIENT_SECRET: 's'};
  const none = await testProvider(env, 'tiktok', {now: NOW, fetcher: async () => assert.fail('no request without a grant'), grantFor: async () => ({error: 'refresh_failed'})});
  assert.equal(none.ok, false);
  assert.deepEqual(none.checks.map((check) => check.status), ['pass', 'fail', 'skip', 'skip']);
  assert.match(none.checks[1].detail, /refused to refresh it: reconnect/);

  const {fetcher} = stub(['open.tiktokapis.com'], () => jsonReply({data: {user: {username: 'someone_else'}}}));
  const wrong = await testProvider(env, 'tiktok', {now: NOW, fetcher, grantFor: async () => ({grant: {accessToken: 't', scopes: ['user.info.basic']}})});
  assert.equal(wrong.checks.find((check) => check.id === 'scopes').status, 'fail');
  assert.match(wrong.checks.find((check) => check.id === 'scopes').detail, /user\.info\.stats/);
  assert.match(wrong.checks.find((check) => check.id === 'identity').detail, /belongs to someone_else/);
  assert.match(wrong.checks.find((check) => check.id === 'grant').detail, /does not expire/);

  const blank = await testProvider({}, 'kick', {now: NOW, fetcher: async () => assert.fail(), grantFor: async () => ({error: 'not_connected'})});
  assert.match(blank.checks[0].detail, /not set on the Worker/);
});

test('the Instagram test checks the linked account by its ID; the Facebook test passes with whoever signed in', async () => {
  const env = {INSTAGRAM_LOGIN_CLIENT_ID: 'meta', INSTAGRAM_LOGIN_CLIENT_SECRET: CANARY, FACEBOOK_CLIENT_ID: 'fb', FACEBOOK_CLIENT_SECRET: CANARY};
  const instagram = stub(['graph.facebook.com'], () => jsonReply({id: '17800000000000000', username: 'akasammythepuppy'}));
  const ig = await testProvider(env, 'instagram', {now: NOW, fetcher: instagram.fetcher, grantFor: async () => ({grant: {accessToken: CANARY, scopes: ['instagram_basic', 'pages_show_list', 'pages_read_engagement'], accountId: '17800000000000000', pageId: '222'}})});
  assert.equal(ig.ok, true);
  assert.match(instagram.seen[0].url, /\/17800000000000000\?fields=id,username/);
  const facebook = stub(['graph.facebook.com'], () => jsonReply({id: '5550001', name: 'Sammy J'}));
  const fb = await testProvider(env, 'facebook', {now: NOW, fetcher: facebook.fetcher, grantFor: async () => ({grant: {accessToken: CANARY, scopes: ['public_profile'], accountId: '5550001'}})});
  assert.equal(fb.ok, true);
  assert.deepEqual(fb.checks.map((check) => `${check.id}:${check.status}`), ['credentials:pass', 'grant:pass', 'scopes:pass', 'identity:pass']);
  assert.doesNotMatch(JSON.stringify([ig, fb]), new RegExp(CANARY));
});

test('a failing request becomes a status code, and a thrown error is scrubbed and capped', async () => {
  const env = {INSTAGRAM_LOGIN_CLIENT_ID: 'i', INSTAGRAM_LOGIN_CLIENT_SECRET: 's'};
  const grantFor = async () => ({grant: {accessToken: CANARY, scopes: ['instagram_basic', 'pages_show_list', 'pages_read_engagement'], accountId: '17800000000000000'}});
  const refused = await testProvider(env, 'instagram', {now: NOW, grantFor, fetcher: stub(['graph.facebook.com'], () => jsonReply({error: {message: CANARY}}, 401)).fetcher});
  assert.match(refused.checks.at(-1).detail, /answered 401/);
  const thrown = await testProvider(env, 'instagram', {now: NOW, grantFor, fetcher: async () => { throw new Error(`boom access_token=${CANARY} ${'x'.repeat(400)}`); }});
  const detail = thrown.checks.at(-1).detail;
  assert.ok(detail.length <= 200);
  assert.doesNotMatch(detail, new RegExp(CANARY));
  assert.doesNotMatch(JSON.stringify([refused, thrown]), new RegExp(CANARY));
});

test('public providers read only their public endpoints', async () => {
  const bluesky = await testProvider({}, 'bluesky', {now: NOW, fetcher: stub(['public.api.bsky.app'], (url) => {
    assert.equal(url.searchParams.get('actor'), 'akasammythepuppy.me');
    return jsonReply({handle: 'akasammythepuppy.me', postsCount: 42});
  }).fetcher});
  assert.equal(bluesky.ok, true);
  assert.match(bluesky.checks[0].detail, /@akasammythepuppy\.me is public, 42 posts/);

  const youtube = await testProvider({ADMIN_GRANTS: kv()}, 'youtube', {now: NOW, fetcher: stub(['www.youtube.com'], () => new Response('<feed><entry></entry><entry></entry></feed>')).fetcher});
  assert.equal(youtube.ok, true, 'a missing optional key is a skip, not a failure');
  assert.deepEqual(youtube.checks.map((check) => `${check.id}:${check.status}`), ['feed:pass', 'statistics key:skip']);
});

test('Keys-group providers check their credentials without a request', async () => {
  const none = await testProvider({ADMIN_GRANTS: kv()}, 'discord', {now: NOW, fetcher: async () => assert.fail()});
  assert.equal(none.ok, false);
  assert.match(none.checks[0].detail, /Missing: Client ID, Client secret, Your Discord user ID/);
  const set = await testProvider({ADMIN_GRANTS: kv(), GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', GOOGLE_ADMIN_EMAIL: 'c'}, 'google', {now: NOW, fetcher: async () => assert.fail()});
  assert.equal(set.ok, true);
  assert.deepEqual(set.checks.map((check) => check.status), ['pass', 'skip']);
  const github = await testProvider({}, 'github', {now: NOW, app: async () => ({error: 'Scheduled publishing isn’t set up yet.'})});
  assert.deepEqual(github.checks.map((check) => `${check.id}:${check.status}`), ['app:fail']);
});

test('runs are stored in order, read back newest per provider, kept 30 days, and rate limited', async () => {
  const db = await migratedDb();
  const env = {SITE_DB: db};
  const fetcher = stub(['public.api.bsky.app'], () => jsonReply({handle: 'akasammythepuppy.me'})).fetcher;
  const old = await testProvider(env, 'bluesky', {now: NOW - 31 * 86400000, fetcher});
  assert.equal(await recordChecks(db, old), 'Stored.');
  const first = await runProviderTest(env, 'bluesky', {now: NOW, fetcher});
  assert.equal(first.stored, 'Stored.');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM integration_checks').get().n, 1, 'the 31-day-old run is gone');
  assert.equal((await runProviderTest(env, 'bluesky', {now: NOW + 5000, fetcher})).status, 429);
  await runProviderTest(env, 'bluesky', {now: NOW + 60000, fetcher});
  await runProviderTest(env, 'discord', {now: NOW + 60000});
  const latest = await latestChecks(db);
  assert.deepEqual(Object.keys(latest).sort(), ['bluesky', 'discord']);
  assert.equal(latest.bluesky.at, new Date(NOW + 60000).toISOString());
  assert.equal(latest.bluesky.ok, true);
  assert.deepEqual(latest.discord.checks.map((check) => check.id), ['credentials', 'sign-in', 'autopost webhook']);
  assert.equal(latest.discord.ok, false);
  assert.equal((await runProviderTest(env, 'x', {now: NOW})).status, 400);
});

test('before migration 0009 a test still runs and says it was not stored', async () => {
  const db = d1();
  const env = {SITE_DB: db};
  const result = await runProviderTest(env, 'bluesky', {now: NOW, fetcher: stub(['public.api.bsky.app'], () => jsonReply({handle: 'h'})).fetcher});
  assert.match(result.stored, /waiting for migration 0009/);
  assert.deepEqual(await latestChecks(db), {});
  assert.deepEqual(await latestChecks(undefined), {});
});

test('the Telegram and Discord autopost checks only read, and never show the token', async () => {
  const token = '123456789:' + 'Z'.repeat(35);
  const env = {TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHANNEL: '@akasammythepuppy', DISCORD_AUTOPOST_WEBHOOK: 'https://discord.com/api/webhooks/1234567890123456789/' + 'w'.repeat(68), ADMIN_GRANTS: kv()};
  const methods = [];
  const fetcher = async (url, init = {}) => {
    methods.push([new URL(url).pathname.split('/').pop(), init.method ?? 'GET']);
    if (String(url).includes('/getMe')) return Response.json({ok: true, result: {id: 99, username: 'sammy_autopost_bot'}});
    if (String(url).includes('/getChatMember')) return Response.json({ok: true, result: {status: 'administrator', can_post_messages: true}});
    return Response.json({name: 'Autopost', channel_id: '1'});
  };
  const telegram = await testProvider(env, 'telegram', {fetcher});
  assert.deepEqual(telegram.checks.map((check) => check.status), ['pass', 'pass', 'pass']);
  assert.ok(!JSON.stringify(telegram).includes(token.split(':')[1]));
  const discord = await testProvider(env, 'discord', {fetcher});
  assert.equal(discord.checks.find((check) => check.id === 'autopost webhook').status, 'pass');
  assert.ok(methods.every(([, method]) => method === 'GET'), 'nothing is posted by a test');
  const member = await testProvider(env, 'telegram', {fetcher: async (url) => String(url).includes('/getMe')
    ? Response.json({ok: true, result: {id: 99, username: 'b'}}) : Response.json({ok: true, result: {status: 'member'}})});
  assert.match(member.checks.at(-1).detail, /can’t post/);
});
