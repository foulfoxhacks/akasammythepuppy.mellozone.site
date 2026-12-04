// Delivering notifications (notify-events.js) from the site Worker, the only Worker that can open
// the sealed channel addresses. Runs on the site clock every minute and on demand from the console
// (a test, a manual message, a replay), through the backend at admin-backend.internal.
//
// - A channel's address, and a signed webhook's signing secret, are sealed with ADMIN_GRANT_KEY in
//   ADMIN_GRANTS under notify:<channel id>. D1 holds only a hint for the console.
// - A delivery that fails is retried with exponential backoff and jitter (30 s doubling, at most six
//   hours apart), later still when the receiver says so with Retry-After, and marked dead after
//   eight attempts or a refusal that retrying can't fix (a 4xx other than 408 and 429).
// - Signed webhooks carry `X-Status-Signature: sha256=<hex>` over `<timestamp>.<body>` with the
//   channel's secret, plus `X-Status-Timestamp`, `X-Status-Event` and `X-Status-Delivery` (the
//   delivery key, the same on every retry and replay).

import { seal, unseal } from './sealed.js';
import { MAX_ATTEMPTS, SITE, checkDestination, formatMessage, getChannel, queueEvent } from './notify-events.js';
import { hostProblem } from './status-monitor.js';

const iso = (value) => new Date(value).toISOString();
const secretKey = (id) => `notify:${id}`;
const TIMEOUT_MS = 8000;
const USER_AGENT = 'AkaSammyStatus-Webhook/1.0 (+https://akasammythepuppy.me/status/)';

const randomSecret = () => `whsec_${[...crypto.getRandomValues(new Uint8Array(24))].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;

export async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Seals a channel's address (and, for a signed webhook, a signing secret, made here when none is
 * given or `rotate` is set). Returns {hint, signingSecret?}: the secret is returned this once only.
 */
export async function saveChannelSecret(env, id, {url, signingSecret = null, rotate = false}) {
  const channel = await getChannel(env.SITE_DB, id);
  if (!channel) return {error: 'unknown_channel', status: 404};
  if (!env.ADMIN_GRANTS || !env.ADMIN_GRANT_KEY) return {error: 'The sealing key isn’t set up on the site Worker.', status: 503};
  let saved = null;
  try { saved = await unseal(env, await env.ADMIN_GRANTS.get(secretKey(id))); } catch {}
  const destination = url ? checkDestination(channel.kind, url, hostProblem) : (saved?.url ? {value: saved.url, hint: channel.target_hint} : {error: 'Give the address to send to.'});
  if (destination.error) return {error: destination.error, status: 400};
  let secret = saved?.signingSecret ?? null;
  let shown = null;
  if (channel.kind === 'webhook' && (rotate || !secret || signingSecret)) {
    secret = signingSecret && String(signingSecret).length >= 16 ? String(signingSecret).slice(0, 200) : randomSecret();
    shown = signingSecret ? null : secret;
  }
  await env.ADMIN_GRANTS.put(secretKey(id), await seal(env, {url: destination.value, signingSecret: channel.kind === 'webhook' ? secret : null, at: iso(Date.now())}));
  await env.SITE_DB.prepare('UPDATE notify_channels SET target_hint = ?, has_secret = 1, updated_at = ? WHERE id = ?').bind(destination.hint, iso(Date.now()), id).run();
  return {ok: true, hint: destination.hint, signingSecret: shown};
}

export async function clearChannelSecret(env, id) {
  await env.ADMIN_GRANTS?.delete(secretKey(id));
  await env.SITE_DB.prepare(`UPDATE notify_channels SET target_hint = '', has_secret = 0 WHERE id = ?`).bind(id).run();
  return {ok: true};
}

async function channelSecret(env, id) {
  try { return await unseal(env, await env.ADMIN_GRANTS?.get(secretKey(id))); } catch { return null; }
}

/** The wait before attempt `attempts + 1`: 30 s doubling to six hours, ±20%, never under Retry-After. */
export function backoff(attempts, retryAfterSeconds = 0, random = Math.random) {
  const base = Math.min(6 * 3600, 30 * 2 ** Math.max(0, attempts - 1));
  const jittered = base * (0.8 + random() * 0.4);
  return Math.round(Math.max(jittered, Math.min(86400, retryAfterSeconds || 0)) * 1000);
}

/** An error as shown in the console: never the address (which holds the webhook's token). */
export function redact(text, url) {
  let out = String(text ?? '');
  if (url) out = out.replaceAll(url, '[address]').replaceAll(url.split('?')[0], '[address]');
  return out.replace(/https:\/\/(discord(app)?\.com\/api\/webhooks|hooks\.slack\.com\/services)\/[^\s"']+/gi, '[address]');
}

/** One HTTP request for one delivery. {ok, status, error, retryAfter, permanent}. */
export async function sendDelivery(channel, secret, event, deliveryId, {fetchImpl = fetch, now = Date.now()} = {}) {
  const body = JSON.stringify(formatMessage(channel, event));
  const headers = {'content-type': 'application/json', 'user-agent': USER_AGENT};
  if (channel.kind === 'webhook') {
    const timestamp = String(Math.floor(now / 1000));
    headers['x-status-event'] = event.type;
    headers['x-status-delivery'] = deliveryId;
    headers['x-status-timestamp'] = timestamp;
    if (secret.signingSecret) headers['x-status-signature'] = `sha256=${await hmacHex(secret.signingSecret, `${timestamp}.${body}`)}`;
  }
  let url = secret.url;
  if (channel.kind === 'discord') url += `${url.includes('?') ? '&' : '?'}wait=true`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {method: 'POST', headers, body, redirect: 'manual', signal: controller.signal});
    const text = await response.text().catch(() => '');
    if (response.ok) return {ok: true, status: response.status};
    let retryAfter = Number(response.headers.get('retry-after')) || 0;
    if (!retryAfter && response.status === 429) { try { retryAfter = Math.ceil(Number(JSON.parse(text).retry_after) || 0); } catch {} }
    const permanent = response.status >= 400 && response.status < 500 && ![408, 425, 429].includes(response.status);
    return {ok: false, status: response.status, error: redact(`HTTP ${response.status}${text ? `: ${text.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`, secret.url), retryAfter, permanent};
  } catch (error) {
    // A timeout can't tell whether the destination took the message: it is retried under the same
    // delivery id (sent as x-status-delivery), which a receiver can use to drop the repeat.
    if (controller.signal.aborted) return {ok: false, status: null, uncertain: true, error: `Delivery uncertain: no answer within ${TIMEOUT_MS / 1000} s`};
    return {ok: false, status: null, error: redact(`Couldn’t connect: ${String(error?.message ?? error).slice(0, 100)}`, secret.url)};
  } finally {
    clearTimeout(timer);
  }
}

/** Delivers one outbox row and records what happened. */
async function deliverRow(env, row, {fetchImpl, now}) {
  const db = env.SITE_DB;
  const channel = await getChannel(db, row.channel_id);
  const finish = (status, fields) => db.prepare(`UPDATE notify_outbox SET status = ?, attempts = ?, next_attempt_at = ?, last_status_code = ?, last_error = ?, sent_at = ? WHERE id = ?`)
    .bind(status, fields.attempts, fields.next ?? row.next_attempt_at, fields.code ?? null, fields.error ?? null, fields.sentAt ?? null, row.id).run();
  if (!channel || !channel.enabled) { await finish('skipped', {attempts: row.attempts, error: channel ? 'The channel is turned off.' : 'The channel was deleted.'}); return 'skipped'; }
  const secret = await channelSecret(env, channel.id);
  if (!secret?.url) { await finish('dead', {attempts: row.attempts, error: 'The channel has no address saved.'}); return 'dead'; }
  let event;
  try { event = JSON.parse(row.payload); } catch { await finish('dead', {attempts: row.attempts, error: 'The stored event couldn’t be read.'}); return 'dead'; }
  const result = await sendDelivery(channel, secret, event, row.id, {fetchImpl, now});
  const attempts = row.attempts + 1;
  if (result.ok) {
    await finish('sent', {attempts, code: result.status, sentAt: iso(now)});
  } else if (result.permanent || attempts >= MAX_ATTEMPTS) {
    await finish('dead', {attempts, code: result.status, error: result.error});
  } else {
    await finish('pending', {attempts, code: result.status, error: result.error, next: iso(now + backoff(attempts, result.retryAfter))});
  }
  await db.prepare('UPDATE notify_channels SET last_delivery_at = ?, last_delivery_status = ? WHERE id = ?')
    .bind(iso(now), result.ok ? `sent (HTTP ${result.status})` : result.error, channel.id).run();
  return result.ok ? 'sent' : (result.permanent || attempts >= MAX_ATTEMPTS ? 'dead' : 'retry');
}

/** Delivers what is due, oldest first. `ids` limits it to some deliveries (a test or a send-now). */
export async function deliverDue(env, {now = Date.now(), limit = 8, ids = null, fetchImpl = fetch} = {}) {
  const db = env.SITE_DB;
  if (!db) return {};
  let rows;
  if (ids?.length) {
    ({results: rows} = await db.prepare(`SELECT * FROM notify_outbox WHERE status = 'pending' AND id IN (${ids.map(() => '?').join(', ')}) LIMIT ?`).bind(...ids, limit).all());
  } else {
    ({results: rows} = await db.prepare(`SELECT * FROM notify_outbox WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?`).bind(iso(now), limit).all());
  }
  const counts = {};
  for (const row of rows ?? []) {
    // Claim the row by pushing its next attempt out a little, so an overlapping run skips it.
    const claimed = await db.prepare(`UPDATE notify_outbox SET next_attempt_at = ? WHERE id = ? AND status = 'pending' AND next_attempt_at = ?`)
      .bind(iso(now + 120000), row.id, row.next_attempt_at).run();
    if ((claimed.meta?.changes ?? 0) === 0) continue;
    const outcome = await deliverRow(env, {...row, next_attempt_at: iso(now + 120000)}, {fetchImpl, now});
    counts[outcome] = (counts[outcome] ?? 0) + 1;
  }
  return counts;
}

/** Sends a test message to one channel now. {ok, status, error}. */
export async function testChannel(env, id, {fetchImpl = fetch, now = Date.now()} = {}) {
  const channel = await getChannel(env.SITE_DB, id);
  if (!channel) return {error: 'unknown_channel'};
  const event = {id: `test:${crypto.randomUUID()}`, test: true, type: 'message.manual', severity: 'info', title: 'Test message from akasammythepuppy.me',
    text: `This is a test of the “${channel.name}” channel, sent from the admin console. If you can read this, it works.`, url: `${SITE}/status/`, at: iso(now), fields: {}};
  await queueEvent(env.SITE_DB, event, {now, only: [id]});
  const deliveryId = `${event.id}>${id}`;
  await deliverDue(env, {now, ids: [deliveryId], fetchImpl});
  const row = await env.SITE_DB.prepare('SELECT status, last_status_code, last_error FROM notify_outbox WHERE id = ?').bind(deliveryId).first();
  return {ok: row?.status === 'sent', status: row?.status ?? 'missing', code: row?.last_status_code ?? null, error: row?.last_error ?? null};
}

const JOB_LABELS = {'publish-scheduled': 'Publishing scheduled posts', 'indexnow': 'IndexNow', 'social-feed': 'The social feed refresh', 'social-metrics': 'The media kit refresh',
  'admin-search': 'The admin search index', 'security-watch': 'The security watch', 'status-monitors': 'The status monitors', 'audit-retention': 'Audit retention', 'session-retention': 'Session retention'};

/**
 * Turns the internal job-failure events (automation-events.js) into notifications, then marks them
 * processed. Until now they were only listed on the Internal events page.
 */
export async function drainAutomationEvents(env, now = Date.now()) {
  const db = env.SITE_DB;
  const {results} = await db.prepare(`SELECT * FROM automation_event_outbox WHERE status = 'pending' AND available_at <= ? ORDER BY occurred_at LIMIT 10`).bind(iso(now)).all();
  let queued = 0;
  for (const row of results ?? []) {
    let data = {};
    try { data = JSON.parse(row.event_json); } catch {}
    const label = JOB_LABELS[data.job] ?? data.job ?? 'A site job';
    queued += await queueEvent(db, {id: row.id, type: row.event_type, severity: 'bad', title: `${label} failed`, text: `The ${data.job} job failed on its run at ${data.runAt}. The System page has the reason.`,
      url: `${SITE}/admin/system`, at: row.occurred_at, fields: {job: data.job}}, {now});
    await db.prepare(`UPDATE automation_event_outbox SET status = 'processed' WHERE id = ? AND status = 'pending'`).bind(row.id).run();
  }
  return queued;
}
