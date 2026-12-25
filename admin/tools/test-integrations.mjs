import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationRows, exportTemplate } from '../src/lib/integrations.js';

const statistics = (rows) => rows.find((row) => row.provider.id === 'youtube').capabilities.find((capability) => capability.id === 'statistics');
const group = (ending) => [{ id: 'platform-stats', ready: Boolean(ending), fields: [{ name: 'YOUTUBE_API_KEY', label: 'YouTube Data API key', secret: true, ...(ending ? { ending } : {}) }] }];

test('a capability waiting on a key is supported once the key is saved, and only then', () => {
  assert.equal(statistics(integrationRows({ keys: group('ab12') })).state, 'supported');
  assert.equal(statistics(integrationRows({ keys: group('ab12') })).requirement, undefined);
  assert.equal(statistics(integrationRows({ keys: group(null) })).state, 'requires_scope');
  assert.equal(statistics(integrationRows({})).state, 'requires_scope', 'unknown keys never count as saved');
  const exported = exportTemplate(integrationRows({ keys: group('ab12') })).integrations.find((item) => item.id === 'youtube');
  assert.equal(exported.capabilities.find((capability) => capability.id === 'statistics').state, 'supported');
});

test('Instagram claims nothing as working until a live account has connected', () => {
  const instagram = integrationRows({}).find((row) => row.provider.id === 'instagram');
  for (const id of ['profile', 'posts']) assert.equal(instagram.capabilities.find((capability) => capability.id === id).state, 'unverified');
});
