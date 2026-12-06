import registry from './status-monitor-registry.json' with { type: 'json' };
import { checkMonitor } from '../../../astro/worker/src/status-monitor.js';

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
 * configuration value and are never modified by saveMonitor.
 */
export function planStatusMonitorSync(existing = []) {
  const updates = [];
  const skipped = [];
  const missing = [];
  const invalid = [];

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
    const changed = fields.filter((field) => String(current[field] ?? '') !== String(checked.value[field] ?? ''));
    if (changed.length) updates.push({ definition, fields: changed, value: checked.value });
    else skipped.push({ id: definition.id, reason: 'already_current' });
  }

  return { updates, skipped, missing, invalid };
}
