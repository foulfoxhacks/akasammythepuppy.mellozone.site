// Alert rules (notify_rules, migration 0007): a named set of the filters a channel has — events,
// monitors and GitHub repositories — and the channels an event that matches goes to. Rules are
// added to channel filters, never instead of them: queueEvent (notify-events.js, ruleChannels)
// queues an event to every channel that wants it itself or that a matching rule names.

import { checkChannel } from './notify-events.js';

const iso = (value) => new Date(value).toISOString();
const COLUMNS = ['name', 'events', 'monitors', 'repos', 'channel_ids', 'enabled'];

/** Checks a rule typed into the console. {value} or {error, field}. */
export function checkRule(fields, {channelIds = [], monitorIds = []} = {}) {
  // The event, monitor and repository filters are checked exactly as a channel's are.
  const checked = checkChannel({...fields, id: 'rule', kind: 'webhook'}, {id: 'rule', monitorIds});
  if (checked.error) return checked;
  const {name, events, monitors, repos, enabled} = checked.value;
  if (events === '[]') return {error: 'Choose at least one event.', field: 'events'};
  const channels = [...new Set([].concat(fields.channel_ids ?? []).map(String).filter((id) => channelIds.includes(id)))];
  if (!channels.length) return {error: 'Choose at least one channel to send to.', field: 'channel_ids'};
  return {value: {name, events, monitors, repos, channel_ids: JSON.stringify(channels), enabled}};
}

/** Saves a checked rule; returns its id. */
export async function saveRule(db, value, {id = null, now = Date.now()} = {}) {
  const at = iso(now);
  if (id) {
    await db.prepare(`UPDATE notify_rules SET ${COLUMNS.map((column) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
      .bind(...COLUMNS.map((column) => value[column]), at, id).run();
    return id;
  }
  const row = await db.prepare(`INSERT INTO notify_rules (${COLUMNS.join(', ')}, created_at, updated_at) VALUES (${COLUMNS.map(() => '?').join(', ')}, ?, ?) RETURNING id`)
    .bind(...COLUMNS.map((column) => value[column]), at, at).first();
  return row?.id ?? null;
}

export async function listRules(db) {
  const {results} = await db.prepare('SELECT * FROM notify_rules ORDER BY name COLLATE NOCASE').all();
  return results ?? [];
}

export const setRuleEnabled = (db, id, enabled, now = Date.now()) => db.prepare('UPDATE notify_rules SET enabled = ?, updated_at = ? WHERE id = ?').bind(enabled ? 1 : 0, iso(now), id).run();

export const deleteRule = (db, id) => db.prepare('DELETE FROM notify_rules WHERE id = ?').bind(id).run();
