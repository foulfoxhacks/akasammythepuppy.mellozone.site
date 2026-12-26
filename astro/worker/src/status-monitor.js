// Status monitoring: the checks, the state machine and the records behind /status/ and the
// console's Status pages. Both Workers import this file: the site Worker's clock runs due checks
// (site-jobs.js), and the console runs a check on demand and edits monitors, incidents and
// maintenance. So it needs nothing but D1 and fetch: no secrets, no KV.
//
// How a result becomes a state (blueprint §4):
// - Every monitor starts `unknown`. A check is `up`, `degraded` (passed, but slower than the
//   monitor's latency objective) or `down` (timeout, connection failure, unexpected status, wrong
//   body, failed JSON assertion, missing heartbeat).
// - `fail_threshold` failures in a row make it `down` and open an incident; `recover_threshold`
//   passes in a row bring it back and resolve an automatic incident. Two slow passes in a row make
//   it `degraded`.
// - While a maintenance window covers a monitor its checks still run and its state still moves,
//   but no incident opens and no alert is sent.
// - A state is only as good as its last check: after two intervals plus the timeout and a minute of
//   grace with no result, the public pages show it as unknown (`isStale`).
//
// Each scheduled check is claimed by moving its monitor's next_due_at forward with a conditional
// UPDATE, and recorded under its scheduled slot (UNIQUE monitor/slot), so two overlapping clock
// turns can't run or record the same check twice. Missed slots are skipped, never replayed.

import { queueEvent } from './notify-events.js';

export const KINDS = [
  {id: 'http', label: 'HTTP(S)', help: 'The address answers with an expected status code.'},
  {id: 'keyword', label: 'Keyword', help: 'The page answers and contains (or lacks) a piece of text.'},
  {id: 'json', label: 'JSON API', help: 'The address answers JSON with a value at a path.'},
  {id: 'dns', label: 'DNS record', help: 'A DNS record exists (A, AAAA, CNAME, MX, TXT, SRV or NS), looked up over DNS-over-HTTPS.'},
  {id: 'heartbeat', label: 'Heartbeat', help: 'Something of yours calls in on time. Nothing is fetched; silence is an outage.'}
];
export const KIND_IDS = KINDS.map((kind) => kind.id);
export const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'NS'];
export const IMPACTS = [
  {id: 'major', label: 'Major outage', help: 'A required journey is unavailable.'},
  {id: 'partial', label: 'Partial outage', help: 'Some of the service works.'},
  {id: 'minor', label: 'Degraded', help: 'An optional feature, or slowness.'}
];
export const ENVIRONMENTS = ['production', 'staging', 'preview'];
export const INTERVALS = [1, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];
export const DEFAULT_INTERVAL = 120;
export const INCIDENT_STATES = ['investigating', 'identified', 'monitoring', 'resolved'];
export const LIMITS = {id: 40, name: 80, group: 40, description: 300, target: 500, keyword: 200, jsonPath: 120, jsonExpect: 200, body: 4000, title: 120};
export const BODY_LIMIT = 64 * 1024;
export const CHECK_RETENTION_DAYS = 14;
export const DAILY_RETENTION_DAYS = 400;
const MAX_REDIRECTS = 3;
const USER_AGENT = 'AkaSammyStatus/1.0 (+https://akasammythepuppy.me/status/methodology/)';
const SLOW_CONFIRM = 2;
const CONFIRM_MS = 60000;
export const SITE = 'https://akasammythepuppy.me';

const iso = (value) => new Date(value).toISOString();
const clean = (value, length) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, length);
const int = (value, fallback, min, max) => {
  const number = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
export const parseList = (value) => {
  try { const list = JSON.parse(value ?? '[]'); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
};
export const dayOf = (value) => iso(value).slice(0, 10);
const truthy = (value) => value === true || value === 1 || value === '1' || value === 'on';

// ---------------------------------------------------------------------------- targets

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^198\.1[89]\./, /^2(2[4-9]|[3-5]\d)\./];

/**
 * Why a host can't be checked, or null. Only public names and public addresses: never this
 * machine, a private network, a link-local address or a name that only resolves inside a network.
 */
export function hostProblem(hostname) {
  const host = String(hostname ?? '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return 'has no host';
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|test|invalid|example)$/.test(host)) return 'is a private or reserved name';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return PRIVATE_V4.some((range) => range.test(host)) ? 'is a private or reserved address' : null;
  if (host.includes(':')) return host === '::' || /^(::1$|::ffff:|f[cd]|fe[89ab])/.test(host) ? 'is a private or reserved address' : null;
  if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(host)) return 'isn’t a valid host name';
  return null;
}

/** The URL, if it is an http(s) address on a public host with no credentials in it. */
export function checkTarget(value) {
  let url;
  try { url = new URL(String(value ?? '').trim()); } catch { return {error: 'That isn’t a web address. Start it with https://.'}; }
  if (!['https:', 'http:'].includes(url.protocol)) return {error: 'Only http and https addresses can be checked.'};
  if (url.username || url.password) return {error: 'Leave sign-in details out of the address.'};
  const problem = hostProblem(url.hostname);
  if (problem) return {error: `${url.hostname || 'The host'} ${problem}, so it can’t be checked from here.`};
  url.hash = '';
  return {value: url.href};
}

/** "200-299", "200,301", "2xx" → a test, or null when the spec can't be read. */
export function statusMatcher(spec) {
  const parts = String(spec || '200-299').split(',').map((part) => part.trim()).filter(Boolean);
  const tests = [];
  for (const part of parts) {
    let match;
    if ((match = /^([1-5])xx$/i.exec(part))) { const base = Number(match[1]) * 100; tests.push((code) => code >= base && code < base + 100); }
    else if ((match = /^(\d{3})\s*-\s*(\d{3})$/.exec(part))) { const [low, high] = [Number(match[1]), Number(match[2])]; if (low > high) return null; tests.push((code) => code >= low && code <= high); }
    else if (/^\d{3}$/.test(part)) { const exact = Number(part); tests.push((code) => code === exact); }
    else return null;
  }
  return tests.length ? (code) => tests.some((test) => test(code)) : null;
}

/** A value at a dotted path ("data.items.0.ok"). Undefined when the path leads nowhere. */
export function valueAt(data, path) {
  if (!path) return data;
  let current = data;
  for (const key of String(path).split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return current;
}

// ---------------------------------------------------------------------------- monitors

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_IDS = ['new', 'feed', 'api', 'badge', 'incidents', 'maintenance', 'methodology', 'services'];

/**
 * Checks a monitor typed into the console. {value} ready to save, or {error, field}.
 * `existing` is every saved monitor; `id` is the monitor being edited, if any.
 */
export function checkMonitor(fields, {existing = [], id = null} = {}) {
  const fail = (field, error) => ({error, field});
  const value = {};
  value.id = id ?? clean(fields.id, LIMITS.id).toLowerCase();
  if (!id) {
    if (!SLUG.test(value.id)) return fail('id', 'Give it a short address name: lower-case letters, numbers and single dashes, like openradio-api.');
    if (existing.some((monitor) => monitor.id === value.id)) return fail('id', `There is already a monitor called ${value.id}.`);
    if (RESERVED_IDS.includes(value.id)) return fail('id', `${value.id} is used by the status pages. Pick another name.`);
  }
  value.name = clean(fields.name, LIMITS.name);
  if (!value.name) return fail('name', 'Give it a name visitors will recognise.');
  value.service_group = clean(fields.service_group, LIMITS.group) || 'Services';
  value.description = clean(fields.description, LIMITS.description);
  value.owner = clean(fields.owner, 60);
  value.environment = ENVIRONMENTS.includes(String(fields.environment)) ? String(fields.environment) : 'production';
  value.depends_on = clean(fields.depends_on, LIMITS.id).toLowerCase();
  if (value.depends_on) {
    if (value.depends_on === value.id) return fail('depends_on', 'A monitor can’t depend on itself.');
    if (!existing.some((monitor) => monitor.id === value.depends_on)) return fail('depends_on', `There is no monitor called ${value.depends_on}.`);
    // Follow the chain so two monitors can't depend on each other.
    const seen = new Set([value.id]);
    for (let next = value.depends_on; next; next = existing.find((monitor) => monitor.id === next)?.depends_on) {
      if (seen.has(next)) return fail('depends_on', 'That would make a loop of dependencies.');
      seen.add(next);
    }
  }
  value.kind = String(fields.kind ?? '');
  if (!KIND_IDS.includes(value.kind)) return fail('kind', 'Choose what kind of check this is.');
  value.method = fields.method === 'HEAD' && value.kind === 'http' ? 'HEAD' : 'GET';
  value.target = '';
  if (['http', 'keyword', 'json'].includes(value.kind)) {
    const target = checkTarget(fields.target);
    if (target.error) return fail('target', target.error);
    value.target = target.value.slice(0, LIMITS.target);
  } else if (value.kind === 'dns') {
    const host = clean(fields.target, 253).toLowerCase().replace(/\.$/, '');
    const problem = hostProblem(host);
    if (problem) return fail('target', `${host || 'That name'} ${problem}.`);
    value.target = host;
  }
  value.expect_status = clean(fields.expect_status, 40) || '200-299';
  if (!statusMatcher(value.expect_status)) return fail('expect_status', 'Write the expected status as 200, 200-299, 2xx or a list like 200,301.');
  value.keyword = clean(fields.keyword, LIMITS.keyword);
  value.keyword_mode = fields.keyword_mode === 'absent' ? 'absent' : 'contains';
  if (value.kind === 'keyword' && !value.keyword) return fail('keyword', 'Give the text the page has to contain (or must not contain).');
  value.json_path = clean(fields.json_path, LIMITS.jsonPath);
  value.json_expect = clean(fields.json_expect, LIMITS.jsonExpect);
  if (value.json_path && !/^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*$/.test(value.json_path)) return fail('json_path', 'Write the path with dots, like status or data.items.0.ok.');
  value.dns_type = DNS_TYPES.includes(String(fields.dns_type)) ? String(fields.dns_type) : 'A';
  value.timeout_ms = int(fields.timeout_ms, 8000, 1000, 10000);
  value.interval_minutes = int(fields.interval_minutes, DEFAULT_INTERVAL, 1, 1440);
  value.degraded_ms = int(fields.degraded_ms, 0, 0, 10000);
  value.fail_threshold = int(fields.fail_threshold, 2, 1, 5);
  value.recover_threshold = int(fields.recover_threshold, 2, 1, 5);
  value.impact = IMPACTS.some((impact) => impact.id === fields.impact) ? fields.impact : 'major';
  value.heartbeat_grace_minutes = int(fields.heartbeat_grace_minutes, 10, 1, 1440);
  value.enabled = truthy(fields.enabled) ? 1 : 0;
  value.public = truthy(fields.public) ? 1 : 0;
  value.sort_order = int(fields.sort_order, 100, 0, 999);
  return {value};
}

const MONITOR_COLUMNS = ['name', 'service_group', 'description', 'owner', 'environment', 'depends_on', 'kind', 'target', 'method', 'expect_status', 'keyword', 'keyword_mode', 'json_path', 'json_expect', 'dns_type', 'timeout_ms', 'interval_minutes', 'degraded_ms', 'fail_threshold', 'recover_threshold', 'impact', 'heartbeat_grace_minutes', 'enabled', 'public', 'sort_order'];
const STATE_COLUMNS = 's.state, s.since, s.last_checked_at, s.last_outcome, s.last_reason, s.last_status_code, s.last_latency_ms, s.consecutive_failures, s.consecutive_successes, s.open_incident_id, s.last_heartbeat_at, s.last_heartbeat_seq';

export async function listMonitors(db, {publicOnly = false, retired = false} = {}) {
  const where = [retired ? 'm.retired_at IS NOT NULL' : 'm.retired_at IS NULL', ...(publicOnly ? ['m.public = 1'] : [])];
  const {results} = await db.prepare(`SELECT m.*, ${STATE_COLUMNS}
    FROM status_monitors m LEFT JOIN status_state s ON s.monitor_id = m.id
    WHERE ${where.join(' AND ')}
    ORDER BY m.service_group COLLATE NOCASE, m.sort_order, m.name COLLATE NOCASE`).all();
  return results ?? [];
}

export const getMonitor = async (db, id) => (await db.prepare(`SELECT m.*, ${STATE_COLUMNS}
  FROM status_monitors m LEFT JOIN status_state s ON s.monitor_id = m.id WHERE m.id = ?`).bind(id).first()) ?? null;

/** Saves a checked monitor. A change makes it due now, so the new settings are checked soon. */
export async function saveMonitor(db, value, {now = Date.now(), creating = false} = {}) {
  const at = iso(now);
  if (creating) {
    await db.prepare(`INSERT INTO status_monitors (id, ${MONITOR_COLUMNS.join(', ')}, next_due_at, created_at, updated_at)
      VALUES (?, ${MONITOR_COLUMNS.map(() => '?').join(', ')}, ?, ?, ?)`)
      .bind(value.id, ...MONITOR_COLUMNS.map((column) => value[column]), at, at, at).run();
    await db.prepare(`INSERT INTO status_state (monitor_id, state, since) VALUES (?, 'unknown', ?) ON CONFLICT(monitor_id) DO NOTHING`).bind(value.id, at).run();
    return;
  }
  await prepareMonitorUpdate(db, value, {now}).run();
}

// Editing or pausing a newly tokened heartbeat must not shorten its first-call window.
const FIRST_HEARTBEAT_DEADLINE = `kind = 'heartbeat' AND heartbeat_token_sha256 IS NOT NULL AND next_due_at > ?
  AND NOT EXISTS (SELECT 1 FROM status_state WHERE monitor_id = status_monitors.id AND last_heartbeat_at IS NOT NULL)`;

/** Prepare an update of validated settings so callers can include it in a D1 batch. */
export function prepareMonitorUpdate(db, value, {now = Date.now(), fields = MONITOR_COLUMNS, activeOnly = false} = {}) {
  if (!fields.length || fields.some((field) => !MONITOR_COLUMNS.includes(field))) throw new Error('Invalid monitor update fields.');
  const at = iso(now);
  const keepHeartbeatKind = !fields.includes('kind') || value.kind === 'heartbeat';
  return db.prepare(`UPDATE status_monitors SET ${fields.map((field) => `${field} = ?`).join(', ')},
      next_due_at = CASE WHEN ? = 1 AND ${FIRST_HEARTBEAT_DEADLINE} THEN next_due_at ELSE ? END,
      revision = revision + 1, updated_at = ? WHERE id = ?${activeOnly ? ' AND retired_at IS NULL' : ''}`)
    .bind(...fields.map((field) => value[field]), keepHeartbeatKind ? 1 : 0, at, at, at, value.id);
}

export async function setMonitorEnabled(db, id, enabled, now = Date.now()) {
  const at = iso(now);
  await db.prepare(`UPDATE status_monitors SET enabled = ?,
    next_due_at = CASE WHEN ${FIRST_HEARTBEAT_DEADLINE} THEN next_due_at ELSE ? END,
    updated_at = ? WHERE id = ? AND retired_at IS NULL`)
    .bind(enabled ? 1 : 0, at, at, at, id).run();
}

/**
 * Retires a monitor: it stops, leaves the public page and frees nothing, so its checks, daily
 * figures and incidents stay as the record. `restore` brings it back paused.
 */
export async function retireMonitor(db, id, {restore = false, now = Date.now()} = {}) {
  await db.prepare(restore
    ? 'UPDATE status_monitors SET retired_at = NULL, enabled = 0, updated_at = ? WHERE id = ?'
    : 'UPDATE status_monitors SET retired_at = ?, enabled = 0, public = 0, updated_at = ? WHERE id = ?')
    .bind(...(restore ? [iso(now)] : [iso(now), iso(now)]), id).run();
}

/** Deletes a monitor and its own history. Incidents stay: they are the public record. */
export async function deleteMonitor(db, id, now = Date.now()) {
  // Open incidents can't outlive their monitor: one opened automatically for this monitor alone is
  // resolved (so the public page and subscribers hear it closed), and others just drop it.
  const {results: open} = await db.prepare('SELECT id, automatic, monitor_ids FROM status_incidents WHERE resolved_at IS NULL').all();
  for (const incident of open ?? []) {
    const ids = parseList(incident.monitor_ids);
    if (!ids.includes(id)) continue;
    const rest = ids.filter((other) => other !== id);
    if (incident.automatic && !rest.length) {
      await addIncidentUpdate(db, incident.id, {state: 'resolved', body: 'The monitor behind this incident was removed, so it was closed automatically.', author: 'status-clock', now});
    } else {
      await db.prepare('UPDATE status_incidents SET monitor_ids = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(rest), iso(now), incident.id).run();
    }
  }
  for (const table of ['status_checks', 'status_daily', 'status_state']) await db.prepare(`DELETE FROM ${table} WHERE monitor_id = ?`).bind(id).run();
  await db.prepare('DELETE FROM status_monitors WHERE id = ?').bind(id).run();
}

export const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** A new heartbeat token for a monitor. Only its hash is kept; the token is shown once. */
export async function newHeartbeatToken(db, id, {now = Date.now()} = {}) {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = `hb_${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
  const monitor = await db.prepare('SELECT kind, interval_minutes, heartbeat_grace_minutes FROM status_monitors WHERE id = ?').bind(id).first();
  if (!monitor || monitor.kind !== 'heartbeat') throw new Error('That heartbeat monitor no longer exists.');
  const firstDue = now + (monitor.interval_minutes + monitor.heartbeat_grace_minutes) * 60000;
  await db.prepare('UPDATE status_monitors SET heartbeat_token_sha256 = ?, next_due_at = ? WHERE id = ?')
    .bind(await sha256(token), iso(firstDue), id).run();
  // A newly issued (or rotated) token starts a fresh verification window. Do not inherit a
  // previous token's last call or immediately report the new integration as down.
  await db.prepare(`INSERT INTO status_state (monitor_id, state, since, last_heartbeat_at, last_heartbeat_seq, last_checked_at, last_outcome, last_reason,
      consecutive_failures, consecutive_successes, consecutive_slow)
    VALUES (?, 'unknown', ?, NULL, NULL, NULL, NULL, 'Waiting for the first heartbeat', 0, 0, 0)
    ON CONFLICT(monitor_id) DO UPDATE SET
      state = CASE WHEN status_state.open_incident_id IS NOT NULL THEN status_state.state ELSE 'unknown' END,
      since = CASE WHEN status_state.open_incident_id IS NOT NULL THEN status_state.since ELSE excluded.since END,
      last_heartbeat_at = NULL, last_heartbeat_seq = NULL, last_checked_at = NULL, last_outcome = NULL,
      last_reason = excluded.last_reason,
      consecutive_failures = CASE WHEN status_state.open_incident_id IS NOT NULL THEN status_state.consecutive_failures ELSE 0 END,
      consecutive_successes = CASE WHEN status_state.open_incident_id IS NOT NULL THEN status_state.consecutive_successes ELSE 0 END,
      consecutive_slow = CASE WHEN status_state.open_incident_id IS NOT NULL THEN status_state.consecutive_slow ELSE 0 END`)
    .bind(id, iso(now)).run();
  return token;
}

// ---------------------------------------------------------------------------- probes

async function readBounded(response, limit = BODY_LIMIT) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    while (size < limit) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      text += decoder.decode(value, {stream: true});
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return text.slice(0, limit);
}

const outcome = (state, reason, extra = {}) => ({outcome: state, reason: clean(reason, 200), statusCode: extra.statusCode ?? null, latencyMs: extra.latencyMs ?? null});
const discard = (response) => { response?.body?.cancel().catch(() => {}); };

/** One check of one monitor. Never throws: every failure is a `down` result saying why. */
export async function runProbe(monitor, {fetchImpl = fetch, clock = () => Date.now()} = {}) {
  if (monitor.kind === 'heartbeat') return heartbeatResult(monitor, clock());
  if (monitor.kind === 'dns') return dnsProbe(monitor, {fetchImpl, clock});
  const timeout = monitor.timeout_ms ?? 8000;
  const started = clock();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const matches = statusMatcher(monitor.expect_status) ?? statusMatcher('200-299');
  try {
    let url = monitor.target;
    let response;
    for (let hop = 0; ; hop += 1) {
      const target = checkTarget(url);
      if (target.error) return outcome('down', `Redirected to an address that can’t be checked: ${target.error}`);
      response = await fetchImpl(target.value, {
        method: monitor.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {'user-agent': USER_AGENT, accept: monitor.kind === 'json' ? 'application/json' : 'text/html,application/json;q=0.9,*/*;q=0.8', 'cache-control': 'no-cache'}
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location && !matches(response.status)) {
        discard(response);
        if (hop >= MAX_REDIRECTS) return outcome('down', `More than ${MAX_REDIRECTS} redirects`, {statusCode: response.status, latencyMs: clock() - started});
        url = new URL(location, target.value).href;
        continue;
      }
      break;
    }
    const headersAt = clock();
    if (!matches(response.status)) {
      discard(response);
      return outcome('down', `HTTP ${response.status} (expected ${monitor.expect_status})`, {statusCode: response.status, latencyMs: headersAt - started});
    }
    if (monitor.kind === 'keyword') {
      const text = await readBounded(response);
      const found = text.toLowerCase().includes(monitor.keyword.toLowerCase());
      if (monitor.keyword_mode === 'absent' ? found : !found) {
        return outcome('down', monitor.keyword_mode === 'absent' ? `The page contains “${monitor.keyword}”` : `“${monitor.keyword}” isn’t on the page`, {statusCode: response.status, latencyMs: clock() - started});
      }
    } else if (monitor.kind === 'json') {
      const text = await readBounded(response);
      let data;
      try { data = JSON.parse(text); } catch { return outcome('down', 'The answer isn’t JSON (or is over 64 KB)', {statusCode: response.status, latencyMs: clock() - started}); }
      const found = valueAt(data, monitor.json_path);
      const label = monitor.json_path || 'The answer';
      // JSON expectations may be written as "healthy|degraded". The first value is
      // healthy; later values are accepted but reported as degraded. All other values
      // remain failures. A single value keeps the original exact-match behavior.
      const expected = monitor.json_expect ? String(monitor.json_expect).split('|').map((part) => part.trim()).filter(Boolean) : [];
      const seen = found === undefined ? 'missing' : JSON.stringify(found).slice(0, 60);
      if (expected.length > 1) {
        if (String(found) !== expected[0]) {
          if (expected.slice(1).includes(String(found))) {
            return outcome('degraded', `${label} is ${seen} (degraded; expected ${expected[0]})`, {statusCode: response.status, latencyMs: clock() - started});
          }
          return outcome('down', `${label} is ${seen}, expected ${expected[0]} (degraded values: ${expected.slice(1).join(', ')})`, {statusCode: response.status, latencyMs: clock() - started});
        }
      } else if (expected.length === 1 ? String(found) !== expected[0] : !found) {
        return outcome('down', expected.length ? `${label} is ${seen}, expected ${expected[0]}` : `${label} is ${found === undefined ? 'missing' : 'empty or false'}`, {statusCode: response.status, latencyMs: clock() - started});
      }
    } else {
      discard(response);
    }
    const latencyMs = clock() - started;
    if (monitor.degraded_ms > 0 && latencyMs > monitor.degraded_ms) {
      return outcome('degraded', `Slow: ${latencyMs} ms (objective ${monitor.degraded_ms} ms)`, {statusCode: response.status, latencyMs});
    }
    return outcome('up', `HTTP ${response.status} in ${latencyMs} ms`, {statusCode: response.status, latencyMs});
  } catch (error) {
    const aborted = controller.signal.aborted || error?.name === 'AbortError';
    return outcome('down', aborted ? `No answer within ${timeout} ms` : `Connection failed: ${String(error?.message ?? error).slice(0, 120)}`, {latencyMs: aborted ? timeout : null});
  } finally {
    clearTimeout(timer);
  }
}

const DNS_TYPE_CODES = {A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28, SRV: 33};
const DNS_STATUS = ['NOERROR', 'FORMERR', 'SERVFAIL', 'NXDOMAIN'];

async function dnsProbe(monitor, {fetchImpl, clock}) {
  const timeout = monitor.timeout_ms ?? 8000;
  const started = clock();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(monitor.target)}&type=${monitor.dns_type}`;
    const response = await fetchImpl(url, {headers: {accept: 'application/dns-json'}, signal: controller.signal});
    const latencyMs = clock() - started;
    if (!response.ok) { discard(response); return outcome('down', `The DNS resolver answered HTTP ${response.status}`, {latencyMs}); }
    const data = JSON.parse(await readBounded(response));
    if (data.Status !== 0) return outcome('down', `DNS answered ${DNS_STATUS[data.Status] ?? `code ${data.Status}`} for ${monitor.target}`, {latencyMs});
    const answers = (data.Answer ?? []).filter((answer) => answer.type === DNS_TYPE_CODES[monitor.dns_type]).map((answer) => String(answer.data));
    if (!answers.length) return outcome('down', `No ${monitor.dns_type} record for ${monitor.target}`, {latencyMs});
    if (monitor.keyword && !answers.some((answer) => answer.toLowerCase().includes(monitor.keyword.toLowerCase()))) {
      return outcome('down', `No ${monitor.dns_type} record contains “${monitor.keyword}”`, {latencyMs});
    }
    if (monitor.degraded_ms > 0 && latencyMs > monitor.degraded_ms) return outcome('degraded', `Slow DNS answer: ${latencyMs} ms`, {latencyMs});
    return outcome('up', `${answers.length} ${monitor.dns_type} ${answers.length === 1 ? 'record' : 'records'}: ${answers.slice(0, 2).join(', ')}`, {latencyMs});
  } catch (error) {
    return outcome('down', controller.signal.aborted ? `The DNS lookup took over ${timeout} ms` : `The DNS lookup failed: ${String(error?.message ?? error).slice(0, 100)}`);
  } finally {
    clearTimeout(timer);
  }
}

/** A heartbeat monitor's check: down when the last call-in is older than its interval plus grace. */
export function heartbeatResult(monitor, now) {
  const last = monitor.last_heartbeat_at ? Date.parse(monitor.last_heartbeat_at) : null;
  const allowed = (monitor.interval_minutes + monitor.heartbeat_grace_minutes) * 60000;
  if (last === null) return outcome('down', 'No heartbeat has arrived yet');
  const age = now - last;
  if (age > allowed) return outcome('down', `Last heartbeat ${Math.round(age / 60000)} min ago (allowed ${monitor.interval_minutes} + ${monitor.heartbeat_grace_minutes} grace)`);
  return outcome('up', `Heartbeat ${Math.max(0, Math.round(age / 60000))} min ago`);
}

// ---------------------------------------------------------------------------- the state machine

/**
 * The next state from the last one and a result. Pure. `transition` is what changed, for
 * notifications: 'down', 'up' (back from down), 'degraded', 'recovered' (degraded → up), 'known'
 * (the first result) or null.
 */
export function nextState(previous, check, monitor) {
  const prior = previous?.state ?? 'unknown';
  let failures = previous?.consecutive_failures ?? 0;
  let successes = previous?.consecutive_successes ?? 0;
  let slow = previous?.consecutive_slow ?? 0;
  let state = prior;
  if (check.outcome === 'down') {
    failures += 1; successes = 0; slow = 0;
    if (failures >= (monitor.fail_threshold ?? 2)) state = 'down';
  } else {
    successes += 1; failures = 0;
    slow = check.outcome === 'degraded' ? slow + 1 : 0;
    if (prior === 'down') {
      if (successes >= (monitor.recover_threshold ?? 2)) state = slow >= SLOW_CONFIRM ? 'degraded' : 'up';
    } else if (check.outcome === 'degraded') {
      state = slow >= SLOW_CONFIRM ? 'degraded' : (prior === 'unknown' ? 'up' : prior);
    } else {
      state = 'up';
    }
  }
  let transition = null;
  if (state !== prior) {
    if (state === 'down') transition = 'down';
    else if (state === 'degraded') transition = 'degraded';
    else if (prior === 'down') transition = 'up';
    else if (prior === 'degraded') transition = 'recovered';
    else if (prior === 'unknown') transition = 'known';
  }
  return {state, transition, consecutive_failures: failures, consecutive_successes: successes, consecutive_slow: slow};
}

/** Whether a stored state has outlived its evidence: two intervals, the timeout and a minute. */
export function isStale(monitor, now = Date.now()) {
  if (!monitor.enabled || !monitor.last_checked_at) return true;
  const horizon = (2 * monitor.interval_minutes + 1) * 60000 + (monitor.timeout_ms ?? 8000);
  return now - Date.parse(monitor.last_checked_at) > horizon;
}

/** Until when a monitor's shown state stands, as an ISO time, or null. */
export function validUntil(monitor) {
  if (!monitor.enabled || !monitor.last_checked_at) return null;
  return iso(Date.parse(monitor.last_checked_at) + (2 * monitor.interval_minutes + 1) * 60000 + (monitor.timeout_ms ?? 8000));
}

/** What visitors see for a monitor: its state, or unknown when paused or stale. */
export const shownState = (monitor, now = Date.now()) => (isStale(monitor, now) ? 'unknown' : (monitor.state ?? 'unknown'));

// ---------------------------------------------------------------------------- maintenance

export async function activeMaintenance(db, now = Date.now()) {
  const at = iso(now);
  const {results} = await db.prepare('SELECT * FROM status_maintenance WHERE cancelled_at IS NULL AND starts_at <= ? AND ends_at > ? ORDER BY starts_at').bind(at, at).all();
  return results ?? [];
}

export async function upcomingMaintenance(db, now = Date.now(), days = 30) {
  const {results} = await db.prepare('SELECT * FROM status_maintenance WHERE cancelled_at IS NULL AND starts_at > ? AND starts_at <= ? ORDER BY starts_at')
    .bind(iso(now), iso(now + days * 86400000)).all();
  return results ?? [];
}

export async function listMaintenance(db, {limit = 100} = {}) {
  const {results} = await db.prepare('SELECT * FROM status_maintenance ORDER BY starts_at DESC LIMIT ?').bind(limit).all();
  return results ?? [];
}

/** Whether a window covers a monitor. A window naming no monitors covers all of them. */
export const coversMonitor = (window, id) => {
  const ids = parseList(window.monitor_ids);
  return ids.length === 0 || ids.includes(id);
};

export function checkMaintenance(fields, now = Date.now()) {
  const title = clean(fields.title, LIMITS.title);
  if (!title) return {error: 'Give the maintenance a title.', field: 'title'};
  const startsAt = Date.parse(String(fields.starts_at ?? ''));
  const endsAt = Date.parse(String(fields.ends_at ?? ''));
  if (!Number.isFinite(startsAt)) return {error: 'Give a start time.', field: 'starts_at'};
  if (!Number.isFinite(endsAt) || endsAt <= startsAt) return {error: 'The end has to be after the start.', field: 'ends_at'};
  if (endsAt - startsAt > 7 * 86400000) return {error: 'A window can be a week long at most.', field: 'ends_at'};
  if (endsAt < now) return {error: 'That window is already over.', field: 'ends_at'};
  const monitorIds = [].concat(fields.monitor_ids ?? []).map(String).filter((id) => SLUG.test(id));
  return {value: {title, body: clean(fields.body, LIMITS.body), monitor_ids: JSON.stringify([...new Set(monitorIds)]), starts_at: iso(startsAt), ends_at: iso(endsAt)}};
}

export async function saveMaintenance(db, value, {id = null, now = Date.now()} = {}) {
  const at = iso(now);
  if (id) {
    await db.prepare(`UPDATE status_maintenance SET title = ?, body = ?, monitor_ids = ?, starts_at = ?, ends_at = ?, updated_at = ?,
        announced_at = NULL, started_notified_at = CASE WHEN ? <= ? THEN started_notified_at END WHERE id = ?`)
      .bind(value.title, value.body, value.monitor_ids, value.starts_at, value.ends_at, at, value.starts_at, at, id).run();
    return id;
  }
  const row = await db.prepare(`INSERT INTO status_maintenance (title, body, monitor_ids, starts_at, ends_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(value.title, value.body, value.monitor_ids, value.starts_at, value.ends_at, at, at).first();
  return row?.id ?? null;
}

export const cancelMaintenance = (db, id, now = Date.now()) => db.prepare('UPDATE status_maintenance SET cancelled_at = ?, updated_at = ? WHERE id = ? AND cancelled_at IS NULL').bind(iso(now), iso(now), id).run();

/**
 * Announces windows as they are scheduled, start and end. Each step is recorded on the window, so
 * it is announced once. Returns how many events were queued.
 */
export async function maintenanceEvents(db, now = Date.now()) {
  const at = iso(now);
  let queued = 0;
  const link = (row) => `${SITE}/status/maintenance/#maintenance-${row.id}`;
  const fields = (row) => ({title: row.title, starts: row.starts_at, ends: row.ends_at, body: row.body});
  const {results: fresh} = await db.prepare('SELECT * FROM status_maintenance WHERE cancelled_at IS NULL AND announced_at IS NULL AND starts_at > ? LIMIT 5').bind(at).all();
  for (const row of fresh ?? []) {
    await db.prepare('UPDATE status_maintenance SET announced_at = ? WHERE id = ?').bind(at, row.id).run();
    queued += await queueEvent(db, {id: `maintenance.scheduled:${row.id}:${row.updated_at}`, type: 'maintenance.scheduled', severity: 'info', title: `Maintenance planned: ${row.title}`, text: `${row.starts_at.slice(0, 16).replace('T', ' ')} to ${row.ends_at.slice(0, 16).replace('T', ' ')} UTC. ${row.body}`.trim(), url: link(row), at, fields: fields(row)}, {now});
  }
  const {results: starting} = await db.prepare('SELECT * FROM status_maintenance WHERE cancelled_at IS NULL AND started_notified_at IS NULL AND starts_at <= ? AND ends_at > ? LIMIT 5').bind(at, at).all();
  for (const row of starting ?? []) {
    await db.prepare('UPDATE status_maintenance SET started_notified_at = ? WHERE id = ?').bind(at, row.id).run();
    queued += await queueEvent(db, {id: `maintenance.started:${row.id}:${row.starts_at}`, type: 'maintenance.started', severity: 'info', title: `Maintenance started: ${row.title}`, text: `Until ${row.ends_at.slice(0, 16).replace('T', ' ')} UTC. ${row.body}`.trim(), url: link(row), at, fields: fields(row)}, {now});
  }
  const {results: ending} = await db.prepare('SELECT * FROM status_maintenance WHERE cancelled_at IS NULL AND started_notified_at IS NOT NULL AND ended_notified_at IS NULL AND ends_at <= ? LIMIT 5').bind(at).all();
  for (const row of ending ?? []) {
    await db.prepare('UPDATE status_maintenance SET ended_notified_at = ? WHERE id = ?').bind(at, row.id).run();
    queued += await queueEvent(db, {id: `maintenance.completed:${row.id}:${row.ends_at}`, type: 'maintenance.completed', severity: 'ok', title: `Maintenance complete: ${row.title}`, text: 'Alerts for these services are back on.', url: link(row), at, fields: fields(row)}, {now});
  }
  return queued;
}

// ---------------------------------------------------------------------------- incidents

const slugify = (text) => String(text).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60).replace(/-$/, '') || 'incident';
export const incidentUrl = (incident) => `${SITE}/status/incidents/${incident.slug}/`;

export async function createIncident(db, {title, impact = 'major', state = 'investigating', monitorIds = [], body, author, automatic = false, isPublic = true, now = Date.now(), notify = true}) {
  const at = iso(now);
  const slug = `${at.slice(0, 10)}-${slugify(title)}-${crypto.randomUUID().slice(0, 6)}`;
  const row = await db.prepare(`INSERT INTO status_incidents (slug, title, impact, state, automatic, monitor_ids, public, started_at, resolved_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(slug, clean(title, LIMITS.title), impact, state, automatic ? 1 : 0, JSON.stringify(monitorIds), isPublic ? 1 : 0, at, state === 'resolved' ? at : null, at, at).first();
  const id = row?.id;
  await db.prepare('INSERT INTO status_incident_updates (incident_id, at, state, body, author) VALUES (?, ?, ?, ?, ?)').bind(id, at, state, clean(body, LIMITS.body), author).run();
  if (notify && !automatic) {
    await queueEvent(db, {id: `incident.created:${id}`, type: 'incident.created', severity: impact === 'minor' ? 'warn' : 'bad', title: `Incident: ${clean(title, LIMITS.title)}`, text: clean(body, 1000), url: `${SITE}/status/incidents/${slug}/`, at,
      fields: {incident: slug, state, impact, title}}, {now}).catch(() => 0);
  }
  return {id, slug};
}

export async function addIncidentUpdate(db, id, {state, body, author, now = Date.now(), notify = true}) {
  const at = iso(now);
  const resolved = state === 'resolved';
  const human = author !== 'status-clock';
  await db.prepare(`UPDATE status_incidents SET state = ?, updated_at = ?,
      resolved_at = CASE WHEN ? = 1 THEN COALESCE(resolved_at, ?) ELSE NULL END,
      next_update_at = CASE WHEN ? = 1 THEN NULL ELSE next_update_at END,
      acknowledged_at = CASE WHEN ? = 1 THEN COALESCE(acknowledged_at, ?) ELSE acknowledged_at END WHERE id = ?`)
    .bind(state, at, resolved ? 1 : 0, at, resolved ? 1 : 0, human ? 1 : 0, at, id).run();
  const row = await db.prepare('INSERT INTO status_incident_updates (incident_id, at, state, body, author) VALUES (?, ?, ?, ?, ?) RETURNING id').bind(id, at, state, clean(body, LIMITS.body), author).first();
  if (resolved) await db.prepare('UPDATE status_state SET open_incident_id = NULL WHERE open_incident_id = ?').bind(id).run();
  if (notify) {
    const incident = await getIncident(db, id);
    if (incident?.public || human) {
      await queueEvent(db, {id: `incident.${resolved ? 'resolved' : 'updated'}:${id}:${row?.id ?? at}`, type: resolved ? 'incident.resolved' : 'incident.updated', severity: resolved ? 'ok' : 'warn',
        title: `${resolved ? 'Resolved' : `Update (${state})`}: ${incident.title}`, text: clean(body, 1000), url: incidentUrl(incident), at, monitors: parseList(incident.monitor_ids),
        fields: {incident: incident.slug, state, impact: incident.impact, title: incident.title}}, {now}).catch(() => 0);
    }
  }
}

/** Edits what an incident says about itself, not its timeline. */
export async function editIncident(db, id, {title, impact, isPublic, postmortem, monitorIds}, now = Date.now()) {
  await db.prepare('UPDATE status_incidents SET title = ?, impact = ?, public = ?, postmortem = ?, monitor_ids = ?, automatic = 0, updated_at = ? WHERE id = ?')
    .bind(clean(title, LIMITS.title), impact, isPublic ? 1 : 0, clean(postmortem, 8000), JSON.stringify(monitorIds), iso(now), id).run();
}

/** When the next update is promised (null clears it), and which incident this one duplicates. */
export async function setIncidentFollowUp(db, id, {nextUpdateAt = null, duplicateOf = null}, now = Date.now()) {
  await db.prepare('UPDATE status_incidents SET next_update_at = ?, duplicate_of = ?, updated_at = ? WHERE id = ?')
    .bind(nextUpdateAt ? iso(nextUpdateAt) : null, duplicateOf && duplicateOf !== id ? duplicateOf : null, iso(now), id).run();
}

export const deleteIncident = async (db, id) => {
  await db.prepare('DELETE FROM status_incident_updates WHERE incident_id = ?').bind(id).run();
  await db.prepare('UPDATE status_state SET open_incident_id = NULL WHERE open_incident_id = ?').bind(id).run();
  await db.prepare('DELETE FROM status_incidents WHERE id = ?').bind(id).run();
};

export const getIncident = async (db, key) => (await db.prepare(`SELECT * FROM status_incidents WHERE ${typeof key === 'number' ? 'id' : 'slug'} = ?`).bind(key).first()) ?? null;

export async function incidentUpdates(db, id) {
  const {results} = await db.prepare('SELECT * FROM status_incident_updates WHERE incident_id = ? ORDER BY at DESC, id DESC').bind(id).all();
  return results ?? [];
}

export async function listIncidents(db, {open = null, publicOnly = false, limit = 50, before = null} = {}) {
  const clauses = [];
  const values = [];
  if (open === true) clauses.push('resolved_at IS NULL');
  if (open === false) clauses.push('resolved_at IS NOT NULL');
  if (publicOnly) clauses.push('public = 1');
  if (before) { clauses.push('started_at < ?'); values.push(before); }
  const {results} = await db.prepare(`SELECT * FROM status_incidents ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY started_at DESC LIMIT ?`).bind(...values, limit).all();
  return results ?? [];
}

// ---------------------------------------------------------------------------- recording

export function duration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} days ${hours % 24} h`;
}

/**
 * Records one result: the check, the day's totals, the state, an incident opened or resolved, and
 * the events for whoever subscribed. Returns the new state, or null when this slot was already
 * recorded.
 */
export async function recordResult(db, monitor, check, {slot, source = 'schedule', now = Date.now(), maintenance = null} = {}) {
  const at = iso(now);
  const previous = await db.prepare('SELECT * FROM status_state WHERE monitor_id = ?').bind(monitor.id).first();
  // A scheduled check stands for its interval; a manual or heartbeat check adds evidence, not time.
  // A confirmation check (a minute after a failure) stands only for the time since that failure.
  const gap = previous?.last_checked_at ? Math.round((now - Date.parse(previous.last_checked_at)) / 60000) : Infinity;
  const confirming = ((previous?.consecutive_failures ?? 0) > 0 || previous?.state === 'down') && gap < monitor.interval_minutes;
  const minutes = source === 'schedule' ? Math.min(1440, monitor.interval_minutes, confirming ? Math.max(1, gap) : Infinity) : 0;
  const kind = source === 'schedule' && confirming ? 'confirmation' : source;
  const inserted = await db.prepare(`INSERT INTO status_checks (monitor_id, slot, checked_at, outcome, reason, status_code, latency_ms, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(monitor_id, slot) DO NOTHING`)
    .bind(monitor.id, slot, at, check.outcome, check.reason ?? '', check.statusCode ?? null, check.latencyMs ?? null, kind).run();
  if ((inserted.meta?.changes ?? 0) === 0) return null;
  const latency = Number.isFinite(check.latencyMs) && check.outcome !== 'down' ? Math.round(check.latencyMs) : null;
  await db.prepare(`INSERT INTO status_daily (monitor_id, day, checks, up_minutes, degraded_minutes, down_minutes, latency_sum, latency_count, latency_max)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(monitor_id, day) DO UPDATE SET checks = checks + 1, up_minutes = up_minutes + excluded.up_minutes,
      degraded_minutes = degraded_minutes + excluded.degraded_minutes, down_minutes = down_minutes + excluded.down_minutes,
      latency_sum = latency_sum + excluded.latency_sum, latency_count = latency_count + excluded.latency_count,
      latency_max = MAX(latency_max, excluded.latency_max)`)
    .bind(monitor.id, dayOf(now), check.outcome === 'up' ? minutes : 0, check.outcome === 'degraded' ? minutes : 0, check.outcome === 'down' ? minutes : 0,
      latency ?? 0, latency === null ? 0 : 1, latency ?? 0).run();

  const next = nextState(previous, check, monitor);
  const inMaintenance = Boolean(maintenance);
  let openIncident = previous?.open_incident_id ?? null;
  const since = next.state !== (previous?.state ?? 'unknown') ? at : (previous?.since ?? at);
  const events = [];
  const link = `${SITE}/status/services/${monitor.id}/`;
  const base = {monitors: [monitor.id], at};

  if (next.state === 'down' && !openIncident && !inMaintenance) {
    const firstFailure = await db.prepare(`SELECT MIN(checked_at) AS at FROM (SELECT checked_at FROM status_checks WHERE monitor_id = ? AND outcome = 'down' ORDER BY checked_at DESC LIMIT ?)`)
      .bind(monitor.id, Math.max(1, next.consecutive_failures)).first();
    const incident = await createIncident(db, {
      title: `${monitor.name} is not responding as expected`,
      impact: monitor.impact,
      monitorIds: [monitor.id],
      body: `Automatic checks found a problem: ${check.reason}. ${next.consecutive_failures} ${next.consecutive_failures === 1 ? 'check has' : 'checks in a row have'} failed since ${firstFailure?.at ?? at}. Sammy has been alerted.`,
      author: 'status-clock',
      automatic: true,
      isPublic: Boolean(monitor.public),
      now
    });
    openIncident = incident.id;
    events.push({...base, id: `monitor.down:${monitor.id}:${slot}`, type: 'monitor.down', severity: 'bad', title: `${monitor.name} is down`, text: check.reason, url: `${SITE}/status/incidents/${incident.slug}/`,
      fields: {monitor: monitor.name, monitor_id: monitor.id, state: 'down', reason: check.reason, impact: monitor.impact, incident: incident.slug, failures: next.consecutive_failures, target: monitor.target}});
  }
  if (next.state !== 'down' && openIncident) {
    const incident = await getIncident(db, openIncident);
    if (incident && !incident.resolved_at) {
      if (incident.automatic) {
        await addIncidentUpdate(db, incident.id, {state: 'resolved', body: `Checks are passing again (${next.consecutive_successes} in a row, latest: ${check.reason}). This incident is resolved.`, author: 'status-clock', now, notify: false});
        openIncident = null;
      } else if (next.transition === 'up') {
        await addIncidentUpdate(db, incident.id, {state: 'monitoring', body: `Automatic checks are passing again (${check.reason}). Watching it before this incident is closed.`, author: 'status-clock', now});
      }
    } else {
      openIncident = null;
    }
  }
  if (next.transition === 'up' && !inMaintenance) {
    const downSince = previous?.since ? Date.parse(previous.since) : null;
    const downtime = downSince ? duration(now - downSince) : '';
    events.push({...base, id: `monitor.up:${monitor.id}:${slot}`, type: 'monitor.up', severity: 'ok', title: `${monitor.name} is back up`, text: `${check.reason}${downtime ? ` · down for ${downtime}` : ''}`, url: link,
      fields: {monitor: monitor.name, monitor_id: monitor.id, state: next.state, reason: check.reason, downtime, target: monitor.target}});
  }
  if (next.transition === 'degraded' && !inMaintenance) {
    events.push({...base, id: `monitor.degraded:${monitor.id}:${slot}`, type: 'monitor.degraded', severity: 'warn', title: `${monitor.name} is slow`, text: check.reason, url: link,
      fields: {monitor: monitor.name, monitor_id: monitor.id, state: 'degraded', reason: check.reason, target: monitor.target}});
  }
  if (next.transition === 'recovered' && !inMaintenance) {
    events.push({...base, id: `monitor.recovered:${monitor.id}:${slot}`, type: 'monitor.up', severity: 'ok', title: `${monitor.name} is back to normal speed`, text: check.reason, url: link,
      fields: {monitor: monitor.name, monitor_id: monitor.id, state: 'up', reason: check.reason, target: monitor.target}});
  }

  await db.prepare(`INSERT INTO status_state (monitor_id, state, since, last_checked_at, last_outcome, last_reason, last_status_code, last_latency_ms,
      consecutive_failures, consecutive_successes, consecutive_slow, open_incident_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(monitor_id) DO UPDATE SET state = excluded.state, since = excluded.since, last_checked_at = excluded.last_checked_at,
      last_outcome = excluded.last_outcome, last_reason = excluded.last_reason, last_status_code = excluded.last_status_code,
      last_latency_ms = excluded.last_latency_ms, consecutive_failures = excluded.consecutive_failures,
      consecutive_successes = excluded.consecutive_successes, consecutive_slow = excluded.consecutive_slow, open_incident_id = excluded.open_incident_id`)
    .bind(monitor.id, next.state, since, at, check.outcome, check.reason ?? '', check.statusCode ?? null, check.latencyMs ?? null, next.consecutive_failures,
      next.consecutive_successes, next.consecutive_slow, openIncident).run();

  // A failure (or, while down, a success) that isn't confirmed yet is checked again in a minute, not
  // at the next interval, so a two-check threshold confirms an outage or a recovery in minutes.
  if (source === 'schedule' && (check.outcome === 'down') !== (next.state === 'down') && monitor.kind !== 'heartbeat') {
    await db.prepare('UPDATE status_monitors SET next_due_at = ? WHERE id = ? AND enabled = 1 AND next_due_at > ?').bind(iso(now + CONFIRM_MS), monitor.id, iso(now + CONFIRM_MS)).run();
  }

  for (const event of events) await queueEvent(db, event, {now}).catch(() => 0);
  return {...next, openIncident, events: events.map((event) => event.type)};
}

// ---------------------------------------------------------------------------- the runner

/** Claims a monitor's due slot. The slot is the scheduled time, so a second claim fails. */
async function claim(db, monitor, now) {
  const slotTime = Date.parse(monitor.next_due_at);
  const every = monitor.interval_minutes * 60000;
  let next = slotTime + every;
  if (next <= now) next = now + every - ((now - slotTime) % every);
  const claimed = await db.prepare('UPDATE status_monitors SET next_due_at = ? WHERE id = ? AND next_due_at = ? AND enabled = 1')
    .bind(iso(next), monitor.id, monitor.next_due_at).run();
  return (claimed.meta?.changes ?? 0) === 1 ? monitor.next_due_at : null;
}

async function inParallel(items, limit, work) {
  const results = [];
  let index = 0;
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (index < items.length) results.push(await work(items[index++]));
  }));
  return results;
}

/**
 * Runs due checks: at most `limit` this turn, `concurrency` at once (Workers Free allows six open
 * connections). Heartbeat monitors are evaluated without a fetch. Returns one line per check.
 */
export async function runDueMonitors(env, {now = Date.now(), limit = 4, concurrency = 2, fetchImpl = fetch, clock = () => Date.now()} = {}) {
  const db = env.SITE_DB;
  const {results} = await db.prepare(`SELECT m.*, s.last_heartbeat_at FROM status_monitors m LEFT JOIN status_state s ON s.monitor_id = m.id
    WHERE m.enabled = 1 AND m.next_due_at <= ? ORDER BY m.next_due_at LIMIT ?`).bind(iso(now), limit).all();
  if (!results?.length) return [];
  const windows = await activeMaintenance(db, now);
  return inParallel(results, concurrency, async (monitor) => {
    const slot = await claim(db, monitor, now);
    if (!slot) return {id: monitor.id, skipped: true};
    // A heartbeat without a token cannot possibly call in. Keep it unknown, advance its schedule,
    // and avoid manufacturing an outage or incident while the registry sync is pending. A job on
    // this Worker's clock reports without a token (recordJobHeartbeat): once it has, the monitor
    // is checked like any other, so a job that stops running shows as down.
    if (monitor.kind === 'heartbeat' && !monitor.heartbeat_token_sha256 && !monitor.last_heartbeat_at) {
      return {id: monitor.id, skipped: true, reason: 'heartbeat_not_configured'};
    }
    const check = await runProbe(monitor, {fetchImpl, clock});
    const maintenance = windows.find((window) => coversMonitor(window, monitor.id)) ?? null;
    const state = await recordResult(db, monitor, check, {slot, source: 'schedule', now: clock(), maintenance});
    return {id: monitor.id, outcome: check.outcome, state: state?.state ?? null};
  });
}

/** Runs one monitor now, from the console, as a manual check under its own slot. */
export async function runMonitorNow(env, id, {fetchImpl = fetch, clock = () => Date.now()} = {}) {
  const db = env.SITE_DB;
  const monitor = await getMonitor(db, id);
  if (!monitor) return {error: 'not_found'};
  if (monitor.kind === 'heartbeat') {
    return {skipped: true, reason: 'Heartbeat monitors report in by calling their private heartbeat URL; a manual check cannot create that evidence.'};
  }
  const check = await runProbe(monitor, {fetchImpl, clock});
  const now = clock();
  const maintenance = (await activeMaintenance(db, now)).find((window) => coversMonitor(window, monitor.id)) ?? null;
  const state = await recordResult(db, monitor, check, {slot: `manual:${crypto.randomUUID()}`, source: 'manual', now, maintenance});
  return {check, state};
}

/**
 * A heartbeat from a producer, accepted only with the monitor's token (compared by hash). A
 * sequence number, when sent, must grow, so a replayed call can't count as a fresh one.
 */
export async function acceptHeartbeat(db, id, token, {now = Date.now(), seq = null, failed = false} = {}) {
  if (!SLUG.test(String(id ?? '')) || typeof token !== 'string' || token.length < 16 || token.length > 200) return {status: 404};
  const monitor = await getMonitor(db, id);
  if (!monitor || monitor.kind !== 'heartbeat' || !monitor.heartbeat_token_sha256) return {status: 404};
  if ((await sha256(token)) !== monitor.heartbeat_token_sha256) return {status: 404};
  if (!monitor.enabled) return {status: 409, error: 'paused'};
  if (Number.isInteger(seq) && Number.isInteger(monitor.last_heartbeat_seq) && seq <= monitor.last_heartbeat_seq) return {status: 409, error: 'stale_sequence'};
  return recordHeartbeat(db, id, {now, seq, failed});
}

/**
 * A heartbeat from a job on this Worker's own clock (site-jobs.js), which needs no token: the
 * job's run is the evidence. Only an enabled, unretired heartbeat monitor takes it, so a monitor
 * paused in the console stays paused.
 */
export async function recordJobHeartbeat(db, id, {now = Date.now(), failed = false} = {}) {
  const monitor = await getMonitor(db, id);
  if (!monitor || monitor.kind !== 'heartbeat' || !monitor.enabled || monitor.retired_at) return {status: 404};
  return recordHeartbeat(db, id, {now, failed});
}

async function recordHeartbeat(db, id, {now, seq = null, failed = false}) {
  const at = iso(now);
  if (!failed) {
    await db.prepare(`INSERT INTO status_state (monitor_id, state, since, last_heartbeat_at, last_heartbeat_seq) VALUES (?, 'unknown', ?, ?, ?)
      ON CONFLICT(monitor_id) DO UPDATE SET last_heartbeat_at = excluded.last_heartbeat_at, last_heartbeat_seq = COALESCE(excluded.last_heartbeat_seq, status_state.last_heartbeat_seq)`)
      .bind(id, at, at, Number.isInteger(seq) ? seq : null).run();
  }
  const fresh = await getMonitor(db, id);
  const check = failed ? outcome('down', 'The job reported that it failed') : heartbeatResult(fresh, now);
  const maintenance = (await activeMaintenance(db, now)).find((window) => coversMonitor(window, id)) ?? null;
  await recordResult(db, fresh, check, {slot: `heartbeat:${at}`, source: 'heartbeat', now, maintenance});
  return {status: 200, state: check.outcome};
}

// ---------------------------------------------------------------------------- reading

const emptyDay = (day) => ({day, checks: 0, up: 0, degraded: 0, down: 0, known: 0, ratio: null, latency: null, latencyMax: null});
const dayRow = (day, row) => {
  if (!row) return emptyDay(day);
  const known = row.up_minutes + row.degraded_minutes + row.down_minutes;
  return {day, checks: row.checks, up: row.up_minutes, degraded: row.degraded_minutes, down: row.down_minutes, known,
    ratio: known ? (row.up_minutes + row.degraded_minutes) / known : null,
    latency: row.latency_count ? Math.round(row.latency_sum / row.latency_count) : null, latencyMax: row.latency_max || null};
};

/** Daily rows for every monitor over the last `days` (one query). `(id) => days`, oldest first. */
export async function dailyHistories(db, days = 90, now = Date.now()) {
  const from = dayOf(now - (days - 1) * 86400000);
  const {results} = await db.prepare('SELECT * FROM status_daily WHERE day >= ?').bind(from).all();
  const map = new Map();
  for (const row of results ?? []) {
    if (!map.has(row.monitor_id)) map.set(row.monitor_id, new Map());
    map.get(row.monitor_id).set(row.day, row);
  }
  return (id) => Array.from({length: days}, (_, index) => {
    const day = dayOf(now - (days - 1 - index) * 86400000);
    return dayRow(day, map.get(id)?.get(day));
  });
}

/**
 * Availability over the last `days` days from daily rows: time-weighted, degraded counted as
 * available (the journey worked), and coverage as known time over elapsed time since the monitor
 * was added. Below 95% coverage the figure is reported as insufficient.
 */
export function windowStats(history, {days, createdAt = null, now = Date.now()} = {}) {
  const span = history.slice(-days);
  const up = span.reduce((sum, day) => sum + day.up + day.degraded, 0);
  const down = span.reduce((sum, day) => sum + day.down, 0);
  const known = up + down;
  const start = Math.max(now - days * 86400000, createdAt ? Date.parse(createdAt) : 0);
  const elapsed = Math.max(1, Math.round((now - start) / 60000));
  const coverage = Math.min(1, known / elapsed);
  const latencies = span.filter((day) => day.latency !== null);
  return {
    days, up, down, known, elapsed, coverage,
    ratio: known ? up / known : null,
    sufficient: coverage >= 0.95,
    latency: latencies.length ? Math.round(latencies.reduce((sum, day) => sum + day.latency, 0) / latencies.length) : null,
    downMinutes: down
  };
}

export async function recentChecks(db, id, limit = 50) {
  const {results} = await db.prepare('SELECT * FROM status_checks WHERE monitor_id = ? ORDER BY checked_at DESC, id DESC LIMIT ?').bind(id, limit).all();
  return results ?? [];
}

/** Response-time percentiles from the raw checks of the last day (kept 14 days). */
export async function latencyPercentiles(db, id, hours = 24, now = Date.now()) {
  const {results} = await db.prepare(`SELECT latency_ms FROM status_checks WHERE monitor_id = ? AND checked_at >= ? AND outcome <> 'down' AND latency_ms IS NOT NULL ORDER BY latency_ms`)
    .bind(id, iso(now - hours * 3600000)).all();
  const values = (results ?? []).map((row) => row.latency_ms);
  const at = (q) => (values.length ? values[Math.min(values.length - 1, Math.floor(q * values.length))] : null);
  return {count: values.length, p50: at(0.5), p95: at(0.95), max: values.at(-1) ?? null};
}

/** The worst shown state among enabled monitors, as a headline and a tone. */
export function overall(monitors, now = Date.now()) {
  const states = monitors.filter((monitor) => monitor.enabled).map((monitor) => ({monitor, state: shownState(monitor, now)}));
  const down = states.filter((item) => item.state === 'down');
  const degraded = states.filter((item) => item.state === 'degraded');
  const unknown = states.filter((item) => item.state === 'unknown');
  const result = (tone, label) => ({tone, label, down, degraded, unknown, total: states.length});
  if (!states.length) return result('unknown', 'No services are monitored yet');
  if (down.some((item) => item.monitor.impact === 'major')) return result('down', down.length === 1 ? `Major outage: ${down[0].monitor.name}` : `Major outage affecting ${down.length} services`);
  if (down.length) return result('partial', down.length === 1 ? `Partial outage: ${down[0].monitor.name}` : `Partial outage affecting ${down.length} services`);
  if (degraded.length) return result('degraded', degraded.length === 1 ? `Degraded performance: ${degraded[0].monitor.name}` : `Degraded performance on ${degraded.length} services`);
  if (unknown.length === states.length) return result('unknown', 'Status unknown: no recent checks');
  if (unknown.length) return result('ok', `All checked services operational · ${unknown.length} not recently checked`);
  return result('ok', 'All monitored services operational');
}

// ---------------------------------------------------------------------------- retention

export async function purgeStatusHistory(db, now = Date.now()) {
  const checks = await db.prepare('DELETE FROM status_checks WHERE checked_at < ?').bind(iso(now - CHECK_RETENTION_DAYS * 86400000)).run();
  const daily = await db.prepare('DELETE FROM status_daily WHERE day < ?').bind(dayOf(now - DAILY_RETENTION_DAYS * 86400000)).run();
  return (checks.meta?.changes ?? 0) + (daily.meta?.changes ?? 0);
}

/** The console sidebar's figures: monitors down, open incidents, deliveries dead in the last day. */
export async function statusCounts(db, now = Date.now()) {
  try {
    const row = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM status_monitors m JOIN status_state s ON s.monitor_id = m.id WHERE m.enabled = 1 AND s.state = 'down') AS monitorsDown,
        (SELECT COUNT(*) FROM status_incidents WHERE resolved_at IS NULL) AS incidentsOpen,
        (SELECT COUNT(*) FROM notify_outbox WHERE status = 'dead' AND created_at >= ?) AS deliveriesDead`).bind(iso(now - 86400000)).first();
    return {monitorsDown: row?.monitorsDown ?? 0, incidentsOpen: row?.incidentsOpen ?? 0, deliveriesDead: row?.deliveriesDead ?? 0};
  } catch {
    return {};
  }
}

/**
 * How the checking engine itself is doing, for the console: the clock's last turn, what is overdue,
 * failures and recoveries waiting for their confirmation check, and the oldest unsent message.
 * A check counts as overdue once it is five minutes past due (the clock runs every minute).
 */
export async function engineHealth(db, now = Date.now()) {
  const late = iso(now - 5 * 60000);
  const row = await db.prepare(`SELECT
      (SELECT last_run_at FROM jobs WHERE name = 'status-monitors') AS lastTick,
      (SELECT last_status FROM jobs WHERE name = 'status-monitors') AS lastStatus,
      (SELECT last_detail FROM jobs WHERE name = 'status-monitors') AS lastDetail,
      (SELECT MAX(checked_at) FROM status_checks) AS lastCheck,
      (SELECT COUNT(*) FROM status_monitors WHERE enabled = 1 AND retired_at IS NULL AND next_due_at <= ?) AS due,
      (SELECT COUNT(*) FROM status_monitors WHERE enabled = 1 AND retired_at IS NULL AND next_due_at <= ?) AS overdue,
      (SELECT MIN(next_due_at) FROM status_monitors WHERE enabled = 1 AND retired_at IS NULL AND next_due_at <= ?) AS oldestOverdue,
      (SELECT COUNT(*) FROM status_monitors m JOIN status_state s ON s.monitor_id = m.id WHERE m.enabled = 1 AND m.retired_at IS NULL
        AND ((s.consecutive_failures > 0 AND s.state <> 'down') OR (s.state = 'down' AND s.consecutive_successes > 0))) AS confirming,
      (SELECT COUNT(*) FROM notify_outbox WHERE status = 'pending') AS pendingDeliveries,
      (SELECT MIN(created_at) FROM notify_outbox WHERE status = 'pending') AS oldestPending,
      (SELECT COUNT(*) FROM status_checks WHERE checked_at >= ?) AS checksToday,
      (SELECT COUNT(*) FROM status_checks WHERE checked_at >= ? AND source = 'confirmation') AS confirmationsToday,
      (SELECT COUNT(*) FROM status_checks WHERE checked_at >= ? AND source = 'manual') AS manualToday,
      (SELECT COUNT(*) FROM notify_outbox WHERE created_at >= ?) AS deliveriesToday,
      (SELECT COALESCE(SUM(1440.0 / interval_minutes), 0) FROM status_monitors WHERE enabled = 1 AND retired_at IS NULL AND kind <> 'heartbeat') AS plannedProbes,
      (SELECT COUNT(*) FROM status_monitors WHERE enabled = 1 AND retired_at IS NULL) AS enabled`)
    .bind(iso(now), late, late, ...Array(4).fill(iso(now - 86400000))).first().catch(() => null);
  if (!row) return null;
  const tickAge = row.lastTick ? now - Date.parse(row.lastTick) : null;
  return {...row, tickAge, clockLate: tickAge === null || tickAge > 5 * 60000, budget: workloadBudget(row)};
}

/**
 * A day's workload against the Workers Free limits, from the last 24 hours and the schedule. Writes
 * per check: the claim, the check row, the daily total and the state (four); a delivery: its row and
 * one or two updates (three). Per clock turn at most four probes and eight deliveries are made, well
 * under the 50 subrequests a Worker invocation may make.
 */
export function workloadBudget(row) {
  const probes = Math.round(row.plannedProbes ?? 0);
  const checks = Math.max(row.checksToday ?? 0, probes);
  const writes = checks * 4 + (row.deliveriesToday ?? 0) * 3 + 1440;
  const reads = checks * 6 + (row.deliveriesToday ?? 0) * 3 + 1440 * 3;
  const line = (label, used, limit, note) => ({label, used, limit, share: used / limit, note});
  return [
    line('Scheduled probes per day', probes, 1440 * 4, 'At most four per minute-long clock turn'),
    line('D1 rows written per day (status work)', writes, 100000, 'Workers Free: 100,000 a day, shared with the rest of the site'),
    line('D1 rows read per day (status work, estimate)', reads, 5000000, 'Workers Free: 5 million a day; public page views add to this'),
    line('Messages queued in the last 24 hours', row.deliveriesToday ?? 0, 8 * 1440, 'At most eight sent per clock turn')
  ];
}
