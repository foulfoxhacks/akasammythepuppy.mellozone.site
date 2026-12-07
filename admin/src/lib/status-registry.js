import registry from './status-monitor-registry.json' with { type: 'json' };
import { checkMonitor, prepareMonitorUpdate } from '../../../astro/worker/src/status-monitor.js';

export const STATUS_MONITOR_REGISTRY = registry;

/**
 * Build an add-only import plan. Existing monitor IDs are never modified, and newly
 * staged definitions are included while validating later entries so dependencies
 * can be introduced in parent-before-child order in a future registry revision.
 */
export function planStatusMonitorImport(existing = []) {
  const staged = [...existing];
  const added = [];
  const skipped = [];
  const invalid = [];

  for (const definition of registry.monitors) {
    if (staged.some((monitor) => monitor.id === definition.id)) {
      skipped.push(definition.id);
      continue;
    }

    const checked = checkMonitor(definition, { existing: staged });
    if (checked.error) {
      invalid.push({ id: definition.id, field: checked.field, error: checked.error });
      continue;
    }

    added.push({ definition, value: checked.value });
    staged.push(checked.value);
  }

  return { added, skipped, invalid };
}

// Only explicit JSON metadata can authorize a runtime setting update. This keeps a
// normal registry import add-only and prevents unrelated hand-edited D1 settings
// from being overwritten by a later sync.
const comparable = (value) => value === true || value === 1 || value === '1' ? '1'
  : value === false || value === 0 || value === '0' ? '0' : String(value ?? '');

const SYNCABLE_FIELDS = new Set([
  'name', 'service_group', 'description', 'owner', 'environment', 'depends_on',
  'kind', 'target', 'method', 'expect_status', 'keyword', 'keyword_mode',
  'json_path', 'json_expect', 'dns_type', 'timeout_ms', 'interval_minutes',
  'degraded_ms', 'fail_threshold', 'recover_threshold', 'impact',
  'heartbeat_grace_minutes', 'enabled', 'public', 'sort_order'
]);

/**
 * Build an explicit update plan for existing, active monitors whose JSON definition
 * declares sync_fields. D1 state and check history are not part of the returned
 * configuration value.
 */
export function planStatusMonitorSync(existing = []) {
  const updates = [];
  const skipped = [];
  const missing = [];
  const invalid = [];
  const visibility = [];

  for (const definition of registry.monitors) {
    const fields = Array.isArray(definition.sync_fields) ? [...new Set(definition.sync_fields)] : [];
    if (!fields.length) continue;
    const current = existing.find((monitor) => monitor.id === definition.id);
    if (!current) {
      missing.push(definition.id);
      continue;
    }
    if (current.retired_at) {
      skipped.push({ id: definition.id, reason: 'retired' });
      continue;
    }
    if (fields.includes('public')) visibility.push(definition.id);
    const unsupported = fields.filter((field) => !SYNCABLE_FIELDS.has(field) || definition[field] === undefined);
    if (unsupported.length) {
      invalid.push({ id: definition.id, field: unsupported.join(', '), error: 'The registry declares an unsupported or missing sync field.' });
      continue;
    }

    const candidate = {...current};
    for (const field of fields) candidate[field] = definition[field];
    const checked = checkMonitor(candidate, { existing, id: definition.id });
    if (checked.error) {
      invalid.push({ id: definition.id, field: checked.field, error: checked.error });
      continue;
    }
    const changed = fields.filter((field) => comparable(current[field]) !== comparable(checked.value[field]));
    if (changed.length) updates.push({ definition, fields: changed, value: checked.value });
    else skipped.push({ id: definition.id, reason: 'already_current' });
  }

  return { updates, skipped, missing, invalid, visibility };
}

/** Apply the whole plan together so a failed sync can be retried without partial writes. */
export async function applyStatusMonitorSync(db, updates, now = Date.now(), visibilityIds = []) {
  if (!updates.length && !visibilityIds.length) return 0;
  const at = new Date(now).toISOString();
  const statements = [];
  const resolutions = [];
  // Read the current kind, enabled state and call history inside the batch, before pausing.
  const eligible = `SELECT i.id FROM status_incidents i
    JOIN status_state s ON s.open_incident_id = i.id
    JOIN status_monitors m ON m.id = s.monitor_id
    WHERE m.id = ? AND m.kind = 'heartbeat' AND m.enabled = 1 AND m.retired_at IS NULL
      AND i.automatic = 1 AND i.resolved_at IS NULL AND i.monitor_ids = json_array(m.id)
      AND s.last_heartbeat_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM status_checks WHERE monitor_id = m.id AND source = 'heartbeat')`;
  for (const { definition, fields, value } of updates) {
    if (definition.resolve_incident_on_disable && fields.includes('enabled') && !value.enabled && value.kind === 'heartbeat') {
      statements.push(db.prepare(`INSERT INTO status_incident_updates (incident_id, at, state, body, author)
        SELECT id, ?, 'resolved', ?, 'status-registry' FROM (${eligible})`)
        .bind(at, 'This heartbeat monitor was paused by an explicit registry sync because its sender/instrumentation is not configured yet. The missing call-in did not independently confirm that the application was down. The monitor remains paused and private until its heartbeat sender is deployed.', value.id));
      resolutions.push(statements.length);
      statements.push(
        db.prepare(`UPDATE status_incidents SET state = 'resolved', resolved_at = ?, updated_at = ?,
          next_update_at = NULL, acknowledged_at = COALESCE(acknowledged_at, ?) WHERE id IN (${eligible})`)
          .bind(at, at, at, value.id),
        // Only detach the monitor when the immediately preceding incident update resolved it.
        db.prepare('UPDATE status_state SET open_incident_id = NULL WHERE monitor_id = ? AND changes() = 1').bind(value.id)
      );
    }
    if (fields.length) statements.push(prepareMonitorUpdate(db, value, { now, fields, activeOnly: true }));
  }
  // Incident visibility follows the final public visibility of its linked monitors.
  // This also removes stale public incidents left behind when a monitor was made private
  // in an earlier sync, while preserving multi-monitor incidents if any linked service is public.
  if (visibilityIds.length) {
    const placeholders = visibilityIds.map(() => '?').join(', ');
    statements.push(db.prepare(`UPDATE status_incidents SET public = CASE WHEN EXISTS (
        SELECT 1 FROM json_each(status_incidents.monitor_ids) linked
        JOIN status_monitors monitor ON monitor.id = linked.value
        WHERE monitor.public = 1 AND monitor.retired_at IS NULL
      ) THEN 1 ELSE 0 END
      WHERE EXISTS (
        SELECT 1 FROM json_each(status_incidents.monitor_ids) linked
        WHERE linked.value IN (${placeholders})
      )`).bind(...visibilityIds));
  }
  const results = await db.batch(statements);
  return resolutions.reduce((count, index) => count + results[index].meta.changes, 0);
}
