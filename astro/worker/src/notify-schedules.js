// Timed messages: a message or a status digest sent by the site clock once, every N minutes, daily
// or weekly. Times are typed and shown in Sammy's time zone (America/New_York) and stored as UTC,
// so a daily 09:00 message stays at 09:00 across daylight-saving changes. Both Workers import this
// file: the console saves schedules and sends one now; the clock sends what is due.

import { SITE, TIME_ZONE, parseJson, queueEvent } from './notify-events.js';
import { dailyHistories, listMonitors, overall, shownState, windowStats } from './status-monitor.js';

export const REPEATS = [
  {id: 'once', label: 'Once'},
  {id: 'interval', label: 'Every few minutes or hours'},
  {id: 'daily', label: 'Every day'},
  {id: 'weekly', label: 'On chosen weekdays'}
];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const iso = (value) => new Date(value).toISOString();
const clean = (value, length) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, length);

const parts = (date) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'})
  .formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));

/** Minutes the time zone is ahead of UTC at an instant (negative in New York). */
function offsetAt(ms) {
  const p = parts(new Date(ms));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The UTC instant of a wall-clock time in Sammy's time zone. */
export function zonedInstant(year, month, day, hour, minute) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let instant = guess - offsetAt(guess) * 60000;
  instant = guess - offsetAt(instant) * 60000;
  return instant;
}

/** "2026-12-04T09:30" typed in a datetime-local field, read as Sammy's time zone. */
export function fromLocalInput(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value ?? ''));
  return match ? zonedInstant(+match[1], +match[2], +match[3], +match[4], +match[5]) : NaN;
}

/** An instant as a datetime-local value in Sammy's time zone. */
export function toLocalInput(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const p = parts(date);
  const two = (number) => String(number).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

/** When a schedule next runs after `after`, or null when it won't run again. */
export function nextRun(schedule, after) {
  if (schedule.repeat === 'once') return null;
  if (schedule.repeat === 'interval') return after + Math.max(5, schedule.every_minutes) * 60000;
  const match = /^(\d{2}):(\d{2})$/.exec(schedule.at_time ?? '');
  if (!match) return null;
  const days = schedule.repeat === 'weekly' ? parseJson(schedule.weekdays, []).map(Number) : [0, 1, 2, 3, 4, 5, 6];
  if (!days.length) return null;
  const today = parts(new Date(after));
  for (let add = 0; add <= 8; add += 1) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + add));
    if (!days.includes(date.getUTCDay())) continue;
    const instant = zonedInstant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), Number(match[1]), Number(match[2]));
    if (instant > after) return instant;
  }
  return null;
}

/** Checks a schedule typed into the console. {value} or {error, field}. */
export function checkSchedule(fields, {channelIds = [], now = Date.now()} = {}) {
  const fail = (field, error) => ({error, field});
  const value = {};
  value.name = clean(fields.name, 80);
  if (!value.name) return fail('name', 'Give the timed message a name.');
  const channels = [...new Set([].concat(fields.channel_ids ?? []).map(String).filter((id) => channelIds.includes(id)))];
  if (!channels.length) return fail('channel_ids', 'Choose at least one channel to send to.');
  value.channel_ids = JSON.stringify(channels);
  value.content = fields.content === 'status-digest' ? 'status-digest' : 'message';
  value.body = clean(fields.body, 1800);
  if (value.content === 'message' && !value.body) return fail('body', 'Write the message.');
  value.repeat = REPEATS.some((repeat) => repeat.id === fields.repeat) ? fields.repeat : null;
  if (!value.repeat) return fail('repeat', 'Choose when it repeats.');
  value.every_minutes = 0;
  value.at_time = '';
  value.weekdays = '[]';
  let first;
  if (value.repeat === 'once') {
    first = fromLocalInput(fields.run_at);
    if (!Number.isFinite(first)) return fail('run_at', 'Give the date and time to send it.');
    if (first < now - 60000) return fail('run_at', 'That time has passed.');
  } else if (value.repeat === 'interval') {
    value.every_minutes = Math.min(10080, Math.max(5, Number.parseInt(fields.every_minutes, 10) || 0));
    if (!Number.parseInt(fields.every_minutes, 10)) return fail('every_minutes', 'Give how many minutes apart (5 or more).');
    first = now + value.every_minutes * 60000;
  } else {
    if (!/^\d{2}:\d{2}$/.test(fields.at_time ?? '')) return fail('at_time', 'Give the time of day.');
    value.at_time = fields.at_time;
    if (value.repeat === 'weekly') {
      const days = [...new Set([].concat(fields.weekdays ?? []).map(Number).filter((day) => day >= 0 && day <= 6))].sort();
      if (!days.length) return fail('weekdays', 'Choose at least one weekday.');
      value.weekdays = JSON.stringify(days);
    }
    first = nextRun(value, now);
  }
  value.next_run_at = iso(first);
  value.enabled = fields.enabled === true || fields.enabled === '1' || fields.enabled === 'on' ? 1 : 0;
  return {value};
}

const COLUMNS = ['name', 'channel_ids', 'content', 'body', 'repeat', 'every_minutes', 'at_time', 'weekdays', 'next_run_at', 'enabled'];

export async function saveSchedule(db, value, {id = null, now = Date.now()} = {}) {
  const at = iso(now);
  if (id) {
    await db.prepare(`UPDATE notify_schedules SET ${COLUMNS.map((column) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...COLUMNS.map((column) => value[column]), at, id).run();
    return id;
  }
  const row = await db.prepare(`INSERT INTO notify_schedules (${COLUMNS.join(', ')}, created_at, updated_at) VALUES (${COLUMNS.map(() => '?').join(', ')}, ?, ?) RETURNING id`)
    .bind(...COLUMNS.map((column) => value[column]), at, at).first();
  return row?.id ?? null;
}

export async function listSchedules(db) {
  const {results} = await db.prepare('SELECT * FROM notify_schedules ORDER BY enabled DESC, next_run_at').all();
  return results ?? [];
}

export const deleteSchedule = (db, id) => db.prepare('DELETE FROM notify_schedules WHERE id = ?').bind(id).run();
export const setScheduleEnabled = (db, id, enabled) => db.prepare('UPDATE notify_schedules SET enabled = ? WHERE id = ?').bind(enabled ? 1 : 0, id).run();

/** A short summary of every public monitor, for a digest. */
export async function statusDigest(db, now = Date.now()) {
  const monitors = (await listMonitors(db)).filter((monitor) => monitor.enabled);
  const histories = await dailyHistories(db, 1, now);
  const head = overall(monitors, now);
  const lines = monitors.map((monitor) => {
    const state = shownState(monitor, now);
    const ratio = windowStats(histories(monitor.id), {days: 1, createdAt: monitor.created_at, now}).ratio;
    return `${{up: '🟢', degraded: '🟠', down: '🔴'}[state] ?? '⚪'} ${monitor.name}: ${state}${ratio === null || ratio === undefined ? '' : ` · ${(ratio * 100).toFixed(2)}% today`}`;
  });
  return {headline: head.label, tone: head.tone, text: lines.join('\n') || 'No monitors yet.'};
}

/** The event for one run of a schedule. */
export async function scheduleEvent(db, schedule, now, {manual = false} = {}) {
  const at = iso(now);
  const id = `schedule:${schedule.id}:${manual ? `manual-${crypto.randomUUID().slice(0, 8)}` : schedule.next_run_at}`;
  if (schedule.content === 'status-digest') {
    const digest = await statusDigest(db, now);
    return {id, type: 'status.digest', severity: {ok: 'ok', unknown: 'info', degraded: 'warn'}[digest.tone] ?? 'bad', title: `Status: ${digest.headline}`,
      text: `${schedule.body ? `${schedule.body}\n\n` : ''}${digest.text}`, url: `${SITE}/status/`, at, fields: {state: digest.tone}};
  }
  return {id, type: 'message.scheduled', severity: 'info', title: '', text: schedule.body, at, fields: {name: schedule.name}};
}

/** Sends every timed message that is due, and moves each to its next time. Returns how many ran. */
export async function runSchedules(db, now = Date.now()) {
  const {results} = await db.prepare('SELECT * FROM notify_schedules WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at LIMIT 5').bind(iso(now)).all();
  let ran = 0;
  for (const schedule of results ?? []) {
    const next = nextRun(schedule, now);
    const claimed = await db.prepare('UPDATE notify_schedules SET next_run_at = ?, last_run_at = ?, enabled = ? WHERE id = ? AND next_run_at = ?')
      .bind(next === null ? null : iso(next), iso(now), next === null ? 0 : 1, schedule.id, schedule.next_run_at).run();
    if ((claimed.meta?.changes ?? 0) === 0) continue;
    // A message more than a day late is skipped rather than sent out of context.
    if (now - Date.parse(schedule.next_run_at) > 86400000) continue;
    const event = await scheduleEvent(db, schedule, now);
    await queueEvent(db, event, {now, only: parseJson(schedule.channel_ids, [])});
    ran += 1;
  }
  return ran;
}
