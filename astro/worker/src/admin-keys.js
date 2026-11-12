// The admin panel's Keys page, and signing in with Discord or Google.
//
// Keys holds the IDs and secrets other admin features need, entered by Sammy in the panel instead of
// on the Worker. Each value is sealed with ADMIN_GRANT_KEY (sealed.js) before it goes into
// ADMIN_GRANTS, a secret is never shown again once saved (only its last four characters), and a
// value set on the Worker itself still wins, so nothing configured there can be overridden here.
//
// Discord and Google are extra ways for Sammy to sign in, after the same Turnstile check as GitHub.
// Each is off until its client ID, client secret and Sammy's own account are saved here, and then
// only that one account gets in. Their sessions can't publish posts, which goes through GitHub.

import { escapeHtml, page, when } from './admin-ui.js';
import { seal, unseal } from './sealed.js';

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
  return {message: `${group.title}: saved.`};
}

async function clearGroup(env, group) {
  for (const field of group.fields) await env.ADMIN_GRANTS.delete(keyName(field.name));
  return {message: `${group.title}: cleared. It’s off until it’s set up again.`};
}

export function keysPage(states, origin, {message, error, counts} = {}) {
  const groups = KEY_GROUPS.map((group) => {
    const ready = group.fields.every((field) => states[field.name].worker || states[field.name].value);
    const fields = group.fields.map((field) => {
      const state = states[field.name];
      const id = `key-${field.name.toLowerCase()}`;
      if (state.worker) {
        return `<div class="field"><span>${field.label}</span><p class="note">Set on the Worker, which takes priority over this page.</p></div>`;
      }
      if (field.secret) {
        const saved = state.value ? `Saved${state.at ? ` ${when(state.at)}` : ''}, ending in <code>${escapeHtml(state.value.slice(-4))}</code>. Leave empty to keep it.` : 'Not saved yet.';
        return `<label class="field" for="${id}"><span>${field.label}</span><input id="${id}" type="password" name="${field.name}" autocomplete="off" spellcheck="false" maxlength="200"/><small>${saved} ${escapeHtml(field.hint)}</small></label>`;
      }
      return `<label class="field" for="${id}"><span>${field.label}</span><input id="${id}" type="text" name="${field.name}" autocomplete="off" spellcheck="false" maxlength="200" value="${escapeHtml(state.value)}"/><small>${escapeHtml(field.hint)}</small></label>`;
    }).join('');
    return `<section class="panel" aria-labelledby="keys-${group.id}">
<h2 id="keys-${group.id}">${group.title} <span class="tag ${ready ? 'ok' : 'missing'}">${ready ? 'on' : 'off'}</span></h2>
<p>${escapeHtml(group.intro)}</p>
<p class="note">Redirect to add: <code>${escapeHtml(new URL(group.redirect, origin).href)}</code> · <a href="${group.console}">Open the console</a></p>
<form method="post" action="/admin/keys/${group.id}">
${fields}
<div class="actions"><button>Save ${group.title}</button></div>
</form>
<form method="post" action="/admin/keys/${group.id}/clear"><div class="actions"><button class="ghost">Clear ${group.title}</button></div></form>
</section>`;
  }).join('');
  return page('Keys', `
<div class="page-head"><h1>Keys</h1>
<p class="sub">IDs and secrets for the panel’s own features. Secrets are encrypted before they’re stored and are never shown again, only their last four characters.</p></div>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}
<div class="settings">${groups}</div>`, {current: '/admin/keys', counts});
}

/** GET /admin/keys, POST /admin/keys/<group> and /admin/keys/<group>/clear. */
export async function keysRequest(request, env, path, url, counts, {html, redirect}) {
  const origin = url.origin;
  if (path === '/admin/keys') {
    return html(keysPage(await keyStates(env), origin, {message: url.searchParams.get('message'), error: url.searchParams.get('error'), counts}));
  }
  const match = path.match(/^\/admin\/keys\/([a-z]+)(\/clear)?$/);
  const group = KEY_GROUPS.find((item) => item.id === match?.[1]);
  if (!group || request.method !== 'POST') return redirect('/admin/keys');
  const form = await request.formData().catch(() => new FormData());
  const result = match[2] ? await clearGroup(env, group) : await saveGroup(env, group, form);
  return redirect(`/admin/keys?${result.error ? 'error' : 'message'}=${encodeURIComponent(result.error ?? result.message)}`);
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
