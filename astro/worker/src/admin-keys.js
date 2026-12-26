// The keys behind the console's Keys page (../admin), and signing in with Discord or Google.
//
// Keys holds the IDs and secrets other admin features need, entered by Sammy in the panel instead of
// on the Worker. Each value is sealed with ADMIN_GRANT_KEY (sealed.js) before it goes into
// ADMIN_GRANTS, a secret is never shown again once saved (only its last four characters), and a
// value set on the Worker itself still wins, so nothing configured there can be overridden here.
//
// Discord and Google are extra ways for Sammy to sign in, after the same Turnstile check as GitHub.
// Each is off until its client ID, client secret and Sammy's own account are saved here, and then
// only that one account gets in. Their sessions can't publish posts, which goes through GitHub.

import { seal, unseal } from './sealed.js';

// A PEM private key, as GitHub hands out (PKCS#1) or as PKCS#8. github-app.js reads both.
const PRIVATE_KEY = /^-----BEGIN (RSA )?PRIVATE KEY-----[A-Za-z0-9+/=\s]{200,6000}-----END (RSA )?PRIVATE KEY-----$/;

const SNOWFLAKE = /^\d{15,22}$/;
const SECRET = /^[A-Za-z0-9_.~-]{16,200}$/;

export const KEY_GROUPS = [
  {
    id: 'discord',
    title: 'Discord sign-in',
    intro: 'Lets you sign in to this panel with your Discord account. In the Discord Developer Portal, create an application, add the redirect below under OAuth2, and paste its client ID and secret here, with your own Discord user ID.',
    redirect: '/admin/callback/discord',
    console: 'https://discord.com/developers/applications',
    fields: [
      {name: 'DISCORD_CLIENT_ID', label: 'Client ID', pattern: SNOWFLAKE, hint: 'A long number, on the OAuth2 page.'},
      {name: 'DISCORD_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: SECRET, hint: 'From Reset Secret on the OAuth2 page.'},
      {name: 'DISCORD_ADMIN_ID', label: 'Your Discord user ID', pattern: SNOWFLAKE, hint: 'In Discord, turn on Developer Mode under Advanced, then right-click your name and choose Copy User ID. Only this account can sign in.'}
    ]
  },
  {
    id: 'google',
    title: 'Google sign-in',
    intro: 'Lets you sign in to this panel with your Google account. In Google Cloud, create an OAuth client ID for a web application, add the redirect below, and paste its client ID and secret here, with your Google email.',
    redirect: '/admin/callback/google',
    console: 'https://console.cloud.google.com/apis/credentials',
    fields: [
      {name: 'GOOGLE_CLIENT_ID', label: 'Client ID', pattern: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/, hint: 'Ends in .apps.googleusercontent.com.'},
      {name: 'GOOGLE_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: SECRET, hint: 'Shown when the client is created, usually starting GOCSPX-.'},
      {name: 'GOOGLE_ADMIN_EMAIL', label: 'Your Google email', pattern: /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,}$/, hint: 'Only this address, once Google has verified it, can sign in.'}
    ]
  },
  {
    id: 'google-analytics',
    title: 'Google search and analytics',
    intro: 'Connect a dedicated Google Cloud service account with read-only access to Search Console and optionally GA4. Enable the Search Console API, Google Analytics Data API and Google Analytics Admin API, grant the service account access to each property, then save its email and PKCS#8 private key here. The SEO page can discover accessible Search Console properties, inspect indexed URLs, review sitemap submissions and collect 90 days of performance and country/device data. This is independent of Google admin sign-in.',
    console: 'https://console.cloud.google.com/iam-admin/serviceaccounts',
    fields: [
      {name: 'GOOGLE_REPORTING_EMAIL', label: 'Service account email', pattern: /^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+\.gserviceaccount\.com$/i, hint: 'client_email from the service account JSON.'},
      {name: 'GOOGLE_REPORTING_PRIVATE_KEY', label: 'Service account private key', secret: true, multiline: true, file: '.pem', pattern: /^-----BEGIN PRIVATE KEY-----[A-Za-z0-9+/=\s]{200,6000}-----END PRIVATE KEY-----$/, hint: 'private_key from the service account JSON, with real line breaks, not literal backslash-n.'},
      {name: 'GOOGLE_SEARCH_PROPERTY', label: 'Search Console property', pattern: /^(?:sc-domain:[a-z0-9.-]+|https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/[^\s?#]*)$/i, hint: 'Exact property, e.g. sc-domain:akasammythepuppy.me or https://akasammythepuppy.me/.'},
      {name: 'GOOGLE_GA4_PROPERTY', label: 'GA4 numeric property ID (optional)', optional: true, pattern: /^\d{1,20}$/, hint: 'Numeric property ID, not the G- measurement ID.'}
    ]
  },
  {
    id: 'github-app',
    title: 'Scheduled publishing',
    intro: 'Lets the site publish scheduled posts by itself, every five minutes, with nobody signed in and no GitHub Actions. It uses the mello-zone-cms GitHub App: on the App’s settings page, note its App ID and generate a private key, then paste both here. The site asks GitHub for a token that works on this one repository, can only change its files, and expires within an hour.',
    console: 'https://github.com/settings/apps',
    fields: [
      {name: 'GITHUB_APP_ID', label: 'App ID', pattern: /^\d{3,12}$/, hint: 'A number near the top of the App’s General settings.'},
      {name: 'GITHUB_APP_PRIVATE_KEY', label: 'Private key', secret: true, multiline: true, file: '.pem', pattern: PRIVATE_KEY, hint: 'The whole .pem file GitHub downloads, from -----BEGIN to -----END. Paste it, or choose the file.'}
    ]
  },
  {
    id: 'platform-stats',
    title: 'Platform stats',
    intro: 'Lets the media kit and its content panels read YouTube’s public channel and video totals, every hour on the site’s own clock. In Google Cloud, enable the YouTube Data API v3, create an API key restricted to that API, and paste it here. Instagram, TikTok, Twitch and Kick use the connections on the Connections page instead.',
    console: 'https://console.cloud.google.com/apis/credentials',
    fields: [
      {name: 'YOUTUBE_API_KEY', label: 'YouTube Data API key', secret: true, pattern: /^AIza[0-9A-Za-z_-]{35}$/, hint: '39 characters starting AIza, shown on the Credentials page.'}
    ]
  },
  {
    id: 'cloudflare',
    title: 'Deploys',
    intro: 'Lets the Deploys page show what each Worker is running, start a build, roll back to an earlier version and purge the cache. In the Cloudflare dashboard, under My Profile, API Tokens, create a token of your own (Workers Builds refuses account-owned tokens) with these permissions: Account, Workers Scripts, Edit; Account, Workers Builds Configuration, Edit; Zone, Cache Purge, Purge, for akasammythepuppy.me only. Then paste it here with the account and zone IDs.',
    console: 'https://dash.cloudflare.com/profile/api-tokens',
    fields: [
      {name: 'CF_ACCOUNT_ID', label: 'Account ID', pattern: /^[0-9a-f]{32}$/, hint: '32 letters and digits, on any Workers page or the akasammythepuppy.me overview, under API.'},
      {name: 'CF_ZONE_ID', label: 'Zone ID for akasammythepuppy.me', pattern: /^[0-9a-f]{32}$/, hint: 'On the akasammythepuppy.me overview page, under API.'},
      {name: 'CF_API_TOKEN', label: 'API token', secret: true, pattern: /^[A-Za-z0-9_-]{30,200}$/, hint: 'Shown once when the token is created.'}
    ]
  },
  {
    id: 'web-analytics',
    title: 'Web Analytics reports',
    intro: 'Lets the Analytics page read the site’s Cloudflare Web Analytics figures (page views, visits, top pages, referrers and countries). It uses the account ID from the Deploys group. In the Cloudflare dashboard, under My Profile, API Tokens, create a token with Account, Account Analytics, Read, and paste it here with the site tag shown for akasammythepuppy.me under Web Analytics.',
    console: 'https://dash.cloudflare.com/profile/api-tokens',
    fields: [
      {name: 'CF_ANALYTICS_TOKEN', label: 'Analytics API token', secret: true, pattern: /^[A-Za-z0-9_-]{30,200}$/, hint: 'Shown once when the token is created. Read-only analytics is enough.'},
      {name: 'CF_WEB_ANALYTICS_SITE_TAG', label: 'Web Analytics site tag', pattern: /^[0-9a-f]{32}$/, hint: '32 letters and digits, in the site’s Web Analytics settings (the token in its snippet).'}
    ]
  },
  {
    id: 'draft-previews',
    title: 'Draft previews',
    intro: 'Lets the editor make signed preview links that show an unpublished draft to someone without a console sign-in, until the link expires. Paste a long random value, such as the output of openssl rand -base64 48. Changing or clearing it stops every preview link made with it.',
    fields: [
      {name: 'DRAFT_PREVIEW_KEY', label: 'Signing key', secret: true, pattern: /^[A-Za-z0-9+/=_-]{32,200}$/, hint: 'At least 32 letters, digits and + / = _ - characters. Never reuse another key.'}
    ]
  },
  {
    id: 'autopost',
    title: 'Autopost',
    intro: 'Lets the site’s clock send the week of text posts committed in src/data/autopost/ to Bluesky, X, Discord and Telegram, at the times written in each file. For Bluesky, open Settings, Privacy and security, App passwords, create one named Autopost and paste it here with your handle. X is optional: it needs a developer app with Read and Write access and a plan that allows posting, and is skipped until all four of its keys are saved. Discord needs one channel webhook, and Telegram a bot that is an administrator of your channel. Posts already sent are never sent again.',
    console: 'https://bsky.app/settings/app-passwords',
    fields: [
      {name: 'BLUESKY_IDENTIFIER', label: 'Bluesky handle', pattern: /^[a-z0-9][a-z0-9.-]{2,252}$/, hint: 'The handle you sign in with, such as akasammythepuppy.me.'},
      {name: 'BLUESKY_APP_PASSWORD', label: 'Bluesky app password', secret: true, pattern: /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/, hint: 'Four groups of four letters and digits, shown once when the app password is created. Never your account password.'},
      {name: 'X_API_KEY', label: 'X API key (consumer key)', secret: true, pattern: /^[A-Za-z0-9]{20,40}$/, hint: 'On the app’s Keys and tokens page in the X developer portal.'},
      {name: 'X_API_SECRET', label: 'X API key secret', secret: true, pattern: /^[A-Za-z0-9]{40,60}$/, hint: 'Shown with the API key.'},
      {name: 'X_ACCESS_TOKEN', label: 'X access token', secret: true, pattern: /^[0-9]+-[A-Za-z0-9]{20,60}$/, hint: 'Generate it after setting the app to Read and Write, so the token can post.'},
      {name: 'X_ACCESS_SECRET', label: 'X access token secret', secret: true, pattern: /^[A-Za-z0-9]{35,60}$/, hint: 'Shown with the access token.'},
      {name: 'DISCORD_AUTOPOST_WEBHOOK', label: 'Discord channel webhook', secret: true, pattern: /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d{15,25}\/[A-Za-z0-9_-]{50,100}$/, hint: 'In Discord: the announcement channel’s settings, Integrations, Webhooks, New Webhook, Copy Webhook URL. Anyone with this address can post in that channel, so it is kept sealed.'},
      {name: 'TELEGRAM_BOT_TOKEN', label: 'Telegram bot token', secret: true, pattern: /^\d{6,12}:[A-Za-z0-9_-]{30,50}$/, hint: 'From @BotFather (/newbot). Add the bot to your channel as an administrator allowed to post messages.'},
      {name: 'TELEGRAM_CHANNEL', label: 'Telegram channel', pattern: /^(?:@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{6,15})$/, hint: 'The public channel’s @username, such as @akasammythepuppy, or a private channel’s id starting -100.'}
    ]
  }
];
const FIELDS = new Map(KEY_GROUPS.flatMap((group) => group.fields.map((field) => [field.name, {...field, group: group.id}])));
const keyName = (name) => `config:${name}`;

/** A key's value: the Worker's own setting if it has one, otherwise what was saved here, or ''. */
export async function readKey(env, name) {
  if (env[name]) return String(env[name]);
  try {
    return (await unseal(env, await env.ADMIN_GRANTS.get(keyName(name))))?.value ?? '';
  } catch {
    return '';
  }
}

async function keyStates(env) {
  const states = {};
  for (const [name] of FIELDS) {
    let saved = null;
    try { saved = await unseal(env, await env.ADMIN_GRANTS.get(keyName(name))); } catch {}
    states[name] = {worker: Boolean(env[name]), value: saved?.value ?? '', at: saved?.at ?? null};
  }
  return states;
}

/**
 * Checks and saves one group's form. An empty secret field keeps what's saved; anything else must
 * look like the value it's for. Returns {message} or {error}.
 */
async function saveGroup(env, group, form) {
  const changes = [];
  for (const field of group.fields) {
    const typed = String(form.get(field.name) ?? '').trim();
    if (!typed && field.secret) continue;
    if (typed && !field.pattern.test(typed)) return {error: `${group.title}: that doesn’t look like a ${field.label.toLowerCase()}. ${field.hint}`};
    changes.push([field.name, typed]);
  }
  for (const [name, value] of changes) {
    if (value) await env.ADMIN_GRANTS.put(keyName(name), await seal(env, {value, at: new Date().toISOString()}));
    else await env.ADMIN_GRANTS.delete(keyName(name));
  }
  if (group.id === 'google-analytics' && changes.length) {
    for (const key of [
      'google-reporting:snapshot:v1',
      'google-reporting:snapshot:v2',
      'google-reporting:properties:v1',
      'google-reporting:property-selection:v1',
      'google-reporting:analytics-properties:v1',
      'google-reporting:analytics-property-selection:v1',
      'google-reporting:sitemaps:v1',
      'google-reporting:coverage:v1',
      'google-generative-ai:imports:v1'
    ]) await env.ADMIN_GRANTS.delete(key);
  }
  return {message: `${group.title}: saved.`};
}

async function clearGroup(env, group) {
  for (const field of group.fields) await env.ADMIN_GRANTS.delete(keyName(field.name));
  if (group.id === 'google-analytics') {
    for (const key of ['google-reporting:snapshot:v1', 'google-reporting:snapshot:v2', 'google-reporting:properties:v1', 'google-reporting:property-selection:v1', 'google-reporting:analytics-properties:v1', 'google-reporting:analytics-property-selection:v1', 'google-reporting:sitemaps:v1', 'google-reporting:coverage:v1', 'google-generative-ai:imports:v1']) await env.ADMIN_GRANTS.delete(key);
  }
  return {message: `${group.title}: cleared. It’s off until it’s set up again.`};
}

/** Each group as the console shows it: what is set and where from, a secret only by its last four. */
export async function keyGroups(env, origin) {
  const states = await keyStates(env);
  return KEY_GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    intro: group.intro,
    redirect: group.redirect ? new URL(group.redirect, origin).href : null,
    console: group.console,
    testable: group.id === 'github-app',
    ready: group.fields.every((field) => field.optional || states[field.name].worker || states[field.name].value),
    fields: group.fields.map((field) => {
      const state = states[field.name];
      return {
        name: field.name,
        label: field.label,
        hint: field.hint,
        secret: Boolean(field.secret),
        multiline: Boolean(field.multiline),
        file: field.file ?? null,
        worker: state.worker,
        // A value set on the Worker is never sent, and a secret only ever by its ending.
        value: field.secret || state.worker ? '' : state.value,
        ending: field.secret && state.value ? state.value.slice(-4) : null,
        savedAt: field.secret && state.value ? state.at : null
      };
    })
  }));
}

/** Saves (`values` by key name) or clears one group, for the console. Returns {message} or {error}. */
export async function changeKeys(env, groupId, action, values = {}) {
  const group = KEY_GROUPS.find((item) => item.id === groupId);
  if (!group) return {error: 'unknown_group'};
  if (action === 'clear') return clearGroup(env, group);
  return saveGroup(env, group, {get: (name) => (typeof values[name] === 'string' ? values[name] : '')});
}

// ---------------------------------------------------------------------------- signing in

export const SIGN_IN = {
  discord: {
    label: 'Discord',
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    scope: 'identify',
    keys: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_ADMIN_ID'],
    // Only the user ID is read, and it has to be Sammy's.
    async allowed(accessToken, admin) {
      const user = await fetch('https://discord.com/api/users/@me', {headers: {authorization: `Bearer ${accessToken}`}, signal: AbortSignal.timeout(15000)})
        .then((response) => (response.ok ? response.json() : {})).catch(() => ({}));
      return typeof user.id === 'string' && user.id === admin;
    }
  },
  google: {
    label: 'Google',
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'openid email',
    keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_ADMIN_EMAIL'],
    // The address has to be Sammy's and verified by Google.
    async allowed(accessToken, admin) {
      const user = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {headers: {authorization: `Bearer ${accessToken}`}, signal: AbortSignal.timeout(15000)})
        .then((response) => (response.ok ? response.json() : {})).catch(() => ({}));
      return user.email_verified === true && typeof user.email === 'string' && user.email.toLowerCase() === admin.toLowerCase();
    }
  }
};

/** The providers that are set up, as [id, label] pairs, for the sign-in buttons. */
export async function readyProviders(env) {
  const ready = [];
  for (const [id, provider] of Object.entries(SIGN_IN)) {
    const values = await Promise.all(provider.keys.map((name) => readKey(env, name)));
    if (values.every(Boolean)) ready.push([id, provider.label]);
  }
  return ready;
}

/** Where to send the browser to sign in with `id`, or null when it isn't set up. */
export async function signInUrl(env, id, origin, state) {
  const provider = SIGN_IN[id];
  const clientId = provider && await readKey(env, provider.keys[0]);
  if (!clientId) return null;
  const url = new URL(provider.authorize);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', new URL(`/admin/callback/${id}`, origin).href);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', provider.scope);
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', id === 'google' ? 'select_account' : 'consent');
  return url.href;
}

/**
 * Trades the code for a token and checks the account. Returns {ok: true}, or {error} saying why
 * not, never a credential.
 */
export async function finishSignIn(env, id, origin, code) {
  const provider = SIGN_IN[id];
  const [clientId, clientSecret, admin] = await Promise.all(provider.keys.map((name) => readKey(env, name)));
  if (!clientId || !clientSecret || !admin) return {error: `${provider.label} sign-in isn’t set up. Add its keys on the Keys page.`};
  let token = {};
  try {
    const response = await fetch(provider.token, {
      method: 'POST',
      headers: {'content-type': 'application/x-www-form-urlencoded', accept: 'application/json'},
      body: new URLSearchParams({client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code, redirect_uri: new URL(`/admin/callback/${id}`, origin).href}),
      signal: AbortSignal.timeout(15000)
    });
    token = await response.json().catch(() => ({}));
  } catch {
    return {error: `The site couldn’t reach ${provider.label}.`};
  }
  if (typeof token.access_token !== 'string') {
    const reason = String(token.error ?? 'no_token').replace(/[^a-z0-9_]/gi, '').slice(0, 60);
    return {error: `${provider.label} didn’t give a token (${reason}). Check the client ID, secret and redirect on the Keys page.`};
  }
  if (!await provider.allowed(token.access_token, admin)) return {forbidden: true};
  return {ok: true};
}
