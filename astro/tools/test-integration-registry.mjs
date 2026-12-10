import assert from 'node:assert/strict';
import test from 'node:test';

import {
  INTEGRATION_REGISTRY,
  getIntegration,
  integrationCapability,
  listIntegrations,
  validateIntegrationDefinition
} from '../worker/src/integration-registry.js';
import { PLATFORMS } from '../worker/src/admin-connections.js';
import { KEY_GROUPS } from '../worker/src/admin-keys.js';

test('registry contains the five OAuth connections, the Facebook Page included, and X as planned', () => {
  for (const id of ['tiktok', 'twitch', 'instagram', 'kick', 'facebook']) {
    assert.equal(getIntegration(id)?.status, 'implemented');
  }
  assert.equal(getIntegration('facebook')?.connection, 'facebook');
  assert.equal(getIntegration('x')?.status, 'planned');
  assert.equal(getIntegration('x')?.category, 'social');
});

test('Facebook Page capabilities stay unverified until the live Page proves them, and publishing stays planned', () => {
  const facebook = getIntegration('facebook');
  assert.deepEqual(facebook.capabilities.map(({id, state}) => [id, state]), [
    ['profile', 'unverified'],
    ['posts', 'unverified'],
    ['page_insights', 'planned'],
    ['page_publishing', 'planned']
  ]);
});

test('registry lookups are safe and return immutable provider metadata', () => {
  assert.equal(getIntegration('../facebook'), null);
  assert.equal(getIntegration(null), null);
  assert.equal(integrationCapability('facebook', 'page_insights').state, 'planned');
  assert.equal(integrationCapability('missing', 'pages'), null);
  assert.equal(Object.isFrozen(INTEGRATION_REGISTRY), true);
  assert.equal(Object.isFrozen(getIntegration('facebook')), true);
  assert.equal(Object.isFrozen(getIntegration('facebook').capabilities), true);
  assert.deepEqual(listIntegrations({category: 'streaming'}).map(({id}) => id), ['twitch', 'kick']);
  assert.deepEqual(listIntegrations({status: 'planned'}).some(({id}) => id === 'x'), true);
  assert.deepEqual(listIntegrations({status: 'implemented'}).some(({id}) => id === 'facebook'), true);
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

test('the registry agrees with the connections and keys the site actually has', () => {
  // Every real console connection is an implemented provider with exactly its scopes, and a provider
  // that names a connection names a real one. A credential group, once named, exists on the Keys
  // page. An implemented provider is backed by a connection, a credential group or a public API, so
  // the catalogue can't claim more than the code does.
  const implemented = INTEGRATION_REGISTRY.filter((provider) => provider.status === 'implemented');
  for (const id of Object.keys(PLATFORMS)) {
    const provider = getIntegration(id);
    assert.equal(provider?.status, 'implemented', id);
    assert.equal(provider.connection, id);
    assert.deepEqual([...provider.scopes], PLATFORMS[id].scopes, `${id} scopes`);
  }
  const groups = new Set(KEY_GROUPS.map((group) => group.id));
  for (const provider of INTEGRATION_REGISTRY) {
    if (provider.connection) assert.ok(Object.hasOwn(PLATFORMS, provider.connection), `${provider.id} names a missing connection`);
    if (provider.credentialGroup) assert.ok(groups.has(provider.credentialGroup), `${provider.id} names a missing credential group ${provider.credentialGroup}`);
  }
  for (const provider of implemented) assert.ok(provider.connection || provider.credentialGroup || provider.publicApi, provider.id);
  assert.throws(() => validateIntegrationDefinition({id: 'loose', name: 'Loose', category: 'social', status: 'implemented', auth: 'oauth2', credentialGroup: null, scopes: [], capabilities: []}), /needs a connection/);
});

test('the presets cover the platforms the console offers, each with a brand colour, a monogram and only https docs', () => {
  for (const id of ['google', 'youtube', 'github', 'discord', 'facebook', 'instagram', 'threads', 'x', 'bluesky', 'mastodon', 'telegram', 'tiktok', 'twitch', 'reddit', 'microsoft', 'linkedin', 'spotify', 'custom-oauth', 'custom-oidc', 'custom-api']) {
    const provider = getIntegration(id);
    assert.ok(provider, id);
    assert.match(provider.color, /^#[0-9a-f]{6}$/, id);
    assert.match(provider.glyph, /^[A-Za-z@+]{1,2}$/, id);
  }
  assert.deepEqual(INTEGRATION_REGISTRY.filter((provider) => provider.feed).map((provider) => provider.id).sort(), ['bluesky', 'facebook', 'instagram', 'tiktok', 'youtube'], 'the social feed platforms');
  const base = {id: 'safe-provider', name: 'Safe', category: 'custom', status: 'planned', auth: 'oauth2', credentialGroup: null, scopes: [], capabilities: []};
  for (const docs of ['http://example.com/', 'javascript:alert(1)', 'https://user:pw@example.com/', 'not a url']) assert.throws(() => validateIntegrationDefinition({...base, docs}), /docs/, docs);
  assert.throws(() => validateIntegrationDefinition({...base, color: 'red; background:url(x)'}), /color/);
  assert.throws(() => validateIntegrationDefinition({...base, glyph: '<b>'}), /glyph/);
  assert.throws(() => validateIntegrationDefinition({...base, connection: '../x'}), /connection/);
});

test('versioned manifests bound provider input and keep planned abilities inactive', () => {
  const provider = getIntegration('facebook');
  assert.equal(provider.version, 1);
  assert.equal(integrationCapability('facebook','page_publishing').direction,'write');
  assert.throws(() => validateIntegrationDefinition({...provider,version: 0}), /version/);
  assert.throws(() => validateIntegrationDefinition({...provider,scopes:['read','read']}), /scopes/);
  assert.throws(() => validateIntegrationDefinition({...provider,capabilities: Array(65).fill({})}), /capabilities/);
  const planned = {...provider, status: 'planned', connection: null, feed: undefined, capabilities: provider.capabilities.filter((capability) => capability.state === 'planned')};
  assert.ok(validateIntegrationDefinition(planned));
  for (const change of [{direction:'execute'}, {state:'supported'}]) {
    assert.throws(() => validateIntegrationDefinition({...planned,capabilities:[{...planned.capabilities[0],...change}]}), /capability/);
  }
});

test('profile URLs match their integration by host, https only, and every listed account with a known host matches', async () => {
  const { integrationForUrl, INTEGRATION_REGISTRY: registry, validateIntegrationDefinition: validate } = await import('../worker/src/integration-registry.js');
  assert.equal(integrationForUrl('https://www.tiktok.com/@akasammythepuppy')?.id, 'tiktok');
  assert.equal(integrationForUrl('https://open.spotify.com/user/x')?.id, 'spotify', 'a subdomain belongs to its host');
  assert.equal(integrationForUrl('https://twitter.com/x')?.id, 'x');
  assert.equal(integrationForUrl('http://www.tiktok.com/@x'), null, 'https only');
  assert.equal(integrationForUrl('https://tiktok.com.evil.example/'), null, 'a lookalike host is not the provider');
  assert.equal(integrationForUrl('https://notreddit.com/'), null);
  assert.equal(integrationForUrl('not a url'), null);
  assert.equal(integrationForUrl('https://ko-fi.com/akasammythepuppy'), null);
  for (const provider of registry) assert.ok(Object.isFrozen(provider.hosts), provider.id);
  assert.throws(() => validate({ ...registry[0], hosts: ['https://tiktok.com'] }), /hosts/);
  const accounts = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../src/data/accounts.json', import.meta.url), 'utf8'));
  const matched = accounts.filter((account) => integrationForUrl(account.url)).map((account) => account.platform);
  for (const platform of ['Twitch', 'Kick', 'YouTube', 'TikTok', 'Instagram', 'Bluesky', 'X', 'Reddit', 'Facebook', 'Steam', 'LinkedIn', 'GitHub', 'Spotify', 'Discord', 'Telegram']) assert.ok(matched.includes(platform), platform);
});
