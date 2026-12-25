// The read model behind the console's Platform Integrations page (pages/admin/integrations.astro)
// and its export. It joins the provider registry (astro/worker/src/integration-registry.js) with
// what the site Worker reports: each OAuth grant's state (/connections), each Keys group's fields
// (/keys, a secret only by its last four characters) and the social feed's sources (/social).
// Nothing here stores or receives a credential value: a secret is "set", "a Worker secret" or its
// ending, and the export carries none of those.

import { INTEGRATION_REGISTRY, integrationForUrl } from '../../../astro/worker/src/integration-registry.js';
import ACCOUNT_RECORDS from '../../../astro/src/data/accounts.json';

export const SITE = 'https://akasammythepuppy.me';
export const AUTH_LABELS = {
  'oauth2': 'OAuth 2.0', 'oauth2-pkce': 'OAuth 2.0 with PKCE', 'meta-oauth': 'Meta login', 'oidc': 'OpenID Connect',
  'github-app': 'GitHub App', 'service-account': 'Service account', 'api-key': 'API key', 'bot-token': 'Bot token', 'public-api': 'Public API, no credential', 'not-configured': 'Not set up'
};
export const CATEGORY_LABELS = {
  social: 'Social', streaming: 'Streaming', video: 'Video', community: 'Community', professional: 'Professional', gaming: 'Gaming',
  creator: 'Creator', search: 'Search', analytics: 'Analytics', messaging: 'Messaging', developer: 'Developer', identity: 'Sign-in', media: 'Media', custom: 'Custom'
};
export const CAPABILITY_LABELS = {
  supported: ['Supported', 'ok'], limited: ['Limited', 'warn'], requires_scope: ['Needs permission', 'warn'], unverified: ['Unverified', 'warn'],
  planned: ['Planned', ''], disabled: ['Disabled', '']
};
// Lifecycle states (provider-management.md §3), each with its label and tone.
export const STATES = {
  connected: ['Connected', 'ok'], configured: ['Configured', 'ok'], public: ['Public API', 'ok'], expiring: ['Expiring', 'warn'],
  degraded: ['Degraded', 'warn'], 'needs-credentials': ['Needs credentials', 'warn'], 'not-connected': ['Not connected', ''],
  expired: ['Expired', 'bad'], unreadable: ['Unreadable', 'bad'], unknown: ['Unknown', ''], planned: ['Planned', ''], disabled: ['Disabled', '']
};
const GRANT_STATES = new Set(['connected', 'expiring', 'expired', 'unreadable']);

/** Black or white text, whichever reads better on the brand colour (WCAG relative luminance). */
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#111111' : '#ffffff';
}

/** First four and last four characters of an identifier, so it can be recognised but not copied whole. */
export const mask = (value) => (value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value);

function credentialSummary(group) {
  if (!group) return { client: null, secret: null, fields: [] };
  // Only a field the site Worker marks non-secret ever shows a value, and then masked; anything else
  // is a secret, shown by its last four at most.
  const fields = group.fields.map((field) => {
    const secret = field.secret !== false;
    const ending = typeof field.ending === 'string' && /^[\x21-\x7e]{1,4}$/.test(field.ending) ? field.ending : null;
    const value = !secret && typeof field.value === 'string' ? field.value : '';
    return {
      name: String(field.name ?? ''), label: String(field.label ?? field.name ?? 'Credential'), secret,
      state: field.worker ? 'worker' : secret ? (field.ending ? 'set' : 'missing') : (value ? 'set' : 'missing'),
      shown: field.worker ? (secret ? 'Worker secret' : 'Worker setting') : secret ? (field.ending ? (ending ? `•••• ${ending}` : 'Set') : 'Not set') : (value ? mask(value) : 'Not set')
    };
  });
  const client = fields.find((field) => !field.secret && /(CLIENT_ID|APP_ID|ACCOUNT_ID)$/.test(field.name)) ?? null;
  const secret = fields.find((field) => field.secret) ?? null;
  return { client, secret, fields };
}

/** One row per registry provider, with its lifecycle state, credentials, callbacks and site visibility. */
/** The public accounts (astro/src/data/accounts.json, as of this build) matched to an integration by URL. */
export function accountsByIntegration(records = ACCOUNT_RECORDS) {
  const byId = new Map();
  for (const account of Array.isArray(records) ? records : []) {
    const integration = integrationForUrl(account?.url);
    if (!integration) continue;
    if (!byId.has(integration.id)) byId.set(integration.id, []);
    byId.get(integration.id).push({ handle: String(account.handle ?? ''), url: String(account.url), status: String(account.status ?? ''), platform: String(account.platform ?? '') });
  }
  return byId;
}

export function integrationRows({ connections = null, keys = null, social = null, checks = null, accounts = accountsByIntegration() } = {}) {
  const grants = new Map((connections ?? []).map((item) => [item.id, item]));
  const groups = new Map((keys ?? []).map((group) => [group.id, group]));
  const off = new Set(social?.platformsHidden ?? []);
  return INTEGRATION_REGISTRY.map((provider) => {
    const grant = provider.connection ? grants.get(provider.connection) ?? null : null;
    const group = provider.credentialGroup ? groups.get(provider.credentialGroup) ?? null : null;
    const source = provider.feed ? social?.sources?.[provider.id] ?? null : null;
    const credentials = credentialSummary(group);
    let state;
    if (provider.status === 'planned') state = 'planned';
    else if (provider.status === 'disabled') state = 'disabled';
    else if (provider.connection) state = !connections ? 'unknown' : GRANT_STATES.has(grant?.state) ? grant.state : 'not-connected';
    else if (provider.publicApi) state = 'public';
    else state = !keys ? 'unknown' : group?.ready ? 'configured' : 'needs-credentials';
    let problem = null;
    if (source?.configured && source.ok === false && ['connected', 'expiring', 'public', 'configured'].includes(state)) {
      state = 'degraded';
      problem = source.error ?? 'The last refresh failed.';
    }
    const callbacks = [];
    if (provider.connection) callbacks.push({ label: 'OAuth redirect URI', url: `${SITE}/admin/oauth/${provider.connection}/callback` });
    if (group?.redirect) callbacks.push({ label: 'Sign-in redirect URI', url: group.redirect });
    if (provider.id === 'github') callbacks.push({ label: 'Webhook payload URL', url: `${SITE}/api/hooks/github` });
    if (provider.id === 'twitch') callbacks.push({ label: 'EventSub callback', url: `${SITE}/api/twitch/eventsub` });
    // On the site: only the social feed's platforms, and only when linked and not switched off.
    const site = provider.feed ? {
      off: off.has(provider.id),
      linked: source ? source.configured === true : null,
      shown: source ? (typeof source.shown === 'boolean' ? source.shown : source.configured === true) && !off.has(provider.id) : false
    } : null;
    // Every implemented provider has a Test button (astro/worker/src/provider-tests.js, whose tests
    // check the two lists agree); its newest run comes from /integrations/checks.
    const testable = provider.status === 'implemented';
    const run = testable ? checks?.[provider.id] : null;
    const lastTest = run && Array.isArray(run.checks) ? { at: run.at, ok: run.ok === true, checks: run.checks } : null;
    // A capability that waits on a key is supported once that key is saved; the rest are as registered.
    const saved = (name) => credentials.fields.some((field) => field.name === name && field.state !== 'missing');
    const capabilities = provider.capabilities.map((capability) => (capability.needsKey && keys && saved(capability.needsKey)
      ? { ...capability, state: 'supported', requirement: undefined }
      : capability));
    return { provider, state, grant, group, credentials, callbacks, site, source, problem, testable, lastTest, capabilities, accounts: accounts.get(provider.id) ?? [] };
  });
}

/** What needs a look, most serious first: the recommendations panel. */
export function recommendations(rows, { keysKnown = true } = {}) {
  const items = [];
  for (const row of rows) {
    const { provider, state, credentials, site } = row;
    const name = provider.name;
    if (state === 'expired' || state === 'unreadable') items.push({ tone: 'bad', id: provider.id, text: `${name}: the connection has ${state === 'expired' ? 'expired' : 'become unreadable'}. Reconnect it.` });
    else if (state === 'expiring') items.push({ tone: 'warn', id: provider.id, text: `${name}: the connection expires soon. Reconnect it before it lapses.` });
    else if (state === 'degraded') items.push({ tone: 'warn', id: provider.id, text: `${name}: the last refresh failed (${String(row.problem).slice(0, 120)}).` });
    else if (state === 'needs-credentials') {
      const missing = credentials.fields.filter((field) => field.state === 'missing' && field.name).map((field) => field.label);
      items.push({ tone: 'warn', id: provider.id, text: `${name}: credentials are missing${missing.length ? ` (${missing.join(', ')})` : ''}. Add them on the Keys page.` });
    }
    if (row.lastTest && !row.lastTest.ok) {
      const failed = row.lastTest.checks.find((check) => check.status === 'fail');
      items.push({ tone: 'warn', id: provider.id, text: `${name}: the last test failed${failed ? ` at ${failed.id} (${String(failed.detail).slice(0, 120)})` : ''}.` });
    }
    if (site && site.linked === false && !site.off && provider.status === 'implemented') items.push({ tone: 'info', id: provider.id, text: `${name} isn’t linked, so it’s hidden on the Social page and the home feed. Connect it to show it.` });
    if (site?.off) items.push({ tone: 'info', id: provider.id, text: `${name} is switched off on the site.` });
    if (keysKnown && provider.id === 'youtube' && credentials.secret?.state === 'missing') items.push({ tone: 'info', id: provider.id, text: 'YouTube: add a Data API key on the Keys page to collect channel statistics; posts keep coming from the public feed.' });
    if (row.grant && row.grant.proven === false && state !== 'not-connected') items.push({ tone: 'info', id: provider.id, text: `${name}: its endpoints are not yet confirmed against a live account.` });
  }
  // Platforms Sammy has an official account on but no integration for yet: one line, not one each.
  const waiting = rows.filter((row) => row.provider.status === 'planned' && row.accounts.some((account) => account.status === 'official')).map((row) => row.provider.name);
  if (waiting.length) items.push({ tone: 'info', id: null, text: `Listed on the Accounts page but not integrated yet: ${waiting.join(', ')}.` });
  const order = { bad: 0, warn: 1, info: 2 };
  return items.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** The sanitized configuration template: registry metadata and non-secret state, no credential. */
export function exportTemplate(rows, now = new Date()) {
  return {
    version: 1,
    exportedAt: now.toISOString(),
    note: 'Sanitized: no client IDs, secrets, tokens or grants. Credentials are entered on the Keys and Connections pages.',
    integrations: rows.map(({ provider, state, callbacks, site, credentials, capabilities = provider.capabilities }) => ({
      id: provider.id, name: provider.name, category: provider.category, status: provider.status, auth: provider.auth,
      state, scopes: [...provider.scopes],
      capabilities: capabilities.map(({ id, state: capability, direction, requirement }) => ({ id, state: capability, direction, ...(requirement ? { requirement } : {}) })),
      callbacks: callbacks.map(({ label, url }) => ({ label, url })),
      credentialFields: credentials.fields.map(({ name, label, secret, state: field }) => ({ name, label, secret, configured: field !== 'missing' })),
      ...(site ? { site: { shown: site.shown, switchedOff: site.off } } : {})
    }))
  };
}
