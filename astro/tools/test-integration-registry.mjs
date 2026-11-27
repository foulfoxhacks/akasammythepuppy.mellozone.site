import assert from 'node:assert/strict';
import test from 'node:test';

import {
  INTEGRATION_REGISTRY,
  getIntegration,
  integrationCapability,
  listIntegrations,
  validateIntegrationDefinition
} from '../worker/src/integration-registry.js';

test('registry contains the four existing OAuth providers and Facebook Pages as planned', () => {
  for (const id of ['tiktok', 'twitch', 'instagram', 'kick']) {
    assert.equal(getIntegration(id)?.status, 'implemented');
  }
  assert.equal(getIntegration('facebook')?.status, 'planned');
  assert.equal(getIntegration('facebook')?.category, 'social');
});

test('Facebook capability claims remain planned until the reviewed adapter exists', () => {
  const facebook = getIntegration('facebook');
  assert.deepEqual(facebook.capabilities.map(({id, state}) => [id, state]), [
    ['pages', 'planned'],
    ['page_insights', 'planned'],
    ['page_posts', 'planned'],
    ['page_publishing', 'planned']
  ]);
});

test('registry lookups are safe and return immutable provider metadata', () => {
  assert.equal(getIntegration('../facebook'), null);
  assert.equal(getIntegration(null), null);
  assert.equal(integrationCapability('facebook', 'pages').state, 'planned');
  assert.equal(integrationCapability('missing', 'pages'), null);
  assert.equal(Object.isFrozen(INTEGRATION_REGISTRY), true);
  assert.equal(Object.isFrozen(getIntegration('facebook')), true);
  assert.equal(Object.isFrozen(getIntegration('facebook').capabilities), true);
  assert.deepEqual(listIntegrations({category: 'streaming'}).map(({id}) => id), ['twitch', 'kick']);
  assert.deepEqual(listIntegrations({status: 'planned'}).some(({id}) => id === 'facebook'), true);
});

test('provider metadata rejects arbitrary endpoints and executable hooks', () => {
  const base = {
    id: 'safe-provider', name: 'Safe Provider', category: 'social', status: 'planned',
    auth: 'not-configured', credentialGroup: 'safe-provider', scopes: [], capabilities: []
  };
  for (const field of ['url', 'baseUrl', 'authorize', 'tokenEndpoint', 'callback', 'handler', 'module', 'script', 'code', 'fetch', 'request']) {
    assert.throws(() => validateIntegrationDefinition({...base, [field]: 'https://attacker.invalid'}), /Unknown integration field/);
  }
  assert.throws(() => validateIntegrationDefinition({...base, capabilities: [{id: 'posts', state: 'planned', handler: 'evil'}]}), /capability/);
});

test('provider metadata validates identifiers, categories, auth and scope syntax', () => {
  const base = {
    id: 'safe-provider', name: 'Safe Provider', category: 'social', status: 'planned',
    auth: 'not-configured', credentialGroup: 'safe-provider', scopes: [], capabilities: []
  };
  assert.throws(() => validateIntegrationDefinition({...base, id: '../secrets'}), /id/);
  assert.throws(() => validateIntegrationDefinition({...base, category: 'unknown'}), /category/);
  assert.throws(() => validateIntegrationDefinition({...base, auth: 'custom-script'}), /auth type/);
  assert.throws(() => validateIntegrationDefinition({...base, scopes: ['read all; fetch https://evil.invalid']}), /scopes/);
  assert.equal(validateIntegrationDefinition({...base, scopes: ['https://www.googleapis.com/auth/youtube.readonly']}), true);
});

test('provider metadata rejects duplicate or unknown capability states', () => {
  const base = {
    id: 'safe-provider', name: 'Safe Provider', category: 'social', status: 'planned',
    auth: 'not-configured', credentialGroup: 'safe-provider', scopes: [], capabilities: []
  };
  assert.throws(() => validateIntegrationDefinition({...base, capabilities: [
    {id: 'posts', state: 'planned'}, {id: 'posts', state: 'supported'}
  ]}), /Duplicate/);
  assert.throws(() => validateIntegrationDefinition({...base, capabilities: [
    {id: 'posts', state: 'run-arbitrary-code'}
  ]}), /capability/);
});

test('capability ids may use underscores, but nothing outside the identifier set', () => {
  // The module once rejected its own audience_metrics and page_insights capabilities while loading,
  // because capability ids were checked with the provider-id pattern (no underscores).
  const base = {id: 'safe-provider', name: 'Safe provider', category: 'social', status: 'planned',
    auth: 'not-configured', credentialGroup: null, scopes: []};
  assert.equal(validateIntegrationDefinition({...base, capabilities: [{id: 'audience_metrics', state: 'planned'}]}), true);
  for (const id of ['Audience', '_lead', 'has space', 'semi;colon', 'a'.repeat(40)]) {
    assert.throws(() => validateIntegrationDefinition({...base, capabilities: [{id, state: 'planned'}]}), /capability/, id);
  }
  assert.throws(() => validateIntegrationDefinition({...base, id: 'under_score', capabilities: []}), /id/, 'provider ids stay hyphen-only');
});
