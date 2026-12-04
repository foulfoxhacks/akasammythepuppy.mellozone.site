// Outgoing notifications: the event catalogue, which channels an event goes to, message templates,
// the body each kind of channel expects, and the timed-message calendar. Both Workers import this
// file, and it needs only D1: the console queues manual messages and replays deliveries with it;
// the site Worker's clock queues monitor, incident, maintenance, job and GitHub events, then
// delivers them with the sealed addresses only it can open (notify-delivery.js).
//
// An event is queued once per matching channel, as one notify_outbox row whose id is
// `<event id>><channel id>`: the delivery key. Queuing the same event twice does nothing, and a
// replay sends the same key again, so a receiver can drop a duplicate.

export const EVENT_GROUPS = [
  {label: 'Monitors', events: [
    {type: 'monitor.down', label: 'A monitor goes down'},
    {type: 'monitor.up', label: 'A monitor recovers'},
    {type: 'monitor.degraded', label: 'A monitor becomes slow'}
  ]},
  {label: 'Incidents and maintenance', events: [
    {type: 'incident.created', label: 'An incident is reported by hand'},
    {type: 'incident.updated', label: 'An incident gets an update'},
    {type: 'incident.resolved', label: 'An incident is resolved'},
    {type: 'maintenance.scheduled', label: 'Maintenance is planned'},
    {type: 'maintenance.started', label: 'Maintenance starts'},
    {type: 'maintenance.completed', label: 'Maintenance ends'}
  ]},
  {label: 'Site', events: [
    {type: 'system.job.failed', label: 'A scheduled site job fails'},
    {type: 'message.manual', label: 'Messages sent from the console'},
    {type: 'message.scheduled', label: 'Timed messages'},
    {type: 'status.digest', label: 'Status digests'}
  ]},
  {label: 'GitHub', events: [
    {type: 'github.push', label: 'Pushes'},
    {type: 'github.pull_request', label: 'Pull requests'},
    {type: 'github.pull_request_review', label: 'Pull request reviews'},
    {type: 'github.issues', label: 'Issues'},
    {type: 'github.issue_comment', label: 'Issue and PR comments'},
    {type: 'github.release', label: 'Releases'},
    {type: 'github.workflow_run', label: 'Workflow runs (finished)'},
    {type: 'github.create', label: 'Branches and tags created'},
    {type: 'github.delete', label: 'Branches and tags deleted'},
    {type: 'github.star', label: 'Stars'},
    {type: 'github.fork', label: 'Forks'},
    {type: 'github.discussion', label: 'Discussions'},
    {type: 'github.deployment_status', label: 'Deployments'},
    {type: 'github.security', label: 'Security alerts (Dependabot, code and secret scanning)'},
    {type: 'github.other', label: 'Anything else GitHub sends'}
  ]}
];
export const EVENT_TYPES = EVENT_GROUPS.flatMap((group) => group.events.map((event) => event.type));
export const CHANNEL_KINDS = [
  {id: 'discord', label: 'Discord webhook', hint: 'https://discord.com/api/webhooks/…'},
  {id: 'slack', label: 'Slack incoming webhook', hint: 'https://hooks.slack.com/services/…'},
  {id: 'webhook', label: 'Signed JSON webhook', hint: 'Any https address. Each request is signed with HMAC-SHA256.'}
];
export const TEMPLATE_VARIABLES = ['title', 'text', 'url', 'type', 'at', 'severity', 'monitor', 'state', 'reason', 'downtime', 'incident', 'impact', 'repo', 'actor', 'action', 'branch', 'ref', 'count', 'site'];
export const SEVERITY_COLORS = {bad: 0xd9534f, warn: 0xf0ad4e, ok: 0x3fb950, info: 0x58a6ff};
export const SEVERITY_EMOJI = {bad: '🔴', warn: '🟠', ok: '🟢', info: '🔵'};
export const MAX_ATTEMPTS = 8;
export const OUTBOX_RETENTION_DAYS = 30;
export const SITE = 'https://akasammythepuppy.me';
export const TIME_ZONE = 'America/New_York';
const LIMITS = {name: 60, template: 1500, mention: 80, username: 40, body: 1800};

const iso = (value) => new Date(value).toISOString();
const clean = (value, length) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, length);
export const parseJson = (value, fallback) => { try { const parsed = JSON.parse(value ?? ''); return parsed ?? fallback; } catch { return fallback; } };

// ---------------------------------------------------------------------------- matching

/** Whether a channel's subscriptions cover an event type ("monitor.*" and "github.*" work too). */
export function subscribes(events, type) {
  return events.some((entry) => entry === type || entry === '*' || (entry.endsWith('.*') && type.startsWith(entry.slice(0, -1))));
}

/** Whether a channel should get an event: enabled, subscribed, and inside its monitor and repo filters. */
export function channelWants(channel, event) {
  if (!channel.enabled) return false;
  const events = parseJson(channel.events, []);
  if (!subscribes(events, event.type) && !(event.type.startsWith('github.') && subscribes(events, 'github.other') && !EVENT_TYPES.includes(event.type))) return false;
  if (event.test) return true;
  const monitors = parseJson(channel.monitors, []);
  if (monitors.length && event.monitors?.length && !event.monitors.some((id) => monitors.includes(id))) return false;
  const repos = parseJson(channel.repos, []).map((repo) => repo.toLowerCase());
  if (repos.length && event.fields?.repo && !repos.includes(String(event.fields.repo).toLowerCase())) return false;
  return true;
}

/**
 * The channels the enabled alert rules (notify_rules, migration 0007) send an event to. A rule
 * filters events, monitors and repositories exactly as a channel does. Before migration 0007 is
 * applied there are no rules, and channels work on their own filters as before.
 */
export async function ruleChannels(db, event) {
  let rules = [];
  try { rules = (await db.prepare('SELECT * FROM notify_rules WHERE enabled = 1').all()).results ?? []; } catch { return new Set(); }
  return new Set(rules.filter((rule) => channelWants(rule, event)).flatMap((rule) => parseJson(rule.channel_ids, [])));
}

// ---------------------------------------------------------------------------- quiet hours

const zoneParts = (date) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short'})
  .formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));

/** Minutes past midnight in Sammy's time zone. */
const localMinutes = (date) => { const parts = zoneParts(date); return Number(parts.hour) * 60 + Number(parts.minute); };
const hm = (text) => { const match = /^(\d{2}):(\d{2})$/.exec(text ?? ''); return match ? Number(match[1]) * 60 + Number(match[2]) : null; };

/**
 * When an event may be sent on a channel with quiet hours: now, or the end of the quiet period.
 * Outages (`bad`) always go now.
 */
export function availableAt(channel, event, now) {
  const start = hm(channel.quiet_start);
  const end = hm(channel.quiet_end);
  if (start === null || end === null || start === end || event.severity === 'bad') return now;
  const minute = localMinutes(new Date(now));
  const quiet = start < end ? minute >= start && minute < end : minute >= start || minute < end;
  if (!quiet) return now;
  const wait = ((end - minute) + 1440) % 1440;
  return now + wait * 60000;
}

// ---------------------------------------------------------------------------- queueing

/**
 * Queues an event for every channel that wants it. `only` limits it to some channels (a test or a
 * manual message). Returns how many deliveries were queued.
 */
export async function queueEvent(db, event, {now = Date.now(), only = null} = {}) {
  if (!db || !event?.id || !event?.type) return 0;
  const {results} = await db.prepare('SELECT * FROM notify_channels WHERE enabled = 1').all();
  // A message sent to chosen channels goes to them whatever they subscribe to. Otherwise a channel
  // receives what its own filters want, and what an alert rule that names it wants.
  const ruled = only ? new Set() : await ruleChannels(db, event);
  const channels = (results ?? []).filter((channel) => (only ? only.includes(channel.id) : channelWants(channel, event) || ruled.has(channel.id)));
  let queued = 0;
  for (const channel of channels) {
    // The template is stored with each delivery, so the log shows (and a retry sends) the wording
    // that applied when the event happened, even if the channel's template changes later.
    const payload = JSON.stringify({...event, at: event.at ?? iso(now), template: templateFor(channel, event.type)});
    const run = await db.prepare(`INSERT INTO notify_outbox (id, channel_id, event_id, event_type, payload, status, attempts, next_attempt_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .bind(`${event.id}>${channel.id}`.slice(0, 300), channel.id, event.id.slice(0, 250), event.type, payload.slice(0, 16000), iso(availableAt(channel, event, now)), iso(now)).run();
    queued += run.meta?.changes ?? 0;
  }
  return queued;
}

/** Sends a delivery again under its own key: pending, attempts reset, due now. */
export async function replayDelivery(db, id, now = Date.now()) {
  const run = await db.prepare(`UPDATE notify_outbox SET status = 'pending', attempts = 0, next_attempt_at = ?, last_error = NULL WHERE id = ?`).bind(iso(now), id).run();
  return (run.meta?.changes ?? 0) === 1;
}

export async function listDeliveries(db, {channel = null, status = null, limit = 50} = {}) {
  const clauses = [];
  const values = [];
  if (channel) { clauses.push('channel_id = ?'); values.push(channel); }
  if (status) { clauses.push('status = ?'); values.push(status); }
  const {results} = await db.prepare(`SELECT * FROM notify_outbox ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`).bind(...values, limit).all();
  return results ?? [];
}

export async function deliveryCounts(db, since) {
  const {results} = await db.prepare('SELECT status, COUNT(*) AS n FROM notify_outbox WHERE created_at >= ? GROUP BY status').bind(since).all();
  return Object.fromEntries((results ?? []).map((row) => [row.status, row.n]));
}

export async function purgeOutbox(db, now = Date.now()) {
  const cutoff = iso(now - OUTBOX_RETENTION_DAYS * 86400000);
  const outbox = await db.prepare(`DELETE FROM notify_outbox WHERE created_at < ? AND status <> 'pending'`).bind(cutoff).run();
  const github = await db.prepare('DELETE FROM github_deliveries WHERE received_at < ?').bind(cutoff).run();
  return (outbox.meta?.changes ?? 0) + (github.meta?.changes ?? 0);
}

// ---------------------------------------------------------------------------- templates

/** The event's values a template can use, flattened: {{title}}, {{monitor}}, {{repo}}… */
export function templateValues(event) {
  const values = {title: event.title, text: event.text, url: event.url, type: event.type, at: event.at, severity: event.severity, site: SITE};
  for (const [key, value] of Object.entries(event.fields ?? {})) if (value !== null && value !== undefined && typeof value !== 'object') values[key] = value;
  return values;
}

/** Fills {{name}} placeholders. Unknown names become empty, so a typo never leaks braces. */
export function renderTemplate(template, event) {
  const values = templateValues(event);
  return String(template ?? '').replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi, (_, name) => String(values[name] ?? '')).slice(0, LIMITS.body);
}

/** The template a channel uses for an event: its own for the exact type, for the group, or none. */
export function templateFor(channel, type) {
  const templates = parseJson(channel.templates, {});
  return templates[type] ?? templates[`${type.split('.')[0]}.*`] ?? templates['*'] ?? '';
}

const truncate = (text, length) => { const chars = Array.from(String(text ?? '')); return chars.length > length ? `${chars.slice(0, length - 1).join('')}…` : chars.join(''); };

/** Who a Discord message may ping: only what the channel's mention names. */
function discordMentions(mention) {
  const roles = [...mention.matchAll(/<@&(\d{5,25})>/g)].map((match) => match[1]);
  const users = [...mention.matchAll(/<@!?(\d{5,25})>/g)].map((match) => match[1]);
  const parse = /@(here|everyone)\b/.test(mention) ? ['everyone'] : [];
  return {parse, roles, users};
}

/** The request body for one delivery on one channel. */
export function formatMessage(channel, event) {
  const template = typeof event.template === 'string' ? event.template : templateFor(channel, event.type);
  const custom = template ? renderTemplate(template, event) : '';
  const mention = channel.mention && ['bad', 'warn'].includes(event.severity) ? `${channel.mention} ` : (event.type.startsWith('message.') && channel.mention ? `${channel.mention} ` : '');
  const fields = Object.entries(event.fields ?? {})
    .filter(([key, value]) => ['monitor', 'state', 'reason', 'downtime', 'impact', 'repo', 'branch', 'actor', 'action', 'count'].includes(key) && value !== '' && value !== null && value !== undefined)
    .slice(0, 6);
  if (channel.kind === 'discord') {
    const plain = event.type.startsWith('message.') && !event.title;
    return {
      username: channel.username || undefined,
      content: truncate(`${mention}${custom}`.trim(), 2000) || undefined,
      allowed_mentions: discordMentions(channel.mention ?? ''),
      embeds: plain || (custom && event.type.startsWith('message.')) ? [] : [{
        title: truncate(`${SEVERITY_EMOJI[event.severity] ?? ''} ${event.title ?? event.type}`.trim(), 256),
        description: truncate(event.text ?? '', 3500) || undefined,
        url: event.url || undefined,
        color: SEVERITY_COLORS[event.severity] ?? SEVERITY_COLORS.info,
        timestamp: event.at,
        fields: fields.map(([name, value]) => ({name: name[0].toUpperCase() + name.slice(1), value: truncate(String(value), 1000), inline: true})),
        footer: {text: event.type.startsWith('github.') ? 'GitHub · akasammythepuppy.me' : 'akasammythepuppy.me status'}
      }]
    };
  }
  if (channel.kind === 'slack') {
    const headline = `${SEVERITY_EMOJI[event.severity] ?? ''} ${event.url ? `<${event.url}|${event.title ?? event.type}>` : (event.title ?? event.type)}`.trim();
    const text = custom || `${headline}${event.text ? `\n${event.text}` : ''}`;
    return {
      username: channel.username || undefined,
      text: truncate(`${mention}${text}`.trim(), 3000),
      blocks: [
        {type: 'section', text: {type: 'mrkdwn', text: truncate(`${mention}${text}`.trim(), 2900)}},
        ...(fields.length && !custom ? [{type: 'context', elements: fields.map(([name, value]) => ({type: 'mrkdwn', text: `*${name}:* ${truncate(String(value), 200)}`}))}] : [])
      ]
    };
  }
  return {id: event.id, type: event.type, at: event.at, severity: event.severity, title: event.title, text: custom || event.text, url: event.url, data: event.fields ?? {}};
}

// ---------------------------------------------------------------------------- channels

const DISCORD = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d{5,25})\/([\w-]{20,120})(?:\?thread_id=\d{5,25})?$/;
const SLACK = /^https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[\w/-]{10,200}$/;

/**
 * Checks a destination address for a channel kind. {value, hint} or {error}. The hint is what the
 * console shows afterwards: the host and the last four characters, never the address.
 */
export function checkDestination(kind, address, hostProblem) {
  const url = String(address ?? '').trim();
  if (kind === 'discord') {
    if (!DISCORD.test(url)) return {error: 'That isn’t a Discord webhook address. Copy it from Server Settings → Integrations → Webhooks.'};
    return {value: url, hint: `discord.com · webhook …${url.split('?')[0].slice(-4)}`};
  }
  if (kind === 'slack') {
    if (!SLACK.test(url)) return {error: 'That isn’t a Slack incoming-webhook address (https://hooks.slack.com/…).'};
    return {value: url, hint: `hooks.slack.com · …${url.slice(-4)}`};
  }
  let parsed;
  try { parsed = new URL(url); } catch { return {error: 'That isn’t a web address.'}; }
  if (parsed.protocol !== 'https:') return {error: 'Webhooks are sent over https only.'};
  if (parsed.username || parsed.password) return {error: 'Leave sign-in details out of the address; use the signing secret instead.'};
  const problem = hostProblem?.(parsed.hostname);
  if (problem) return {error: `${parsed.hostname} ${problem}, so nothing can be sent there.`};
  return {value: parsed.href, hint: `${parsed.hostname} · …${parsed.href.slice(-4)}`};
}

const CHANNEL_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Checks a channel typed into the console (not its address). {value} or {error, field}. */
export function checkChannel(fields, {existing = [], id = null, monitorIds = []} = {}) {
  const fail = (field, error) => ({error, field});
  const value = {};
  value.id = id ?? clean(fields.id, 40).toLowerCase();
  if (!id) {
    if (!CHANNEL_ID.test(value.id)) return fail('id', 'Give it a short id: lower-case letters, numbers and single dashes, like discord-alerts.');
    if (existing.some((channel) => channel.id === value.id)) return fail('id', `There is already a channel called ${value.id}.`);
  }
  value.name = clean(fields.name, LIMITS.name);
  if (!value.name) return fail('name', 'Give the channel a name.');
  value.kind = CHANNEL_KINDS.some((kind) => kind.id === fields.kind) ? fields.kind : null;
  if (!value.kind) return fail('kind', 'Choose where it sends.');
  const events = [].concat(fields.events ?? []).map(String).filter((type) => EVENT_TYPES.includes(type) || /^(monitor|incident|maintenance|github|message|status|system)\.\*$/.test(type));
  value.events = JSON.stringify([...new Set(events)]);
  value.monitors = JSON.stringify([...new Set([].concat(fields.monitors ?? []).map(String).filter((monitor) => monitorIds.includes(monitor)))]);
  const repos = String(fields.repos ?? '').split(/[\s,]+/).map((repo) => repo.trim()).filter(Boolean);
  if (repos.some((repo) => !/^[\w.-]+\/[\w.-]+$/.test(repo))) return fail('repos', 'List repositories as owner/name, separated by commas or spaces.');
  value.repos = JSON.stringify([...new Set(repos)].slice(0, 50));
  const templates = {};
  for (const [key, template] of Object.entries(fields.templates ?? {})) {
    const text = clean(template, LIMITS.template);
    if (text && (EVENT_TYPES.includes(key) || /^[a-z]+\.\*$/.test(key) || key === '*')) templates[key] = text;
  }
  value.templates = JSON.stringify(templates);
  value.username = clean(fields.username, LIMITS.username);
  value.mention = clean(fields.mention, LIMITS.mention);
  if (value.mention && !/^((<@[!&]?\d{5,25}>|@here|@everyone)\s*)+$/.test(value.mention)) return fail('mention', 'A mention is a role or user like <@&123…>, <@123…>, @here or @everyone.');
  value.quiet_start = /^\d{2}:\d{2}$/.test(fields.quiet_start ?? '') ? fields.quiet_start : '';
  value.quiet_end = /^\d{2}:\d{2}$/.test(fields.quiet_end ?? '') ? fields.quiet_end : '';
  value.enabled = fields.enabled === true || fields.enabled === '1' || fields.enabled === 'on' ? 1 : 0;
  return {value};
}

const CHANNEL_COLUMNS = ['name', 'kind', 'events', 'monitors', 'repos', 'templates', 'username', 'mention', 'quiet_start', 'quiet_end', 'enabled'];

export async function saveChannel(db, value, {creating = false, now = Date.now()} = {}) {
  const at = iso(now);
  if (creating) {
    await db.prepare(`INSERT INTO notify_channels (id, ${CHANNEL_COLUMNS.join(', ')}, created_at, updated_at) VALUES (?, ${CHANNEL_COLUMNS.map(() => '?').join(', ')}, ?, ?)`)
      .bind(value.id, ...CHANNEL_COLUMNS.map((column) => value[column]), at, at).run();
  } else {
    await db.prepare(`UPDATE notify_channels SET ${CHANNEL_COLUMNS.map((column) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
      .bind(...CHANNEL_COLUMNS.map((column) => value[column]), at, value.id).run();
  }
}

export async function listChannels(db) {
  const {results} = await db.prepare('SELECT * FROM notify_channels ORDER BY name COLLATE NOCASE').all();
  return results ?? [];
}

export const getChannel = async (db, id) => (await db.prepare('SELECT * FROM notify_channels WHERE id = ?').bind(id).first()) ?? null;

export const setChannelEnabled = (db, id, enabled, now = Date.now()) => db.prepare('UPDATE notify_channels SET enabled = ?, updated_at = ? WHERE id = ?').bind(enabled ? 1 : 0, iso(now), id).run();

export async function deleteChannel(db, id) {
  await db.prepare(`DELETE FROM notify_outbox WHERE channel_id = ? AND status = 'pending'`).bind(id).run();
  await db.prepare('DELETE FROM notify_channels WHERE id = ?').bind(id).run();
}

/** A made-up event of a type, for previews in the console. Nothing is queued or sent. */
export function sampleEvent(type, now = Date.now()) {
  const at = iso(now);
  const base = {id: `preview:${type}`, type, at, preview: true};
  const group = String(type).split('.')[0];
  if (group === 'monitor') {
    const down = type === 'monitor.down';
    return {...base, severity: down ? 'bad' : type === 'monitor.degraded' ? 'warn' : 'ok', title: down ? 'OpenRadio Network is down' : type === 'monitor.degraded' ? 'OpenRadio Network is slow' : 'OpenRadio Network is back up',
      text: down ? 'HTTP 503 from openradio.foulfoxhacks.dev' : 'HTTP 200 in 240 ms', url: `${SITE}/status/services/openradio/`,
      fields: {monitor: 'OpenRadio Network', state: down ? 'down' : 'up', reason: down ? 'HTTP 503' : 'HTTP 200', downtime: down ? '' : '14 min', impact: 'major'}};
  }
  if (group === 'incident' || group === 'maintenance') {
    return {...base, severity: type.endsWith('resolved') || type.endsWith('completed') ? 'ok' : 'warn', title: `${type.endsWith('resolved') ? 'Resolved' : 'Update'}: Guestbook posts aren’t saving`,
      text: 'A database change stopped new posts from saving. A fix is being deployed.', url: `${SITE}/status/incidents/`, fields: {incident: 'guestbook-posts', state: 'identified', impact: 'partial'}};
  }
  if (group === 'github') {
    return {...base, severity: 'info', title: '[foulfoxhacks/betteryts] Release v2.4.0 published', text: 'BetterYTS 2.4.0 with faster search.', url: 'https://github.com/foulfoxhacks/betteryts/releases',
      fields: {repo: 'foulfoxhacks/betteryts', actor: 'foulfoxhacks', action: 'published', ref: 'v2.4.0'}};
  }
  if (type === 'system.job.failed') return {...base, severity: 'bad', title: 'The social feed refresh failed', text: 'TikTok answered 429 three times.', url: `${SITE}/admin/system`, fields: {}};
  if (type === 'status.digest') return {...base, severity: 'ok', title: 'Status: All monitored services operational', text: '🟢 akasammythepuppy.me: up · 100.00% today\n🟢 OpenRadio Network: up · 99.31% today', url: `${SITE}/status/`, fields: {}};
  return {...base, severity: 'info', title: '', text: 'Stream starts in 30 minutes!', fields: {}};
}
