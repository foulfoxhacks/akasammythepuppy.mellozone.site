// The console's notification centre (worker/src/admin-notifications.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { allNotifications, localNotifications, urgentCount } from '../worker/src/admin-notifications.js';

const schema = await fs.readFile(path.join(import.meta.dirname, 'site-db.sql'), 'utf8');
const NOW = Date.parse('2026-12-01T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {bind: (...values) => { args = values; return api; }, all: async () => ({results: statement.all(...args)}), first: async () => statement.get(...args) ?? null, run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})};
      return api;
    }
  };
}
const kv = (values = {}) => ({get: async (key) => values[key] ?? null});

function healthy() {
  const env = {SITE_DB: d1(), FEEDS: kv()};
  env.SITE_DB.raw.prepare('INSERT INTO cron_ticks (id, polled_at, source) VALUES (1, ?, ?)').run(iso(NOW - 60000), 'site-clock');
  return env;
}

test('a healthy site has nothing to say', async () => {
  assert.deepEqual(await localNotifications(healthy(), {now: NOW}), []);
});

test('failed jobs, a stopped clock and a publisher waiting for keys each become an item, worst first', async () => {
  const env = {SITE_DB: d1(), FEEDS: kv()};
  const add = env.SITE_DB.raw.prepare('INSERT INTO jobs (name, every_minutes, next_run_at, last_run_at, last_status, last_detail) VALUES (?, 5, ?, ?, ?, ?)');
  add.run('indexnow', iso(NOW), iso(NOW - 3600000), 'failed', 'IndexNow answered HTTP 403');
  add.run('publish-scheduled', iso(NOW), iso(NOW - 60000), 'ok', 'Waiting for the GitHub App on the Keys page.');
  const items = await localNotifications(env, {now: NOW, counts: {guestbook: 2, reports: 0}});
  assert.deepEqual(items.map((item) => [item.id, item.tone]), [['job-indexnow', 'bad'], ['clock-quiet', 'bad'], ['publish-waiting', 'warn'], ['guestbook', 'info']]);
  assert.equal(items[0].detail, 'IndexNow answered HTTP 403');
  assert.equal(items[0].href, '/admin/system');
  assert.equal(urgentCount(items), 3, 'the badge leaves out what is only informational');
});

test('security findings: known-exploited is urgent, high and critical need a look, and a stale report is said', async () => {
  const report = (findings, checkedAt = iso(NOW - 3600000)) => ({'security:report': JSON.stringify({checkedAt, findings})});
  let env = {...healthy(), FEEDS: kv(report([{kev: {added: '2026-11-01'}}, {severity: 'HIGH'}]))};
  assert.deepEqual((await localNotifications(env, {now: NOW})).map((item) => [item.id, item.tone]), [['security-kev', 'bad']]);
  env = {...healthy(), FEEDS: kv(report([{nvd: {severity: 'CRITICAL'}}, {severity: 'LOW'}], iso(NOW - 2 * 86400000)))};
  const items = await localNotifications(env, {now: NOW});
  assert.deepEqual(items.map((item) => item.id).sort(), ['security-high', 'security-stale']);
  assert.match(items.find((item) => item.id === 'security-high').title, /^1 high or critical advisory/);
});

test('a database that can’t be read is itself reported, not taken as all clear', async () => {
  const env = {SITE_DB: {prepare: () => ({bind: () => ({all: async () => { throw new Error('down'); }})})}, FEEDS: kv()};
  const ids = (await localNotifications(env, {now: NOW})).map((item) => item.id);
  assert.ok(ids.includes('jobs-unreadable') && ids.includes('clock-quiet'));
});

test('the page adds any Worker whose latest build failed, linked to its log', async () => {
  const deploys = async () => ({workers: [
    {name: 'foulfoxhacks-dev', label: 'foulfoxhacks.dev', builds: {ok: true, value: [{id: 'b1', outcome: 'fail', commit: 'abcdef123', message: 'Break it', createdOn: iso(NOW)}]}},
    {name: 'akasammythepuppy-admin', label: 'Admin console', builds: {ok: true, value: [{id: 'b2', outcome: 'success'}]}},
    {name: 'akasammythepuppy-retro-static', label: 'The Foxxo Den', builds: {ok: false, error: 'x'}}
  ]});
  const items = await allNotifications(healthy(), {now: NOW, deploys});
  assert.deepEqual(items.map((item) => [item.id, item.href]), [['build-foulfoxhacks-dev', '/admin/deploys?log=b1']]);
  assert.equal(items[0].detail, 'Break it (abcdef1)');
  assert.deepEqual(await allNotifications(healthy(), {now: NOW, deploys: async () => { throw new Error('no keys'); }}), [], 'no Deploys keys, no build items, no failure');
});
