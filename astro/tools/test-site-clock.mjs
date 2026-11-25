// The site's own clock (worker/src/site-clock.js): a Durable Object alarm that runs the console's
// tick every minute without a cron trigger or GitHub Actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOCK_EVERY_MS, SCHEDULER_HEADER, SiteClock, resetClockForTests, runClock, startClock } from '../worker/src/site-clock.js';
import { consoleRequest } from '../worker/src/admin-console.js';

const storage = () => {
  let alarm = null;
  return { getAlarm: async () => alarm, setAlarm: async (at) => { alarm = at; }, get alarm() { return alarm; } };
};

test('ensure sets an alarm only when none is set', async () => {
  const state = { storage: storage() };
  const clock = new SiteClock(state, {});
  await clock.fetch(new Request('https://site-clock.internal/ensure'));
  const first = state.storage.alarm;
  assert.ok(first > Date.now() - 1000);
  await state.storage.setAlarm(first + 99999);
  await clock.fetch(new Request('https://site-clock.internal/ensure'));
  assert.equal(state.storage.alarm, first + 99999, 'a running clock is left alone');
  assert.equal((await clock.fetch(new Request('https://site-clock.internal/other'))).status, 404);
});

test('each alarm runs the console tick, marked as the clock, then sets the next alarm', async () => {
  const seen = [];
  const env = { SITE_ORIGIN: 'https://akasammythepuppy.me', ADMIN: { fetch: async (request) => { seen.push(request); return Response.json({ ok: true, ran: [] }); } } };
  const state = { storage: storage() };
  const before = Date.now();
  await new SiteClock(state, env).alarm();
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, 'POST');
  assert.equal(new URL(seen[0].url).pathname, '/admin/api/cron/tick');
  assert.equal(seen[0].headers.get(SCHEDULER_HEADER), 'site-clock');
  assert.ok(state.storage.alarm >= before + CLOCK_EVERY_MS);
});

test('a failing tick still sets the next alarm, and reports the failure', async () => {
  const env = { ADMIN: { fetch: async () => new Response('no', { status: 500 }) } };
  const state = { storage: storage() };
  await assert.rejects(new SiteClock(state, env).alarm(), /500/);
  assert.ok(state.storage.alarm > Date.now(), 'the clock keeps going');
  await assert.rejects(runClock({ ADMIN: { fetch: async () => { throw new Error('down'); } } }), /down/);
  assert.deepEqual(await runClock({}), { skipped: 'no console' });
});

test('the site starts the clock once per isolate, without waiting on it', async () => {
  resetClockForTests();
  const calls = [];
  const env = { SITE_CLOCK: { idFromName: (name) => name, get: (id) => ({ fetch: async (url) => { calls.push([id, url]); return new Response('{}'); } }) } };
  const waited = [];
  const ctx = { waitUntil: (promise) => waited.push(promise) };
  startClock(env, ctx);
  startClock(env, ctx);
  await Promise.all(waited);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'site');
  startClock({}, ctx);
  resetClockForTests();
});

test('a browser cannot pass itself off as the clock: the header is dropped before forwarding', () => {
  const forwarded = consoleRequest(new Request('https://akasammythepuppy.me/admin/api/cron/tick', { method: 'POST', headers: { [SCHEDULER_HEADER]: 'site-clock' } }), null);
  assert.equal(forwarded.headers.get(SCHEDULER_HEADER), null);
});
