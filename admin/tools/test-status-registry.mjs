import assert from 'node:assert/strict';
import test from 'node:test';
import { STATUS_MONITOR_REGISTRY, planStatusMonitorImport } from '../src/lib/status-registry.js';

test('the JSON registry has unique, schema-valid monitor definitions', () => {
  const ids = STATUS_MONITOR_REGISTRY.monitors.map((monitor) => monitor.id);
  assert.equal(new Set(ids).size, ids.length, 'monitor IDs must be unique');
  const plan = planStatusMonitorImport([]);
  assert.equal(plan.invalid.length, 0, JSON.stringify(plan.invalid));
  assert.equal(plan.added.length, STATUS_MONITOR_REGISTRY.monitors.length);
});

test('existing monitor IDs are skipped without changing their settings', () => {
  const existing = [
    {id: 'creator-website', name: 'Manually configured creator monitor', enabled: 0, interval_minutes: 60}
  ];
  const plan = planStatusMonitorImport(existing);
  assert.ok(plan.skipped.includes('creator-website'));
  assert.equal(existing[0].name, 'Manually configured creator monitor');
  assert.equal(existing[0].interval_minutes, 60);
  assert.ok(!plan.added.some((entry) => entry.value.id === 'creator-website'));
});

test('unverified and instrumentation-dependent monitors are paused and private', () => {
  for (const monitor of STATUS_MONITOR_REGISTRY.monitors) {
    if (monitor.verification_status !== 'verified') {
      assert.equal(monitor.enabled, false, monitor.id);
      assert.equal(monitor.public, false, monitor.id);
    }
  }
  for (const monitor of STATUS_MONITOR_REGISTRY.monitors.filter((item) => item.kind === 'heartbeat')) {
    assert.equal(monitor.enabled, false, monitor.id);
    assert.equal(monitor.public, false, monitor.id);
  }
});

test('CritterVerse is excluded and the old monitor is scheduled for retirement', () => {
  assert.ok(STATUS_MONITOR_REGISTRY.retire.includes('critterverse-dns'));
  assert.ok(STATUS_MONITOR_REGISTRY.monitors.every((monitor) => !/critterverse|minecraft/i.test(
    [monitor.id, monitor.name, monitor.service_group, monitor.target].join(' ')
  )));
});

test('the proposed status.foulfoxhacks.dev host is not imported before it is routed', () => {
  assert.ok(!STATUS_MONITOR_REGISTRY.monitors.some((monitor) => monitor.target.includes('status.foulfoxhacks.dev')));
  assert.ok(STATUS_MONITOR_REGISTRY.not_imported.some((item) => item.target === 'https://status.foulfoxhacks.dev'));
});
