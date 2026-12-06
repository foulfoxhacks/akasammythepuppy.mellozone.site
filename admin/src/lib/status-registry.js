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
