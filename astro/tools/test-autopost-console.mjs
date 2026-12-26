// The console's Autopost page (worker/src/admin-autopost.js): draft weeks, posts switched off,
// the switches in FEEDS, the posting times, the week editor's commits and each post's figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SLOTS, checkSlots, checkWeek, renderQueue, sendableWeeks } from '../worker/src/autopost-rules.js';
import { autopostSettings, runAutopost, saveAutopostSettings } from '../worker/src/autopost.js';
import { blueskyStats, blueskyUri, changeAutopost, daysOf, mondayOf, readPostForm, retimeWeek } from '../worker/src/admin-autopost.js';
import { readWeeks } from './autopost-queue.mjs';

function kv() {
  const store = new Map();
  return { store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); } };
}

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE autopost_log (post_id TEXT NOT NULL, platform TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, url TEXT, detail TEXT, PRIMARY KEY (post_id, platform));`);
  return { raw: db, prepare(sql) { let values = []; const s = { bind(...a) { values = a; return s; }, async all() { return { results: db.prepare(sql).all(...values) }; }, async run() { return { meta: { changes: Number(db.prepare(sql).run(...values).changes) } }; } }; return s; } };
}

const post = (id, at, more = {}) => ({ id, at, text: `Post ${id} uwu`, tags: ['furry'], platforms: ['bluesky', 'x'], ...more });
const week = (posts, extra = {}) => ({ version: 1, week: '2027-01-04', posts, ...extra });
const senders = (log) => Object.fromEntries(['bluesky', 'x', 'tiktok'].map((name) => [name, { ready: async () => true, send: async (env, item) => { log.push(`${name}:${item.id}`); return `https://example.test/${item.id}`; } }]));

test('a draft week and a switched-off post never reach the bundle the Worker sends from', () => {
  const weeks = [week([post('a-one', '2027-01-04T09:00'), post('a-two', '2027-01-04T12:00', { off: true })]), { ...week([post('b-one', '2027-01-11T09:00')]), week: '2027-01-11', status: 'draft' }];
  assert.deepEqual(checkWeek(weeks[0], '2027-01-04.json'), []);
  assert.deepEqual(sendableWeeks(weeks).flatMap((item) => item.posts.map((entry) => entry.id)), ['a-one']);
  assert.doesNotMatch(renderQueue(weeks), /b-one|a-two/);
  assert.ok(checkWeek({ ...weeks[0], status: 'maybe' }).some((problem) => /status/.test(problem)));
});

test('the committed draft week passes every check and is held back', async () => {
  const { weeks, problems } = await readWeeks();
  assert.deepEqual(problems, []);
  const draft = weeks.find((item) => item.week === '2027-01-04');
  assert.equal(draft?.status, 'draft');
  assert.ok(draft.posts.every((entry) => DEFAULT_SLOTS.includes(entry.at.slice(11))), 'every post sits on a posting time');
  assert.equal(draft.posts.length, 28);
  assert.ok(!renderQueue(weeks).includes('"week": "2027-01-04"'));
});

test('posting times are checked, saved in FEEDS and default to 9, 12, 3 and 6', async () => {
  assert.deepEqual(DEFAULT_SLOTS, ['09:00', '12:00', '15:00', '18:00']);
  assert.deepEqual(checkSlots(['09:00', '12:00']), []);
  assert.ok(checkSlots(['07:00']).length, 'before 8 AM is refused');
  assert.ok(checkSlots(['12:00', '12:30']).length, 'closer than 45 minutes is refused');
  assert.ok(checkSlots([]).length);
  const env = { FEEDS: kv() };
  assert.deepEqual((await autopostSettings(env)).slots, DEFAULT_SLOTS);
  assert.ok((await saveAutopostSettings(env, { slots: ['10:00', '09:00'] })).error);
  const saved = await saveAutopostSettings(env, { slots: ['10:00', '14:00'], platformsOff: ['x'], paused: true });
  assert.deepEqual(saved.settings, { paused: true, pausedByWorker: false, platformsOff: ['x'], slots: ['10:00', '14:00'] });
  assert.ok((await saveAutopostSettings(env, { platformsOff: ['myspace'] })).error);
});

test('a platform switched off is left out and its post still goes once it is back on', async () => {
  const env = { SITE_DB: d1(), FEEDS: kv() };
  await saveAutopostSettings(env, { platformsOff: ['x'] });
  const weeks = [week([post('due-one', '2027-01-04T09:00')])];
  const now = Date.parse('2027-01-04T14:10:00Z');
  const sent = [];
  await runAutopost(env, now, { weeks, senders: senders(sent) });
  assert.deepEqual(sent, ['bluesky:due-one']);
  await saveAutopostSettings(env, { platformsOff: [] });
  await runAutopost(env, now + 300000, { weeks, senders: senders(sent) });
  assert.deepEqual(sent, ['bluesky:due-one', 'x:due-one']);
});

test('weeks, days and the move to posting times', () => {
  assert.equal(mondayOf(Date.parse('2027-01-06T15:00:00Z')), '2027-01-04');
  assert.equal(mondayOf(Date.parse('2027-01-04T04:00:00Z')), '2026-12-28', 'still Sunday night in New York');
  assert.deepEqual(daysOf('2027-01-04').slice(-1), ['2027-01-10']);
  const data = week([post('p-two', '2027-01-04T13:10'), post('p-one', '2027-01-04T08:30'), ...['a', 'b', 'c', 'd', 'e'].map((n, i) => post(`q-${n}`, `2027-01-05T${10 + i}:00`))]);
  const { data: moved, crowded } = retimeWeek(data, DEFAULT_SLOTS);
  assert.deepEqual(moved.posts.filter((entry) => entry.at.startsWith('2027-01-04')).map((entry) => `${entry.id}@${entry.at.slice(11)}`), ['p-one@09:00', 'p-two@12:00']);
  assert.deepEqual(crowded, ['2027-01-05'], 'a day with more posts than times is left alone');
});

test('the post form: a day in the week, a time, words, platforms; # is dropped from tags', () => {
  const { value } = readPostForm({ day: '2027-01-05', time: '12:00', text: ' hi pups ', tags: '#furry, VRChat', platforms: ['bluesky', 'tiktok', 'myspace'] }, '2027-01-04');
  assert.deepEqual(value, { at: '2027-01-05T12:00', text: 'hi pups', tags: ['furry', 'VRChat'], platforms: ['bluesky', 'tiktok'], off: false });
  const { errors } = readPostForm({ day: '2027-02-01', time: 'noon', text: '', platforms: [] }, '2027-01-04');
  assert.deepEqual(Object.keys(errors).sort(), ['day', 'platforms', 'text', 'time']);
});

test('Bluesky figures come from the public AppView, are cached, and other platforms are not read', async () => {
  assert.equal(blueskyUri('https://bsky.app/profile/did:plc:abc123/post/3kxyz'), 'at://did:plc:abc123/app.bsky.feed.post/3kxyz');
  assert.equal(blueskyUri('https://x.com/a/status/1'), null);
  const rows = [
    { post_id: 'p-one', platform: 'bluesky', status: 'sent', url: 'https://bsky.app/profile/did:plc:abc123/post/3kxyz' },
    { post_id: 'p-one', platform: 'x', status: 'sent', url: 'https://x.com/a/status/1' }
  ];
  const asked = [];
  const fetchImpl = async (url) => { asked.push(url); return new Response(JSON.stringify({ posts: [{ uri: 'at://did:plc:abc123/app.bsky.feed.post/3kxyz', likeCount: 5, repostCount: 2, replyCount: 1, quoteCount: 0 }] })); };
  const env = { FEEDS: kv() };
  const now = Date.parse('2027-01-04T15:00:00Z');
  const first = await blueskyStats(env, rows, { now, fetchImpl });
  assert.deepEqual(first.posts['p-one|bluesky'], { likes: 5, reposts: 2, replies: 1, quotes: 0 });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /^https:\/\/public\.api\.bsky\.app\//);
  await blueskyStats(env, rows, { now: now + 60000, fetchImpl });
  assert.equal(asked.length, 1, 'read again only after 30 minutes');
});

// A stand-in for the parts of GitHub's REST API that changeAutopost uses.
function fakeGithub(files) {
  const commits = [];
  const fetchImpl = async (input, init = {}) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const method = request.method;
    const text = method === 'GET' ? '' : await request.text();
    init = { ...init, body: text };
    const path = url.pathname.replace(/^\/repositories\/\d+/, '');
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (path === '/git/ref/heads/main') return reply({ object: { sha: 'a'.repeat(40) } });
    if (path === '/contents/astro/src/data/autopost') return reply(Object.keys(files).map((name) => ({ name: `${name}.json` })));
    const file = /^\/contents\/astro\/src\/data\/autopost\/(.+)\.json$/.exec(path);
    if (file) return files[file[1]] ? reply({ sha: `sha-${file[1]}`, content: Buffer.from(files[file[1]]).toString('base64') }) : reply({}, 404);
    if (path.startsWith('/git/commits/') && method === 'GET') return reply({ tree: { sha: 'b'.repeat(40) } });
    if (path === '/git/trees') { commits.push(JSON.parse(init.body).tree); return reply({ sha: 'c'.repeat(40) }); }
    if (path === '/git/commits') { commits.at(-1).message = JSON.parse(init.body).message; return reply({ sha: 'd'.repeat(40) }); }
    if (path === '/git/refs/heads/main') return reply({});
    return reply({ message: 'unexpected' }, 500);
  };
  return { commits, fetchImpl };
}

test('the week editor commits the week and its bundle together, and refuses stale or bad changes', async () => {
  const original = globalThis.fetch;
  const draft = { version: 1, week: '2027-01-04', status: 'draft', posts: [post('mon-one', '2027-01-04T09:00')] };
  const github = fakeGithub({ '2027-01-04': JSON.stringify(draft) });
  globalThis.fetch = github.fetchImpl;
  try {
    const env = { FEEDS: kv() };
    const [added, addedStatus] = await changeAutopost(env, 'token', { week: '2027-01-04', sha: 'sha-2027-01-04', action: 'save', fields: { day: '2027-01-04', time: '12:00', text: 'second post', tags: 'furry', platforms: ['bluesky'] } });
    assert.equal(addedStatus, 200, JSON.stringify(added));
    const [tree] = github.commits;
    assert.deepEqual(tree.map((entry) => entry.path), ['astro/src/data/autopost/2027-01-04.json', 'astro/worker/src/generated/autopost-queue.js']);
    const saved = JSON.parse(tree[0].content);
    assert.equal(saved.posts.length, 2);
    assert.match(tree[1].content, /AUTOPOST_WEEKS = \[\]/, 'a draft adds nothing to the bundle');
    assert.match(added.message, /draft/);

    const [, approved] = await changeAutopost(env, 'token', { week: '2027-01-04', sha: 'sha-2027-01-04', action: 'approve' });
    assert.equal(approved, 200);
    assert.match(github.commits[1][1].content, /mon-one/, 'approving puts the week in the bundle');

    assert.equal((await changeAutopost(env, 'token', { week: '2027-01-04', sha: 'old', action: 'approve' }))[1], 409);
    assert.equal((await changeAutopost(env, 'token', { week: '2027-01-05', sha: 'x', action: 'approve' }))[1], 400, 'not a Monday');
    assert.equal((await changeAutopost(env, 'token', { week: '2027-01-04', sha: 'sha-2027-01-04', action: 'save', fields: { day: '2027-01-04', time: '09:20', text: 'too close', platforms: ['bluesky'] } }))[1], 400, 'less than 45 minutes from another post');
    assert.equal((await changeAutopost(env, null, { week: '2027-01-04', action: 'approve' }))[1], 403);

    const [created, createdStatus] = await changeAutopost(env, 'token', { week: '2027-01-11', action: 'create' });
    assert.equal(createdStatus, 200, JSON.stringify(created));
    const fresh = JSON.parse(github.commits.at(-1)[0].content);
    assert.equal(fresh.status, 'draft');
    assert.equal(fresh.posts[0].off, true);
  } finally {
    globalThis.fetch = original;
  }
});
