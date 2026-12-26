// The restricted section (worker/src/restricted.js): only a member of the configured server with an
// allowed role gets a pass; the pass is signed, short-lived and holds nothing but the ID and expiry;
// the Discord token is revoked; nothing behind the gate is served without a pass; each verification
// is logged without pings, IPs or tokens; the daily summary goes once; the console config is checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE, CALLBACK_PATH, CONFIG_KEY, DEFAULT_CONFIG, FEED_KEY, PASS_COOKIE, STATE_COOKIE, STATS_PREFIX, SUMMARY_KEY,
  addToFeed, changeRestricted, fillShell, checkConfig, openRestricted, readPass, restrictedRequest, sendDailySummary, signPass
} from '../worker/src/restricted.js';
import { checkFeederConfig, sendItem } from '../worker/src/feeder.js';
import { CONSOLE_PATHS } from '../worker/src/admin-console.js';
import { SITE_JOBS } from '../worker/src/site-jobs.js';

const NOW = Date.parse('2027-01-05T02:05:00Z');
const HOOK = 'https://discord.com/api/webhooks/123456789012345678/synthetic-log-token';
const kv = () => { const store = new Map(); return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }}; };
const env = (extra = {}) => ({FEEDS: kv(), ADMIN_SESSION_KEY: 'synthetic-admin-session-key', RESTRICTED_DISCORD_CLIENT_SECRET: 'synthetic-client-secret', RESTRICTED_LOG_WEBHOOK: HOOK, ...extra});
const MEMBER = {id: '111111111111111111', username: 'pup', global_name: 'Pup'};
const ROLE = DEFAULT_CONFIG.roles[1].id;

function discord({memberStatus = 200, roles = [ROLE], tokenStatus = 200} = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({url: String(url), init});
    if (String(url).endsWith('/oauth2/token')) return Response.json(tokenStatus === 200 ? {access_token: 'synthetic-access'} : {error: 'invalid_grant'}, {status: tokenStatus});
    if (String(url).includes('/guilds/')) return Response.json(memberStatus === 200 ? {user: MEMBER, roles} : {message: 'Unknown Guild'}, {status: memberStatus});
    if (String(url).endsWith('/users/@me')) return Response.json(MEMBER);
    if (String(url).endsWith('/revoke')) return new Response('', {status: 200});
    if (String(url) === HOOK) return new Response(null, {status: 204});
    return new Response('', {status: 404});
  };
  return {calls, fetchImpl};
}

const get = (path, cookies = '') => new Request(`https://akasammythepuppy.me${path}`, {headers: {cookie: cookies, 'cf-ipcountry': 'US'}});
const setCookies = (response) => response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie')];

async function signIn(e, fakes) {
  const login = await restrictedRequest(get('/restricted/login'), e, {}, {now: NOW, ...fakes});
  assert.equal(login.status, 302);
  const location = new URL(login.headers.get('location'));
  assert.equal(location.origin + location.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(location.searchParams.get('scope'), 'identify guilds.members.read');
  assert.equal(location.searchParams.get('client_id'), DEFAULT_CONFIG.clientId);
  const stateCookie = setCookies(login).find((value) => value.startsWith(`${STATE_COOKIE}=`)).split(';')[0];
  const state = location.searchParams.get('state');
  return restrictedRequest(get(`${CALLBACK_PATH}?code=synthetic-code-123&state=${state}`, stateCookie), e, {}, {now: NOW, ...fakes});
}

test('a member with an allowed role gets a signed session pass; the token is revoked; the log has no secrets', async () => {
  const e = env();
  const fakes = discord();
  const answer = await signIn(e, fakes);
  assert.equal(answer.headers.get('location'), BASE);
  const pass = setCookies(answer).find((value) => value.startsWith(`${PASS_COOKIE}=`));
  assert.match(pass, /; Secure; HttpOnly; SameSite=Lax$/, 'no Max-Age: gone when the browser closes');
  const value = pass.split(';')[0].slice(PASS_COOKIE.length + 1);
  assert.deepEqual(await readPass(e, value, NOW), {uid: MEMBER.id, exp: NOW + 12 * 3600000});
  assert.equal(await readPass(e, value, NOW + 12 * 3600000 + 1), null, 'refused after the pass length');
  assert.equal(await readPass({...e, ADMIN_SESSION_KEY: 'another'}, value, NOW), null, 'signed with the derived key');
  assert.ok(fakes.calls.some((call) => call.url.endsWith('/oauth2/token/revoke')), 'the token is revoked');
  const log = JSON.parse(fakes.calls.find((call) => call.url === HOOK).init.body);
  assert.deepEqual(log.allowed_mentions, {parse: []});
  assert.equal(log.embeds[0].title, '✅ Verification passed');
  const text = JSON.stringify(log);
  assert.match(text, /Pup \(`111111111111111111`\)/);
  assert.match(text, new RegExp(ROLE));
  assert.match(text, /"US"/);
  for (const secret of ['synthetic-access', 'synthetic-client-secret', 'synthetic-code']) assert.ok(!text.includes(secret), secret);
  const stats = JSON.parse(e.FEEDS.store.get(`${STATS_PREFIX}2027-01-05`));
  assert.deepEqual([stats.attempts, stats.results.passed, stats.members.length], [1, 1, 1]);
  assert.ok(!JSON.stringify(stats).includes(MEMBER.id), 'members are counted by hash');

  const page = await restrictedRequest(get(BASE, `${PASS_COOKIE}=${value}`), e, {}, {now: NOW});
  assert.match(await page.text(), /Sign out/);
  assert.equal(page.headers.get('cache-control'), 'private, no-store');
});

test('refused: not in the server, no allowed role, declined, tampered state, Discord errors; nothing behind the gate', async () => {
  const cases = [[{memberStatus: 404}, 'not-member'], [{roles: ['999999999999999999']}, 'no-role'], [{tokenStatus: 400}, 'error']];
  for (const [option, reason] of cases) {
    const e = env();
    const answer = await signIn(e, discord(option));
    assert.match(answer.headers.get('location'), new RegExp(`^/restricted/\\?result=${reason}&ref=[a-f0-9]{12}$`), reason);
    assert.ok(!setCookies(answer).some((value) => value?.startsWith(`${PASS_COOKIE}=`)), `${reason}: no pass`);
  }
  const e = env();
  const forged = await restrictedRequest(get(`${CALLBACK_PATH}?code=synthetic-code-123&state=abc`, `${STATE_COOKIE}=xyz.${NOW + 60000}`), e, {}, {now: NOW, ...discord()});
  assert.match(forged.headers.get('location'), /result=bad-state/);
  const declined = await restrictedRequest(get(`${CALLBACK_PATH}?error=access_denied&state=abc`, `${STATE_COOKIE}=abc.${NOW + 60000}`), e, {}, {now: NOW, ...discord()});
  assert.match(declined.headers.get('location'), /result=denied/);

  await addToFeed(e, {key: 'secret-item', title: 'hidden art', nsfw: true});
  const gate = await (await restrictedRequest(get(BASE), e, {}, {now: NOW})).text();
  assert.match(gate, /Sign in with Discord/);
  assert.match(gate, /noindex, nofollow/);
  assert.match(gate, /RTA-5042-1996-1400-1577-RTA/);
  assert.ok(!gate.includes('hidden art'));
  const forgedPass = await restrictedRequest(get(BASE, `${PASS_COOKIE}=${await signPass(env({ADMIN_SESSION_KEY: 'attacker'}), {uid: MEMBER.id, exp: NOW + 1e6})}`), e, {}, {now: NOW});
  assert.ok(!(await forgedPass.text()).includes('hidden art'), 'a pass signed with another key is refused');
  const closed = env();
  await closed.FEEDS.put(CONFIG_KEY, JSON.stringify({...DEFAULT_CONFIG, open: false}));
  const valid = await signPass(closed, {uid: MEMBER.id, exp: NOW + 1e6});
  assert.match(await (await restrictedRequest(get(BASE, `${PASS_COOKIE}=${valid}`), closed, {}, {now: NOW})).text(), /closed for now/);
  assert.equal((await restrictedRequest(new Request('https://akasammythepuppy.me/restricted/', {method: 'POST'}), e)).status, 405);
  const unset = await restrictedRequest(get('/restricted/login'), env({RESTRICTED_DISCORD_CLIENT_SECRET: ''}), {}, {now: NOW});
  assert.equal(unset.headers.get('location'), BASE, 'no client secret: no sign-in');
});

test('the restricted feed is escaped, and the Feeder can send to it (always 18+)', async () => {
  const e = env();
  const {config} = checkFeederConfig({destinations: [{id: 'r18', type: 'restricted', audience: 'sfw'}]});
  assert.equal(config.destinations[0].audience, 'adult');
  await sendItem(e, config.destinations[0], {key: 'k1', title: '<b>art</b>', text: 't', url: 'https://e621.net/posts/1', image: 'javascript:x', credit: 'Art by someone', nsfw: true, tags: []});
  await sendItem(e, config.destinations[0], {key: 'k1', title: 'dup', tags: []});
  const feed = JSON.parse(e.FEEDS.store.get(FEED_KEY));
  assert.equal(feed.length, 1, 'no duplicates');
  const value = await signPass(e, {uid: MEMBER.id, exp: NOW + 1e6});
  const page = await (await restrictedRequest(get(BASE, `${PASS_COOKIE}=${value}`), e, {}, {now: NOW})).text();
  assert.match(page, /&lt;b&gt;art&lt;\/b&gt;/);
  assert.ok(!page.includes('javascript:'));
  assert.match(page, /Art by someone/);
});

test('the console config: checked, saved, test log; secrets only named', async () => {
  const e = env();
  const bad = checkConfig({clientId: 'x', guildId: '1', roles: [{id: 'nope'}]});
  assert.equal(bad.errors.length, 4);
  const [saved, status] = await changeRestricted(e, {action: 'save', config: {...DEFAULT_CONFIG, roles: [{id: '222222222222222222', label: ''}, {id: '222222222222222222', label: 'dup'}], sessionHours: 999}});
  assert.equal(status, 200);
  assert.deepEqual(saved.config.roles, [{id: '222222222222222222', label: 'dup'}]);
  assert.equal(saved.config.sessionHours, 12);
  const [opened] = await openRestricted(e, NOW);
  assert.equal(opened.stats.length, 14);
  assert.deepEqual(opened.ready, {clientSecret: true, logWebhook: true, passKey: true, passKeySource: 'derived from ADMIN_SESSION_KEY'});
  assert.ok(!JSON.stringify(opened).includes('synthetic'), 'no secret values');
  const fakes = discord();
  const [tested] = await changeRestricted(e, {action: 'test-log'}, {fetchImpl: fakes.fetchImpl});
  assert.equal(tested.ok, true);
  assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test('/admin/restricted')));
});

test('the daily summary is posted once per day', async () => {
  const e = env();
  await e.FEEDS.put(`${STATS_PREFIX}2027-01-04`, JSON.stringify({day: '2027-01-04', attempts: 3, results: {passed: 2, 'no-role': 1}, members: ['a', 'b']}));
  const fakes = discord();
  assert.match(await sendDailySummary(e, NOW, fakes), /Summary for 2027-01-04: 3 attempts/);
  const summary = JSON.parse(fakes.calls.find((call) => call.url === HOOK).init.body);
  assert.match(JSON.stringify(summary), /2 \(67%\)/);
  assert.equal(e.FEEDS.store.get(SUMMARY_KEY), '2027-01-04');
  assert.match(await sendDailySummary(e, NOW + 3600000, fakes), /already sent/);
  assert.equal(SITE_JOBS.find((job) => job.name === 'restricted-summary')?.everyMinutes, 60);
});

test('the 18+ profile links show only inside the section, and are checked', async () => {
  const e = env();
  const value = await signPass(e, {uid: '111111111111111111', exp: NOW + 1e6});
  const inside = await (await restrictedRequest(get(BASE, `${PASS_COOKIE}=${value}`), e, {}, {now: NOW})).text();
  assert.match(inside, /href="https:\/\/www\.pornhub\.com\/model\/pup-sammy"/);
  assert.match(inside, /href="https:\/\/murrtube\.net\/pupsammyafterdark"/);
  assert.match(inside, /pupsammyafterdark\.bsky\.social/);
  const gate = await (await restrictedRequest(get(BASE), e, {}, {now: NOW})).text();
  assert.ok(!gate.includes('pornhub') && !gate.includes('murrtube'), 'never on the sign-in page');
  assert.match(checkConfig({...DEFAULT_CONFIG, links: [{label: 'x', url: 'javascript:alert(1)'}]}).errors.join(' '), /needs a name and an https address/);
  assert.deepEqual(checkConfig({...DEFAULT_CONFIG, links: []}).config.links, []);
});

test('the after-dark Bluesky feeds the restricted section: own posts only, adult labels kept NSFW', async () => {
  const { blueskyItems, checkFeederConfig: check } = await import('../worker/src/feeder.js');
  const {config} = check({sources: [{id: 'ad', type: 'bluesky', handle: '@pupsammyafterdark.bsky.social', nsfw: 'never'}]});
  const source = config.sources[0];
  assert.equal(source.handle, 'pupsammyafterdark.bsky.social');
  const entry = (rkey, extra = {}) => ({post: {uri: `at://did:plc:abc/app.bsky.feed.post/${rkey}`, author: {handle: 'pupsammyafterdark.bsky.social'}, record: {text: `post ${rkey}`, createdAt: '2026-12-20T11:00:00Z'}, labels: [{val: 'porn'}], embed: {$type: 'app.bsky.embed.images#view', images: [{fullsize: 'https://cdn.bsky.app/img/a.jpg', alt: 'pup'}]}}, ...extra});
  const items = blueskyItems({feed: [entry('1'), entry('2', {reason: {$type: 'app.bsky.feed.defs#reasonRepost'}}), {post: {...entry('3').post, labels: []}}]}, source);
  assert.deepEqual(items.map((item) => item.key), ['bsky:at://did:plc:abc/app.bsky.feed.post/1', 'bsky:at://did:plc:abc/app.bsky.feed.post/3']);
  assert.equal(items[0].nsfw, true, 'labelled adult is NSFW even when the source says SFW');
  assert.equal(items[1].nsfw, false);
  assert.equal(items[0].url, 'https://bsky.app/profile/pupsammyafterdark.bsky.social/post/1');
  assert.equal(items[0].image, 'https://cdn.bsky.app/img/a.jpg');
  assert.match(check({sources: [{type: 'bluesky', handle: 'not a handle'}]}).errors.join(' '), /Bluesky account is its handle/);
});

test('the restricted feed stays newest first whatever order items arrive in', async () => {
  const e = env();
  await addToFeed(e, {key: 'new', title: 'newest', published: '2026-12-20T00:00:00Z'});
  await addToFeed(e, {key: 'old', title: 'oldest', published: '2026-12-01T00:00:00Z'});
  await addToFeed(e, {key: 'mid', title: 'middle', published: '2026-12-10T00:00:00Z'});
  assert.deepEqual(JSON.parse(e.FEEDS.store.get(FEED_KEY)).map((item) => item.key), ['new', 'mid', 'old']);
});

test('the section is drawn inside the site’s own layout, with the 404 page’s description stripped', async () => {
  const fs = await import('node:fs/promises');
  const shell = await fs.readFile(new URL('../dist/404.html', import.meta.url), 'utf8').catch(() => null);
  if (!shell) return; // needs a build
  const page = fillShell(shell, '<p>Price $& and $1 stay as written</p>');
  assert.match(page, /class="site-header/, 'the site header');
  assert.match(page, /class="site-footer/, 'the site footer');
  assert.match(page, /<title>Restricted section \| Sammy The Femboy Puppy<\/title>/);
  assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
  assert.equal((page.match(/name="robots"/g) ?? []).length, 1, 'one robots tag');
  assert.doesNotMatch(page, /rel="canonical"|property="og:|name="twitter:|application\/ld\+json|name="description"/);
  assert.doesNotMatch(page, /Page not found|Where to next/, 'the 404 content is gone');
  assert.match(page, /Price \$& and \$1 stay as written/);
  assert.match(page, /flow-records\.min\.css/);
  const e = env({ASSETS: {fetch: async (request) => (new URL(request.url).pathname === '/404/' ? new Response(shell) : new Response('', {status: 404}))}});
  const gate = await (await restrictedRequest(get(BASE), e, {}, {now: NOW})).text();
  assert.match(gate, /class="site-header/);
  assert.match(gate, /<a class="button primary" href="\/restricted\/login"/);
  const bareGate = await (await restrictedRequest(get(BASE), env(), {}, {now: NOW})).text();
  assert.match(bareGate, /Sign in with Discord/, 'without assets the bare page still works');
});
