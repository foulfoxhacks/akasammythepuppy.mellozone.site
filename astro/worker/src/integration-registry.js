// Declarative integration catalogue for Mello Zone Control.
//
// This module is intentionally metadata-only. It does not load code, fetch provider URLs, hold
// credentials, or infer that a provider capability is usable merely because a provider is listed.
// Runtime adapters and credential validation remain explicit, reviewed code in their own modules.

// The web hosts of each provider's public profiles, so an account on the Accounts page (records)
// can be matched to its integration. Kept apart from the definitions: it is about Sammy's public
// pages, not the provider's API, and nothing fetches these hosts.
const PROFILE_HOSTS = {
  tiktok: ['tiktok.com'], twitch: ['twitch.tv'], instagram: ['instagram.com'], kick: ['kick.com'],
  youtube: ['youtube.com', 'youtu.be'], bluesky: ['bsky.app'], github: ['github.com'], discord: ['discord.com', 'discord.gg'],
  facebook: ['facebook.com'], x: ['x.com', 'twitter.com'], threads: ['threads.net', 'threads.com'], reddit: ['reddit.com'],
  telegram: ['t.me', 'telegram.me'], linkedin: ['linkedin.com'], spotify: ['spotify.com'], pinterest: ['pinterest.com'],
  steam: ['steamcommunity.com', 'steampowered.com'], patreon: ['patreon.com']
};

const freezeRecord = (record) => Object.freeze({
  version: 1,
  ...record,
  hosts: Object.freeze([...(PROFILE_HOSTS[record.id] ?? [])]),
  capabilities: Object.freeze(record.capabilities.map((capability) => Object.freeze({direction: 'read', ...capability}))),
  ...(record.scopes ? {scopes: Object.freeze([...record.scopes])} : {})
});

// Display metadata (color, glyph, docs) is for the console's Platform Integrations page: a brand
// colour behind a short monogram (no third-party logo files), and the provider's developer docs.
// `connection` names the console OAuth connection (admin-connections.js PLATFORMS), `credentialGroup`
// the Keys page group, and `publicApi` marks a provider the site reads through a public API with no
// credential (social-feed.js). A provider is `implemented` only when one of the three backs it.
const definitions = [
  {
    id: 'tiktok', name: 'TikTok', category: 'social', status: 'implemented', auth: 'oauth2',
    connection: 'tiktok', credentialGroup: null, feed: true, color: '#010101', glyph: 'Tk', docs: 'https://developers.tiktok.com/doc/login-kit-web',
    scopes: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'posts', state: 'supported'},
      {id: 'audience_metrics', state: 'requires_scope', requirement: 'user.info.stats'}
    ]
  },
  {
    id: 'tiktokpost', name: 'TikTok posting', category: 'social', status: 'implemented', auth: 'oauth2',
    connection: 'tiktokpost', credentialGroup: null, color: '#010101', glyph: 'Tk', docs: 'https://developers.tiktok.com/doc/content-posting-api-reference-photo-post',
    scopes: ['user.info.basic', 'video.publish'],
    capabilities: [
      {id: 'publishing', state: 'limited', direction: 'write', requirement: 'private until TikTok audits the app'}
    ]
  },
  {
    id: 'twitch', name: 'Twitch', category: 'streaming', status: 'implemented', auth: 'oauth2',
    connection: 'twitch', credentialGroup: null, color: '#9146ff', glyph: 'Tw', docs: 'https://dev.twitch.tv/docs/authentication/',
    scopes: ['moderator:read:followers'],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'followers', state: 'supported', requirement: 'moderator:read:followers'},
      {id: 'live_alerts', state: 'supported', direction: 'trigger'}
    ]
  },
  {
    id: 'instagram', name: 'Instagram', category: 'social', status: 'implemented', auth: 'meta-oauth',
    connection: 'instagram', credentialGroup: null, feed: true, color: '#e4405f', glyph: 'Ig', docs: 'https://developers.facebook.com/docs/instagram-platform',
    scopes: ['instagram_basic', 'pages_show_list', 'pages_read_engagement'],
    capabilities: [
      // Unverified until the Sammy Site Social login (2026-12-25) has connected a live account.
      {id: 'profile', state: 'unverified', requirement: 'Connect Instagram once the account is a Creator account linked to the Facebook Page'},
      {id: 'posts', state: 'unverified', requirement: 'Read with the linked Page’s token; not yet tried against the live account'},
      {id: 'insights', state: 'requires_scope', requirement: 'Meta app review and eligible account permissions'}
    ]
  },
  {
    id: 'kick', name: 'Kick', category: 'streaming', status: 'implemented', auth: 'oauth2-pkce',
    connection: 'kick', credentialGroup: null, color: '#53fc18', glyph: 'K', docs: 'https://docs.kick.com/',
    scopes: ['user:read', 'channel:read'],
    capabilities: [
      {id: 'profile', state: 'unverified'},
      {id: 'channel', state: 'unverified'}
    ]
  },
  {
    id: 'youtube', name: 'YouTube', category: 'video', status: 'implemented', auth: 'api-key',
    connection: null, credentialGroup: 'platform-stats', publicApi: true, feed: true, color: '#ff0000', glyph: 'YT', docs: 'https://developers.google.com/youtube/v3',
    scopes: [],
    capabilities: [
      {id: 'posts', state: 'supported'},
      // Supported once the key is saved: the console resolves needsKey against the Keys page.
      {id: 'statistics', state: 'requires_scope', requirement: 'A YouTube Data API key on the Keys page', needsKey: 'YOUTUBE_API_KEY'}
    ]
  },
  {
    id: 'bluesky', name: 'Bluesky', category: 'social', status: 'implemented', auth: 'public-api',
    connection: null, credentialGroup: 'autopost', publicApi: true, feed: true, color: '#0085ff', glyph: 'Bs', docs: 'https://docs.bsky.app/',
    scopes: [],
    capabilities: [
      {id: 'profile', state: 'supported'},
      {id: 'posts', state: 'supported'},
      {id: 'publishing', state: 'supported', direction: 'write'}
    ]
  },
  {
    id: 'github', name: 'GitHub', category: 'developer', status: 'implemented', auth: 'github-app',
    connection: null, credentialGroup: 'github-app', color: '#24292f', glyph: 'GH', docs: 'https://docs.github.com/en/apps',
    scopes: [],
    capabilities: [
      {id: 'repository_sync', state: 'supported', direction: 'write'},
      {id: 'scheduled_publishing', state: 'supported', direction: 'write'},
      {id: 'webhook_ingestion', state: 'supported', direction: 'trigger'}
    ]
  },
  {
    id: 'google', name: 'Google', category: 'identity', status: 'implemented', auth: 'oidc',
    connection: null, credentialGroup: 'google', color: '#4285f4', glyph: 'G', docs: 'https://developers.google.com/identity/openid-connect/openid-connect',
    scopes: ['openid', 'email'],
    capabilities: [
      {id: 'sign_in', state: 'supported'}
    ]
  },
  {
    id: 'google-reporting', name: 'Google Search Console and Analytics', category: 'analytics', status: 'implemented', auth: 'service-account',
    connection: null, credentialGroup: 'google-analytics', color: '#4285f4', glyph: 'G', docs: 'https://developers.google.com/webmaster-tools',
    scopes: ['https://www.googleapis.com/auth/webmasters.readonly','https://www.googleapis.com/auth/analytics.readonly'],
    capabilities: [
      {id: 'search_console', state: 'supported', requirement: 'Authorized Search Console property and enabled API'},
      {id: 'property_discovery', state: 'supported'},
      {id: 'ga4_reporting', state: 'supported', requirement: 'Optional authorized GA4 property and enabled Data API'},
      {id: 'historical_reporting', state: 'supported', requirement: '90-day Search Console and GA4 history'},
      {id: 'geo_reporting', state: 'supported', requirement: 'Country and device breakdowns; not AI citation data'},
      {id: 'url_inspection', state: 'supported', requirement: 'Google index inspection; not a live URL test or indexing request'},
      {id: 'sitemap_inventory', state: 'supported', requirement: 'Read-only submitted sitemap inventory'},
      {id: 'sitemap_write', direction: 'write', state: 'planned', requirement: 'Requires the broader webmasters scope and an explicit opt-in'}
    ]
  },
  {
    id: 'discord', name: 'Discord', category: 'community', status: 'implemented', auth: 'oauth2',
    connection: null, credentialGroup: 'discord', color: '#5865f2', glyph: 'D', docs: 'https://discord.com/developers/docs/topics/oauth2',
    scopes: ['identify'],
    capabilities: [
      {id: 'sign_in', state: 'supported'},
      {id: 'notifications', state: 'supported', direction: 'deliver', requirement: 'A Discord webhook channel on the Webhooks page'},
      {id: 'publishing', state: 'supported', direction: 'write', requirement: 'Autopost: a channel webhook on the Keys page'}
    ]
  },
  {
    id: 'telegram', name: 'Telegram', category: 'messaging', status: 'implemented', auth: 'bot-token',
    connection: null, credentialGroup: 'autopost', color: '#26a5e4', glyph: 'Tg', docs: 'https://core.telegram.org/bots/api', scopes: [],
    capabilities: [
      {id: 'publishing', state: 'supported', direction: 'write', requirement: 'Autopost: a bot token and the channel on the Keys page; the bot must be a channel administrator'}
    ]
  },
  {
    id: 'facebook', name: 'Facebook Pages', category: 'social', status: 'implemented', auth: 'meta-oauth',
    connection: 'facebook', credentialGroup: null, feed: true, color: '#1877f2', glyph: 'f', docs: 'https://developers.facebook.com/docs/pages-api',
    scopes: ['public_profile'],
    capabilities: [
      {id: 'profile', state: 'unverified'},
      {id: 'posts', state: 'unverified', requirement: 'Read with the Page token the Instagram connection keeps; not yet tried against the live Page'},
      {id: 'page_insights', state: 'planned'},
      {id: 'page_publishing', direction: 'write', state: 'planned', requirement: 'pages_manage_posts after Meta app review'}
    ]
  },
  ...[
    ['x', 'X', 'social', '#000000', 'X', 'oauth2-pkce', 'https://docs.x.com/'],
    ['threads', 'Threads', 'social', '#000000', '@', 'meta-oauth', 'https://developers.facebook.com/docs/threads'],
    ['mastodon', 'Mastodon', 'social', '#6364ff', 'M', 'oauth2', 'https://docs.joinmastodon.org/client/token/'],
    ['reddit', 'Reddit', 'community', '#ff4500', 'R', 'oauth2', 'https://github.com/reddit-archive/reddit/wiki/OAuth2'],
    ['microsoft', 'Microsoft', 'identity', '#00a4ef', 'Ms', 'oidc', 'https://learn.microsoft.com/entra/identity-platform/'],
    ['linkedin', 'LinkedIn', 'professional', '#0a66c2', 'in', 'oauth2', 'https://learn.microsoft.com/linkedin/shared/authentication/authentication'],
    ['spotify', 'Spotify', 'media', '#1db954', 'Sp', 'oauth2-pkce', 'https://developer.spotify.com/documentation/web-api'],
    ['pinterest', 'Pinterest', 'social', '#e60023', 'P', 'oauth2', 'https://developers.pinterest.com/docs/'],
    ['steam', 'Steam', 'gaming', '#1b2838', 'St', 'api-key', 'https://partner.steamgames.com/doc/webapi_overview'],
    ['patreon', 'Patreon', 'creator', '#ff424d', 'Pt', 'oauth2', 'https://docs.patreon.com/'],
    ['custom-oauth', 'Custom OAuth provider', 'custom', '#6b7280', '+', 'oauth2', null],
    ['custom-oidc', 'Custom OpenID Connect', 'custom', '#6b7280', '+', 'oidc', null],
    ['custom-api', 'Custom API integration', 'custom', '#6b7280', '+', 'api-key', null]
  ].map(([id, name, category, color, glyph, auth, docs]) => ({
    id, name, category, status: 'planned', auth, connection: null, credentialGroup: null, color, glyph, ...(docs ? {docs} : {}),
    scopes: [], capabilities: []
  }))
];

export const INTEGRATION_REGISTRY = Object.freeze(definitions.map(freezeRecord));
const byId = new Map(INTEGRATION_REGISTRY.map((provider) => [provider.id, provider]));

const ID = /^[a-z][a-z0-9-]{0,31}$/;
// Capability ids name data (audience_metrics, page_insights), so they also allow underscores.
const CAPABILITY_ID = /^[a-z][a-z0-9_-]{0,31}$/;
const CATEGORIES = new Set(['social', 'streaming', 'video', 'community', 'professional', 'gaming', 'creator', 'search', 'analytics', 'messaging', 'developer', 'identity', 'media', 'custom']);
const STATUSES = new Set(['implemented', 'planned', 'disabled']);
const AUTH = new Set(['oauth2', 'oauth2-pkce', 'meta-oauth', 'oidc', 'github-app', 'service-account', 'api-key', 'bot-token', 'public-api', 'not-configured']);
const CAPABILITY_STATES = new Set(['supported', 'limited', 'requires_scope', 'unverified', 'planned', 'disabled']);
const DIRECTIONS = new Set(['read', 'write', 'trigger', 'deliver', 'inspect']);
const PROVIDER_FIELDS = new Set(['version', 'id', 'name', 'category', 'status', 'auth', 'credentialGroup', 'connection', 'publicApi', 'feed', 'color', 'glyph', 'docs', 'hosts', 'scopes', 'capabilities']);
const CAPABILITY_FIELDS = new Set(['id', 'state', 'requirement', 'direction', 'needsKey']);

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
  if (provider.connection !== null && provider.connection !== undefined && (typeof provider.connection !== 'string' || !ID.test(provider.connection))) {
    throw new TypeError('Invalid integration connection.');
  }
  for (const flag of ['publicApi', 'feed']) if (provider[flag] !== undefined && typeof provider[flag] !== 'boolean') throw new TypeError(`Invalid integration ${flag}.`);
  if (provider.color !== undefined && !/^#[0-9a-f]{6}$/.test(provider.color)) throw new TypeError('Invalid integration color.');
  if (provider.glyph !== undefined && (typeof provider.glyph !== 'string' || !/^[A-Za-z@+]{1,2}$/.test(provider.glyph))) throw new TypeError('Invalid integration glyph.');
  // A link to the provider's developer documentation, for people; nothing fetches it.
  if (provider.docs !== undefined) {
    let docs;
    try { docs = new URL(provider.docs); } catch { throw new TypeError('Invalid integration docs link.'); }
    if (docs.protocol !== 'https:' || docs.username || docs.password || docs.port || provider.docs.length > 200) throw new TypeError('Invalid integration docs link.');
  }
  if (provider.hosts !== undefined && (!Array.isArray(provider.hosts) || provider.hosts.length > 8 ||
      provider.hosts.some((host) => typeof host !== 'string' || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host) || host.length > 60))) {
    throw new TypeError('Invalid integration hosts.');
  }
  if (provider.status === 'implemented' && !provider.connection && !provider.credentialGroup && provider.publicApi !== true) {
    throw new TypeError('An implemented integration needs a connection, a credential group or a public API.');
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
    if (capability.needsKey !== undefined && !(capability.state === 'requires_scope' && /^[A-Z][A-Z0-9_]{2,63}$/.test(capability.needsKey))) throw new TypeError('needsKey names a key, on a capability that waits for one.');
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

const hostOwners = new Map();
for (const provider of INTEGRATION_REGISTRY) for (const host of provider.hosts) {
  if (hostOwners.has(host)) throw new TypeError(`Profile host ${host} belongs to two integrations.`);
  hostOwners.set(host, provider);
}

/** The integration a public profile URL belongs to (https only, by host or a subdomain), or null. */
export function integrationForUrl(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const parts = url.hostname.toLowerCase().split('.');
  for (let index = 0; index < parts.length - 1; index += 1) {
    const owner = hostOwners.get(parts.slice(index).join('.'));
    if (owner) return owner;
  }
  return null;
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
