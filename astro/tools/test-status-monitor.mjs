// Status monitoring, notifications and the GitHub webhook (worker/src/status-*.js, notify-*.js,
// github-webhook.js), against Node's SQLite with the site's real schema (tools/site-db.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  acceptHeartbeat, checkMaintenance, checkMonitor, checkTarget, createIncident, getIncident, getMonitor, hostProblem, incidentUpdates, isStale, listIncidents,
  newHeartbeatToken, nextState, overall, runDueMonitors, runMonitorNow, runProbe, saveMaintenance, saveMonitor, statusMatcher, valueAt, windowStats, dailyHistories,
  engineHealth, workloadBudget, retireMonitor, setIncidentFollowUp, addIncidentUpdate, listMonitors, setMonitorEnabled, recordJobHeartbeat
} from '../worker/src/status-monitor.js';
import { availableAt, channelWants, checkChannel, sampleEvent, checkDestination, formatMessage, queueEvent, renderTemplate, replayDelivery, saveChannel } from '../worker/src/notify-events.js';
import { checkSchedule, fromLocalInput, nextRun, runSchedules, saveSchedule, toLocalInput } from '../worker/src/notify-schedules.js';
import { backoff, deliverDue, drainAutomationEvents, hmacHex, redact, sendDelivery, saveChannelSecret, testChannel } from '../worker/src/notify-delivery.js';
import { createHookSecret, githubHookRequest, summarize, validSignature } from '../worker/src/github-webhook.js';
import { badgeSvg, statusHostRedirect, statusRequest } from '../worker/src/status-pages.js';
import { runStatusClock } from '../worker/src/status-clock.js';
import { isIndexablePath } from '../worker/src/site-paths.js';
import { enqueueEvent, jobFailure } from '../worker/src/automation-events.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const migration = await fs.readFile(path.join(root, 'migrations/0005_status_monitoring.sql'), 'utf8');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    async batch(statements) { const results = []; for (const statement of statements) results.push(await statement.run()); return results; },
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values.map((value) => (value === undefined ? null : value)); return api; },
        all: async () => ({results: statement.all(...args)}),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}
const kv = () => {
  const store = new Map();
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
};
const environment = () => ({SITE_DB: d1(), ADMIN_GRANTS: kv(), ADMIN_GRANT_KEY: 'ab'.repeat(32)});
const NOW = Date.parse('2026-12-04T15:00:00.000Z');
const response = (status, body = null, headers = {}) => new Response([101, 204, 205, 304].includes(status) ? null : body, {status, headers});

const monitorFields = (extra = {}) => ({id: 'site-home', name: 'Creator site', service_group: 'Websites', kind: 'http', target: 'https://akasammythepuppy.me/', expect_status: '200-299',
  interval_minutes: '120', fail_threshold: '2', recover_threshold: '2', impact: 'major', enabled: '1', public: '1', ...extra});

async function addMonitor(env, extra = {}, now = NOW) {
  const checked = checkMonitor(monitorFields(extra));
  assert.equal(checked.error, undefined, checked.error);
  await saveMonitor(env.SITE_DB, checked.value, {now, creating: true});
  return checked.value;
}

test('the migration and the schema snapshot agree', () => {
  for (const table of ['status_monitors', 'status_state', 'status_checks', 'status_daily', 'status_incidents', 'status_incident_updates', 'status_maintenance', 'notify_channels', 'notify_schedules', 'notify_outbox', 'github_deliveries']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} `));
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} `));
  }
});

test('only public hosts can be checked', () => {
  for (const host of ['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.4', '169.254.169.254', '[::1]', 'fd00::1', 'printer.local', 'admin-backend.internal']) assert.ok(hostProblem(host), host);
  for (const host of ['akasammythepuppy.me', '1.1.1.1', 'openradio.foulfoxhacks.dev']) assert.equal(hostProblem(host), null, host);
  assert.ok(checkTarget('ftp://example.org').error);
  assert.ok(checkTarget('https://user:pw@akasammythepuppy.me/').error);
  assert.equal(checkTarget('https://akasammythepuppy.me/#x').value, 'https://akasammythepuppy.me/');
});

test('expected statuses, JSON paths and monitor checks', () => {
  assert.ok(statusMatcher('2xx')(204));
  assert.ok(statusMatcher('200,301')(301));
  assert.equal(statusMatcher('200,301')(302), false);
  assert.equal(statusMatcher('nope'), null);
  assert.equal(valueAt({data: {items: [{ok: true}]}}, 'data.items.0.ok'), true);
  assert.equal(valueAt({a: 1}, 'a.b'), undefined);
  assert.equal(checkMonitor(monitorFields({id: 'Bad Id'})).field, 'id');
  assert.equal(checkMonitor(monitorFields({id: 'api'})).field, 'id');
  assert.equal(checkMonitor(monitorFields({kind: 'keyword'})).field, 'keyword');
  assert.equal(checkMonitor(monitorFields({target: 'http://localhost/'})).field, 'target');
  assert.equal(checkMonitor(monitorFields({interval_minutes: '99999'})).value.interval_minutes, 1440);
  assert.equal(checkMonitor(monitorFields({kind: 'dns', target: '_minecraft._tcp.mc.foulfoxhacks.dev', dns_type: 'SRV'})).value.target, '_minecraft._tcp.mc.foulfoxhacks.dev');
});

test('the state machine needs consecutive results before it changes', () => {
  const monitor = {fail_threshold: 2, recover_threshold: 2};
  let state = nextState(null, {outcome: 'up'}, monitor);
  assert.deepEqual([state.state, state.transition], ['up', 'known']);
  state = nextState(state, {outcome: 'down'}, monitor);
  assert.deepEqual([state.state, state.transition], ['up', null]);
  state = nextState(state, {outcome: 'down'}, monitor);
  assert.deepEqual([state.state, state.transition], ['down', 'down']);
  state = nextState(state, {outcome: 'up'}, monitor);
  assert.equal(state.state, 'down');
  state = nextState(state, {outcome: 'up'}, monitor);
  assert.deepEqual([state.state, state.transition], ['up', 'up']);
  state = nextState(state, {outcome: 'degraded'}, monitor);
  assert.equal(state.state, 'up');
  state = nextState(state, {outcome: 'degraded'}, monitor);
  assert.deepEqual([state.state, state.transition], ['degraded', 'degraded']);
  state = nextState(state, {outcome: 'up'}, monitor);
  assert.deepEqual([state.state, state.transition], ['up', 'recovered']);

  const downToDegraded = nextState(
    {state: 'down', consecutive_failures: 2, consecutive_successes: 1, consecutive_slow: 1},
    {outcome: 'degraded'},
    monitor
  );
  assert.deepEqual([downToDegraded.state, downToDegraded.transition], ['degraded', 'degraded']);
});

test('probes tell a timeout, a wrong status, a wrong body and a bad JSON value apart', async () => {
  const base = {kind: 'http', target: 'https://akasammythepuppy.me/', method: 'GET', expect_status: '200-299', timeout_ms: 50, degraded_ms: 0};
  assert.equal((await runProbe(base, {fetchImpl: async () => response(200, 'ok')})).outcome, 'up');
  const wrong = await runProbe(base, {fetchImpl: async () => response(503)});
  assert.deepEqual([wrong.outcome, wrong.statusCode], ['down', 503]);
  const hang = await runProbe(base, {fetchImpl: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'}))))});
  assert.match(hang.reason, /No answer within 50 ms/);
  const keyword = await runProbe({...base, kind: 'keyword', keyword: 'Sammy', keyword_mode: 'contains'}, {fetchImpl: async () => response(200, '<h1>Maintenance</h1>')});
  assert.match(keyword.reason, /isn’t on the page/);
  const json = await runProbe({...base, kind: 'json', json_path: 'status', json_expect: 'ok'}, {fetchImpl: async () => response(200, '{"status":"degraded"}')});
  assert.match(json.reason, /expected ok/);
  const provider = {...base, kind: 'json', json_path: 'status.indicator', json_expect: 'none|minor'};
  const providerOperational = await runProbe(provider, {fetchImpl: async () => response(200, '{"status":{"indicator":"none"}}')});
  const providerMinor = await runProbe(provider, {fetchImpl: async () => response(200, '{"status":{"indicator":"minor"}}')});
  const providerMajor = await runProbe(provider, {fetchImpl: async () => response(200, '{"status":{"indicator":"major"}}')});
  assert.equal(providerOperational.outcome, 'up');
  assert.equal(providerMinor.outcome, 'degraded');
  assert.match(providerMinor.reason, /degraded; expected none/);
  assert.equal(providerMajor.outcome, 'down');
  const redirectToPrivate = await runProbe(base, {fetchImpl: async () => response(302, '', {location: 'http://10.0.0.1/'})});
  assert.match(redirectToPrivate.reason, /can’t be checked/);
  let clock = 0;
  const slow = await runProbe({...base, degraded_ms: 100}, {fetchImpl: async () => { clock += 500; return response(200); }, clock: () => clock});
  assert.equal(slow.outcome, 'degraded');
  const dns = await runProbe({kind: 'dns', target: 'mc.foulfoxhacks.dev', dns_type: 'A', timeout_ms: 100}, {fetchImpl: async () => response(200, JSON.stringify({Status: 0, Answer: [{type: 1, data: '1.2.3.4'}]}))});
  assert.equal(dns.outcome, 'up');
});

test('two failed scheduled checks open one incident, alert subscribers once, and recovery resolves it', async () => {
  const env = environment();
  const monitor = await addMonitor(env);
  const channel = checkChannel({id: 'discord-alerts', name: 'Alerts', kind: 'discord', events: ['monitor.down', 'monitor.up'], enabled: '1'}, {monitorIds: [monitor.id]});
  await saveChannel(env.SITE_DB, channel.value, {creating: true});
  const down = async () => response(500);
  let at = NOW;
  await runDueMonitors(env, {now: at, fetchImpl: down, clock: () => at});
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).state, 'unknown');
  // The same slot can't run twice.
  assert.deepEqual(await runDueMonitors(env, {now: at, fetchImpl: down, clock: () => at}), []);
  at += 120 * 60000;
  await runDueMonitors(env, {now: at, fetchImpl: down, clock: () => at});
  const failing = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(failing.state, 'down');
  assert.ok(failing.open_incident_id);
  const incidents = await listIncidents(env.SITE_DB, {open: true});
  assert.equal(incidents.length, 1);
  const outbox = env.SITE_DB.raw.prepare('SELECT * FROM notify_outbox').all();
  assert.deepEqual(outbox.map((row) => row.event_type), ['monitor.down']);
  at += 120 * 60000;
  await runDueMonitors(env, {now: at, fetchImpl: down, clock: () => at});
  assert.equal((await listIncidents(env.SITE_DB, {open: true})).length, 1, 'still one incident');
  for (let index = 0; index < 2; index += 1) {
    at += 120 * 60000;
    await runDueMonitors(env, {now: at, fetchImpl: async () => response(200), clock: () => at});
  }
  const recovered = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(recovered.state, 'up');
  assert.equal(recovered.open_incident_id, null);
  const incident = await getIncident(env.SITE_DB, incidents[0].id);
  assert.equal(incident.state, 'resolved');
  assert.equal((await incidentUpdates(env.SITE_DB, incident.id)).length, 2);
  assert.deepEqual(env.SITE_DB.raw.prepare('SELECT event_type FROM notify_outbox ORDER BY created_at').all().map((row) => row.event_type), ['monitor.down', 'monitor.up']);
  const history = (await dailyHistories(env.SITE_DB, 90, at))(monitor.id);
  const stats = windowStats(history, {days: 1, createdAt: null, now: at});
  assert.equal(stats.down, 360);
  assert.equal(stats.up, 240);
});

test('maintenance keeps checks running but opens no incident and sends nothing', async () => {
  const env = environment();
  const monitor = await addMonitor(env);
  await saveChannel(env.SITE_DB, checkChannel({id: 'all', name: 'All', kind: 'slack', events: ['monitor.*', 'maintenance.*'], enabled: '1'}).value, {creating: true});
  const window = checkMaintenance({title: 'Host move', starts_at: new Date(NOW - 60000).toISOString(), ends_at: new Date(NOW + 6 * 3600000).toISOString(), monitor_ids: [monitor.id]}, NOW);
  await saveMaintenance(env.SITE_DB, window.value, {now: NOW});
  let at = NOW;
  for (let index = 0; index < 2; index += 1) { await runDueMonitors(env, {now: at, fetchImpl: async () => response(502), clock: () => at}); at += 120 * 60000; }
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).state, 'down');
  assert.equal((await listIncidents(env.SITE_DB)).length, 0);
  assert.equal(env.SITE_DB.raw.prepare(`SELECT COUNT(*) AS n FROM notify_outbox WHERE event_type LIKE 'monitor.%'`).get().n, 0);
});

test('heartbeats need the token and a growing sequence; silence is an outage', async () => {
  const env = environment();
  await addMonitor(env, {id: 'nightly-backup', kind: 'heartbeat', target: '', interval_minutes: '60', heartbeat_grace_minutes: '10', fail_threshold: '1'});
  const token = await newHeartbeatToken(env.SITE_DB, 'nightly-backup');
  assert.equal((await acceptHeartbeat(env.SITE_DB, 'nightly-backup', 'hb_wrongwrongwrongwrong', {now: NOW})).status, 404);
  assert.equal((await acceptHeartbeat(env.SITE_DB, 'nightly-backup', token, {now: NOW, seq: 5})).status, 200);
  assert.equal((await acceptHeartbeat(env.SITE_DB, 'nightly-backup', token, {now: NOW + 1000, seq: 5})).error, 'stale_sequence');
  assert.equal((await getMonitor(env.SITE_DB, 'nightly-backup')).state, 'up');
  const late = NOW + 75 * 60000;
  env.SITE_DB.raw.prepare('UPDATE status_monitors SET next_due_at = ?').run(new Date(late).toISOString());
  await runDueMonitors(env, {now: late, fetchImpl: async () => { throw new Error('heartbeats fetch nothing'); }, clock: () => late});
  assert.equal((await getMonitor(env.SITE_DB, 'nightly-backup')).state, 'down');
});

test('unconfigured heartbeat monitors stay unknown and are skipped by scheduled and manual checks', async () => {
  const env = environment();
  const monitor = await addMonitor(env, {id: 'unconfigured-job', kind: 'heartbeat', target: '', interval_minutes: '15'});
  const savedMonitor = await getMonitor(env.SITE_DB, monitor.id);
  const due = Date.parse(savedMonitor.next_due_at);
  const results = await runDueMonitors(env, {now: due, fetchImpl: async () => { throw new Error('heartbeat checks must never fetch'); }, clock: () => due});
  assert.deepEqual(results, [{id: 'unconfigured-job', skipped: true, reason: 'heartbeat_not_configured'}]);
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).state, 'unknown');
  assert.equal((await listIncidents(env.SITE_DB, {open: true})).length, 0);
  assert.equal(env.SITE_DB.raw.prepare('SELECT COUNT(*) AS n FROM status_checks WHERE monitor_id = ?').get(monitor.id).n, 0);
  const manual = await runMonitorNow(env, monitor.id);
  assert.equal(manual.skipped, true);
  assert.equal(env.SITE_DB.raw.prepare('SELECT COUNT(*) AS n FROM status_checks WHERE monitor_id = ?').get(monitor.id).n, 0);
});

test('issuing a heartbeat token gives the producer its full first-call grace window', async () => {
  const env = environment();
  const monitor = await addMonitor(env, {id: 'new-heartbeat', kind: 'heartbeat', target: '', interval_minutes: '15', heartbeat_grace_minutes: '10'});
  const issuedAt = NOW + 5000;
  const token = await newHeartbeatToken(env.SITE_DB, monitor.id, {now: issuedAt});
  assert.match(token, /^hb_/);
  const saved = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(Date.parse(saved.next_due_at), issuedAt + 25 * 60000);
  assert.equal(saved.heartbeat_token_sha256 !== null, true);
  assert.equal(saved.state, 'unknown');
  assert.equal(saved.last_heartbeat_at, null);
});

test('heartbeat token rotation preserves unresolved incidents until successful recovery evidence', async () => {
  const env = environment();
  const monitor = await addMonitor(env, {id: 'rotated-down', kind: 'heartbeat', target: '', interval_minutes: '15', heartbeat_grace_minutes: '10', fail_threshold: '1'});
  const incident = await createIncident(env.SITE_DB, {title: 'Heartbeat missed', monitorIds: [monitor.id], body: 'No call-in', author: 'status-clock', automatic: true, notify: false, now: NOW});
  env.SITE_DB.raw.prepare(`UPDATE status_state SET state = 'down', consecutive_failures = 1, since = ?, open_incident_id = ? WHERE monitor_id = ?`)
    .run(new Date(NOW - 60000).toISOString(), incident.id, monitor.id);
  const issuedAt = NOW + 1000;
  await newHeartbeatToken(env.SITE_DB, monitor.id, {now: issuedAt});
  const rotated = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(rotated.state, 'down');
  assert.equal(rotated.consecutive_failures, 1);
  assert.equal(rotated.open_incident_id, incident.id);
  assert.equal((await getIncident(env.SITE_DB, incident.id)).resolved_at, null);
  const due = Date.parse(rotated.next_due_at);
  assert.equal(due, issuedAt + 25 * 60000);
  await runDueMonitors(env, {now: due, fetchImpl: async () => { throw new Error('heartbeat monitors must not fetch'); }, clock: () => due});
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).state, 'down');
  assert.equal((await getIncident(env.SITE_DB, incident.id)).resolved_at, null);
});

test('saving and resuming a newly tokened heartbeat preserves its first-call grace deadline', async () => {
  const env = environment();
  const monitor = await addMonitor(env, {id: 'grace-deadline', kind: 'heartbeat', target: '', interval_minutes: '15', heartbeat_grace_minutes: '10'});
  const issuedAt = NOW + 2000;
  await newHeartbeatToken(env.SITE_DB, monitor.id, {now: issuedAt});
  const deadline = (await getMonitor(env.SITE_DB, monitor.id)).next_due_at;
  const beforeDeadline = issuedAt + 60000;
  const current = await getMonitor(env.SITE_DB, monitor.id);
  await saveMonitor(env.SITE_DB, {...current, name: 'Edited heartbeat'}, {now: beforeDeadline});
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).next_due_at, deadline);
  await setMonitorEnabled(env.SITE_DB, monitor.id, false, beforeDeadline + 1000);
  await setMonitorEnabled(env.SITE_DB, monitor.id, true, beforeDeadline + 2000);
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).next_due_at, deadline);
  const changed = checkMonitor({...current, kind: 'http', target: 'https://akasammythepuppy.me/'});
  await saveMonitor(env.SITE_DB, changed.value, {now: beforeDeadline + 3000});
  const endpoint = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(endpoint.kind, 'http');
  assert.equal(Date.parse(endpoint.next_due_at), beforeDeadline + 3000);
});

test('a state with no recent evidence is shown as unknown', () => {
  const monitor = {enabled: 1, interval_minutes: 120, timeout_ms: 8000, last_checked_at: new Date(NOW).toISOString(), state: 'up', impact: 'major'};
  assert.equal(isStale(monitor, NOW + 3600000), false);
  assert.equal(isStale(monitor, NOW + 5 * 3600000), true);
  assert.equal(overall([monitor], NOW + 5 * 3600000).tone, 'unknown');
  assert.equal(overall([{...monitor, state: 'down'}], NOW).tone, 'down');
  assert.equal(overall([{...monitor, state: 'down', impact: 'partial'}], NOW).tone, 'partial');
});

test('channels filter by event, monitor and repository, and hold quiet-hour messages', () => {
  const channel = {enabled: 1, events: '["monitor.*","github.push"]', monitors: '["site-home"]', repos: '["foulfoxhacks/MelloGram"]', quiet_start: '22:00', quiet_end: '07:00'};
  assert.ok(channelWants(channel, {type: 'monitor.down', monitors: ['site-home']}));
  assert.equal(channelWants(channel, {type: 'monitor.down', monitors: ['other']}), false);
  assert.equal(channelWants(channel, {type: 'incident.created'}), false);
  assert.ok(channelWants(channel, {type: 'github.push', fields: {repo: 'foulfoxhacks/mellogram'}}));
  assert.equal(channelWants(channel, {type: 'github.push', fields: {repo: 'someone/else'}}), false);
  const night = Date.parse('2026-12-05T04:00:00Z'); // 23:00 in New York
  assert.equal(availableAt(channel, {severity: 'bad'}, night), night);
  assert.equal(new Date(availableAt(channel, {severity: 'info'}, night)).toISOString(), '2026-12-05T12:00:00.000Z');
});

test('messages are formatted for Discord, Slack and signed webhooks, with templates', () => {
  const event = {id: 'e1', type: 'monitor.down', severity: 'bad', title: 'Creator site is down', text: 'HTTP 503', url: 'https://akasammythepuppy.me/status/', at: '2026-12-04T15:00:00.000Z', fields: {monitor: 'Creator site', reason: 'HTTP 503'}};
  const discord = formatMessage({kind: 'discord', mention: '<@&123456789>', templates: '{}'}, event);
  assert.equal(discord.embeds[0].color, 0xd9534f);
  assert.deepEqual(discord.allowed_mentions.roles, ['123456789']);
  assert.match(discord.content, /<@&123456789>/);
  const slack = formatMessage({kind: 'slack', templates: '{}'}, event);
  assert.match(slack.text, /<https:\/\/akasammythepuppy\.me\/status\/\|Creator site is down>/);
  const custom = formatMessage({kind: 'webhook', templates: JSON.stringify({'monitor.down': '{{monitor}} failed: {{reason}} {{nope}}'})}, event);
  assert.equal(custom.text, 'Creator site failed: HTTP 503 ');
  assert.equal(renderTemplate('{{ title }}!', event), 'Creator site is down!');
  assert.ok(checkDestination('discord', 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-12345').value);
  assert.ok(checkDestination('discord', 'https://evil.example/api/webhooks/1/2').error);
  assert.ok(checkDestination('webhook', 'http://hooks.example.org/x', hostProblem).error);
  assert.ok(checkDestination('webhook', 'https://127.0.0.1/x', hostProblem).error);
});

test('deliveries are signed, retried with backoff, dead on a refusal, and replayable', async () => {
  const env = environment();
  await saveChannel(env.SITE_DB, checkChannel({id: 'hook', name: 'Hook', kind: 'webhook', events: ['monitor.*'], enabled: '1'}).value, {creating: true});
  const saved = await saveChannelSecret(env, 'hook', {url: 'https://hooks.example.org/status'});
  assert.match(saved.signingSecret, /^whsec_/);
  assert.equal(JSON.stringify([...env.ADMIN_GRANTS.store.values()]).includes('hooks.example.org'), false, 'the address is sealed');
  await queueEvent(env.SITE_DB, {id: 'evt-1', type: 'monitor.down', severity: 'bad', title: 'Down', at: new Date(NOW).toISOString()}, {now: NOW});
  let seen = null;
  await deliverDue(env, {now: NOW, fetchImpl: async (url, init) => { seen = init; return response(500); }});
  const body = seen.body;
  const expected = createHmac('sha256', saved.signingSecret).update(`${seen.headers['x-status-timestamp']}.${body}`).digest('hex');
  assert.equal(seen.headers['x-status-signature'], `sha256=${expected}`);
  assert.equal(seen.headers['x-status-delivery'], 'evt-1>hook');
  let row = env.SITE_DB.raw.prepare('SELECT * FROM notify_outbox').get();
  assert.deepEqual([row.status, row.attempts], ['pending', 1]);
  assert.ok(Date.parse(row.next_attempt_at) > NOW);
  const later = Date.parse(row.next_attempt_at);
  await deliverDue(env, {now: later, fetchImpl: async () => response(410, 'gone')});
  row = env.SITE_DB.raw.prepare('SELECT * FROM notify_outbox').get();
  assert.equal(row.status, 'dead');
  assert.ok(await replayDelivery(env.SITE_DB, row.id, later));
  await deliverDue(env, {now: later, fetchImpl: async () => response(204)});
  assert.equal(env.SITE_DB.raw.prepare('SELECT status FROM notify_outbox').get().status, 'sent');
  assert.ok(backoff(1, 0, () => 0.5) >= 30000 && backoff(20, 0, () => 0.5) <= 6 * 3600 * 1000);
  assert.equal(backoff(1, 600, () => 0.5), 600000);
  assert.equal(await hmacHex('k', 'm'), createHmac('sha256', 'k').update('m').digest('hex'));
  const tested = await testChannel(env, 'hook', {fetchImpl: async () => response(200), now: later});
  assert.equal(tested.ok, true);
});

test('job-failure events finally reach the channels subscribed to them', async () => {
  const env = environment();
  await saveChannel(env.SITE_DB, checkChannel({id: 'ops', name: 'Ops', kind: 'discord', events: ['system.job.failed'], enabled: '1'}).value, {creating: true});
  const at = new Date(NOW).toISOString();
  await enqueueEvent(env.SITE_DB, jobFailure('indexnow', at, at)).run();
  assert.equal(await drainAutomationEvents(env, NOW + 1000), 1);
  assert.equal(env.SITE_DB.raw.prepare('SELECT status FROM automation_event_outbox').get().status, 'processed');
  assert.equal(await drainAutomationEvents(env, NOW + 2000), 0);
});

test('GitHub deliveries are verified, summarised once and queued', async () => {
  const env = environment();
  await saveChannel(env.SITE_DB, checkChannel({id: 'gh', name: 'GitHub', kind: 'discord', events: ['github.*'], repos: 'foulfoxhacks/MelloGram', enabled: '1'}).value, {creating: true});
  const secret = await createHookSecret(env);
  const payload = JSON.stringify({ref: 'refs/heads/main', compare: 'https://github.com/x/compare', pusher: {name: 'foulfoxhacks'}, sender: {login: 'foulfoxhacks'},
    repository: {full_name: 'foulfoxhacks/MelloGram', html_url: 'https://github.com/foulfoxhacks/MelloGram'},
    commits: [{id: 'abcdef1234567', message: 'Add status pages\n\nLong body', author: {username: 'foulfoxhacks'}}]});
  const signature = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
  const request = (sig) => new Request('https://akasammythepuppy.me/api/hooks/github', {method: 'POST', body: payload, headers: {'content-type': 'application/json', 'x-github-event': 'push', 'x-github-delivery': '72d3162e-cc78-11e3-81ab-4c9367dc0958', 'x-hub-signature-256': sig}});
  assert.equal((await githubHookRequest(request('sha256=' + '0'.repeat(64)), env, {now: NOW})).status, 401);
  const accepted = await githubHookRequest(request(signature), env, {now: NOW});
  assert.equal(accepted.status, 202);
  assert.equal((await accepted.json()).queued, 1);
  assert.equal((await (await githubHookRequest(request(signature), env, {now: NOW})).json()).duplicate, true);
  const queued = JSON.parse(env.SITE_DB.raw.prepare('SELECT payload FROM notify_outbox').get().payload);
  assert.equal(queued.type, 'github.push');
  assert.match(queued.title, /pushed 1 commit to foulfoxhacks\/MelloGram:main/);
  assert.equal(await validSignature(secret, new TextEncoder().encode(payload), signature), true);
  assert.equal(summarize('pull_request', {action: 'labeled'}), null);
  assert.equal(summarize('pull_request', {action: 'closed', pull_request: {number: 3, title: 'T', merged: true}}).fields.action, 'merged');
  assert.equal(summarize('workflow_run', {action: 'completed', workflow_run: {conclusion: 'failure', name: 'CI', head_branch: 'main'}}).severity, 'bad');
});

test('timed messages run at their local time and move to the next one', async () => {
  const daily = {repeat: 'daily', at_time: '09:00', weekdays: '[]'};
  assert.equal(new Date(nextRun(daily, Date.parse('2026-12-04T15:00:00Z'))).toISOString(), '2026-12-05T14:00:00.000Z');
  assert.equal(new Date(nextRun(daily, Date.parse('2026-07-04T15:00:00Z'))).toISOString(), '2026-07-05T13:00:00.000Z');
  const weekly = {repeat: 'weekly', at_time: '18:30', weekdays: '[1]'};
  assert.equal(new Date(nextRun(weekly, Date.parse('2026-12-04T15:00:00Z'))).toISOString(), '2026-12-07T23:30:00.000Z');
  assert.equal(toLocalInput(fromLocalInput('2026-12-04T09:30')), '2026-12-04T09:30');
  const env = environment();
  await saveChannel(env.SITE_DB, checkChannel({id: 'room', name: 'Room', kind: 'discord', events: [], enabled: '1'}).value, {creating: true});
  const checked = checkSchedule({name: 'Stand-up', channel_ids: ['room'], content: 'message', body: 'Stream tonight at 8!', repeat: 'interval', every_minutes: '60', enabled: '1'}, {channelIds: ['room'], now: NOW});
  assert.equal(checked.error, undefined);
  const id = await saveSchedule(env.SITE_DB, checked.value, {now: NOW});
  assert.equal(await runSchedules(env.SITE_DB, NOW + 59 * 60000), 0);
  assert.equal(await runSchedules(env.SITE_DB, NOW + 61 * 60000), 1);
  assert.equal(await runSchedules(env.SITE_DB, NOW + 62 * 60000), 0);
  assert.equal(env.SITE_DB.raw.prepare('SELECT COUNT(*) AS n FROM notify_outbox').get().n, 1, 'sent to the chosen channel though it subscribes to nothing');
  assert.ok(id);
});

test('the public pages answer in HTML, JSON, Atom, iCal and SVG, and the subdomain redirects', async () => {
  const env = environment();
  await addMonitor(env);
  await addMonitor(env, {id: 'private-thing', name: 'Private', public: '0'});
  await runDueMonitors(env, {now: NOW, fetchImpl: async () => response(200), clock: () => NOW});
  const {slug} = await createIncident(env.SITE_DB, {title: 'Feeds delayed', impact: 'minor', body: 'Looking into it.', author: 'foulfoxhacks', now: NOW});
  const get = (pathname, init) => statusRequest(new Request(`https://akasammythepuppy.me${pathname}`, init), env, new URL(`https://akasammythepuppy.me${pathname}`), {now: NOW + 60000});
  const overview = await get('/status/');
  const page = await overview.text();
  assert.equal(overview.status, 200);
  assert.equal(page.match(/<h1>/g).length, 1);
  assert.match(page, /<link rel="canonical" href="https:\/\/akasammythepuppy\.me\/status\/">/);
  assert.match(page, /1 of 1 monitored service is operational/);
  assert.match(page, /Feeds delayed/);
  assert.doesNotMatch(page, /Private/);
  assert.match(page, /"@type":"BreadcrumbList"/);
  const service = await (await get('/status/services/site-home/')).text();
  assert.match(service, /Creator site is operational as of/);
  assert.equal((await get('/status/services/private-thing/')).status, 404);
  assert.equal((await get('/status/services/site-home')).status, 301);
  const incident = await get(`/status/incidents/${slug}/`);
  assert.match(await incident.text(), /Ongoing<\/strong> since/);
  const summary = await get('/status/api/v1/summary.json');
  const data = await summary.json();
  assert.equal(data.services.length, 1);
  assert.equal(data.services[0].state, 'up');
  assert.ok(data.valid_until);
  assert.equal(summary.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await get('/status/api/v1/summary.json', {headers: {'if-none-match': summary.headers.get('etag')}})).status, 304);
  assert.match(await (await get('/status/feed.atom')).text(), /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.match(await (await get('/status/maintenance.ics')).text(), /BEGIN:VCALENDAR/);
  const badge = await get('/status/badge/site-home');
  assert.equal(badge.headers.get('content-type'), 'image/svg+xml; charset=utf-8');
  assert.match(await badge.text(), /operational/);
  assert.match(badgeSvg('<x>', 'down'), /&lt;x&gt;/);
  assert.equal((await get('/status/incidents/?before=2026-12-04T00:00:00.000Z')).headers.get('x-robots-tag'), 'noindex, follow');
  const redirect = statusHostRedirect(new URL('https://status.akasammythepuppy.me/services/site-home/?x=1'));
  assert.equal(redirect.headers.get('location'), 'https://akasammythepuppy.me/status/services/site-home/?x=1');
  assert.equal(statusHostRedirect(new URL('https://status.akasammythepuppy.me/')).headers.get('location'), 'https://akasammythepuppy.me/status/');
  assert.equal(statusHostRedirect(new URL('https://akasammythepuppy.me/status/')), null);
  // The exact pages tools/audit.py lets the site link to (WORKER_STATUS_LINKS) all answer with HTML.
  for (const pathname of ['/status/', '/status/incidents/', '/status/maintenance/', '/status/methodology/']) {
    const page = await get(pathname);
    assert.equal(page.status, 200, pathname);
    assert.match(page.headers.get('content-type'), /^text\/html/, pathname);
  }
  assert.equal(await statusRequest(new Request('https://akasammythepuppy.me/about/'), env, new URL('https://akasammythepuppy.me/about/')), null);
  for (const pathname of ['/status/', '/status/incidents/', '/status/services/site-home/', `/status/incidents/${slug}/`]) assert.ok(isIndexablePath(pathname), pathname);
  for (const pathname of ['/status/feed.atom', '/status/badge/site-home', '/status/api/v1/summary.json']) assert.equal(isIndexablePath(pathname), false, pathname);
});

test('one turn of the status clock runs checks and delivers what they queued', async () => {
  const env = environment();
  await addMonitor(env, {fail_threshold: '1'});
  await saveChannel(env.SITE_DB, checkChannel({id: 'alerts', name: 'Alerts', kind: 'discord', events: ['monitor.*'], enabled: '1'}).value, {creating: true});
  await saveChannelSecret(env, 'alerts', {url: 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-12345'});
  const sent = [];
  const line = await runStatusClock(env, NOW, {fetchImpl: async (url) => { if (String(url).includes('discord.com')) { sent.push(url); return response(204); } return response(500); }});
  assert.match(line, /1 check \(site-home down\)/);
  assert.match(line, /deliveries: 1 sent/);
  assert.match(sent[0], /\?wait=true$/);
  assert.equal(await runStatusClock({SITE_DB: {prepare: () => ({first: async () => { throw new Error('no such table'); }})}}, NOW), 'Waiting for migration 0005_status_monitoring.sql.');
});

test('a manual check from the console is recorded without counting as scheduled time', async () => {
  const env = environment();
  await addMonitor(env);
  const result = await runMonitorNow(env, 'site-home', {fetchImpl: async () => response(200), clock: () => NOW});
  assert.equal(result.check.outcome, 'up');
  const day = env.SITE_DB.raw.prepare('SELECT * FROM status_daily').get();
  assert.deepEqual([day.checks, day.up_minutes], [1, 0]);
  assert.equal((await runMonitorNow(env, 'missing')).error, 'not_found');
});

test('a failure is confirmed a minute later, recorded as a confirmation, and counted only for that minute', async () => {
  const env = environment();
  const monitor = await addMonitor(env);
  let at = NOW;
  await runDueMonitors(env, {now: at, fetchImpl: async () => response(503), clock: () => at});
  const pending = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(pending.state, 'unknown', 'one failure is not an outage yet');
  assert.equal(pending.next_due_at, new Date(at + 60000).toISOString(), 'the confirmation is due in a minute, not in two hours');
  assert.equal((await engineHealth(env.SITE_DB, at)).confirming, 1);
  at += 60000;
  await runDueMonitors(env, {now: at, fetchImpl: async () => response(503), clock: () => at});
  const confirmed = await getMonitor(env.SITE_DB, monitor.id);
  assert.equal(confirmed.state, 'down');
  assert.equal((await listIncidents(env.SITE_DB, {open: true})).length, 1);
  const sources = env.SITE_DB.raw.prepare('SELECT source FROM status_checks ORDER BY id').all().map((row) => row.source);
  assert.deepEqual(sources, ['schedule', 'confirmation']);
  const day = env.SITE_DB.raw.prepare('SELECT down_minutes FROM status_daily').get();
  assert.equal(day.down_minutes, 121, 'the first check stands for its interval, the confirmation for one minute');
  // A recovery is confirmed the same way, then the regular cadence resumes.
  assert.ok(Date.parse(confirmed.next_due_at) > at + 100 * 60000);
  at = Date.parse(confirmed.next_due_at);
  await runDueMonitors(env, {now: at, fetchImpl: async () => response(200), clock: () => at});
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).next_due_at, new Date(at + 60000).toISOString());
  at += 60000;
  await runDueMonitors(env, {now: at, fetchImpl: async () => response(200), clock: () => at});
  assert.equal((await getMonitor(env.SITE_DB, monitor.id)).state, 'up');
  assert.equal((await listIncidents(env.SITE_DB, {open: true})).length, 0);
});

test('a retired monitor stops, leaves the public list and keeps its history; health reports the queue', async () => {
  const env = environment();
  await addMonitor(env);
  await runMonitorNow(env, 'site-home', {fetchImpl: async () => response(200), clock: () => NOW});
  await retireMonitor(env.SITE_DB, 'site-home', {now: NOW});
  assert.equal((await listMonitors(env.SITE_DB)).length, 0);
  assert.equal((await listMonitors(env.SITE_DB, {retired: true})).length, 1);
  assert.equal((await listMonitors(env.SITE_DB, {publicOnly: true})).length, 0);
  assert.equal(env.SITE_DB.raw.prepare('SELECT COUNT(*) AS n FROM status_checks').get().n, 1);
  assert.deepEqual(await runDueMonitors(env, {now: NOW + 86400000, fetchImpl: async () => response(200)}), []);
  await retireMonitor(env.SITE_DB, 'site-home', {restore: true, now: NOW});
  const restored = await getMonitor(env.SITE_DB, 'site-home');
  assert.equal([restored.retired_at, restored.enabled].join(), ',0', 'restored paused');
  await addMonitor(env, {id: 'other'});
  const health = await engineHealth(env.SITE_DB, NOW + 10 * 60000);
  assert.equal(health.overdue, 1);
  assert.equal(health.clockLate, true, 'no clock turn is recorded');
});

test('an incident can promise its next update, which resolving clears', async () => {
  const env = environment();
  const {id} = await createIncident(env.SITE_DB, {title: 'Login trouble', body: 'Looking into it.', author: 'sammy', now: NOW});
  await setIncidentFollowUp(env.SITE_DB, id, {nextUpdateAt: NOW + 3600000, duplicateOf: id}, NOW);
  let incident = await getIncident(env.SITE_DB, id);
  assert.equal(incident.next_update_at, new Date(NOW + 3600000).toISOString());
  assert.equal(incident.duplicate_of, null, 'an incident cannot duplicate itself');
  await addIncidentUpdate(env.SITE_DB, id, {state: 'resolved', body: 'Fixed.', author: 'sammy', now: NOW + 60000});
  incident = await getIncident(env.SITE_DB, id);
  assert.equal(incident.next_update_at, null);
  assert.ok(incident.acknowledged_at);
});

test('a private repository reaches only channels that name it, and a redelivery is counted', async () => {
  const env = environment();
  await saveChannel(env.SITE_DB, checkChannel({id: 'public-gh', name: 'Public', kind: 'discord', events: ['github.*'], enabled: '1'}).value, {creating: true});
  await saveChannel(env.SITE_DB, checkChannel({id: 'ops', name: 'Ops', kind: 'discord', events: ['github.*'], repos: 'foulfoxhacks/secret-thing', enabled: '1'}).value, {creating: true});
  const secret = await createHookSecret(env);
  const payload = JSON.stringify({action: 'published', release: {tag_name: 'v1.0.0', name: 'One', html_url: 'https://github.com/x'}, sender: {login: 'foulfoxhacks'},
    repository: {full_name: 'foulfoxhacks/secret-thing', private: true, html_url: 'https://github.com/x'}});
  const signature = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
  const request = () => new Request('https://akasammythepuppy.me/api/hooks/github', {method: 'POST', body: payload, headers: {'content-type': 'application/json', 'x-github-event': 'release', 'x-github-delivery': 'aaaaaaaa-1111-2222-3333-444444444444', 'x-hub-signature-256': signature}});
  assert.equal((await (await githubHookRequest(request(), env, {now: NOW})).json()).queued, 1);
  assert.deepEqual(env.SITE_DB.raw.prepare('SELECT channel_id FROM notify_outbox').all().map((row) => row.channel_id), ['ops']);
  await githubHookRequest(request(), env, {now: NOW});
  const row = env.SITE_DB.raw.prepare('SELECT private, redeliveries FROM github_deliveries').get();
  assert.deepEqual([row.private, row.redeliveries], [1, 1]);
});

test('a timeout is reported as uncertain, addresses never reach the log, and the queued template is kept', async () => {
  const channel = checkChannel({id: 'hook', name: 'Hook', kind: 'webhook', events: ['monitor.*'], templates: {'monitor.*': 'Old: {{monitor}}'}, enabled: '1'}).value;
  const secret = {url: 'https://example.com/hook?token=supersecret123', signingSecret: 's'.repeat(32)};
  const slow = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const result = await sendDelivery(channel, secret, sampleEvent('monitor.down', NOW), 'd1', {fetchImpl: slow, now: NOW});
  assert.equal(result.uncertain, true);
  assert.match(result.error, /^Delivery uncertain/);
  const refused = await sendDelivery(channel, secret, sampleEvent('monitor.down', NOW), 'd1', {fetchImpl: async () => response(400, 'bad request to https://example.com/hook?token=supersecret123'), now: NOW});
  assert.doesNotMatch(refused.error, /supersecret/);
  assert.equal(redact('see https://discord.com/api/webhooks/1234567/abcdefghijklmnopqrstuvwxyz now'), 'see [address] now');
  const env = environment();
  await saveChannel(env.SITE_DB, channel, {creating: true});
  await queueEvent(env.SITE_DB, sampleEvent('monitor.down', NOW), {now: NOW});
  await saveChannel(env.SITE_DB, {...channel, templates: JSON.stringify({'monitor.*': 'New: {{monitor}}'})});
  const stored = JSON.parse(env.SITE_DB.raw.prepare('SELECT payload FROM notify_outbox').get().payload);
  assert.equal(stored.template, 'Old: {{monitor}}');
  assert.match(JSON.stringify(formatMessage(channel, stored)), /Old: OpenRadio Network/);
  assert.equal(sampleEvent('github.release').fields.repo, 'foulfoxhacks/betteryts');
});

test('migrations 0005 and 0006 upgrade a database built from 0001 to 0004, keep its rows, and match the snapshot', async () => {
  const db = new DatabaseSync(':memory:');
  const folder = path.join(root, 'migrations');
  const files = (await fs.readdir(folder)).filter((file) => /^\d{4}_.*\.sql$/.test(file)).sort();
  const read = (file) => fs.readFile(path.join(folder, file), 'utf8');
  const at = files.indexOf('0005_status_monitoring.sql');
  assert.deepEqual(files.slice(at, at + 2), ['0005_status_monitoring.sql', '0006_status_monitor_ownership.sql']);
  for (const file of files.slice(0, at)) db.exec(await read(file));
  db.prepare(`INSERT INTO guestbook (id, name, message, created_at, status) VALUES ('g1', 'Fennec', 'Hi', '2026-11-01T00:00:00Z', 'approved')`).run();
  db.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at, last_status) VALUES ('social-feed', 60, '2026-12-04T15:00:00Z', 'ok')`).run();
  db.prepare(`INSERT INTO automation_event_outbox (id, event_type, event_version, occurred_at, event_json, visibility, status, available_at, correlation_id, created_at)
    VALUES ('e1', 'system.job.failed', 1, '2026-12-04T14:00:00Z', '{}', 'internal', 'pending', '2026-12-04T14:00:00Z', 'c1', '2026-12-04T14:00:00Z')`).run();
  const rows = (table) => db.prepare(`SELECT * FROM ${table}`).all();
  const snapshot = ['guestbook', 'jobs', 'automation_event_outbox'].map(rows);
  const tablesBefore = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().length;
  db.exec(migration);
  db.exec(migration);
  // A monitor saved under 0005 alone keeps working once 0006 adds its columns.
  db.prepare(`INSERT INTO status_monitors (id, name, kind, next_due_at, created_at, updated_at) VALUES ('m', 'M', 'http', 'x', 'x', 'x')`).run();
  db.exec(await read('0006_status_monitor_ownership.sql'));
  assert.deepEqual(['guestbook', 'jobs', 'automation_event_outbox'].map(rows), snapshot, 'existing rows are untouched');
  assert.equal(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().length - tablesBefore, 11);
  const monitor = db.prepare('SELECT * FROM status_monitors').get();
  assert.deepEqual([monitor.interval_minutes, monitor.environment, monitor.owner, monitor.depends_on], [120, 'production', '', '']);
  const columns = (database, table) => database.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name).sort();
  const reference = new DatabaseSync(':memory:');
  reference.exec(schema);
  for (const table of ['status_monitors', 'status_checks', 'status_incidents', 'github_deliveries', 'notify_outbox']) {
    assert.deepEqual(columns(db, table), columns(reference, table), `${table} matches tools/site-db.sql`);
  }
});

test('a dependency must exist, can’t be itself and can’t loop; the budget stays within the free limits', () => {
  const existing = [{id: 'api', depends_on: ''}, {id: 'web', depends_on: 'api'}];
  const base = {name: 'X', kind: 'http', target: 'https://akasammythepuppy.me/'};
  assert.equal(checkMonitor({...base, id: 'fresh', depends_on: 'missing'}, {existing}).field, 'depends_on');
  assert.equal(checkMonitor({...base, depends_on: 'api'}, {existing, id: 'api'}).error, 'A monitor can’t depend on itself.');
  assert.match(checkMonitor({...base, depends_on: 'web'}, {existing, id: 'api'}).error, /loop/);
  assert.equal(checkMonitor({...base, id: 'fresh', depends_on: 'web', environment: 'staging', owner: 'Sammy'}, {existing}).value.environment, 'staging');
  const twenty = workloadBudget({plannedProbes: 20 * 12, checksToday: 260, deliveriesToday: 30});
  assert.equal(twenty[0].used, 240, '20 monitors every two hours make 240 probes a day');
  assert.ok(twenty.every((line) => line.share < 0.1));
});

test('deleting a monitor closes the automatic incident it opened alone and detaches it from shared ones', async () => {
  const {deleteMonitor} = await import('../worker/src/status-monitor.js');
  const env = environment();
  await addMonitor(env, {fail_threshold: '1'});
  await runDueMonitors(env, {now: NOW, fetchImpl: async () => response(500)});
  const [opened] = await listIncidents(env.SITE_DB, {open: true});
  assert.ok(opened?.automatic, 'the failure opened an automatic incident');
  const shared = await createIncident(env.SITE_DB, {title: 'Two things down', monitorIds: ['site-home', 'other'], body: 'Looking.', author: 'sammy', now: NOW, notify: false});
  await deleteMonitor(env.SITE_DB, 'site-home', NOW + 60000);
  const closed = await getIncident(env.SITE_DB, opened.id);
  assert.ok(closed.resolved_at, 'the incident is resolved');
  assert.ok((await incidentUpdates(env.SITE_DB, opened.id)).some((update) => update.state === 'resolved' && /monitor behind this incident was removed/.test(update.body)));
  const kept = await getIncident(env.SITE_DB, shared.id);
  assert.equal(kept.resolved_at, null);
  assert.deepEqual(JSON.parse(kept.monitor_ids), ['other']);
  assert.equal((await listIncidents(env.SITE_DB, {open: true})).length, 1);
});

// ---------------------------------------------------------------------------- migration 0007

const MIGRATION_0007 = '0007_seo_history_and_alert_rules.sql';
const TABLES_0007 = ['seo_snapshots', 'notify_rules'];

test('migration 0007 upgrades a database built from 0001 to 0006, twice over, and matches the snapshot', async () => {
  const folder = path.join(root, 'migrations');
  const files = (await fs.readdir(folder)).filter((file) => /^\d{4}_.*\.sql$/.test(file)).sort();
  assert.ok(files.includes(MIGRATION_0007));
  const db = new DatabaseSync(':memory:');
  for (const file of files) db.exec(await fs.readFile(path.join(folder, file), 'utf8'));
  db.exec(await fs.readFile(path.join(folder, MIGRATION_0007), 'utf8'));
  const reference = new DatabaseSync(':memory:');
  reference.exec(schema);
  const tables = (database) => database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all().map((row) => row.name);
  assert.deepEqual(tables(db), tables(reference), 'every table in tools/site-db.sql comes from a migration');
  const columns = (database, table) => database.prepare(`PRAGMA table_info(${table})`).all().map((column) => `${column.name} ${column.type} ${column.notnull} ${column.dflt_value}`).sort();
  for (const table of TABLES_0007) assert.deepEqual(columns(db, table), columns(reference, table), `${table} matches tools/site-db.sql`);
});

test('the seo-history job stores one snapshot a day from the build report and keeps 400 days', async () => {
  const { recordSeoSnapshot, seoHistory, seoSnapshot } = await import('../worker/src/seo-history.js');
  const report = {build: 'b1', content: {}, pages: [{listed: true, issues: []}, {listed: false, issues: ['title too long']}, {listed: true, issues: []}],
    scores: {seo: {average: 91}, geo: {average: 80}, aeo: {average: 72}}};
  assert.deepEqual(seoSnapshot(report), {build: 'b1', pages: 3, listed: 2, flagged: 1, seo: 91, geo: 80, aeo: 72});
  const env = environment();
  env.ASSETS = {fetch: async () => Response.json(report)};
  env.SITE_DB.raw.prepare(`INSERT INTO seo_snapshots (day, pages, recorded_at) VALUES ('2025-10-01', 9, 'x')`).run();
  assert.match(await recordSeoSnapshot(env, NOW), /^Recorded 2026-12-04: 3 pages, 1 flagged; removed 1 old\.$/);
  report.pages.pop();
  await recordSeoSnapshot(env, NOW + 3600000);
  await recordSeoSnapshot(env, NOW + 86400000);
  const rows = await seoHistory(env.SITE_DB);
  assert.deepEqual(rows.map((row) => [row.day, row.pages]), [['2026-12-04', 2], ['2026-12-05', 2]], 'one row a day, oldest first, the last run of a day wins');
  assert.equal(await recordSeoSnapshot({...env, ASSETS: {fetch: async () => new Response('', {status: 404})}}, NOW), 'No build report to read.');
  const old = {SITE_DB: {prepare: () => ({bind: () => ({run: async () => { throw new Error('D1_ERROR: no such table: seo_snapshots'); }, all: async () => { throw new Error('no such table'); }})})}, ASSETS: env.ASSETS};
  assert.match(await recordSeoSnapshot(old, NOW), /Waiting for migration 0007/);
  assert.deepEqual(await seoHistory(old.SITE_DB), []);
});

test('alert rules send matching events to their channels on top of each channel’s own filters', async () => {
  const { checkRule, deleteRule, listRules, saveRule, setRuleEnabled } = await import('../worker/src/notify-rules.js');
  const { isConsolePath } = await import('../worker/src/admin-console.js');
  const env = environment();
  const db = env.SITE_DB;
  const channel = (id, events) => saveChannel(db, checkChannel({id, name: id, kind: 'webhook', events, enabled: '1'}).value, {creating: true, now: NOW});
  await channel('ops', ['monitor.*']);
  await channel('quiet', ['github.release']);
  const event = (id, type, extra = {}) => ({id, type, title: id, monitors: ['site-home'], ...extra});
  const queued = async () => (await db.prepare('SELECT id FROM notify_outbox ORDER BY id').all()).results.map((row) => row.id);

  // Without rules, channels work on their own filters exactly as before.
  assert.equal(await queueEvent(db, event('e1', 'monitor.down'), {now: NOW}), 1);
  assert.deepEqual(await queued(), ['e1>ops']);

  assert.equal(checkRule({name: 'x', events: [], channel_ids: ['quiet']}, {channelIds: ['quiet']}).field, 'events');
  assert.equal(checkRule({name: 'x', events: ['monitor.down'], channel_ids: ['gone']}, {channelIds: ['quiet']}).field, 'channel_ids');
  assert.equal(checkRule({name: 'x', events: ['monitor.down'], repos: 'not a repo', channel_ids: ['quiet']}, {channelIds: ['quiet']}).field, 'repos');
  const rule = checkRule({name: 'Outages everywhere', events: ['monitor.down'], monitors: ['site-home', 'unknown'], channel_ids: ['quiet', 'gone'], enabled: '1'}, {channelIds: ['ops', 'quiet'], monitorIds: ['site-home']});
  assert.deepEqual([rule.value.monitors, rule.value.channel_ids], ['["site-home"]', '["quiet"]']);
  const id = await saveRule(db, rule.value, {now: NOW});

  assert.equal(await queueEvent(db, event('e2', 'monitor.down'), {now: NOW}), 2, 'the rule adds a channel that does not subscribe');
  assert.equal(await queueEvent(db, event('e3', 'monitor.down', {monitors: ['other']}), {now: NOW}), 1, 'a rule for one monitor ignores the others');
  assert.equal(await queueEvent(db, event('e4', 'monitor.up'), {now: NOW}), 1, 'a rule for one event ignores the others');
  assert.equal(await queueEvent(db, event('e5', 'message.custom'), {now: NOW, only: ['ops']}), 1, 'a message to chosen channels ignores rules');
  await setRuleEnabled(db, id, false, NOW);
  assert.equal(await queueEvent(db, event('e6', 'monitor.down'), {now: NOW}), 1, 'a rule that is off sends nothing');
  assert.deepEqual(await queued(), ['e1>ops', 'e2>ops', 'e2>quiet', 'e3>ops', 'e4>ops', 'e5>ops', 'e6>ops']);
  await deleteRule(db, id);
  assert.deepEqual(await listRules(db), []);

  // Before migration 0007, queueEvent works without the rules table.
  env.SITE_DB.raw.exec('DROP TABLE notify_rules');
  assert.equal(await queueEvent(db, event('e7', 'monitor.down'), {now: NOW}), 1);
  assert.ok(isConsolePath('/admin/webhooks/rules'), 'the site Worker forwards the rules page to the console');
});

test('a private repository reaches a channel through an alert rule that names it, and never through a rule for every repository', async () => {
  const {saveRule, checkRule} = await import('../worker/src/notify-rules.js');
  const env = environment();
  env.SITE_DB.raw.exec(await fs.readFile(path.join(root, 'migrations/0007_seo_history_and_alert_rules.sql'), 'utf8'));
  for (const id of ['named', 'everything']) await saveChannel(env.SITE_DB, checkChannel({id, name: id, kind: 'discord', events: ['incident.*'], enabled: '1'}).value, {creating: true});
  await saveRule(env.SITE_DB, checkRule({name: 'Secret repo', events: 'github.*', repos: 'foulfoxhacks/secret', channel_ids: 'named', enabled: '1'}, {channelIds: ['named', 'everything']}).value);
  await saveRule(env.SITE_DB, checkRule({name: 'All repos', events: 'github.*', channel_ids: 'everything', enabled: '1'}, {channelIds: ['named', 'everything']}).value);
  const secret = await createHookSecret(env);
  const payload = JSON.stringify({ref: 'refs/heads/main', pusher: {name: 'x'}, sender: {login: 'x'}, repository: {full_name: 'foulfoxhacks/secret', private: true, html_url: 'https://github.com/foulfoxhacks/secret'},
    commits: [{id: 'abcdef1234567', message: 'Private work', author: {username: 'x'}}]});
  const signature = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
  const request = new Request('https://akasammythepuppy.me/api/hooks/github', {method: 'POST', body: payload, headers: {'content-type': 'application/json', 'x-github-event': 'push', 'x-github-delivery': 'private-1', 'x-hub-signature-256': signature}});
  assert.equal((await (await githubHookRequest(request, env, {now: NOW})).json()).queued, 1);
  assert.deepEqual(env.SITE_DB.raw.prepare('SELECT channel_id FROM notify_outbox').all().map((row) => row.channel_id), ['named']);
});

test('migration 0008 adds social_daily on top of 0001 to 0007, twice over, and matches the snapshot', async () => {
  const folder = path.join(root, 'migrations');
  const files = (await fs.readdir(folder)).filter((file) => /^\d{4}_.*\.sql$/.test(file)).sort();
  assert.ok(files.includes('0008_social_history.sql'));
  const db = new DatabaseSync(':memory:');
  for (const file of files) db.exec(await fs.readFile(path.join(folder, file), 'utf8'));
  db.exec(await fs.readFile(path.join(folder, '0008_social_history.sql'), 'utf8'));
  const reference = new DatabaseSync(':memory:');
  reference.exec(schema);
  const columns = (database) => database.prepare('PRAGMA table_info(social_daily)').all().map((column) => `${column.name} ${column.type} ${column.notnull} ${column.pk}`).sort();
  assert.deepEqual(columns(db), columns(reference));
});

test('social history keeps fresh durable readings, one per platform, metric and day, for 400 days', async () => {
  const { recordSocialDay, socialHistory, socialReadings } = await import('../worker/src/social-history.js');
  const at = '2026-12-04T10:00:00.000Z';
  const snapshot = (followers, sampledAt = at) => ({platforms: {
    tiktok: {metrics: {followers: {value: followers, sampledAt, current: true}, averageViews: {value: 347.4, sampledAt, current: true}}},
    twitch: {metrics: {followers: {value: 29, sampledAt, current: true}, viewers: {value: 3, sampledAt, current: true}}},
    instagram: {metrics: {followers: {value: 201, sampledAt: '2026-11-01T00:00:00.000Z', current: false}, posts: {value: -1, sampledAt, current: true}}},
    youtube: {metrics: {followers: {value: null, sampledAt: null, current: false}}}
  }});
  assert.deepEqual(socialReadings(snapshot(7895)).map((row) => `${row.platform}.${row.metric}=${row.value}`),
    ['tiktok.followers=7895', 'tiktok.averageViews=347.4', 'twitch.followers=29'], 'stale, empty, negative and live-viewer readings are left out');
  const db = environment().SITE_DB;
  db.raw.prepare(`INSERT INTO social_daily VALUES ('2025-10-01', 'tiktok', 'followers', 1, '2025-10-01T00:00:00.000Z')`).run();
  assert.equal(await recordSocialDay(db, snapshot(7895), NOW), 'History: 3 readings.');
  await recordSocialDay(db, snapshot(7900, '2026-12-04T12:00:00.000Z'), NOW);
  await recordSocialDay(db, snapshot(7000, '2026-12-04T08:00:00.000Z'), NOW);
  await recordSocialDay(db, snapshot(7910, '2026-12-05T00:00:00.000Z'), Date.parse('2026-12-05T00:00:00.000Z'));
  const later = Date.parse('2026-12-05T01:00:00.000Z');
  const rows = (await socialHistory(db, 400, later)).filter((row) => row.metric === 'followers' && row.platform === 'tiktok');
  assert.deepEqual(rows.map((row) => [row.day, row.value]), [['2026-12-04', 7900], ['2026-12-05', 7910]], 'the newest reading of a day wins; the midnight run drops rows over 400 days old');
  assert.equal((await socialHistory(db, 1, later)).length, 3);
  const old = {prepare: () => ({bind: () => ({run: async () => { throw new Error('no such table: social_daily'); }, all: async () => { throw new Error('no such table'); }})}), batch: async () => { throw new Error('D1_ERROR: no such table: social_daily'); }};
  assert.match(await recordSocialDay(old, snapshot(1), NOW), /waiting for migration 0008/);
  assert.deepEqual(await socialHistory(old), []);
  assert.equal(await recordSocialDay(undefined, snapshot(1), NOW), 'History: no database.');
});

test('a job on the site clock reports to its heartbeat monitor without a token, and a stopped job goes down', async () => {
  const env = environment();
  await addMonitor(env, {id: 'creator-autopost', kind: 'heartbeat', target: '', interval_minutes: '15', heartbeat_grace_minutes: '30', fail_threshold: '1'});
  assert.equal((await recordJobHeartbeat(env.SITE_DB, 'creator-autopost', {now: NOW})).status, 200);
  assert.equal((await getMonitor(env.SITE_DB, 'creator-autopost')).state, 'up');
  assert.equal((await recordJobHeartbeat(env.SITE_DB, 'site-home', {now: NOW})).status, 404, 'only heartbeat monitors take it');
  const late = NOW + 60 * 60000;
  env.SITE_DB.raw.prepare("UPDATE status_monitors SET next_due_at = ? WHERE id = 'creator-autopost'").run(new Date(late).toISOString());
  await runDueMonitors(env, {now: late, fetchImpl: async () => { throw new Error('heartbeats fetch nothing'); }, clock: () => late});
  assert.equal((await getMonitor(env.SITE_DB, 'creator-autopost')).state, 'down', 'no run for longer than the interval and grace');
  await setMonitorEnabled(env.SITE_DB, 'creator-autopost', false, late);
  assert.equal((await recordJobHeartbeat(env.SITE_DB, 'creator-autopost', {now: late + 1000})).status, 404, 'a paused monitor stays paused');
});
