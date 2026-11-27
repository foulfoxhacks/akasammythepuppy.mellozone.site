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

const OAUTH_ID = /^[A-Za-z0-9._~-]{3,200}$/;
const OAUTH_SECRET = /^[\x21-\x7E]{8,200}$/;
const META_ID = /^\d{5,22}$/;
const PLATFORM_KEY_GROUPS = [
  {
    id: 'platform-tiktok', provider: true, title: 'TikTok API credentials',
    intro: 'TikTok developer app credentials used by the existing TikTok connection. Worker secrets take priority over values saved here.',
    console: 'https://developers.tiktok.com/',
    fields: [
      {name: 'TIKTOK_CLIENT_KEY', label: 'Client key', pattern: OAUTH_ID, hint: 'The client key from your TikTok developer app.'},
      {name: 'TIKTOK_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'The client secret from the same TikTok app.'}
    ]
  },
  {
    id: 'platform-twitch', provider: true, title: 'Twitch API credentials',
    intro: 'Twitch application credentials used by the existing Twitch connection.',
    console: 'https://dev.twitch.tv/console/apps',
    fields: [
      {name: 'TWITCH_CLIENT_ID', label: 'Client ID', pattern: OAUTH_ID, hint: 'The Client ID from your Twitch application.'},
      {name: 'TWITCH_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'The Client Secret from the same Twitch application.'}
    ]
  },
  {
    id: 'platform-instagram', provider: true, title: 'Instagram / Meta credentials',
    intro: 'Meta app credentials and Facebook Login for Business configuration used by the existing Instagram connection. These are separate from Facebook Pages permissions.',
    console: 'https://developers.facebook.com/apps/',
    fields: [
      {name: 'INSTAGRAM_CLIENT_ID', label: 'Meta App ID', pattern: META_ID, hint: 'The App ID for the Meta app used by Instagram.'},
      {name: 'INSTAGRAM_CLIENT_SECRET', label: 'Meta App secret', secret: true, pattern: OAUTH_SECRET, hint: 'The App secret for the same Meta app.'},
      {name: 'INSTAGRAM_LOGIN_CONFIG_ID', label: 'Login configuration ID', pattern: /^\d{5,22}$/, hint: 'The Facebook Login for Business configuration ID.'}
    ]
  },
  {
    id: 'platform-kick', provider: true, title: 'Kick API credentials',
    intro: 'Kick application credentials used by the existing Kick connection. Its endpoint and capability verification remains a separate task.',
    console: 'https://dev.kick.com/',
    fields: [
      {name: 'KICK_CLIENT_ID', label: 'Client ID', pattern: OAUTH_ID, hint: 'The Client ID from your Kick application.'},
      {name: 'KICK_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'The Client Secret from the same Kick application.'}
    ]
  },
  {
    id: 'platform-facebook', provider: true, title: 'Facebook Pages credentials',
    intro: 'Meta app credentials for the Facebook Pages integration. Saving these does not connect a Page; Page selection, consent, permission verification and token storage are implemented in the next Facebook milestone.',
    console: 'https://developers.facebook.com/apps/',
    fields: [
      {name: 'FACEBOOK_APP_ID', label: 'Facebook App ID', pattern: META_ID, hint: 'The Meta App ID that will own the Facebook Pages integration.'},
      {name: 'FACEBOOK_APP_SECRET', label: 'Facebook App secret', secret: true, pattern: OAUTH_SECRET, hint: 'The App secret for that Meta app.'}
      ,{name: 'FACEBOOK_PAGE_ID', label: 'Facebook Page ID', pattern: /^\\d{5,22}$/, hint: 'The numeric ID of the Page this integration should manage. Page access is verified after consent.'}
    ]
  },
  ...[
    ['youtube', 'YouTube', 'https://console.cloud.google.com/apis/credentials', [
      {name: 'YOUTUBE_CLIENT_ID', label: 'OAuth Client ID', pattern: OAUTH_ID, hint: 'Google OAuth client ID for the YouTube integration.'},
      {name: 'YOUTUBE_CLIENT_SECRET', label: 'OAuth Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'Google OAuth client secret for the YouTube integration.'}
    ]],
    ['x', 'X', 'https://developer.x.com/en/portal/dashboard', [
      {name: 'X_CLIENT_ID', label: 'OAuth 2 Client ID', pattern: OAUTH_ID, hint: 'Client ID for the X OAuth 2 app.'},
      {name: 'X_CLIENT_SECRET', label: 'OAuth 2 Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'Client secret for the X OAuth 2 app.'}
    ]],
    ['reddit', 'Reddit', 'https://www.reddit.com/prefs/apps', [
      {name: 'REDDIT_CLIENT_ID', label: 'App ID', pattern: OAUTH_ID, hint: 'The Reddit application ID.'},
      {name: 'REDDIT_CLIENT_SECRET', label: 'App secret', secret: true, pattern: OAUTH_SECRET, hint: 'The Reddit application secret.'}
    ]],
    ['discord', 'Discord bot / community', 'https://discord.com/developers/applications', [
      {name: 'DISCORD_BOT_CLIENT_ID', label: 'Bot application ID', pattern: META_ID, hint: 'Separate from the Discord admin sign-in client.'},
      {name: 'DISCORD_BOT_CLIENT_SECRET', label: 'Bot client secret', secret: true, pattern: OAUTH_SECRET, hint: 'Separate from the Discord admin sign-in secret.'}
    ]],
    ['mastodon', 'Mastodon', 'https://joinmastodon.org/', [
      {name: 'MASTODON_CLIENT_ID', label: 'Client ID', pattern: OAUTH_ID, hint: 'OAuth client ID registered with your chosen Mastodon instance.'},
      {name: 'MASTODON_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'OAuth client secret for that instance.'}
    ]],
    ['pinterest', 'Pinterest', 'https://developers.pinterest.com/', [
      {name: 'PINTEREST_CLIENT_ID', label: 'App ID', pattern: OAUTH_ID, hint: 'Pinterest developer app ID.'},
      {name: 'PINTEREST_CLIENT_SECRET', label: 'App secret', secret: true, pattern: OAUTH_SECRET, hint: 'Pinterest developer app secret.'}
    ]],
    ['threads', 'Threads', 'https://developers.facebook.com/', [
      {name: 'THREADS_APP_ID', label: 'Threads App ID', pattern: META_ID, hint: 'Meta App ID configured for Threads API access.'},
      {name: 'THREADS_APP_SECRET', label: 'Threads App secret', secret: true, pattern: OAUTH_SECRET, hint: 'App secret for the Threads integration.'}
    ]],
    ['telegram', 'Telegram', 'https://my.telegram.org/', [
      {name: 'TELEGRAM_BOT_TOKEN', label: 'Bot token', secret: true, pattern: /^\d{5,15}:[A-Za-z0-9_-]{30,100}$/, hint: 'Token issued by BotFather.'}
    ]],
    ['linkedin', 'LinkedIn', 'https://www.linkedin.com/developers/apps', [
      {name: 'LINKEDIN_CLIENT_ID', label: 'Client ID', pattern: OAUTH_ID, hint: 'LinkedIn developer app client ID.'},
      {name: 'LINKEDIN_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'LinkedIn developer app client secret.'}
    ]],
    ['steam', 'Steam', 'https://steamcommunity.com/dev/apikey', [
      {name: 'STEAM_WEB_API_KEY', label: 'Web API key', secret: true, pattern: /^[A-Fa-f0-9]{32}$/, hint: 'Steam Web API key.'}
    ]],
    ['patreon', 'Patreon', 'https://www.patreon.com/portal/registration/register-clients', [
      {name: 'PATREON_CLIENT_ID', label: 'Client ID', pattern: OAUTH_ID, hint: 'Patreon OAuth client ID.'},
      {name: 'PATREON_CLIENT_SECRET', label: 'Client secret', secret: true, pattern: OAUTH_SECRET, hint: 'Patreon OAuth client secret.'}
    ]],
    ['bluesky', 'Bluesky', 'https://bsky.app/settings/app-passwords', [
      {name: 'BLUESKY_HANDLE', label: 'Account handle', pattern: /^[A-Za-z0-9.-]{3,253}$/, hint: 'Your Bluesky handle, without an @ sign.'},
      {name: 'BLUESKY_APP_PASSWORD', label: 'App password', secret: true, pattern: /^[A-Za-z0-9-]{8,64}$/, hint: 'Use a dedicated app password, not your account password.'}
    ]]
  ].map(([id, title, consoleUrl, fields]) => ({
    id: `platform-${id}`, provider: true, title: `${title} credentials`,
    intro: `Credentials reserved for the ${title} integration. Saving them does not enable an adapter until its provider-specific OAuth, scope and identity checks are implemented.`,
    console: consoleUrl, fields
  }))
];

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
    id: 'github-app',
    title: 'Scheduled publishing',
    intro: 'Lets the site publish scheduled posts by itself, every five minutes, with nobody signed in and no GitHub Actions. It uses the mello-zone-cms GitHub App: on the App’s settings page, note its App ID and generate a private key, then paste both here. The site asks GitHub for a token that works on this one repository, can only change its files, and expires within an hour.',
    console: 'https://github.com/settings/apps',
    fields: [
      {name: 'GITHUB_APP_ID', label: 'App ID', pattern: /^\d{3,12}$/, hint: 'A number near the top of the App’s General settings.'},
      {name: 'GITHUB_APP_PRIVATE_KEY', label: 'Private key', secret: true, multiline: true, file: '.pem', pattern: PRIVATE_KEY, hint: 'The whole .pem file GitHub downloads, from -----BEGIN to -----END. Paste it, or choose the file.'}
    ]
  },
  ...PLATFORM_KEY_GROUPS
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
  return {message: `${group.title}: saved.`};
}

async function clearGroup(env, group) {
  for (const field of group.fields) await env.ADMIN_GRANTS.delete(keyName(field.name));
  return {message: `${group.title}: cleared. It’s off until it’s set up again.`};
}

/** Each group as the console shows it: what is set and where from, a secret only by its last four. */
export async function keyGroups(env, origin) {
  const states = await keyStates(env);
  return KEY_GROUPS.map((group) => ({
    id: group.id,
    provider: Boolean(group.provider),
    title: group.title,
    intro: group.intro,
    redirect: group.redirect ? new URL(group.redirect, origin).href : null,
    console: group.console,
    testable: group.id === 'github-app',
    ready: group.fields.every((field) => states[field.name].worker || states[field.name].value),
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
