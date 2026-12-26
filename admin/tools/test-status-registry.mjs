import assert from 'node:assert/strict';
import test from 'node:test';
import { STATUS_MONITOR_REGISTRY, planStatusMonitorImport, planStatusMonitorSync } from '../src/lib/status-registry.js';

test('the JSON registry has unique, schema-valid monitor definitions', () => {
  const ids = STATUS_MONITOR_REGISTRY.monitors.map((monitor) => monitor.id);
  assert.equal(new Set(ids).size, ids.length, 'monitor IDs must be unique');
  const plan = planStatusMonitorImport([]);
  assert.equal(plan.invalid.length, 0, JSON.stringify(plan.invalid));
  assert.equal(plan.added.length, STATUS_MONITOR_REGISTRY.monitors.length);
});

test('registry sync explicitly manages public visibility for every service', () => {
  const managed = STATUS_MONITOR_REGISTRY.monitors.filter((monitor) => Array.isArray(monitor.sync_fields) && monitor.sync_fields.length);
  assert.equal(managed.length, 59);
  assert.ok(managed.every((monitor) => monitor.sync_fields.includes('public')));

  const releases = managed.filter((monitor) => monitor.id.startsWith('release-'));
  assert.deepEqual(releases.map((monitor) => monitor.id).sort(), [
    'release-ametherian', 'release-betteryts', 'release-betteryts-vrchat', 'release-expandvrc', 'release-mellogram',
    'release-mellozone-android', 'release-openradio', 'release-seo-index', 'release-syncifyx', 'release-tikcord', 'release-unitycord'
  ]);
  const publicReleases = releases.filter((monitor) => monitor.public);
  assert.deepEqual(publicReleases.map((monitor) => monitor.id).sort(), [
    'release-betteryts', 'release-betteryts-vrchat', 'release-mellogram', 'release-mellozone-android', 'release-syncifyx', 'release-tikcord', 'release-unitycord'
  ]);
  for (const monitor of publicReleases) {
    assert.equal(monitor.kind, 'http');
    assert.match(monitor.target, /^https:\/\/github\.com\/foulfoxhacks\/.+\/releases\/latest$/);
    assert.deepEqual(monitor.sync_fields, ['kind', 'target', 'method', 'expect_status', 'json_path', 'json_expect', 'public']);
  }
  for (const monitor of releases.filter((item) => !item.public)) {
    assert.equal(monitor.enabled, false, monitor.id);
  }

  // A heartbeat is on only when its sender is deployed: the site clock's own jobs
  // (site-jobs.js, recordJobHeartbeat). Those stay private; the rest stay paused.
  const heartbeats = managed.filter((monitor) => monitor.kind === 'heartbeat');
  assert.equal(heartbeats.length, 21);
  const instrumented = heartbeats.filter((monitor) => monitor.verification_status === 'instrumented');
  assert.deepEqual(instrumented.map((monitor) => monitor.id).sort(), ['creator-autopost', 'creator-publishing', 'creator-seo-sync', 'creator-social-sync', 'status-clock']);
  for (const monitor of instrumented) {
    assert.equal(monitor.enabled, true, monitor.id);
    assert.equal(monitor.public, false, monitor.id);
    assert.deepEqual(monitor.sync_fields, ['description', 'enabled', 'public']);
  }
  for (const monitor of heartbeats.filter((item) => item.verification_status !== 'instrumented')) {
    assert.equal(monitor.enabled, false, monitor.id);
    assert.equal(monitor.public, false, monitor.id);
    assert.deepEqual(monitor.sync_fields, ['enabled', 'public']);
    assert.equal(monitor.resolve_incident_on_disable, true, monitor.id);
  }

  const provider = managed.find((monitor) => monitor.id === 'external-cloudflare');
  assert.equal(provider.json_expect, 'none|minor');
  assert.deepEqual(provider.sync_fields, ['json_expect', 'enabled', 'public']);
  assert.equal(provider.enabled, true);
  assert.equal(provider.public, true);

  const robots = managed.find((monitor) => monitor.id === 'creator-robots');
  assert.equal(robots.interval_minutes, 15);
  assert.deepEqual(robots.sync_fields, ['interval_minutes', 'public']);
  assert.equal(robots.public, false);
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
    if (monitor.verification_status === 'instrumented') {
      assert.equal(monitor.public, false, monitor.id);
    } else if (monitor.verification_status !== 'verified') {
      assert.equal(monitor.enabled, false, monitor.id);
      assert.equal(monitor.public, false, monitor.id);
    }
  }
  for (const monitor of STATUS_MONITOR_REGISTRY.monitors.filter((item) => item.kind === 'heartbeat' && item.verification_status !== 'instrumented')) {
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


test('explicit JSON sync updates only declared fields and leaves runtime/manual settings intact', () => {
  const definition = STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'release-mellogram');
  const existing = {
    ...definition,
    name: 'My custom MelloGram release label',
    service_group: 'My custom group',
    kind: 'json',
    target: 'https://api.github.com/repos/foulfoxhacks/MelloGram/releases/latest',
    json_path: 'tag_name',
    interval_minutes: 60,
    enabled: 1,
    public: 0,
    sort_order: 77,
    retired_at: null
  };
  const before = {...existing};
  const plan = planStatusMonitorSync([existing]);
  assert.equal(plan.updates.length, 1);
  assert.ok(plan.updates[0].fields.includes('kind'));
  assert.ok(plan.updates[0].fields.includes('target'));
  assert.ok(plan.updates[0].fields.includes('json_path'));
  assert.equal(plan.updates[0].value.kind, 'http');
  assert.equal(plan.updates[0].value.target, 'https://github.com/foulfoxhacks/MelloGram/releases/latest');
  assert.equal(plan.updates[0].value.json_path, '');
  assert.equal(plan.updates[0].value.interval_minutes, 60);
  assert.equal(plan.updates[0].value.name, 'My custom MelloGram release label');
  assert.equal(plan.updates[0].value.service_group, 'My custom group');
  assert.equal(plan.updates[0].value.enabled, 1);
  assert.equal(plan.updates[0].value.public, 1);
  assert.equal(plan.updates[0].value.sort_order, 77);
  assert.deepEqual(existing, before, 'planning must not mutate the current D1 record');
  for (const id of ['release-betteryts', 'release-tikcord', 'release-unitycord']) assert.ok(plan.missing.includes(id));
  assert.equal(plan.invalid.length, 0);
});

test('explicit JSON sync pauses uninstrumented heartbeat monitors and provider status accepts degraded values', () => {
  const heartbeat = STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'creator-webhooks');
  const activeHeartbeat = {...heartbeat, enabled: 1, public: 1, open_incident_id: 42};
  const provider = STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'external-cloudflare');
  const strictProvider = {...provider, enabled: 1, public: 0, json_expect: 'none'};
  const robots = STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'creator-robots');
  const dailyRobots = {...robots, interval_minutes: 1440};
  const plan = planStatusMonitorSync([activeHeartbeat, strictProvider, dailyRobots]);
  const heartbeatUpdate = plan.updates.find((entry) => entry.definition.id === 'creator-webhooks');
  const providerUpdate = plan.updates.find((entry) => entry.definition.id === 'external-cloudflare');

  assert.deepEqual(heartbeatUpdate.fields, ['enabled', 'public']);
  assert.equal(heartbeatUpdate.value.enabled, 0);
  assert.equal(heartbeatUpdate.value.public, 0);
  assert.equal(heartbeatUpdate.definition.resolve_incident_on_disable, true);

  assert.deepEqual(providerUpdate.fields, ['json_expect', 'public']);
  assert.equal(providerUpdate.value.json_expect, 'none|minor');
  assert.equal(providerUpdate.value.public, 1);

  const robotsUpdate = plan.updates.find((entry) => entry.definition.id === 'creator-robots');
  assert.deepEqual(robotsUpdate.fields, ['interval_minutes']);
  assert.equal(robotsUpdate.value.interval_minutes, 15);
  assert.equal(plan.invalid.length, 0);
  assert.deepEqual(plan.visibility.sort(), ['creator-webhooks', 'creator-robots', 'external-cloudflare'].sort());
});

test('explicit JSON sync does not update retired monitors or records without sync_fields', () => {
  const release = STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'release-betteryts');
  const retired = {
    ...release,
    kind: 'json',
    target: 'https://api.github.com/repos/foulfoxhacks/betteryts-music/releases/latest',
    json_path: 'tag_name',
    retired_at: '2026-12-01T00:00:00.000Z'
  };
  const ordinary = {
    ...STATUS_MONITOR_REGISTRY.monitors.find((monitor) => monitor.id === 'creator-website'),
    target: 'https://custom.example.org/'
  };
  const plan = planStatusMonitorSync([retired, ordinary]);
  assert.equal(plan.updates.length, 0);
  assert.ok(plan.skipped.some((entry) => entry.id === 'release-betteryts' && entry.reason === 'retired'));
  assert.ok(!plan.updates.some((entry) => entry.definition.id === 'creator-website'));
});

test('release monitors awaiting a stable release synchronize paused and private without changing their probe', () => {
  const definitions = STATUS_MONITOR_REGISTRY.monitors.filter((monitor) => monitor.verification_status === 'awaiting_first_release');
  assert.deepEqual(definitions.map((monitor) => monitor.id).sort(), ["release-ametherian","release-expandvrc","release-openradio","release-seo-index"]);
  const existing = definitions.map((monitor) => ({...monitor, enabled: 1, public: 1, interval_minutes: 60, retired_at: null}));
  const plan = planStatusMonitorSync(existing);
  assert.equal(plan.invalid.length, 0);
  assert.equal(plan.updates.length, definitions.length);
  for (const {definition, fields, value} of plan.updates) {
    assert.deepEqual(fields, ['enabled', 'public']);
    assert.equal(value.enabled, 0);
    assert.equal(value.public, 0);
    assert.equal(value.target, definition.target);
    assert.equal(value.expect_status, '200-299');
    assert.equal(value.interval_minutes, 60);
  }
});
