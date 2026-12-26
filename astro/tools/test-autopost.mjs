// Autopost (worker/src/autopost.js, autopost-rules.js, tools/autopost-queue.mjs): the weekly file
// rules, the text each platform receives, the send-once log, and the job's limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { checkWeek, composeText, localInstant, xLength, graphemes } from '../worker/src/autopost-rules.js';
import { LATE_LIMIT_MS, MAX_PER_RUN, RETRY_AFTER_MS, SENDERS, SIGNIN_CHECK_KEY, SIGNIN_CHECK_MS, blueskyFacets, runAutopost, tiktokTitle, xAuthorization } from '../worker/src/autopost.js';
import { cardUrl } from '../worker/src/autopost-rules.js';
import { tiktokPosts, cardFile } from './autopost-cards.mjs';
import { PLATFORMS as CONNECTIONS } from '../worker/src/admin-connections.js';
import { readWeeks, render } from './autopost-queue.mjs';
import { SITE_JOBS } from '../worker/src/site-jobs.js';
import { KEY_GROUPS } from '../worker/src/admin-keys.js';

const root = path.resolve(import.meta.dirname, '..');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE autopost_log (post_id TEXT NOT NULL, platform TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('sending','sent','failed','skipped')), attempts INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, url TEXT, detail TEXT, PRIMARY KEY (post_id, platform));`);
  return {
    raw: db,
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        async all() { return {results: db.prepare(sql).all(...values)}; },
        async run() { const result = db.prepare(sql).run(...values); return {meta: {changes: Number(result.changes)}}; }
      };
      return statement;
    }
  };
}

const week = (posts, extra = {}) => ({version: 1, week: '2026-12-28', posts, ...extra});
const post = (id, at, text = `Post ${id} uwu`, more = {}) => ({id, at, text, tags: ['furry', 'VRChat'], platforms: ['bluesky'], ...more});

test('the migration and the schema snapshot both create autopost_log', async () => {
  const migration = await fs.readFile(path.join(root, 'migrations/0010_autopost_log.sql'), 'utf8');
  const snapshot = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
  for (const text of [migration, snapshot]) assert.match(text, /CREATE TABLE IF NOT EXISTS autopost_log/);
  const db = new DatabaseSync(':memory:');
  db.exec(snapshot);
  db.prepare("INSERT INTO autopost_log (post_id, platform, status, attempts, updated_at) VALUES ('a', 'bluesky', 'sent', 1, 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO autopost_log (post_id, platform, status, attempts, updated_at) VALUES ('a', 'bluesky', 'sent', 1, 'x')").run());
});

test('the site clock runs autopost every 5 minutes, and its keys are on the Keys page', () => {
  assert.equal(SITE_JOBS.find((job) => job.name === 'autopost')?.everyMinutes, 5);
  const group = KEY_GROUPS.find((item) => item.id === 'autopost');
  assert.deepEqual(group.fields.map((field) => field.name), ['BLUESKY_IDENTIFIER', 'BLUESKY_APP_PASSWORD', 'X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET', 'DISCORD_AUTOPOST_WEBHOOK', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHANNEL']);
  assert.match('abcd-1234-efgh-5678', group.fields[1].pattern);
  assert.doesNotMatch('my real password', group.fields[1].pattern);
});

test('times are New York wall-clock times, across daylight saving', () => {
  assert.equal(new Date(localInstant('2026-12-28T13:00')).toISOString(), '2026-12-28T18:00:00.000Z');
  assert.equal(new Date(localInstant('2027-07-05T13:00')).toISOString(), '2027-07-05T17:00:00.000Z');
  assert.ok(Number.isNaN(localInstant('2026-12-28 13:00')));
});

test('a good week passes, and each broken rule is named', () => {
  assert.deepEqual(checkWeek(week([post('mon-a', '2026-12-28T10:00'), post('mon-b', '2026-12-28T12:00')]), '2026-12-28.json'), []);
  const problems = (posts, extra, name = '2026-12-28.json') => checkWeek(week(posts, extra), name).join('\n');
  assert.match(problems([post('aa1', '2026-12-28T10:00')], {}, 'wrong.json'), /named 2026-12-28\.json/);
  assert.match(problems([post('aa1', '2026-12-29T10:00')], {week: '2026-12-29'}, '2026-12-29.json'), /not a Monday/);
  assert.match(problems([post('aa1', '2026-12-28T10:00'), post('aa1', '2026-12-28T12:00', 'other')]), /id is used twice/);
  assert.match(problems([post('aa1', '2027-01-05T10:00')]), /outside the week/);
  assert.match(problems([post('aa1', '2026-12-28T05:00')]), /before 8 AM/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'hello #furry')]), /put hashtags in tags/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'x', {tags: ['#furry']})]), /must be letters/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'x', {tags: ['aa1', 'b2', 'c3', 'd4', 'e5']})]), /at most 4/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'x', {platforms: ['instagram']})]), /platforms must be/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'a'.repeat(290))]), /over bluesky's 300/);
  assert.match(problems([post('aa1', '2026-12-28T10:00'), post('aa2', '2026-12-28T10:30')]), /45 minutes apart/);
  assert.match(problems([post('aa1', '2026-12-28T10:00', 'Same'), post('aa2', '2026-12-28T12:00', 'same')]), /same text/);
  const nine = Array.from({length: 9}, (_, index) => post(`p${index}`, `2026-12-28T${String(8 + index).padStart(2, '0')}:00`));
  assert.match(problems(nine), /9 posts/);
});

test('hashtags go after a blank line, and lengths are counted the way each platform counts', () => {
  assert.equal(composeText({text: ' hi ', tags: ['furry', 'VRChat']}), 'hi\n\n#furry #VRChat');
  assert.equal(composeText({text: 'hi'}), 'hi');
  assert.equal(graphemes('🐶🏳️‍⚧️a'), 3);
  assert.equal(xLength('ab https://akasammythepuppy.me/live/ c'), 2 + 1 + 23 + 2);
  assert.equal(xLength('🐶'), 2);
});

test('Bluesky facets cover each hashtag and link by UTF-8 byte offset', () => {
  const text = 'arf 🐶 https://akasammythepuppy.me/live/\n\n#furry #VRChat';
  const facets = blueskyFacets(text);
  const bytes = new TextEncoder().encode(text);
  const slice = (facet) => new TextDecoder().decode(bytes.slice(facet.index.byteStart, facet.index.byteEnd));
  assert.deepEqual(facets.map(slice), ['https://akasammythepuppy.me/live/', '#furry', '#VRChat']);
  assert.equal(facets[1].features[0].tag, 'furry');
});

test('the X Authorization header has every OAuth 1.0a field, in order, and is deterministic', async () => {
  // The keys are the sample keys from X's OAuth 1.0a documentation; a JSON body is not part of the
  // signature, so the documented example (a form body) can't be reproduced exactly.
  const keys = {X_API_KEY: 'xvz1evFS4wEEPTGEFPHBog', X_API_SECRET: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw', X_ACCESS_TOKEN: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', X_ACCESS_SECRET: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE'};
  const one = await xAuthorization('POST', 'https://api.x.com/2/tweets', keys, {nonce: 'abc', timestamp: 1318622958});
  const two = await xAuthorization('POST', 'https://api.x.com/2/tweets', keys, {nonce: 'abc', timestamp: 1318622958});
  assert.equal(one, two);
  assert.match(one, /^OAuth oauth_consumer_key="xvz1evFS4wEEPTGEFPHBog", oauth_nonce="abc", oauth_signature_method="HMAC-SHA1", oauth_timestamp="1318622958", oauth_token="370773112-[^"]+", oauth_version="1.0", oauth_signature="[A-Za-z0-9%]+"$/);
});

function fakeSenders(log, {fail = false, ready = true} = {}) {
  const sender = (platform) => ({
    ready: async () => ready,
    send: async (env, item) => {
      log.push(`${platform}:${item.id}`);
      if (fail) throw new Error(`${platform} answered HTTP 500`);
      return `https://example.test/${item.id}`;
    }
  });
  return {bluesky: sender('bluesky'), x: sender('x'), tiktok: sender('tiktok'), discord: sender('discord'), telegram: sender('telegram')};
}

test('each due post is sent once, at most MAX_PER_RUN a run, and late ones are skipped', async () => {
  const db = d1();
  const env = {SITE_DB: db};
  const weeks = [week([
    post('old', '2026-12-28T08:00'),
    post('due-a', '2026-12-28T12:00'),
    post('due-b', '2026-12-28T13:00'),
    post('due-c', '2026-12-28T14:00'),
    post('later', '2026-12-28T20:00')
  ])];
  const now = localInstant('2026-12-28T14:05');
  assert.ok(now - localInstant('2026-12-28T08:00') > LATE_LIMIT_MS);
  const sent = [];
  const first = await runAutopost(env, now, {weeks, senders: fakeSenders(sent)});
  assert.equal(sent.length, MAX_PER_RUN);
  assert.match(first, /Sent 2\. Skipped 1/);
  await runAutopost(env, now + 300000, {weeks, senders: fakeSenders(sent)});
  assert.deepEqual(sent, ['bluesky:due-a', 'bluesky:due-b', 'bluesky:due-c']);
  assert.equal(await runAutopost(env, now + 600000, {weeks, senders: fakeSenders(sent)}), 'Nothing due.');
  const rows = db.raw.prepare('SELECT post_id, status, url FROM autopost_log ORDER BY post_id').all();
  assert.deepEqual(rows.map((row) => `${row.post_id}:${row.status}`), ['due-a:sent', 'due-b:sent', 'due-c:sent', 'old:skipped']);
  assert.equal(rows[0].url, 'https://example.test/due-a');
});

test('a failed send is retried after a pause, up to three attempts, and the run reports it', async () => {
  const db = d1();
  const env = {SITE_DB: db};
  const weeks = [week([post('one', '2026-12-28T12:00')])];
  const start = localInstant('2026-12-28T12:00');
  const sent = [];
  await assert.rejects(runAutopost(env, start, {weeks, senders: fakeSenders(sent, {fail: true})}), /1 failed/);
  assert.equal(await runAutopost(env, start + 60000, {weeks, senders: fakeSenders(sent, {fail: true})}), 'Nothing due.');
  await assert.rejects(runAutopost(env, start + RETRY_AFTER_MS + 1, {weeks, senders: fakeSenders(sent, {fail: true})}));
  await assert.rejects(runAutopost(env, start + 2 * RETRY_AFTER_MS + 2, {weeks, senders: fakeSenders(sent, {fail: true})}));
  await runAutopost(env, start + 3 * RETRY_AFTER_MS + 3, {weeks, senders: fakeSenders(sent, {fail: true})});
  assert.equal(sent.length, 3);
  assert.equal(db.raw.prepare('SELECT attempts, status, detail FROM autopost_log').get().detail, 'bluesky answered HTTP 500');
});

test('missing keys, a pause and a missing table hold sending without losing posts', async () => {
  const weeks = [week([post('one', '2026-12-28T12:00')])];
  const now = localInstant('2026-12-28T12:01');
  const sent = [];
  const db = d1();
  assert.match(await runAutopost({SITE_DB: db}, now, {weeks, senders: fakeSenders(sent, {ready: false})}), /Waiting for bluesky keys/);
  assert.equal(await runAutopost({SITE_DB: db, AUTOPOST_PAUSED: 'true'}, now, {weeks, senders: fakeSenders(sent)}), 'Paused.');
  assert.equal(await runAutopost({SITE_DB: db, FEEDS: {get: async () => 'true'}}, now, {weeks, senders: fakeSenders(sent)}), 'Paused.');
  assert.deepEqual(sent, []);
  await runAutopost({SITE_DB: db}, now, {weeks, senders: fakeSenders(sent)});
  assert.deepEqual(sent, ['bluesky:one']);
  const bare = {prepare: () => ({bind() { return this; }, all: async () => { throw new Error('D1_ERROR: no such table: autopost_log'); }})};
  assert.match(await runAutopost({SITE_DB: bare}, now, {weeks, senders: fakeSenders(sent)}), /^Waiting for migration 0010/);
});

test('the queue tool reads and checks every week file, and the committed bundle matches them', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'autopost-'));
  await fs.writeFile(path.join(dir, '2026-12-28.json'), JSON.stringify(week([post('mon-a', '2026-12-28T10:00')])));
  await fs.writeFile(path.join(dir, '2027-01-04.json'), JSON.stringify(week([post('bad', '2026-12-28T10:00')])));
  const {weeks, problems} = await readWeeks(dir);
  assert.equal(weeks.length, 2);
  assert.match(problems.join('\n'), /^2027-01-04\.json: the file must be named 2026-12-28\.json/m);
  const real = await readWeeks();
  assert.deepEqual(real.problems, []);
  assert.equal(await fs.readFile(path.join(root, 'worker/src/generated/autopost-queue.js'), 'utf8'), render(real.weeks));
});

test('TikTok posts go out as photo cards from their own connection, never the read connection', async () => {
  assert.deepEqual(Object.keys(SENDERS), ['bluesky', 'x', 'tiktok', 'discord', 'telegram', 'reddit']);
  assert.deepEqual(CONNECTIONS.tiktokpost.scopes, ['user.info.basic', 'video.publish']);
  assert.ok(!CONNECTIONS.tiktok.scopes.includes('video.publish'), 'the read connection must not ask for posting');
  assert.notEqual(CONNECTIONS.tiktokpost.clientIdVar, CONNECTIONS.tiktok.clientIdVar);
  assert.match(cardUrl({id: 'mon-1228-goodpup', text: 'GoodPup'}), /^https:\/\/akasammythepuppy\.me\/autopost\/mon-1228-goodpup-[0-9a-f]{8}\.jpg$/);
  assert.notEqual(cardUrl({id: 'a-b-c', text: 'one'}), cardUrl({id: 'a-b-c', text: 'two'}), 'edited words get a new card');
  assert.equal(tiktokTitle('GoodPup.exe has encountered an error 🐾\n\nreason: x'), 'GoodPup.exe has encountered an error 🐾');
  assert.equal([...tiktokTitle('a'.repeat(120))].length, 90);
  assert.deepEqual(checkWeek(week([post('tt-one', '2026-12-28T10:00', 'hello pups', {platforms: ['bluesky', 'tiktok']})]), '2026-12-28.json'), []);
  assert.equal(await SENDERS.tiktok.ready({}), false, 'no TikTok posting connection means TikTok waits');
});

test('every committed TikTok post has its card', async () => {
  const {weeks} = await readWeeks();
  for (const item of tiktokPosts(weeks)) await fs.access(cardFile(item));
});

test('while nothing is due, Bluesky sign-in is checked once a day and nothing is posted', async () => {
  const store = new Map();
  const env = {SITE_DB: d1(), BLUESKY_IDENTIFIER: 'example.bsky.social', BLUESKY_APP_PASSWORD: 'abcd-efgh-ijkl-mnop', FEEDS: {get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }}};
  const calls = [];
  let ok = true;
  const fetchImpl = async (url) => { calls.push(url); return {ok, status: ok ? 200 : 401, json: async () => ({})}; };
  const weeks = [week([post('later', '2026-12-30T09:30')])];
  const now = localInstant('2026-12-27T12:00');
  const first = await runAutopost(env, now, {weeks, fetchImpl});
  assert.match(first, /^Nothing due\. Bluesky sign-in ok \(2026-12-27\)\. Next post 2026-12-30 09:30 New York time\.$/);
  assert.deepEqual(calls, ['https://bsky.social/xrpc/com.atproto.server.createSession']);
  await runAutopost(env, now + 3600000, {weeks, fetchImpl});
  assert.equal(calls.length, 1, 'checked at most once a day');
  ok = false;
  const failed = await runAutopost(env, now + SIGNIN_CHECK_MS, {weeks, fetchImpl});
  assert.match(failed, /Bluesky sign-in failed \(HTTP 401/);
  assert.ok(!calls.some((url) => url.includes('createRecord')), 'the check never posts');
  assert.ok(!store.get(SIGNIN_CHECK_KEY).includes('abcd'), 'the password is never stored');
});

test('Discord posts through its webhook with mentions off, and Telegram through the bot to the channel', async () => {
  const hook = 'https://discord.com/api/webhooks/123456789012345678/' + 'a'.repeat(68);
  const group = KEY_GROUPS.find((item) => item.id === 'autopost');
  const field = (name) => group.fields.find((item) => item.name === name);
  assert.match(hook, field('DISCORD_AUTOPOST_WEBHOOK').pattern);
  assert.doesNotMatch('https://evil.example/api/webhooks/1/x', field('DISCORD_AUTOPOST_WEBHOOK').pattern);
  assert.match('@akasammythepuppy', field('TELEGRAM_CHANNEL').pattern);
  assert.match('-1001234567890', field('TELEGRAM_CHANNEL').pattern);
  assert.doesNotMatch('akasammythepuppy', field('TELEGRAM_CHANNEL').pattern);
  const env = {DISCORD_AUTOPOST_WEBHOOK: hook, TELEGRAM_BOT_TOKEN: '123456789:' + 'B'.repeat(35), TELEGRAM_CHANNEL: '@akasammythepuppy'};
  const item = {id: 'p1', text: 'Live tonight @everyone', tags: ['furry']};
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({url: String(url), body: JSON.parse(init.body)});
    return String(url).includes('discord.com')
      ? Response.json({id: '555', channel_id: '666', guild_id: '777'})
      : Response.json({ok: true, result: {message_id: 42}});
  };
  assert.equal(await SENDERS.discord.ready(env), true);
  assert.equal(await SENDERS.telegram.ready(env), true);
  assert.equal(await SENDERS.telegram.ready({TELEGRAM_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN}), false);
  assert.equal(await SENDERS.discord.send(env, item, {fetchImpl}), 'https://discord.com/channels/777/666/555');
  assert.equal(calls[0].url, `${hook}?wait=true`);
  assert.deepEqual(calls[0].body.allowed_mentions, {parse: []}, 'a post never pings anyone');
  assert.equal(calls[0].body.content, composeText(item));
  assert.equal(await SENDERS.telegram.send(env, item, {fetchImpl}), 'https://t.me/akasammythepuppy/42');
  assert.equal(calls[1].body.chat_id, '@akasammythepuppy');
  const refused = async () => Response.json({ok: false, error_code: 403, description: 'bot is not a member'}, {status: 403});
  await assert.rejects(SENDERS.telegram.send(env, item, {fetchImpl: refused}), (error) => error.message === 'Telegram answered HTTP 403 (403)' && !error.message.includes(env.TELEGRAM_BOT_TOKEN));
});

test('a refused TikTok creator_info call keeps TikTok’s error code and the next step, never the token', async () => {
  const { seal } = await import('../worker/src/sealed.js');
  const store = new Map();
  const env = {ADMIN_GRANT_KEY: 'b2'.repeat(32), ADMIN_GRANTS: {get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }}};
  const token = 'act.synthetic-posting-token';
  store.set('grant:tiktokpost', await seal(env, {accessToken: token, identity: 'union-1', scopes: ['user.info.basic', 'video.publish']}));
  assert.equal(await SENDERS.tiktok.ready(env), true);
  const post = {id: 'p1', text: 'Live tonight', tags: []};
  for (const [code, hint] of [['access_token_invalid', /reconnect TikTok posting/], ['scope_not_authorized', /lacks video\.publish/]]) {
    const refused = async () => Response.json({data: {}, error: {code, message: `secret ${token}`, log_id: 'x'}}, {status: 401});
    await assert.rejects(SENDERS.tiktok.send(env, post, {fetchImpl: refused}), (error) =>
      error.message.startsWith(`TikTok creator info answered HTTP 401 (${code}): `) && hint.test(error.message) && !error.message.includes(token));
  }
  // A 200 that still carries an error code is a failure too, not a creator with no options.
  const quiet = async () => Response.json({data: {privacy_level_options: []}, error: {code: 'spam_risk_too_many_posts'}});
  await assert.rejects(SENDERS.tiktok.send(env, post, {fetchImpl: quiet}), /HTTP 200 \(spam_risk_too_many_posts\): TikTok’s daily post limit/);
});

test('the console’s Check asks each platform without posting, names what is wrong, and never shows a key', async () => {
  const { testPlatform } = await import('../worker/src/autopost.js');
  const { TEST_POST, cardName } = await import('../worker/src/autopost-rules.js');
  const env = {DISCORD_AUTOPOST_WEBHOOK: 'https://discord.com/api/webhooks/1/secret-hook', TELEGRAM_BOT_TOKEN: '123:secret-bot', TELEGRAM_CHANNEL: '@sammychannel', BLUESKY_IDENTIFIER: 'akasammythepuppy.me', BLUESKY_APP_PASSWORD: 'secret-app-pass'};
  const calls = [];
  const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
  let botStatus = 'administrator';
  const fetchImpl = async (url, init = {}) => {
    calls.push({url: String(url), method: init.method ?? 'GET'});
    if (String(url).includes('discord.com')) return reply({name: 'Sammy autopost', channel_id: '9'});
    if (String(url).endsWith('/getMe')) return reply({ok: true, result: {id: 77, username: 'sammy_bot'}});
    if (String(url).includes('/getChatMember')) return reply({ok: true, result: {status: botStatus}});
    if (String(url).includes('createSession')) return reply({handle: 'akasammythepuppy.me', did: 'did:plc:x', accessJwt: 'jwt'});
    return reply({}, 500);
  };
  assert.deepEqual(await testPlatform(env, 'discord', 'check', {fetchImpl}), {ok: true, text: 'Webhook “Sammy autopost” is live.'});
  assert.deepEqual(await testPlatform(env, 'telegram', 'check', {fetchImpl}), {ok: true, text: '@sammy_bot can post in @sammychannel.'});
  assert.deepEqual(await testPlatform(env, 'bluesky', 'check', {fetchImpl}), {ok: true, text: 'Signed in as @akasammythepuppy.me.'});
  assert.ok(calls.every((call) => call.method === 'GET' || call.url.includes('createSession')), 'a check never sends a post');
  botStatus = 'member';
  const member = await testPlatform(env, 'telegram', 'check', {fetchImpl});
  assert.equal(member.ok, false);
  assert.match(member.text, /make it an administrator/);
  const gone = await testPlatform(env, 'discord', 'check', {fetchImpl: async () => reply({message: 'Unknown Webhook secret-hook'}, 404)});
  assert.deepEqual(gone, {ok: false, text: 'Discord answered HTTP 404: the webhook was deleted'});
  const refused = await testPlatform(env, 'telegram', 'check', {fetchImpl: async () => reply({ok: false, error_code: 401, description: 'Unauthorized'}, 401)});
  assert.equal(refused.text, 'Telegram getMe answered HTTP 401 (401)');
  for (const result of [member, gone, refused]) assert.doesNotMatch(JSON.stringify(result), /secret/);
  assert.deepEqual(await testPlatform({}, 'x', 'check', {fetchImpl}), {ok: false, text: 'Its keys or connection aren’t saved yet.'});
  assert.deepEqual(await testPlatform(env, 'myspace', 'check', {fetchImpl}), {ok: false, text: 'Unknown platform or test.'});
  // Send a test post sends the fixed test post, and its TikTok card is drawn like a week's.
  const sent = [];
  const posted = await testPlatform(env, 'discord', 'post', {fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return reply({id: '5', channel_id: '6', guild_id: '7'}); }});
  assert.deepEqual(posted, {ok: true, text: 'The test post went out.', url: 'https://discord.com/channels/7/6/5'});
  assert.equal(sent[0].content, TEST_POST.text);
  await fs.access(path.join(root, 'public', 'autopost', cardName(TEST_POST)));
});

test('a post can carry its own version per platform, and each version is checked', async () => {
  const { checkWeek: check, forPlatform: shape, composeText: compose } = await import('../worker/src/autopost-rules.js');
  const post = {id: 'sat-variants', at: '2026-12-26T12:00', text: 'base text for bluesky', tags: ['furry', 'FurrySky'], platforms: ['bluesky', 'x', 'tiktok'],
    variants: {x: {tags: ['furry']}, tiktok: {text: 'tiktok caption', tags: ['furry', 'furrytiktok']}}};
  assert.equal(compose(shape(post, 'bluesky')), 'base text for bluesky\n\n#furry #FurrySky');
  assert.equal(compose(shape(post, 'x')), 'base text for bluesky\n\n#furry');
  assert.equal(compose(shape(post, 'tiktok')), 'tiktok caption\n\n#furry #furrytiktok');
  const week = (variants) => ({version: 1, week: '2026-12-21', posts: [{...post, variants}]});
  assert.deepEqual(check(week(post.variants)), []);
  assert.match(check(week({discord: {tags: ['furry']}})).join(' '), /variants\.discord is for a platform this post doesn't go to/);
  assert.match(check(week({x: {text: 'has a #tag'}})).join(' '), /put hashtags in tags/);
  assert.match(check(week({x: {text: 'x'.repeat(300)}})).join(' '), /over x's 280/);
});
