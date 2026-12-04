#!/usr/bin/env node
// Status monitoring end to end, on this machine only (admin/README.md, "Demo").
//
//   node tools/demo-status-e2e.mjs
//
// It never touches production. The database is a fresh local D1 in a temporary folder: every
// migration in migrations/ is applied to it with `wrangler d1 migrations apply --local`, and the
// bindings come from wrangler's local runtime (Miniflare, getPlatformProxy with remote bindings
// off). Every request the status code makes goes to an in-process stub: the monitored site and the
// webhook have names under example.com and are answered here, and any other address is refused,
// so no notification can be sent anywhere.
//
// The story: a monitor that fails, two turns of the status clock (a failure, then its confirmation
// a minute later), the incident that opens and the delivery queued and sent to the stub webhook;
// then the site recovers, two more turns, and the incident is resolved.

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { checkMonitor, getMonitor, listIncidents, saveMonitor } from '../worker/src/status-monitor.js';
import { checkChannel, saveChannel } from '../worker/src/notify-events.js';
import { saveChannelSecret } from '../worker/src/notify-delivery.js';
import { runStatusClock } from '../worker/src/status-clock.js';

const root = path.resolve(import.meta.dirname, '..');
const TARGET = 'https://demo-site.example.com/';
const HOOK = 'https://hooks.example.com/status-demo';
const say = (line = '') => console.log(line);
const step = (title) => say(`\n== ${title}`);

const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'status-demo-'));
step(`Local database in ${folder}`);
const applied = spawnSync(`npx wrangler d1 migrations apply SITE_DB --local --persist-to "${folder}"`, {cwd: root, encoding: 'utf8', shell: true, env: {...process.env, CI: '1'}});
if (applied.status !== 0) {
  console.error(applied.stdout, applied.stderr);
  throw new Error('wrangler could not apply the migrations locally');
}
say(`Applied ${(await fs.readdir(path.join(root, 'migrations'))).filter((file) => file.endsWith('.sql')).length} migrations with wrangler --local.`);

const proxy = await getPlatformProxy({configPath: path.join(root, 'wrangler.jsonc'), persist: {path: path.join(folder, 'v3')}, remoteBindings: false});
// A throwaway sealing key for the channel's address: the real one is a production secret.
const env = {SITE_DB: proxy.env.SITE_DB, ADMIN_GRANTS: proxy.env.ADMIN_GRANTS, ADMIN_GRANT_KEY: randomBytes(32).toString('hex')};

let siteUp = false;
const received = [];
async function stubFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.href.startsWith(TARGET)) return new Response(siteUp ? 'OK' : 'Service unavailable', {status: siteUp ? 200 : 503});
  if (url.href.startsWith(HOOK)) {
    const headers = new Headers(init.headers ?? input.headers);
    received.push({at: new Date().toISOString(), signature: headers.get('x-status-signature') ?? '', body: JSON.parse(String(init.body ?? '{}'))});
    return new Response(null, {status: 204});
  }
  throw new Error(`refused: the demo stays local and does not call ${url.host}`);
}

try {
  step('A monitor that fails, and a webhook channel that wants monitor and incident events');
  const checked = checkMonitor({id: 'demo-site', name: 'Demo site', service_group: 'Demo', kind: 'http', target: TARGET, expect_status: '200-299',
    interval_minutes: '5', fail_threshold: '2', recover_threshold: '2', impact: 'major', enabled: '1', public: '1'});
  if (checked.error) throw new Error(checked.error);
  let now = Date.now();
  await saveMonitor(env.SITE_DB, checked.value, {now, creating: true});
  const channel = checkChannel({id: 'demo-hook', name: 'Demo webhook', kind: 'webhook', events: ['monitor.*', 'incident.*'], enabled: '1'});
  await saveChannel(env.SITE_DB, channel.value, {creating: true, now});
  const sealed = await saveChannelSecret(env, 'demo-hook', {url: HOOK});
  if (sealed.error) throw new Error(sealed.error);
  say(`Monitor demo-site checks ${TARGET} (answers 503). Channel demo-hook posts signed JSON to ${HOOK} (a stub).`);

  const turn = async (label) => {
    const line = await runStatusClock(env, now, {fetchImpl: stubFetch});
    const monitor = await getMonitor(env.SITE_DB, 'demo-site');
    say(`${label} at ${new Date(now).toISOString().slice(11, 19)}Z: ${line}`);
    say(`  monitor state: ${monitor.state}`);
    // A check schedules its follow-up from the moment it finishes, on the real clock, so each turn
    // is two minutes on: past the one-minute confirmation and recovery checks, well inside the
    // monitor's five-minute interval.
    now += 120000;
  };
  const incidents = async () => {
    for (const incident of await listIncidents(env.SITE_DB)) say(`  incident #${incident.id} "${incident.title}": ${incident.state} (${incident.impact} impact${incident.automatic ? ", opened automatically" : ""})${incident.resolved_at ? `, resolved ${incident.resolved_at}` : ''}`);
  };
  const outbox = async () => {
    const {results} = await env.SITE_DB.prepare('SELECT event_type, channel_id, status, attempts, last_status_code FROM notify_outbox ORDER BY created_at, id').all();
    for (const row of results) say(`  delivery ${row.event_type} -> ${row.channel_id}: ${row.status} (attempts ${row.attempts}, HTTP ${row.last_status_code ?? '-'})`);
  };
  const webhook = (from) => {
    for (const call of received.slice(from)) say(`  stub webhook received ${call.body.type ?? 'event'}: "${call.body.title ?? ''}"${call.signature ? ', signed' : ''}`);
    return received.length;
  };

  step('Clock, twice: the failure, then its confirmation');
  await turn('Turn 1');
  await turn('Turn 2');
  say('Incidents:');
  await incidents();
  say('Deliveries:');
  await outbox();
  let seen = webhook(0);

  step('The site recovers; clock until the incident is resolved');
  siteUp = true;
  for (let index = 3; index <= 8; index += 1) {
    await turn(`Turn ${index}`);
    if ((await listIncidents(env.SITE_DB, {open: true})).length === 0) break;
  }
  say('Incidents:');
  await incidents();
  say('Deliveries:');
  await outbox();
  seen = webhook(seen);

  const open = await listIncidents(env.SITE_DB, {open: true});
  step(open.length === 0 && received.length > 0 ? 'Done: the incident opened, was delivered to the stub webhook, and is resolved.' : 'Something did not happen as expected; see the transcript above.');
  process.exitCode = open.length === 0 && received.length > 0 ? 0 : 1;
} finally {
  await proxy.dispose();
  await fs.rm(folder, {recursive: true, force: true});
}
