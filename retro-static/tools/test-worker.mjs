import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import worker from '../worker/worker.js';
import { GAME, RUN_TTL_MS, dayOf, maxScore, offensive, validInitials, weekOf } from '../worker/rules.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../migrations/0001_community.sql');
const fetchJs = read('../site/js/fetch.js');

// A real SQLite behind D1's interface, so the Worker's actual SQL and the real migration both run.
// Each call yields first, so a read-then-write counter would lose updates here as it would on D1.
function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(migration);
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  const statement = (sql, values = []) => ({
    sql,
    values,
    bind: (...bound) => statement(sql, bound),
    first: async () => { await pause(); return sqlite.prepare(sql).get(...values) ?? null; },
    all: async () => { await pause(); return { results: sqlite.prepare(sql).all(...values) }; },
    run: async () => { await pause(); sqlite.prepare(sql).run(...values); return { success: true }; }
  });
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      await pause();
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(({ sql, values }) => ({ results: sqlite.prepare(sql).all(...values) }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

const ORIGIN = 'https://retro.akasammythepuppy.me';
const WEDNESDAY = Date.UTC(2026, 10, 4, 12);
const MINUTE = 60_000;

function setup(start = WEDNESDAY) {
  const env = { DB: fakeD1(), WRITE_LIMIT: { limit: async () => ({ success: true }) } };
  const clock = { now: start };
  mock.method(Date, 'now', () => clock.now);
  const call = (path, { method = 'GET', body, headers = {} } = {}) => worker.fetch(new Request(`${ORIGIN}${path}`, {
    method,
    headers: { 'Sec-Fetch-Site': 'same-origin', 'CF-Connecting-IP': '203.0.113.9', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body && JSON.stringify(body)
  }), env);
  const run = async (mode = 'classic') => (await (await call('/api/runs', { method: 'POST', body: { mode } })).json()).token;
  const post = (token, score, initials = 'FOX') => call('/api/scores', { method: 'POST', body: { token, score, initials } });
  const boards = async () => (await call('/api/scores')).json();
  return { env, clock, call, run, post, boards };
}

test('the entry module exports only the handler, since the runtime treats every export as an entrypoint', async () => {
  assert.deepEqual(Object.keys(await import('../worker/worker.js')), ['default']);
});

test('POST /api/hit counts and GET /api/hit only reads', async () => {
  const { call } = setup();
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 0 });
  assert.deepEqual(await (await call('/api/hit', { method: 'POST' })).json(), { hits: 1 });
  assert.deepEqual(await (await call('/api/hit', { method: 'POST' })).json(), { hits: 2 });
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 2 });
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 2 });
});

test('the counter loses nothing when visits land at the same moment', async () => {
  const { call } = setup();
  const answers = await Promise.all(Array.from({ length: 100 }, () => call('/api/hit', { method: 'POST' }).then((response) => response.json())));
  assert.deepEqual(answers.map(({ hits }) => hits).sort((a, b) => a - b), Array.from({ length: 100 }, (_, index) => index + 1));
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 100 });
});

test('every answer is JSON that cannot be sniffed, cached, or read cross-origin, and sets no cookie', async () => {
  const { call } = setup();
  const answers = await Promise.all([
    call('/api/hit'), call('/api/hit', { method: 'POST' }), call('/api/scores'), call('/api/nope'), call('/api/hit', { method: 'DELETE' }),
    call('/api/runs', { method: 'POST', body: { mode: 'classic' } }), call('/api/runs', { method: 'POST', body: { mode: 'nope' } })
  ]);
  for (const response of answers) {
    assert.match(response.headers.get('Content-Type'), /^application\/json/);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.equal([...response.headers.keys()].some((name) => name.startsWith('access-control')), false);
  }
});

test('unknown paths are 404 and wrong methods are 405 with Allow', async () => {
  const { call } = setup();
  assert.equal((await call('/api/nope')).status, 404);
  const wrong = await call('/api/runs');
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get('Allow'), 'POST');
});

test('a cross-site POST is refused and counts nothing', async () => {
  const { call } = setup();
  const crossSite = await call('/api/hit', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(crossSite.status, 403);
  const sameSite = await call('/api/hit', { method: 'POST', headers: { 'Sec-Fetch-Site': 'same-site' } });
  assert.equal(sameSite.status, 403);
  const foreignOrigin = await call('/api/hit', { method: 'POST', headers: { 'Sec-Fetch-Site': '', Origin: 'https://example.com' } });
  assert.equal(foreignOrigin.status, 403);
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 0 });
});

test('over the limit, writes get 429 with Retry-After and touch nothing, while reads carry on', async () => {
  const { env, call, run, post } = setup();
  const token = await run();
  env.WRITE_LIMIT.limit = async () => ({ success: false });
  for (const response of [await call('/api/hit', { method: 'POST' }), await call('/api/runs', { method: 'POST', body: { mode: 'classic' } }), await post(token, 1)]) {
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '60');
  }
  assert.deepEqual(await (await call('/api/hit')).json(), { hits: 0 });
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM runs').get().n, 1);
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM scores').get().n, 0);
  assert.equal((await call('/api/scores')).status, 200);
});

test('the limit is keyed per connecting address, hashed, in its own part of the namespace', async () => {
  const { env, call } = setup();
  const keys = [];
  env.WRITE_LIMIT.limit = async ({ key }) => { keys.push(key); return { success: true }; };
  await call('/api/hit', { method: 'POST' });
  await call('/api/hit', { method: 'POST' });
  await call('/api/hit', { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.7' } });
  await call('/api/hit');
  assert.equal(keys.length, 3);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[2]);
  for (const key of keys) assert.match(key, /^retro:[0-9a-f]{32}$/);
});

test('no address reaches the database', async () => {
  const { env, clock, call, run, post } = setup();
  await call('/api/hit', { method: 'POST' });
  const token = await run();
  clock.now += MINUTE;
  await post(token, 50);
  const tables = ['counters', 'runs', 'scores'].map((name) => env.DB.sqlite.prepare(`SELECT * FROM ${name}`).all());
  assert.equal(JSON.stringify(tables).includes('203.0.113.9'), false);
});

test('a broken database answers 503 JSON, so the page can show its fallback', async () => {
  const { env, call } = setup();
  const broken = () => { throw new Error('D1 is down'); };
  mock.method(console, 'error', () => {});
  env.DB = { prepare: broken, batch: broken };
  for (const response of [await call('/api/hit'), await call('/api/hit', { method: 'POST' }), await call('/api/scores'), await call('/api/runs', { method: 'POST', body: { mode: 'daily' } })]) {
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'unavailable' });
  }
});

test('a run needs a real mode and a JSON body', async () => {
  const { call } = setup();
  assert.equal((await call('/api/runs', { method: 'POST', body: { mode: 'hard' } })).status, 400);
  assert.equal((await call('/api/runs', { method: 'POST' })).status, 400);
  const notJson = await call('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  assert.equal(notJson.status, 400);
  const started = await call('/api/runs', { method: 'POST', body: { mode: 'daily' } });
  assert.equal(started.status, 201);
  const run = await started.json();
  assert.equal(run.day, '2026-11-04');
  assert.equal(run.expiresAt, WEDNESDAY + RUN_TTL_MS);
});

test('a plausible score lands on the weekly and all-time boards', async () => {
  const { clock, run, post, boards } = setup();
  const token = await run();
  clock.now += MINUTE;
  const posted = await post(token, 120, 'S4M');
  assert.equal(posted.status, 201);
  const { weekly, allTime, daily } = await boards();
  assert.deepEqual(weekly, [{ initials: 'S4M', score: 120 }]);
  assert.deepEqual(allTime, [{ initials: 'S4M', score: 120 }]);
  assert.deepEqual(daily, []);
});

test('a malformed score is refused without spending the run', async () => {
  const { clock, run, post } = setup();
  const token = await run();
  clock.now += MINUTE;
  for (const score of [0, -5, 1.5, '40', null, Number.MAX_SAFE_INTEGER + 1, undefined]) {
    assert.equal((await post(token, score)).status, 400, `score ${score}`);
  }
  assert.equal((await post(token, 40)).status, 201);
});

test('a score too high for the time played is refused and spends the run', async () => {
  const { env, clock, run, post } = setup();
  const token = await run();
  clock.now += 10_000;
  const ceiling = maxScore(10_000, 'classic');
  const refused = await post(token, ceiling + 1);
  assert.equal(refused.status, 422);
  assert.deepEqual(await refused.json(), { error: 'implausible' });
  assert.equal((await post(token, 1)).status, 409);
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM scores').get().n, 0);
});

test('the best possible score for the time played is accepted', async () => {
  const { clock, run, post } = setup();
  const token = await run();
  clock.now += 10_000;
  assert.equal((await post(token, maxScore(10_000, 'classic'))).status, 201);
});

test('an instant score is refused, because nothing can land in the first moments', async () => {
  const { run, post } = setup();
  assert.equal((await post(await run(), 500)).status, 422);
  assert.equal(maxScore(0, 'classic') <= 30, true);
});

test('a run can post only once, even when two posts race', async () => {
  const { env, clock, run, post } = setup();
  const token = await run();
  clock.now += MINUTE;
  const statuses = (await Promise.all([post(token, 30), post(token, 30), post(token, 30)])).map(({ status }) => status).sort();
  assert.deepEqual(statuses, [201, 409, 409]);
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM scores').get().n, 1);
  assert.deepEqual(await (await post(token, 30)).json(), { error: 'run_closed' });
});

test('a run expires, and an unknown or malformed token gets the same answer', async () => {
  const { clock, run, post } = setup();
  const token = await run();
  const lastMoment = await run();
  clock.now += RUN_TTL_MS - 1;
  assert.equal((await post(lastMoment, 10)).status, 201);
  clock.now += 1;
  assert.equal((await post(token, 10)).status, 409);
  assert.equal((await post('00000000-0000-4000-8000-000000000000', 10)).status, 409);
  assert.equal((await post('not-a-token', 10)).status, 409);
  assert.equal((await post(undefined, 10)).status, 409);
});

test('starting a run clears out expired ones', async () => {
  const { env, clock, run } = setup();
  await run();
  await run();
  clock.now += RUN_TTL_MS;
  await run();
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM runs').get().n, 1);
});

test('initials are exactly three of A-Z and 0-9', () => {
  for (const good of ['AAA', 'S4M', '007', 'ZZ9']) assert.equal(validInitials(good), true, good);
  for (const bad of ['', 'AA', 'AAAA', 'aaa', 'A A', 'A-B', 'ÀBC', 'AB\n', '<b>', 123, null, undefined, ['ABC']]) assert.equal(validInitials(bad), false, String(bad));
});

test('the filter catches offensive combinations and digit disguises, and leaves everyone else alone', () => {
  for (const bad of ['ASS', 'A55', '455', 'FAG', 'F4G', 'F46', 'S3X', 'N1G', 'KKK']) assert.equal(offensive(bad), true, bad);
  for (const fine of ['SAM', 'FOX', 'GAY', 'BUN', 'PUP', 'AAA', '007', 'CAT', 'DOG', 'ACE', 'MEL']) assert.equal(offensive(fine), false, fine);
});

test('refused initials leave the run open, so the player can pick again', async () => {
  const { clock, run, post, boards } = setup();
  const token = await run();
  clock.now += MINUTE;
  const filtered = await post(token, 30, 'A55');
  assert.equal(filtered.status, 422);
  assert.deepEqual(await filtered.json(), { error: 'bad_initials' });
  assert.equal((await post(token, 30, 'ab')).status, 400);
  assert.equal((await post(token, 30, '<i>')).status, 400);
  assert.equal((await post(token, 30, 'SAM')).status, 201);
  assert.deepEqual((await boards()).weekly, [{ initials: 'SAM', score: 30 }]);
});

test('a week runs from Monday 00:00 UTC to the last moment of Sunday', () => {
  assert.equal(weekOf(Date.UTC(2026, 10, 2, 0, 0, 0)), '2026-11-02');
  assert.equal(weekOf(WEDNESDAY), '2026-11-02');
  assert.equal(weekOf(Date.UTC(2026, 10, 8, 23, 59, 59, 999)), '2026-11-02');
  assert.equal(weekOf(Date.UTC(2026, 10, 9, 0, 0, 0)), '2026-11-09');
  assert.equal(weekOf(Date.UTC(2027, 0, 3, 12)), '2026-12-28');
  assert.equal(weekOf(Date.UTC(2027, 0, 4)), '2027-01-04');
});

test('the weekly board empties at Monday 00:00 UTC while all-time keeps the score', async () => {
  const { clock, run, post, boards } = setup(Date.UTC(2026, 10, 8, 23, 50));
  const token = await run();
  clock.now = Date.UTC(2026, 10, 8, 23, 59, 59, 999);
  assert.equal((await post(token, 200, 'OLD')).status, 201);
  assert.deepEqual((await boards()).weekly, [{ initials: 'OLD', score: 200 }]);
  clock.now = Date.UTC(2026, 10, 9);
  const monday = await boards();
  assert.equal(monday.week, '2026-11-09');
  assert.deepEqual(monday.weekly, []);
  assert.deepEqual(monday.allTime, [{ initials: 'OLD', score: 200 }]);
});

test('daily scores keep to their own board, which turns over at 00:00 UTC', async () => {
  const { clock, run, post, boards } = setup();
  const token = await run('daily');
  clock.now += MINUTE;
  assert.equal((await post(token, 25, 'DAY')).status, 201);
  const today = await boards();
  assert.deepEqual(today.daily, [{ initials: 'DAY', score: 25 }]);
  assert.deepEqual(today.weekly, []);
  assert.deepEqual(today.allTime, []);
  clock.now = Date.UTC(2026, 10, 5);
  assert.deepEqual((await boards()).daily, []);
});

test('a daily run that crosses midnight is filed under the day it was played', async () => {
  const { env, clock, run, post } = setup(Date.UTC(2026, 10, 4, 23, 59));
  const token = await run('daily');
  clock.now = Date.UTC(2026, 10, 5, 0, 1);
  assert.equal((await post(token, 25)).status, 201);
  assert.equal(env.DB.sqlite.prepare('SELECT day FROM scores').get().day, '2026-11-04');
});

test('boards show the top ten, highest first, and the earlier score wins a tie', async () => {
  const { clock, run, post, boards } = setup();
  const tokens = [];
  for (let index = 0; index < 12; index += 1) tokens.push(await run());
  clock.now += 5 * MINUTE;
  for (const [index, token] of tokens.entries()) await post(token, index === 11 ? 5 : 100 + index, `P${String(index).padStart(2, '0')}`);
  const tie = await run();
  clock.now += MINUTE;
  await post(tie, 110, 'TIE');
  const { allTime } = await boards();
  assert.equal(allTime.length, 10);
  assert.deepEqual(allTime.slice(0, 3), [{ initials: 'P10', score: 110 }, { initials: 'TIE', score: 110 }, { initials: 'P09', score: 109 }]);
  assert.equal(allTime.some(({ initials }) => initials === 'P11'), false);
});

test('the ceiling rises with time and stays within the run token\'s life', () => {
  let previous = -1;
  for (let seconds = 0; seconds <= 1800; seconds += 30) {
    const ceiling = maxScore(seconds * 1000, 'classic');
    assert.equal(ceiling >= previous, true);
    previous = ceiling;
  }
  assert.equal(maxScore(60_000, 'daily') < maxScore(60_000, 'classic'), true);
  assert.equal(previous < 40_000, true);
});

test('the server\'s numbers still match the game', () => {
  const found = (pattern) => assert.match(fetchJs, pattern);
  assert.equal(Math.max(...[...fetchJs.matchAll(/pts: (\d+)/g)].map(([, points]) => Number(points))), GAME.bestPoints);
  found(new RegExp(`acc >= ${GAME.tickMs}\\)`));
  found(new RegExp(`Math\\.max\\(${GAME.minGap}, ${GAME.startGap} - pace\\(\\) / ${GAME.gapDivisor}\\)`));
  found(new RegExp(`Math\\.min\\(${GAME.maxSpeed}, \\.${GAME.startSpeed * 10} \\+ pace\\(\\) / ${GAME.speedDivisor}\\)`));
  found(new RegExp(`speed \\+ rand\\(\\) \\* \\.${GAME.speedJitter * 10}`));
  found(new RegExp(`y: -8,`));
  found(new RegExp(`it\\.y > ${GAME.fallDistance - 8}`));
});

// Runs the real site/js/fetch.js with a stand-in canvas. Frames are stepped by hand, because
// requestAnimationFrame does not fire in a hidden tab, or here.
function loadGame({ storage = {}, board, random, canvas = {}, today, buttons = [], probe = false } = {}) {
  const listeners = {};
  const quiet = new Proxy({}, { get: (target, name) => (name in target ? target[name] : () => {}), set: (target, name, value) => { target[name] = value; return true; } });
  const element = { width: 0, height: 0, getContext: () => quiet, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, width: 272 }), focus() {}, ...canvas };
  let frame = null;
  const sandbox = {
    document: { getElementById: () => element, querySelectorAll: () => buttons },
    Image: class {},
    localStorage: { getItem: (key) => storage[key] ?? null, setItem: (key, value) => { storage[key] = String(value); } },
    addEventListener: (name, handler) => { listeners[name] = handler; },
    requestAnimationFrame: (callback) => { frame = callback; }
  };
  sandbox.window = sandbox;
  if (board) sandbox.denBoard = board;
  vm.createContext(sandbox);
  if (random) { sandbox.fake = random; vm.runInContext('Math.random = fake', sandbox); }
  if (today) vm.runInContext(`Date = class extends Date { constructor() { super('${today}T12:00:00Z'); } }`, sandbox);
  sandbox.dropped = [];
  const source = probe ? fetchJs.replace('drops++;', 'drops++; dropped.push([tick, items[items.length - 1].k, items[items.length - 1].x, items[items.length - 1].v]);') : fetchJs;
  assert.equal(source !== fetchJs, probe);
  vm.runInContext(source, sandbox);
  let time = 0;
  return {
    press: (key, target = {}) => listeners.keydown({ key, target, preventDefault() {} }),
    step(ticks) { for (let index = 0; index < ticks; index += 1) { time += 16.67; const callback = frame; callback(time); } },
    context: sandbox
  };
}

test('a perfect player fed the best possible drops never beats the ceiling, and the ceiling is close', () => {
  const pattern = [0.5, 0.5, 0.999999]; // a gold chain, dead centre where Sammy stands, at top speed
  let draw = 0;
  const seen = [];
  const game = loadGame({
    random: () => pattern[draw++ % 3],
    canvas: {},
    board: { runStart() {}, runOver() {} }
  });
  const scoreOf = () => {
    let latest = 0;
    const context = game.context.document.getElementById().getContext();
    context.fillText = (text) => { const match = /^SCORE (\d+)$/.exec(text); if (match) latest = Number(match[1]); };
    game.step(1);
    return latest;
  };
  game.step(1);
  game.press(' ');
  for (const seconds of [5, 15, 30, 60, 120]) {
    while (seen.length < seconds * 60) seen.push(scoreOf());
    const reached = seen.at(-1);
    const ceiling = maxScore(seconds * 1000 - 2000, 'classic');
    assert.equal(reached <= ceiling, true, `${reached} points at ${seconds}s, ceiling ${ceiling}`);
    assert.equal(reached >= ceiling * 0.9, true, `${reached} points at ${seconds}s, ceiling ${ceiling}`);
  }
});

// Plays a daily run holding one key, and returns every drop with the tick it appeared on.
function dailyDrops(today, key) {
  const started = [];
  const button = { getAttribute: () => 'daily', setAttribute() {}, addEventListener(name, handler) { this.click = handler; } };
  const game = loadGame({ today, buttons: [button], probe: true, board: { runStart: (...args) => started.push(args), runOver() {} } });
  game.step(1);
  button.click();
  game.press(' ');
  game.press(key);
  game.step(3000);
  assert.deepEqual(started, [['daily', today]]);
  return JSON.parse(JSON.stringify(game.context.dropped)); // out of the sandbox's realm, for deepEqual
}

test('a daily run drops the same things at the same moments, however the player plays', () => {
  const left = dailyDrops('2026-11-04', 'ArrowLeft');
  const right = dailyDrops('2026-11-04', 'ArrowRight');
  const shared = Math.min(left.length, right.length);
  assert.equal(shared >= 20, true, `only ${shared} drops to compare`);
  assert.deepEqual(left.slice(0, shared), right.slice(0, shared));
  assert.notDeepEqual(dailyDrops('2026-11-05', 'ArrowLeft').slice(0, shared), left.slice(0, shared));
});

test('without community.js the game plays and the local high score still saves', () => {
  const storage = { 'den.fetch': '3' };
  const pattern = [0.95, 0.5, 0.5]; // bugs dead centre: three hits end the game
  let draw = 0;
  const game = loadGame({ storage, random: () => pattern[draw++ % 3] });
  game.step(1);
  game.press(' ');
  game.step(2000);
  assert.equal(storage['den.fetch'], '3');
});

test('a game over tells the board the score straight away, and a new best still saves locally', () => {
  const storage = {};
  const calls = [];
  // One gold chain, then bugs, all dead centre.
  const sequence = [0.5, 0.5, 0.9, ...Array.from({ length: 30 }, (_, index) => [0.95, 0.5, 0.9][index % 3])];
  let draw = 0;
  const game = loadGame({
    storage,
    random: () => sequence[draw++ % sequence.length],
    board: { runStart: (mode, day) => calls.push(['start', mode, day]), runOver: (score) => calls.push(['over', score]) }
  });
  game.step(1);
  game.press(' ');
  game.step(2000);
  assert.deepEqual(calls[0], ['start', 'classic', null]);
  assert.deepEqual(calls[1], ['over', 5]);
  assert.equal(storage['den.fetch'], '5');
});

test('typing in the form neither steers Sammy nor starts a game', () => {
  const calls = [];
  const game = loadGame({ board: { runStart: () => calls.push('start'), runOver() {} } });
  game.step(1);
  game.press(' ', { tagName: 'INPUT' });
  game.press('Enter', { tagName: 'INPUT' });
  game.press(' ', { tagName: 'BUTTON' });
  assert.deepEqual(calls, []);
  game.press(' ', { tagName: 'CANVAS' });
  assert.deepEqual(calls, ['start']);
});
