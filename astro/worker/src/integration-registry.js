// Declarative integration catalogue for Mello Zone Control.
//
// This module is intentionally metadata-only. It does not load code, fetch provider URLs, hold
// credentials, or infer that a provider capability is usable merely because a provider is listed.
// Runtime adapters and credential validation remain explicit, reviewed code in their own modules.

const freezeRecord = (record) => Object.freeze({
  version: 1,
  ...record,
  capabilities: Object.freeze(record.capabilities.map((capability) => Object.freeze({direction: 'read', ...capability}))),
  ...(record.scopes ? {scopes: Object.freeze([...record.scopes])} : {})
});

const definitions = [
  {
    id: 'tiktok',
    name: 'TikTok',
    category: 'social',
    status: 'implemented',
    auth: 'oauth2',
    credentialGroup: null,
    scopes: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'posts', state: 'supported'},
      {id: 'audience_metrics', state: 'requires_scope', requirement: 'user.info.stats'}
    ]
  },
  {
    id: 'twitch',
    name: 'Twitch',
    category: 'streaming',
    status: 'implemented',
    auth: 'oauth2',
    credentialGroup: null,
    scopes: ['moderator:read:followers'],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'followers', state: 'supported', requirement: 'moderator:read:followers'}
    ]
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'social',
    status: 'implemented',
    auth: 'meta-oauth',
    credentialGroup: null,
    scopes: ['instagram_basic'],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'posts', state: 'limited'},
      {id: 'insights', state: 'requires_scope', requirement: 'Meta app review and eligible account permissions'}
    ]
  },
  {
    id: 'kick',
    name: 'Kick',
    category: 'streaming',
    status: 'implemented',
    auth: 'oauth2-pkce',
    credentialGroup: null,
    scopes: ['user:read', 'channel:read'],
    capabilities: [
      {id: 'profile', state: 'unverified'},
      {id: 'channel', state: 'unverified'}
    ]
  },
  {
    id: 'facebook',
    name: 'Facebook Pages',
    category: 'social',
    status: 'planned',
    auth: 'meta-oauth',
    credentialGroup: null,
    scopes: [],
    capabilities: [
      {id: 'pages', state: 'planned'},
      {id: 'page_insights', state: 'planned'},
      {id: 'page_posts', state: 'planned'},
      {id: 'page_publishing', direction: 'write', state: 'planned'}
    ]
  },
  ...[
    ['youtube', 'YouTube', 'video'],
    ['bluesky', 'Bluesky', 'social'],
    ['x', 'X', 'social'],
    ['reddit', 'Reddit', 'community'],
    ['discord', 'Discord', 'community'],
    ['mastodon', 'Mastodon', 'social'],
    ['pinterest', 'Pinterest', 'social'],
    ['threads', 'Threads', 'social'],
    ['telegram', 'Telegram', 'community'],
    ['linkedin', 'LinkedIn', 'professional'],
    ['steam', 'Steam', 'gaming'],
    ['patreon', 'Patreon', 'creator']
  ].map(([id, name, category]) => ({
    id, name, category, status: 'planned', auth: 'not-configured', credentialGroup: null,
    scopes: [], capabilities: []
  }))
];

export const INTEGRATION_REGISTRY = Object.freeze(definitions.map(freezeRecord));
const byId = new Map(INTEGRATION_REGISTRY.map((provider) => [provider.id, provider]));

const ID = /^[a-z][a-z0-9-]{0,31}$/;
// Capability ids name data (audience_metrics, page_insights), so they also allow underscores.
const CAPABILITY_ID = /^[a-z][a-z0-9_-]{0,31}$/;
const CATEGORIES = new Set(['social', 'streaming', 'video', 'community', 'professional', 'gaming', 'creator', 'search', 'analytics', 'messaging', 'custom']);
const STATUSES = new Set(['implemented', 'planned', 'disabled']);
const AUTH = new Set(['oauth2', 'oauth2-pkce', 'meta-oauth', 'not-configured']);
const CAPABILITY_STATES = new Set(['supported', 'limited', 'requires_scope', 'unverified', 'planned', 'disabled']);
const DIRECTIONS = new Set(['read', 'write', 'trigger', 'deliver', 'inspect']);
const PROVIDER_FIELDS = new Set(['version', 'id', 'name', 'category', 'status', 'auth', 'credentialGroup', 'scopes', 'capabilities']);
const CAPABILITY_FIELDS = new Set(['id', 'state', 'requirement', 'direction']);

function assertSafeString(value, label, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new TypeError(`Invalid integration ${label}.`);
  }
}

/** Validate declarative provider metadata before accepting it from any internal caller. */
export function validateIntegrationDefinition(provider) {
  if (!provider || typeof provider !== 'object' || Array.isArray(provider)) throw new TypeError('Invalid integration definition.');
  for (const field of Object.keys(provider)) if (!PROVIDER_FIELDS.has(field)) throw new TypeError(`Unknown integration field: ${field}.`);
  if (typeof provider.id !== 'string' || !ID.test(provider.id)) throw new TypeError('Invalid integration id.');
  if (provider.version !== undefined && (!Number.isSafeInteger(provider.version) || provider.version < 1)) throw new TypeError('Invalid integration version.');
  assertSafeString(provider.name, 'name');
  if (!CATEGORIES.has(provider.category)) throw new TypeError('Invalid integration category.');
  if (!STATUSES.has(provider.status)) throw new TypeError('Invalid integration status.');
  if (!AUTH.has(provider.auth)) throw new TypeError('Invalid integration auth type.');
  if (provider.credentialGroup !== null && provider.credentialGroup !== undefined &&
      (typeof provider.credentialGroup !== 'string' || !ID.test(provider.credentialGroup))) {
    throw new TypeError('Invalid integration credential group.');
  }
  if (!Array.isArray(provider.scopes) || provider.scopes.length > 64 || new Set(provider.scopes).size !== provider.scopes.length || provider.scopes.some((scope) => typeof scope !== 'string' || !/^[A-Za-z0-9:._~/-]{1,200}$/.test(scope))) {
    throw new TypeError('Invalid integration scopes.');
  }
  if (!Array.isArray(provider.capabilities) || provider.capabilities.length > 64) throw new TypeError('Invalid integration capabilities.');
  const seen = new Set();
  for (const capability of provider.capabilities) {
    if (!capability || typeof capability !== 'object' || Object.keys(capability).some((field) => !CAPABILITY_FIELDS.has(field)) || !CAPABILITY_ID.test(capability.id ?? '') || !CAPABILITY_STATES.has(capability.state)) {
      throw new TypeError('Invalid integration capability.');
    }
    if (seen.has(capability.id)) throw new TypeError('Duplicate integration capability.');
    if (capability.direction !== undefined && !DIRECTIONS.has(capability.direction)) throw new TypeError('Invalid integration capability direction.');
    if (provider.status === 'planned' && !['planned','disabled'].includes(capability.state)) throw new TypeError('A planned integration cannot claim an available capability.');
    seen.add(capability.id);
    if (capability.requirement !== undefined) assertSafeString(capability.requirement, 'capability requirement');
  }
  // The allowlist above means endpoint, request, code and callback fields are rejected by default.
  return true;
}

const registryIds = new Set();
for (const provider of INTEGRATION_REGISTRY) {
  validateIntegrationDefinition(provider);
  if (registryIds.has(provider.id)) throw new TypeError(`Duplicate integration id: ${provider.id}.`);
  registryIds.add(provider.id);
}

export function getIntegration(id) {
  return typeof id === 'string' ? byId.get(id) ?? null : null;
}

export function listIntegrations({category, status} = {}) {
  return INTEGRATION_REGISTRY.filter((provider) =>
    (!category || provider.category === category) && (!status || provider.status === status)
  );
}

export function integrationCapability(id, capabilityId) {
  const provider = getIntegration(id);
  if (!provider || typeof capabilityId !== 'string') return null;
  return provider.capabilities.find((capability) => capability.id === capabilityId) ?? null;
}
