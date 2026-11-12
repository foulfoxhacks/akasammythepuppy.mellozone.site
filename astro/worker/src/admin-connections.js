// Admin connections: /admin/* on the site Worker.
//
// Why this exists. Every platform credential the content pipeline uses lives in a GitHub Actions
// secret, and three of the four that matter are short-lived by design:
//
//   - A Twitch *user* token expires in about four hours. `helix/channels/followers` returns a
//     total only for a user token carrying moderator:read:followers, so a secret pasted by hand
//     cannot keep that metric alive — which is exactly why Twitch follower totals stopped on
//     8 September 2026 while viewer counts, which an app token can read, kept refreshing.
//   - A TikTok grant needs re-consent whenever its scope set changes. The current grant returns
//     videos but no statistics, so it is missing user.info.stats.
//   - Instagram uses the Facebook Login for Business configuration and a system-user token.
//
// So this page is not a convenience. For Twitch it is the only maintainable way to hold the
// credential at all.
//
// Shape. The refresh token never leaves this Worker. The poller asks for a usable access token
// over an authenticated machine route; this Worker refreshes first if the token is close to
// expiry and returns the access token, its expiry, the granted scopes and the verified account.
// A grant is stored only after its scopes and its account identity have both been checked, so a
// consent screen completed on the wrong account cannot overwrite a working grant.
//
// Endpoints are data, in PLATFORMS below, rather than code. Each entry records whether its URLs
// are proven against Sammy's own apps or still need confirming in that platform's dashboard, and
// a wrong value fails visibly on the page rather than silently.

import { base64url, encoder, fromBase64url, seal, unseal } from './sealed.js';
import { PLACES, TOPICS, countReports, deleteReport, listAllReports, listReports, sendTestReport } from './report.js';
import { approveEntry, countEntries, deleteEntry, listAllEntries, listEntries } from './guestbook.js';
import { boopTotal } from './boop.js';
import { latestLive } from './live-status.js';
import { passesTurnstile } from './turnstile.js';
import { escapeHtml, overviewPage, page, when } from './admin-ui.js';
import { contentPage, seoPage, settingsPage } from './admin-sections.js';
import { readAds, readAnnouncement, readSettings, readVerification, saveSetting } from './site-settings.js';
import { SIGN_IN, finishSignIn, keysRequest, readyProviders, signInUrl } from './admin-keys.js';
import { submitChanged } from './indexnow.js';
import { editorPage } from './admin-editor.js';
import { alertsPage } from './admin-alerts.js';
import { countSubscriptions, latestAlert, sendAlert, vapidKeys } from './live-alerts.js';
import { appSecretSource, saveAppSecret, subscribe, subscriptionStatus, unsubscribe } from './twitch-eventsub.js';
import { importPage, importedEntry } from './admin-import.js';
import { backupPage, downloadHeaders, fullBackup, guestbookCsv, reportsCsv, settingsBackup } from './admin-backup.js';
import { fetchFeed, htmlToMarkdown } from './feed-import.js';
import { COLLECTIONS, entryFields, newEntryFile, readEntryForm, serializeEntry } from './entries.js';
import { ENTRY_FILE, readEntry, writeEntry } from './github-content.js';
import { CRON_TICK_PATH, audit, forwardToConsole, isConsolePath, recordSession, revokeSessionRecord, safeNext, sessionStillValid } from './admin-console.js';

const SESSION_COOKIE = 'admin_session';
const STATE_COOKIE = 'admin_oauth_state';
const SESSION_TTL_SECONDS = 8 * 3600;
const STATE_TTL_SECONDS = 600;
const REFRESH_MARGIN_SECONDS = 900;
const ADMIN_LOGIN = 'foulfoxhacks';
const GITHUB_AUTHORIZE = 'https://github.com/login/oauth/authorize';

export const PLATFORMS = {
  tiktok: {
    label: 'TikTok',
    account: 'akasammythepuppy',
    authorize: 'https://www.tiktok.com/v2/auth/authorize/',
    token: 'https://open.tiktokapis.com/v2/oauth/token/',
    clientIdParam: 'client_key',
    clientIdVar: 'TIKTOK_CLIENT_KEY',
    clientSecretVar: 'TIKTOK_CLIENT_SECRET',
    scopes: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
    scopeSeparator: ',',
    pkce: false,
    proven: true,
    identity: {
      url: 'https://open.tiktokapis.com/v2/user/info/?fields=open_id,username',
      pick: (body) => body?.data?.user?.username
    },
    why: 'The live grant returns videos but no follower, post or like counts, so it is missing user.info.stats.'
  },
  twitch: {
    label: 'Twitch',
    account: 'akasammythepuppy',
    authorize: 'https://id.twitch.tv/oauth2/authorize',
    token: 'https://id.twitch.tv/oauth2/token',
    clientIdParam: 'client_id',
    clientIdVar: 'TWITCH_CLIENT_ID',
    clientSecretVar: 'TWITCH_CLIENT_SECRET',
    scopes: ['moderator:read:followers'],
    scopeSeparator: ' ',
    pkce: false,
    proven: true,
    identity: {
      url: 'https://api.twitch.tv/helix/users',
      clientIdHeader: 'Client-Id',
      pick: (body) => body?.data?.[0]?.login
    },
    why: 'A user token expires in about four hours, so the follower total cannot be held in a hand-pasted secret.'
  },
  instagram: {
    label: 'Instagram',
    account: 'akasammythepuppy',
    authorize: 'https://www.facebook.com/dialog/oauth',
    token: 'https://graph.facebook.com/v26.0/oauth/access_token',
    clientIdParam: 'client_id',
    clientIdVar: 'INSTAGRAM_CLIENT_ID',
    clientSecretVar: 'INSTAGRAM_CLIENT_SECRET',
    configIdVar: 'INSTAGRAM_LOGIN_CONFIG_ID',
    scopes: ['instagram_basic'],
    scopeSeparator: ',',
    pkce: false,
    proven: true,
    identity: {
      url: 'https://graph.facebook.com/v26.0/me?fields=id,name',
      pick: (body) => body?.name
    },
    why: 'Uses Facebook Login for Business and the configured system-user token. The Meta configuration controls token lifetime and granted assets; this setup is configured for a non-expiring token.'
  },
  kick: {
    label: 'Kick',
    account: 'akasammythepuppy',
    authorize: 'https://id.kick.com/oauth/authorize',
    token: 'https://id.kick.com/oauth/token',
    clientIdParam: 'client_id',
    clientIdVar: 'KICK_CLIENT_ID',
    clientSecretVar: 'KICK_CLIENT_SECRET',
    scopes: ['user:read', 'channel:read'],
    scopeSeparator: ' ',
    pkce: true,
    proven: false,
    identity: {
      url: 'https://api.kick.com/public/v1/users',
      pick: (body) => body?.data?.[0]?.name
    },
    why: 'Channel viewers refresh on an app token; a follower total has never been returned.',
    confirm: 'The token endpoint is the one the existing collector already uses. The authorize URL, the scope names and whether any Kick endpoint exposes a follower total at all still need confirming; if it does not, drop followers from the Kick panel rather than publishing an empty metric.'
  }
};

const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
}

async function sign(secret, value) {
  return base64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(value)));
}

// Compare through HMAC rather than character by character: a plain === on a secret leaks its
// prefix through response timing.
async function equals(secret, a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [left, right] = await Promise.all([sign(secret, a), sign(secret, b)]);
  return left === right;
}

function cookies(request) {
  return Object.fromEntries((request.headers.get('cookie') || '').split(';')
    .map((part) => part.trim()).filter(Boolean)
    .map((part) => {
      const index = part.indexOf('=');
      return index < 0 ? [part, ''] : [part.slice(0, index), part.slice(index + 1)];
    }));
}

function setCookie(name, value, maxAge) {
  return `${name}=${value}; Path=/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

// A page that holds credentials gets the tightest policy the page can function under: no scripts
// at all, no framing, no base-tag rewriting, and images from this site only. form-action has to name every consent screen a form
// leads to, because a browser applies it to the redirect that follows a form submission: each
// Connect button redirects to a platform, and Sign in with GitHub redirects to GitHub. Leaving
// GitHub out made the sign-in button silently do nothing in Chrome.
const FORM_TARGETS = [GITHUB_AUTHORIZE, ...Object.values(PLATFORMS).map((definition) => definition.authorize), ...Object.values(SIGN_IN).map((provider) => provider.authorize)];
const ADMIN_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "script-src 'none'",
  "img-src 'self'",
  `form-action 'self' ${[...new Set(FORM_TARGETS.map((target) => new URL(target).origin))].sort().join(' ')}`,
  "base-uri 'none'",
  "frame-ancestors 'none'"
].join('; ');

const headers = (extra = {}) => ({
  'content-security-policy': ADMIN_CSP,
  // Never cached anywhere, never indexed, never framed. The site's robots.txt policy is that a
  // URL kept out of search stays crawlable and says so in a header rather than in a Disallow.
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  ...extra
});

const html = (body, status = 200, extra = {}) => new Response(body, {status, headers: headers({'content-type': 'text/html; charset=utf-8', ...extra})});
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {status, headers: headers({'content-type': 'application/json; charset=utf-8', ...extra})});
// A backup download is a file, never a page: the filename is fixed by the route, and the admin
// headers keep it out of caches and indexes like every other admin response.
const download = (body, filename, type) => new Response(body, {status: 200, headers: headers(downloadHeaders(filename, type))});
function redirect(location, extra = {}) {
  // Set-Cookie cannot be folded into one comma-joined value, so cookies are appended
  // individually: `cookies` takes a list and each one becomes its own header.
  const {cookies: list = [], ...rest} = extra;
  const response = new Response(null, {status: 303, headers: headers({location, ...rest})});
  for (const cookie of list) response.headers.append('set-cookie', cookie);
  return response;
}

// ---------------------------------------------------------------------------- connection failures

// The last failed attempt to connect each platform, kept for two weeks, so the reason is still
// there after the page that showed it has gone: on the Connections page, and in ADMIN_GRANTS for
// whoever is helping. Only the message is kept. Anything long enough to be a code or a token is
// blanked first, though the messages here come from this file and the platforms' error text.
const FAILURE_TTL_SECONDS = 14 * 86400;
const failureKey = (platform) => `diag:${platform}:last-failure`;
const blankSecrets = (message) => String(message).replace(/[A-Za-z0-9_\-|.~+/=]{40,}/g, '[hidden]').slice(0, 300);

async function readFailure(env, platform) {
  try { return JSON.parse(await env.ADMIN_GRANTS.get(failureKey(platform))) ?? null; } catch { return null; }
}

/** Remembers why connecting `platform` failed at `step`, then sends the browser to Connections. */
async function connectFailed(env, platform, step, message) {
  const failure = {at: new Date().toISOString(), step, message: blankSecrets(message)};
  console.log(JSON.stringify({type: 'admin_connect_failed', platform, ...failure}));
  await env.ADMIN_GRANTS.put(failureKey(platform), JSON.stringify(failure), {expirationTtl: FAILURE_TTL_SECONDS}).catch(() => {});
  return errorRedirect(failure.message);
}

// One way to build an error redirect, so every message decodes the same way wherever it is read.
const errorRedirect = (message) => redirect(`/admin/connections?error=${encodeURIComponent(String(message).slice(0, 300))}`);

function configured(env) {
  const missing = ['ADMIN_GRANTS', 'ADMIN_SESSION_KEY', 'ADMIN_GRANT_KEY', 'ADMIN_GITHUB_CLIENT_ID', 'ADMIN_GITHUB_CLIENT_SECRET']
    .filter((name) => !env[name]);
  return {ok: missing.length === 0, missing};
}

// ---------------------------------------------------------------------------- session

async function readSession(request, env) {
  const raw = cookies(request)[SESSION_COOKIE];
  if (!raw) return null;
  const [payload, signature] = raw.split('.');
  if (!payload || !signature) return null;
  if (!await equals(env.ADMIN_SESSION_KEY, signature, await sign(env.ADMIN_SESSION_KEY, payload))) return null;
  let session;
  try { session = JSON.parse(new TextDecoder().decode(fromBase64url(payload))); } catch { return null; }
  if (session.login !== ADMIN_LOGIN) return null;
  if (!Number.isFinite(session.exp) || session.exp * 1000 <= Date.now()) return null;
  // Signed out from the console's Sessions page, or a session from before sessions were recorded.
  if (!await sessionStillValid(env, session)) return null;
  return session;
}

// The session also carries the GitHub token from sign-in, sealed with ADMIN_GRANT_KEY, so the
// Content editor can commit as Sammy through the mello-zone-cms app. It never reaches the browser
// in readable form, and it lapses with the session.
// Each session has an id (sid), recorded in D1 so the console can list and revoke it, and the time
// of the sign-in that made it (authAt), which step-up checks compare against (spec §4.3).
async function issueSession(env, login, githubToken = null, via = 'github', request = null) {
  const now = Math.floor(Date.now() / 1000);
  const session = {login, via, sid: randomToken(), authAt: now, exp: now + SESSION_TTL_SECONDS, csrf: randomToken()};
  const payload = base64url(encoder.encode(JSON.stringify({
    ...session,
    ...(githubToken ? {gh: await seal(env, {token: githubToken})} : {})
  })));
  if (request) {
    await recordSession(env, request, session);
    await audit(env, request, {actor: login, via, action: 'sign-in', target: via});
  }
  return `${payload}.${await sign(env.ADMIN_SESSION_KEY, payload)}`;
}

// A sensitive change needs a sign-in from the last 15 minutes (spec §4.3).
const STEP_UP_SECONDS = 15 * 60;
const freshSignIn = (session) => Date.now() / 1000 - (session?.authAt ?? 0) <= STEP_UP_SECONDS;

/** The GitHub token sealed into this session at sign-in, or null for a session from before that. */
async function sessionGithubToken(env, session) {
  try {
    return (await unseal(env, session?.gh))?.token ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------- grants

const grantKey = (platform) => `grant:${platform}`;

async function readGrant(env, platform) {
  const stored = await env.ADMIN_GRANTS.get(grantKey(platform));
  try { return await unseal(env, stored); } catch { return {broken: true}; }
}

async function writeGrant(env, platform, grant) {
  await env.ADMIN_GRANTS.put(grantKey(platform), await seal(env, grant));
}

function grantState(grant, now = Date.now()) {
  if (!grant) return {state: 'missing', detail: 'Never connected here.'};
  if (grant.broken) return {state: 'unreadable', detail: 'Stored grant could not be decrypted. ADMIN_GRANT_KEY has probably changed; reconnect.'};
  const expires = Date.parse(grant.expiresAt || '');
  const refreshExpires = Date.parse(grant.refreshExpiresAt || '');
  if (Number.isFinite(refreshExpires) && refreshExpires <= now) return {state: 'expired', detail: 'The refresh credential has lapsed. Reconnect.'};
  if (Number.isFinite(refreshExpires) && refreshExpires - now < 14 * 86400000) {
    return {state: 'expiring', detail: `Refresh credential expires ${grant.refreshExpiresAt.slice(0, 10)}.`};
  }
  if (!grant.refreshToken && Number.isFinite(expires) && expires <= now) return {state: 'expired', detail: 'The access token has lapsed and there is nothing to refresh it with.'};
  return {state: 'connected', detail: `Account ${grant.identity}. Scopes ${(grant.scopes || []).join(', ')}.`};
}


function graphVersion(env) {
  return /^v\d+\.\d+$/.test(env.INSTAGRAM_API_VERSION || '') ? env.INSTAGRAM_API_VERSION : 'v26.0';
}

function instagramRedirectUri(platform) {
  return new URL(`/admin/oauth/${platform}/callback`, SITE_ORIGIN).toString();
}

async function instagramGraphJson(url, accessToken) {
  const response = await fetch(url, {
    headers: {authorization: `Bearer ${accessToken}`, accept: 'application/json'},
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    const detail = payload.error?.message || payload.error_description || `HTTP ${response.status}`;
    throw new Error(`Instagram Graph API: ${String(detail).slice(0, 180)}`);
  }
  return payload;
}

// Facebook Login for Business returns a one-use authorization code. Exchange it directly for
// the configured business/system-user token. Do not run the Instagram Login 60-day exchange.
async function exchangeInstagramCode(env, code, redirectUri) {
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/oauth/access_token`);
  url.searchParams.set('client_id', env.INSTAGRAM_CLIENT_ID);
  url.searchParams.set('client_secret', env.INSTAGRAM_CLIENT_SECRET);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('code', code);
  const response = await fetch(url, {headers: {accept: 'application/json'}, signal: AbortSignal.timeout(15000)});
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error || !payload.access_token) {
    const detail = payload.error?.message || payload.error_description || `HTTP ${response.status}`;
    throw new Error(`Instagram code exchange: ${String(detail).slice(0, 180)}`);
  }
  return payload;
}

// A system-user token's /me is the system user, not the Instagram profile. Inspect the token's
// granted assets, then verify the selected Instagram account directly before storing anything.
async function inspectInstagramGrant(env, accessToken) {
  const appToken = `${env.INSTAGRAM_CLIENT_ID}|${env.INSTAGRAM_CLIENT_SECRET}`;
  const debugUrl = new URL(`https://graph.facebook.com/${graphVersion(env)}/debug_token`);
  debugUrl.searchParams.set('input_token', accessToken);
  debugUrl.searchParams.set('access_token', appToken);
  const debug = await instagramGraphJson(debugUrl, appToken);
  const data = debug.data;
  if (!data?.is_valid) throw new Error('Instagram token inspection says the access token is invalid');
  if (String(data.app_id) !== String(env.INSTAGRAM_CLIENT_ID)) {
    throw new Error('Instagram token belongs to a different Meta app');
  }
  const scopes = Array.isArray(data.scopes) ? data.scopes : [];
  if (!scopes.includes('instagram_basic')) {
    throw new Error(`Instagram token is missing instagram_basic; granted: ${scopes.join(', ') || 'none'}`);
  }

  const assetIds = (data.granular_scopes || [])
    .filter((item) => item.scope === 'instagram_basic')
    .flatMap((item) => Array.isArray(item.target_ids) ? item.target_ids : [])
    .filter((id) => /^\d+$/.test(String(id)));
  const candidates = [...new Set([env.INSTAGRAM_USER_ID, ...assetIds]
    .filter((id) => typeof id === 'string' && /^\d+$/.test(id)))];
  if (!candidates.length) {
    throw new Error('Instagram token is valid, but Meta returned no Instagram asset ID. Add the Instagram account to the login configuration or set INSTAGRAM_USER_ID on the Worker.');
  }

  let verified = null;
  for (const id of candidates) {
    const profileUrl = new URL(`https://graph.facebook.com/${graphVersion(env)}/${encodeURIComponent(id)}`);
    profileUrl.searchParams.set('fields', 'id,username');
    try {
      const profile = await instagramGraphJson(profileUrl, accessToken);
      if (String(profile.username || '').toLowerCase() === 'akasammythepuppy') {
        verified = {id: String(profile.id || id), username: String(profile.username)};
        break;
      }
    } catch {
      // A granular target may be a different asset type. Try the next candidate, if any.
    }
  }
  if (!verified) {
    throw new Error('Instagram consent did not grant access to the expected account @akasammythepuppy. Nothing was stored.');
  }

  const expiresAt = Number(data.expires_at);
  return {
    scopes,
    identity: verified.username,
    accountId: verified.id,
    tokenType: data.type || 'UNKNOWN',
    expiresAt: Number.isFinite(expiresAt) && expiresAt > 0 ? new Date(expiresAt * 1000).toISOString() : null
  };
}

async function exchange(env, definition, parameters) {
  const body = new URLSearchParams({
    [definition.clientIdParam]: env[definition.clientIdVar],
    client_secret: env[definition.clientSecretVar],
    ...parameters
  });
  const response = await fetch(definition.token, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded', accept: 'application/json'},
    body,
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = {}; }
  if (!response.ok || payload.error) {
    // The platform's own error text is the most useful thing the page can show, and it is not a
    // credential. Truncated so a verbose upstream body cannot become the page.
    throw new Error(`${definition.label} token endpoint: ${response.status} ${String(payload.error_description || payload.error || payload.message || text).slice(0, 200)}`);
  }
  return payload;
}

async function verifyIdentity(definition, env, accessToken) {
  const response = await fetch(definition.identity.url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json',
      ...(definition.identity.clientIdHeader ? {[definition.identity.clientIdHeader]: env[definition.clientIdVar]} : {})
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`${definition.label} identity check: ${response.status}`);
  const username = definition.identity.pick(await response.json());
  if (!username) throw new Error(`${definition.label} identity check returned no account name`);
  if (String(username).toLowerCase() !== definition.account.toLowerCase()) {
    throw new Error(`${definition.label} consent completed as "${username}" rather than ${definition.account}; nothing was stored`);
  }
  return String(username);
}

function grantFromToken(definition, token, previous) {
  const granted = typeof token.scope === 'string'
    ? token.scope.split(definition.scopeSeparator === ',' ? ',' : /[\s,]+/).map((value) => value.trim()).filter(Boolean)
    : Array.isArray(token.scope) ? token.scope : (previous?.scopes || definition.scopes);
  const seconds = Number(token.expires_in);
  const refreshSeconds = Number(token.refresh_expires_in);
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token || previous?.refreshToken || null,
    scopes: granted,
    expiresAt: Number.isFinite(seconds) ? new Date(Date.now() + seconds * 1000).toISOString() : null,
    refreshExpiresAt: Number.isFinite(refreshSeconds) ? new Date(Date.now() + refreshSeconds * 1000).toISOString() : (previous?.refreshExpiresAt || null),
    refreshedAt: new Date().toISOString()
  };
}

function requireScopes(definition, scopes) {
  const missing = definition.scopes.filter((scope) => !scopes.includes(scope));
  if (missing.length) {
    throw new Error(`${definition.label} granted ${scopes.join(', ') || 'nothing'}; missing ${missing.join(', ')}. Nothing was stored, so the working grant is untouched.`);
  }
}

// Refreshes only when the access token is within the margin of expiry, so the poller asking for
// a token every hour does not rotate a credential every hour.
export async function usableGrant(env, platform) {
  const definition = PLATFORMS[platform];
  const grant = await readGrant(env, platform);
  if (!grant || grant.broken) return {error: 'not_connected'};
  const expires = Date.parse(grant.expiresAt || '');
  const fresh = !Number.isFinite(expires) || expires - Date.now() > REFRESH_MARGIN_SECONDS * 1000;
  if (fresh) return {grant};
  if (!grant.refreshToken) return {error: 'expired_no_refresh'};

  const refreshConfig = definition.refresh;
  let token;
  if (refreshConfig) {
    // Instagram extends its own long-lived token rather than exchanging a refresh token.
    const url = new URL(refreshConfig.url);
    url.searchParams.set('grant_type', refreshConfig.grantType);
    url.searchParams.set('access_token', grant.accessToken);
    const response = await fetch(url, {headers: {accept: 'application/json'}, signal: AbortSignal.timeout(15000)});
    token = await response.json().catch(() => ({}));
    if (!response.ok || !token.access_token) return {error: 'refresh_failed'};
  } else {
    try {
      token = await exchange(env, definition, {grant_type: 'refresh_token', refresh_token: grant.refreshToken});
    } catch { return {error: 'refresh_failed'}; }
  }
  const next = grantFromToken(definition, token, grant);
  next.identity = grant.identity;
  await writeGrant(env, platform, next);
  return {grant: next};
}

// ---------------------------------------------------------------------------- pages

const FAILURE_STEPS = {start: 'start', consent: 'consent', state: 'return', verify: 'checking'};

function connectionsPage(states, {message, error, counts} = {}) {
  const cards = Object.entries(PLATFORMS).map(([id, definition]) => {
    const {state, detail, failure} = states[id];
    return `<article>
<h2>${escapeHtml(definition.label)} <span class="tag ${state}">${state}</span></h2>
<p>${escapeHtml(detail)}</p>
${failure ? `<p class="error">Last attempt failed ${when(failure.at)}, at the ${escapeHtml(FAILURE_STEPS[failure.step] ?? failure.step)} step: ${escapeHtml(failure.message)}</p>` : ''}
<p class="note">${escapeHtml(definition.why)}</p>
${definition.proven ? '' : `<p class="note">Endpoints not yet confirmed: ${escapeHtml(definition.confirm)}</p>`}
<form method="post" action="/admin/connect/${id}"><button>${state === 'missing' ? 'Connect' : 'Reconnect'} ${escapeHtml(definition.label)}</button></form>
${state === 'missing' ? '' : `<form method="post" action="/admin/disconnect/${id}"><button class="ghost">Forget</button></form>`}
<small>Requests ${escapeHtml(definition.scopes.join(', '))}</small>
</article>`;
  }).join('');
  return page('Platform connections', `
<h1>Platform connections</h1>
<p class="sub">Signed in as ${ADMIN_LOGIN}. Reconnecting replaces a grant only after its scopes and account are verified.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
${message ? `<p class="note">${escapeHtml(message)}</p>` : ''}
${cards}`, {current: '/admin/connections', counts});
}

export function reportsPage(reports, {message, counts} = {}) {
  const cards = reports.map((report) => {
    const remove = `<form method="post" action="/admin/reports/delete/${escapeHtml(report.handle)}"><button class="ghost">Delete</button></form>`;
    if (report.unreadable) return `<article><h2>Unreadable report</h2><p>This one could not be opened.</p>${remove}</article>`;
    return `<article>
<h2>${escapeHtml(TOPICS[report.topic] ?? report.topic)} <span class="tag">${escapeHtml(PLACES[report.place] ?? report.place)}</span></h2>
<small>${when(report.receivedAt)}${report.when ? ` · happened: ${escapeHtml(report.when)}` : ''}</small>
${report.link ? `<p>${escapeHtml(report.link)}</p>` : ''}
<p style="white-space:pre-wrap">${escapeHtml(report.details)}</p>
<small>Reply to: ${report.email ? escapeHtml(report.email) : 'none given'}</small>
${remove}
</article>`;
  }).join('');
  return page('Reports', `
<h1>Reports</h1>
<p class="sub">Reports sent through the site’s report form, newest first. Each is kept for 12 months.</p>
${message ? `<p class="note">${escapeHtml(message)}</p>` : ''}
${cards || '<p>No reports.</p>'}
<form method="post" action="/admin/reports/test"><button class="ghost">Send a test report</button></form>`, {current: '/admin/reports', counts});
}

async function reportsRequest(request, env, path, url, counts) {
  if (!env.REPORTS) return html(page('Reports', '<h1>Reports</h1><p>The REPORTS binding is missing.</p>'), 503);
  if (path === '/admin/reports') {
    return html(reportsPage(await listReports(env), {message: url.searchParams.get('message'), counts}));
  }
  if (request.method !== 'POST') return redirect('/admin/reports');
  if (path === '/admin/reports/test') {
    const emailed = await sendTestReport(env);
    return redirect(`/admin/reports?message=${encodeURIComponent(emailed ? 'Test report saved and emailed.' : 'Test report saved, but the email failed.')}`);
  }
  const remove = path.match(/^\/admin\/reports\/delete\/(.+)$/);
  if (remove && await deleteReport(env, decodeURIComponent(remove[1]))) return redirect('/admin/reports?message=Deleted.');
  return redirect('/admin/reports');
}

const TURNSTILE_SITE_KEY = '0x4AAAAAAFzwQzs8EIYK1Uoq';
// The sign-in page is the one admin page with a script, so it gets its own policy: Turnstile only.
const GATE_CSP = ADMIN_CSP
  .replace("script-src 'none'", 'script-src https://challenges.cloudflare.com')
  .replace("default-src 'none'", "default-src 'none'; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com");

// The way in. It is real Cloudflare Turnstile in this site's own look, and it says so. The Ray ID is
// Cloudflare's own for this request, which is what anyone would quote if the check went wrong.
function gatePage(request, {error, providers = [], next = '/admin/', reauth = false} = {}) {
  const ray = String(request.headers.get('cf-ray') ?? '').slice(0, 40);
  return page('Security check', `
<div class="gate">
<p class="gate-site"><img alt="" height="44" src="/assets/images/site-logo-96.webp" width="44"/><span>akasammythepuppy.me</span></p>
<h1>Security check</h1>
<p class="sub">This is the way into the site’s admin area. A quick check makes sure you’re a person and not a bot, and then ${providers.length ? 'you choose how to sign in' : 'GitHub takes it from there'}.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
${reauth ? '<p class="note">This change needs a sign-in from the last 15 minutes. You’ll come straight back.</p>' : ''}
<form method="post" action="/admin/login">
<input type="hidden" name="next" value="${escapeHtml(next)}"/>
<div class="cf-turnstile" data-action="admin" data-sitekey="${TURNSTILE_SITE_KEY}" data-theme="dark"></div>
<div class="sign-in-choices"><button name="provider" value="github">Sign in with GitHub</button>${providers.map(([id, label]) => `<button class="ghost" name="provider" value="${id}">Sign in with ${label}</button>`).join('')}</div>
</form>
<details><summary>Why is this taking longer?</summary><p>This can happen on an older computer or a slow connection. Give it a moment, and if it still doesn’t finish, refresh this page.</p></details>
<p class="gate-foot">${ray ? `Ray ID: <code>${escapeHtml(ray)}</code> · ` : ''}Protected by Cloudflare Turnstile</p>
</div>
<script async defer src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>`);
}

async function passesGate(request, env) {
  const form = await request.formData().catch(() => null);
  const token = form?.get('cf-turnstile-response');
  if (typeof token !== 'string' || !token) return false;
  return passesTurnstile(env, token, request.headers.get('cf-connecting-ip') ?? '', 'admin');
}

export function guestbookAdminPage(entries, {message, counts} = {}) {
  const cards = entries.map((entry) => `<article>
<h2>${escapeHtml(entry.name)} <span class="tag ${entry.status === 'approved' ? 'approved' : 'pending'}">${escapeHtml(entry.status)}</span></h2>
<small>${when(entry.date)}</small>
<p style="white-space:pre-wrap">${escapeHtml(entry.message)}</p>
${entry.status === 'approved' ? '' : `<form method="post" action="/admin/guestbook/approve/${escapeHtml(entry.id)}"><button>Approve</button></form>`}
<form method="post" action="/admin/guestbook/delete/${escapeHtml(entry.id)}"><button class="ghost">Delete</button></form>
</article>`).join('');
  return page('Guestbook', `
<h1>Guestbook</h1>
<p class="sub">Messages wait here until you approve them. Approved ones show on the public guestbook.</p>
${message ? `<p class="note">${escapeHtml(message)}</p>` : ''}
${cards || '<p>No messages.</p>'}`, {current: '/admin/guestbook', counts});
}

async function guestbookAdmin(request, env, path, url, counts) {
  if (!env.SITE_DB) return html(page('Guestbook', '<h1>Guestbook</h1><p>The SITE_DB binding is missing.</p>'), 503);
  if (path === '/admin/guestbook') {
    return html(guestbookAdminPage(await listEntries(env), {message: url.searchParams.get('message'), counts}));
  }
  if (request.method !== 'POST') return redirect('/admin/guestbook');
  const approve = path.match(/^\/admin\/guestbook\/approve\/(.+)$/);
  if (approve && await approveEntry(env, decodeURIComponent(approve[1]))) return redirect('/admin/guestbook?message=Approved.');
  const remove = path.match(/^\/admin\/guestbook\/delete\/(.+)$/);
  if (remove && await deleteEntry(env, decodeURIComponent(remove[1]))) return redirect('/admin/guestbook?message=Deleted.');
  return redirect('/admin/guestbook');
}

// ---------------------------------------------------------------------------- backup

async function backupRequest(request, env, path, counts) {
  if (request.method !== 'GET') return redirect('/admin/backup');
  // The page counts without reading every row; each download reads only the data it writes, and the
  // exports use the uncapped readers so the file really is every message and every report.
  if (path === '/admin/backup') {
    const [guestbook, reports] = await Promise.all([
      env.SITE_DB ? countEntries(env).then(({pending, approved}) => pending + approved) : 0,
      env.REPORTS ? countReports(env) : 0
    ]);
    return html(backupPage({guestbook, reports}, {counts}));
  }
  const wantsAll = path === '/admin/backup/all.json';
  if (path === '/admin/backup/settings.json' || wantsAll) {
    const settings = await readSettings(env);
    if (path === '/admin/backup/settings.json') return download(settingsBackup(settings), 'settings.json', 'application/json');
    const [guestbook, reports] = await Promise.all([
      env.SITE_DB ? listAllEntries(env) : [],
      env.REPORTS ? listAllReports(env) : []
    ]);
    return download(fullBackup({settings, guestbook, reports}), 'backup.json', 'application/json');
  }
  if (path === '/admin/backup/guestbook.csv') {
    const guestbook = env.SITE_DB ? await listAllEntries(env) : [];
    return download(guestbookCsv(guestbook), 'guestbook.csv', 'text/csv');
  }
  if (path === '/admin/backup/reports.csv') {
    const reports = env.REPORTS ? await listAllReports(env) : [];
    return download(reportsCsv(reports), 'reports.csv', 'text/csv');
  }
  return redirect('/admin/backup');
}

// ---------------------------------------------------------------------------- overview

const settle = (work) => Promise.resolve().then(work).then((value) => ({ok: true, value}), () => ({ok: false}));

async function connectionStates(env) {
  const states = {};
  for (const id of Object.keys(PLATFORMS)) {
    states[id] = {...grantState(await readGrant(env, id)), failure: await readFailure(env, id)};
  }
  return states;
}

async function overviewData(env) {
  const [guestbook, reports, boops, live, states] = await Promise.all([
    settle(() => countEntries(env)),
    settle(() => countReports(env)),
    settle(() => boopTotal(env)),
    settle(() => latestLive(env)),
    connectionStates(env)
  ]);
  const connections = Object.fromEntries(Object.entries(states).map(([id, {state}]) => [id, {label: PLATFORMS[id].label, state}]));
  return {guestbook, reports, boops, live, connections, version: env.CF_VERSION_METADATA ?? null};
}

// ---------------------------------------------------------------------------- content, SEO, settings

/** The build's SEO and content report (tools/admin-report.mjs), or null when this build has none. */
async function readReport(env) {
  try {
    const response = await env.ASSETS.fetch(new Request('https://akasammythepuppy.me/admin/report.json'));
    if (!response.ok) return null;
    const report = await response.json();
    return Array.isArray(report?.pages) && report.content ? report : null;
  } catch {
    return null;
  }
}

async function settingsRequest(request, env, path, url, counts) {
  if (!env.SITE_DB) return html(page('Settings', '<h1>Settings</h1><p>The SITE_DB binding is missing, so there’s nowhere to keep settings.</p>', {current: '/admin/settings', counts}), 503);
  if (path === '/admin/settings') {
    return html(settingsPage(await readSettings(env), {message: url.searchParams.get('message'), error: url.searchParams.get('error'), counts}));
  }
  if (request.method !== 'POST') return redirect('/admin/settings');
  const form = await request.formData().catch(() => new FormData());
  const saved = (message) => redirect(`/admin/settings?message=${encodeURIComponent(message)}`);

  if (path === '/admin/settings/announcement') {
    const {value, error} = readAnnouncement(form);
    if (error) {
      // Shown again with what was typed, so nothing has to be written twice.
      const typed = {on: form.get('on') === '1', message: String(form.get('message') ?? ''), link: String(form.get('link') ?? ''), linkText: String(form.get('linkText') ?? '')};
      return html(settingsPage({...await readSettings(env), announcement: typed}, {error, counts: await tabCounts(env)}), 400);
    }
    await saveSetting(env, 'announcement', value);
    return saved(value.on ? 'Saved. The announcement is showing.' : 'Saved. The announcement is hidden.');
  }
  if (path === '/admin/settings/verification') {
    const {value, error} = readVerification(form);
    if (error) {
      const typed = Object.fromEntries([...form.entries()].map(([key, entry]) => [key, String(entry)]));
      return html(settingsPage({...await readSettings(env), verification: typed}, {error, counts: await tabCounts(env)}), 400);
    }
    await saveSetting(env, 'verification', value);
    const count = Object.keys(value).length;
    return saved(count ? `Saved ${count} verification ${count === 1 ? 'code' : 'codes'}. They’re on the home page now.` : 'Saved. No verification codes are set.');
  }
  if (path === '/admin/settings/ads') {
    const {value, error} = readAds(form);
    if (error) {
      const typed = Object.fromEntries([...form.entries()].map(([key, entry]) => [key, String(entry)]));
      return html(settingsPage({...await readSettings(env), ads: {...typed, on: form.get('on') === '1'}}, {error, counts: await tabCounts(env)}), 400);
    }
    await saveSetting(env, 'ads', value);
    return saved(value.on ? 'Saved. Ads show to visitors who allow marketing.' : 'Saved. Ads are off.');
  }
  if (path === '/admin/settings/guestbook') {
    const open = form.get('open') === '1';
    await saveSetting(env, 'guestbook', {open});
    return saved(open ? 'The guestbook is open again.' : 'The guestbook is closed to new messages.');
  }
  return redirect('/admin/settings');
}

async function seoRequest(request, env, path, url, counts) {
  if (path === '/admin/seo') {
    return html(seoPage(await readReport(env), {show: url.searchParams.get('show'), message: url.searchParams.get('message'), error: url.searchParams.get('error'), counts}));
  }
  if (path === '/admin/seo/indexnow' && request.method === 'POST') {
    const form = await request.formData().catch(() => new FormData());
    const days = [1, 7, 30].includes(Number(form.get('days'))) ? Number(form.get('days')) : 7;
    const result = await submitChanged(env, days);
    return redirect(`/admin/seo?${result.ok ? 'message' : 'error'}=${encodeURIComponent(result.text)}`);
  }
  return redirect('/admin/seo');
}

// ---------------------------------------------------------------------------- post editor

const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date());
const blankEntry = () => ({title: '', searchTitle: '', summary: '', description: '', date: today(), updated: '', slug: '', draft: false, keywords: '', body: ''});

const editorProblem = (counts, title, text, status) => html(page(title, `<div class="page-head"><h1>${escapeHtml(title)}</h1></div>
<p class="error" role="alert">${escapeHtml(text)}</p>
<p><a href="/admin/content">Back to Content</a></p>`, {current: '/admin/content', counts}), status);

async function editorRequest(request, env, path, url, counts, session) {
  const token = await sessionGithubToken(env, session);

  if (path === '/admin/content/new') {
    const requested = url.searchParams.get('collection');
    const collection = COLLECTIONS[requested] ? requested : 'blog';
    const signedInWith = session.via && session.via !== 'github' ? SIGN_IN[session.via]?.label ?? session.via : null;
    return html(editorPage({collection, entry: blankEntry(), canPublish: Boolean(token), counts, signedInWith}));
  }

  if (path === '/admin/content/edit') {
    const file = url.searchParams.get('file') ?? '';
    const match = file.match(ENTRY_FILE);
    if (!match) return editorProblem(counts, 'Not found', 'That isn’t a post or changelog file.', 404);
    if (!token && session.via && session.via !== 'github') return editorProblem(counts, 'Sign in with GitHub to edit', `You signed in with ${escapeHtml(SIGN_IN[session.via]?.label ?? session.via)}. Posts are read and published through GitHub, so sign out and sign in with GitHub to edit them.`);
    if (!token) return editorProblem(counts, 'Sign in again to edit', 'This session can’t read or publish posts yet. Sign out and sign in again, so the panel gets a fresh key from GitHub.', 403);
    const loaded = await readEntry(token, file);
    if (loaded.missing) return editorProblem(counts, 'Not found', 'That file isn’t on GitHub.', 404);
    if (loaded.error) return editorProblem(counts, 'Can’t open that file', loaded.text, 502);
    const entry = entryFields(loaded.text);
    return html(editorPage({collection: match[1], file, sha: loaded.sha, entry, live: entry.draft ? null : `/${match[1]}/${entry.slug || match[3]}/`, counts}));
  }

  if (request.method !== 'POST') return redirect('/admin/content');
  const form = await request.formData().catch(() => new FormData());
  const collection = String(form.get('collection') ?? '');
  const file = String(form.get('file') ?? '');
  const sha = String(form.get('sha') ?? '');
  const isNew = !file;
  if (!COLLECTIONS[collection]) return redirect('/admin/content');
  if (!isNew && (!ENTRY_FILE.test(file) || file.match(ENTRY_FILE)[1] !== collection)) return redirect('/admin/content');

  const {value, errors} = readEntryForm(form, {collection, isNew});
  // A refusal shows the editor again with everything as typed.
  const again = async (extra, status) => html(editorPage({
    collection, file, sha,
    entry: {...value, keywords: value.keywords.join('\n')},
    canPublish: Boolean(token),
    counts: await tabCounts(env),
    ...extra
  }), status);
  if (errors) return again({errors}, 400);
  if (!token) return again({}, 403);

  let target = file;
  let previous = '';
  if (isNew) {
    target = newEntryFile(collection, value);
    const existing = await readEntry(token, target);
    if (existing.error) return again({error: existing.text}, 502);
    if (!existing.missing) return again({errors: {slug: 'There’s already a post at that date and address. Change the address or the date.'}}, 409);
  } else {
    const current = await readEntry(token, file);
    if (current.missing) return again({error: 'That file is gone from GitHub, so nothing was published.'}, 409);
    if (current.error) return again({error: current.text}, 502);
    if (current.sha !== sha) return again({error: 'The file changed on GitHub since you opened it, so nothing was published. Copy your changes, reload the editor and make them again.'}, 409);
    previous = current.text;
  }

  const kind = COLLECTIONS[collection].toLowerCase();
  const from = value.source ? (() => { try { return ` from ${new URL(value.source).hostname}`; } catch { return ''; } })() : '';
  const message = value.source
    ? `Import ${kind} “${value.title}”${from}${value.draft ? ' (draft)' : ''} via the admin panel`
    : `${isNew ? 'Add' : 'Edit'} ${kind} “${value.title}”${value.draft ? ' (draft)' : ''} from the admin panel`;
  const result = await writeEntry(token, target, serializeEntry(value, previous), {sha: isNew ? undefined : sha, message});
  if (result.error) return again({error: result.text}, result.error === 'conflict' ? 409 : 502);
  const done = value.draft
    ? `Saved “${value.title}” as a draft. It isn’t on the site.`
    : `Published “${value.title}”. The site rebuilds in about two minutes.`;
  return redirect(`/admin/content?message=${encodeURIComponent(done)}`);
}

// ---------------------------------------------------------------------------- blog import

const MAX_SAVED_FEEDS = 20;

async function importRequest(request, env, path, counts, session) {
  const settings = await readSettings(env);
  const feeds = settings.feeds?.list ?? [];
  const show = async (extra, status = 200) => html(importPage({feeds, counts: request.method === 'GET' ? counts : await tabCounts(env), ...extra}), status);
  if (path === '/admin/content/import' && request.method === 'GET') return show({});
  if (request.method !== 'POST') return redirect('/admin/content/import');
  const form = await request.formData().catch(() => new FormData());
  const address = String(form.get('url') ?? '').trim();

  if (path === '/admin/content/import/forget') {
    if (env.SITE_DB) await saveSetting(env, 'feeds', {list: feeds.filter((item) => item.url !== address)});
    return redirect('/admin/content/import');
  }

  const feed = await fetchFeed(address);
  if (feed.error) return show({address, error: feed.error}, 400);

  if (path === '/admin/content/import/item') {
    const index = Number(form.get('index'));
    const link = String(form.get('link') ?? '');
    // The post is found again by its link, so a feed that changed order since still gives the right one.
    const item = feed.items.find((candidate) => link && candidate.link === link) ?? feed.items[index];
    if (!item) return show({address, feed, error: 'That post isn’t in the feed any more.'}, 404);
    const entry = importedEntry(item, {today: today(), markdown: htmlToMarkdown(item.html, item.link || feed.url)});
    return html(editorPage({collection: 'blog', entry, canPublish: Boolean(await sessionGithubToken(env, session)), counts: await tabCounts(env)}));
  }

  let message = null;
  if (form.get('remember') === '1' && env.SITE_DB && !feeds.some((item) => item.url === feed.url)) {
    if (feeds.length >= MAX_SAVED_FEEDS) message = `Up to ${MAX_SAVED_FEEDS} feeds can be saved. Forget one to add another.`;
    else {
      await saveSetting(env, 'feeds', {list: [...feeds, {url: feed.url, title: feed.title, addedAt: new Date().toISOString()}]});
      message = 'Feed saved.';
    }
  }
  return html(importPage({feeds: (await readSettings(env)).feeds?.list ?? feeds, feed, address: feed.url, message, counts: await tabCounts(env)}));
}

// ---------------------------------------------------------------------------- live alerts

// Twitch must call the public site, so setup always names the canonical origin, wherever the panel runs.
const SITE_ORIGIN = 'https://akasammythepuppy.me';

async function alertsStatus(env) {
  const [keys, secretSource, subscribers, latest] = await Promise.all([
    vapidKeys(env).catch(() => null),
    appSecretSource(env).catch(() => null),
    env.SITE_DB ? countSubscriptions(env).catch(() => null) : null,
    latestAlert(env)
  ]);
  const events = secretSource ? await subscriptionStatus(env, SITE_ORIGIN).catch(() => null) : null;
  return {keys: Boolean(keys), secretSource, subscribers, latest, events};
}

async function alertsAdmin(request, env, path, url, counts) {
  if (path === '/admin/alerts') {
    return html(alertsPage(await alertsStatus(env), {message: url.searchParams.get('message'), error: url.searchParams.get('error'), counts}));
  }
  if (request.method !== 'POST') return redirect('/admin/alerts');
  const form = await request.formData().catch(() => new FormData());
  const back = (result, success) => redirect(`/admin/alerts?${result.error ? 'error' : 'message'}=${encodeURIComponent(result.error ?? success)}`);

  if (path === '/admin/alerts/secret') return back(await saveAppSecret(env, form.get('secret')), 'Twitch app secret saved.');
  if (path === '/admin/alerts/setup') {
    await vapidKeys(env, {create: true});
    const result = await subscribe(env, SITE_ORIGIN);
    return back(result, result.already ? 'Alerts were already set up. Everything checks out.' : 'Set up. Twitch is checking the site now, which takes a few seconds.');
  }
  if (path === '/admin/alerts/stop') return back(await unsubscribe(env, SITE_ORIGIN), 'Go-live events are off. Nobody will get an alert until you set them up again.');
  if (path === '/admin/alerts/send') {
    if (form.get('confirm') !== '1') return back({error: 'Tick “Send to every device now” to send an alert.'});
    const body = String(form.get('body') ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Streaming now on Twitch. Come hang out.';
    const result = await sendAlert(env, {title: 'Sammy is live!', body, url: `${SITE_ORIGIN}/live/`});
    if (result.error) return back({error: 'The push keys haven’t been made yet. Set up go-live alerts first.'});
    return back({}, `Alert sent to ${result.sent} ${result.sent === 1 ? 'device' : 'devices'}${result.removed ? `. ${result.removed} turned alerts off and were removed` : ''}${result.failed ? `. ${result.failed} couldn’t be reached` : ''}.`);
  }
  return redirect('/admin/alerts');
}

/** The numbers on the Guestbook and Reports tabs: what waits, and what is stored. */
async function tabCounts(env) {
  const [guestbook, reports] = await Promise.all([settle(() => countEntries(env)), settle(() => countReports(env))]);
  return {guestbook: guestbook.ok ? guestbook.value.pending : 0, reports: reports.ok ? reports.value : 0};
}

// ---------------------------------------------------------------------------- routes

export async function adminRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  // The machine route is checked before anything session-shaped, so a browser cookie can never
  // reach it and its bearer check is the only way in.
  const grantRoute = path.match(/^\/admin\/api\/grant\/([a-z]+)$/);
  if (grantRoute) return machineGrant(request, env, grantRoute[1]);

  if (path === CRON_TICK_PATH) return forwardToConsole(request, env, null);

  const ready = configured(env);
  if (!ready.ok) {
    return html(page('Not configured', `<h1>Admin is not configured</h1>
<p class="sub">These bindings and secrets are missing, so the admin surface is switched off.</p>
<article><p>${ready.missing.map(escapeHtml).join('<br>')}</p>
<small>See the "Platform connections" section of the README. Until they exist the content pipeline keeps using its GitHub Actions secrets, unchanged.</small></article>`), 503);
  }

  if (path === '/admin/login') {
    // Without a Turnstile secret there is nothing to check against, and GitHub is still the gate.
    let provider = url.searchParams.get('provider') ?? 'github';
    let next = url.searchParams.get('next') ?? '/admin/';
    if (env.TURNSTILE_SECRET_KEY) {
      if (request.method !== 'POST') return redirect('/admin/');
      const submitted = await request.clone().formData().catch(() => null);
      provider = String(submitted?.get('provider') ?? 'github');
      next = String(submitted?.get('next') ?? '/admin/');
      const failed = async (message, status) => html(gatePage(request, {error: message, providers: await readyProviders(env)}), status, {'content-security-policy': GATE_CSP});
      try {
        if (!await passesGate(request, env)) return failed('The security check didn’t finish. Please try again.', 403);
      } catch {
        return failed('The security check could not be reached. Please try again.', 503);
      }
    }
    if (Object.hasOwn(SIGN_IN, provider)) return startProviderLogin(request, env, provider, next);
    return startGithubLogin(request, env, next);
  }
  // Signing in again for a sensitive change (spec §4.3): the same check and providers, then back.
  if (path === '/admin/reauth') {
    const next = safeNext(url.searchParams.get('next'));
    if (env.TURNSTILE_SECRET_KEY) return html(gatePage(request, {providers: await readyProviders(env), next, reauth: true}), 200, {'content-security-policy': GATE_CSP});
    return html(page('Sign in again', `<h1>Sign in again</h1><p class="sub">This change needs a sign-in from the last 15 minutes.</p>
<form method="get" action="/admin/login"><input type="hidden" name="next" value="${escapeHtml(next)}"/><button name="provider" value="github">Sign in with GitHub</button>${(await readyProviders(env)).map(([id, label]) => ` <button class="ghost" name="provider" value="${id}">Sign in with ${label}</button>`).join('')}</form>`));
  }
  if (path === '/admin/callback') return finishGithubLogin(request, env);
  const providerCallback = path.match(/^\/admin\/callback\/([a-z]+)$/);
  if (providerCallback && Object.hasOwn(SIGN_IN, providerCallback[1])) return finishProviderLogin(request, env, providerCallback[1]);

  const session = await readSession(request, env);
  if (!session) {
    if (path === '/admin' && env.TURNSTILE_SECRET_KEY) {
      return html(gatePage(request, {providers: await readyProviders(env)}), 200, {'content-security-policy': GATE_CSP});
    }
    if (path === '/admin') {
      return html(page('Sign in', `<h1>Platform connections</h1>
<p class="sub">This page holds the credentials the content pipeline uses. Sign in with the ${ADMIN_LOGIN} GitHub account.</p>
<form method="get" action="/admin/login"><button name="provider" value="github">Sign in with GitHub</button>${(await readyProviders(env)).map(([id, label]) => ` <button class="ghost" name="provider" value="${id}">Sign in with ${label}</button>`).join('')}</form>`));
    }
    return redirect('/admin/');
  }

  if (isConsolePath(path)) return forwardToConsole(request, env, session);

  if (path === '/admin/logout') {
    if (request.method !== 'POST') return redirect('/admin/');
    await revokeSessionRecord(env, session.sid, session.login);
    await audit(env, request, {actor: session.login, via: session.via, action: 'sign-out', target: session.via});
    return redirect('/admin/', {cookies: [setCookie(SESSION_COOKIE, '', 0)]});
  }

  // Changing a key is a sensitive change: it needs a recent sign-in.
  if (path.startsWith('/admin/keys/') && request.method === 'POST' && !freshSignIn(session)) {
    return redirect(`/admin/reauth?next=${encodeURIComponent('/admin/keys')}`);
  }

  const response = await signedInRequest(request, env, path, url, session);
  // Every write in the pages still served here is recorded, by path and result (spec §18).
  if (request.method === 'POST' && response.status < 400) {
    await audit(env, request, {actor: session.login, via: session.via, action: 'admin.write', target: path, detail: {status: response.status}});
  }
  return response;
}

/** The admin pages this Worker still serves itself, for a verified session. */
async function signedInRequest(request, env, path, url, session) {

  if (path === '/admin') {
    const data = await overviewData(env);
    const counts = {guestbook: data.guestbook.ok ? data.guestbook.value.pending : 0, reports: data.reports.ok ? data.reports.value : 0};
    return html(overviewPage(data, {counts}));
  }

  if (path === '/admin/connections') {
    const [states, counts] = await Promise.all([connectionStates(env), tabCounts(env)]);
    return html(connectionsPage(states, {
      message: url.searchParams.get('connected') ? `${PLATFORMS[url.searchParams.get('connected')]?.label ?? 'Platform'} connected.` : null,
      error: url.searchParams.get('error'),
      counts
    }));
  }

  // Only a page view needs the tab badges; a form post redirects straight away.
  const counts = request.method === 'GET' ? await tabCounts(env) : {};
  if (path === '/admin/reports' || path.startsWith('/admin/reports/')) return reportsRequest(request, env, path, url, counts);
  if (path === '/admin/guestbook' || path.startsWith('/admin/guestbook/')) return guestbookAdmin(request, env, path, url, counts);
  if (path === '/admin/backup' || path.startsWith('/admin/backup/')) return backupRequest(request, env, path, counts);
  if (path === '/admin/settings' || path.startsWith('/admin/settings/')) return settingsRequest(request, env, path, url, counts);
  if (path === '/admin/seo' || path.startsWith('/admin/seo/')) return seoRequest(request, env, path, url, counts);
  if (['/admin/content/new', '/admin/content/edit', '/admin/content/save'].includes(path)) return editorRequest(request, env, path, url, counts, session);
  if (path === '/admin/content/import' || path.startsWith('/admin/content/import/')) return importRequest(request, env, path, counts, session);
  if (path === '/admin/alerts' || path.startsWith('/admin/alerts/')) return alertsAdmin(request, env, path, url, counts);
  if (path === '/admin/keys' || path.startsWith('/admin/keys/')) return keysRequest(request, env, path, url, counts, {html, redirect});
  if (path === '/admin/content') return html(contentPage(await readReport(env), {counts, message: url.searchParams.get('message')}));

  const connect = path.match(/^\/admin\/connect\/([a-z]+)$/);
  if (connect) return startConnect(request, env, connect[1]);

  const disconnect = path.match(/^\/admin\/disconnect\/([a-z]+)$/);
  if (disconnect) return forgetGrant(request, env, disconnect[1]);

  const callback = path.match(/^\/admin\/oauth\/([a-z]+)\/callback$/);
  if (callback) return finishConnect(request, env, callback[1]);

  return html(page('Not found', '<h1>Not found</h1><p><a href="/admin/">Back to the overview</a></p>'), 404);
}

// Discord and Google sign-in (admin-keys.js). The state check is the same as GitHub's.
async function startProviderLogin(request, env, id, next = '/admin/') {
  const state = randomToken();
  const target = await signInUrl(env, id, new URL(request.url).origin, state);
  if (!target) return html(page('Sign-in unavailable', `<h1>${escapeHtml(SIGN_IN[id].label)} sign-in isn’t set up</h1><p>Sign in with GitHub, then add its keys on the Keys page.</p><p><a href="/admin/">Back</a></p>`), 400);
  await env.ADMIN_GRANTS.put(`state:${id}:${state}`, JSON.stringify({next: safeNext(next)}), {expirationTtl: STATE_TTL_SECONDS});
  return redirect(target, {cookies: [setCookie(STATE_COOKIE, state, STATE_TTL_SECONDS)]});
}

async function finishProviderLogin(request, env, id) {
  const url = new URL(request.url);
  const label = SIGN_IN[id].label;
  const fail = (message, status = 400) => html(page('Sign-in failed', `<h1>Sign-in failed</h1><p>${escapeHtml(message)}</p><p>Start again from <a href="/admin/">the admin page</a>.</p>`), status);
  if (url.searchParams.get('error')) return fail(`${label} sign-in was cancelled.`);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const stored = state ? await env.ADMIN_GRANTS.get(`state:${id}:${state}`) : null;
  if (!code || !state || !stored || !await equals(env.ADMIN_SESSION_KEY, state, cookies(request)[STATE_COOKIE] || '')) return fail('The sign-in state did not match.');
  await env.ADMIN_GRANTS.delete(`state:${id}:${state}`);
  const result = await finishSignIn(env, id, url.origin, code);
  if (result.forbidden) {
    await audit(env, request, {actor: 'unknown', via: id, action: 'sign-in.refused', target: id});
    return html(page('Not permitted', '<h1>Not permitted</h1><p>This admin surface is limited to one account.</p>'), 403);
  }
  if (!result.ok) {
    console.log(JSON.stringify({type: 'admin_sign_in_failed', provider: id}));
    return fail(result.error);
  }
  return redirect(nextFrom(stored), {cookies: [setCookie(SESSION_COOKIE, await issueSession(env, ADMIN_LOGIN, null, id, request), SESSION_TTL_SECONDS), setCookie(STATE_COOKIE, '', 0)]});
}

// The state value in KV carries the page to return to after signing in (always inside /admin).
const nextFrom = (stored) => {
  try { return safeNext(JSON.parse(stored)?.next); } catch { return '/admin/'; }
};

async function startGithubLogin(request, env, next = '/admin/') {
  const state = randomToken();
  await env.ADMIN_GRANTS.put(`state:github:${state}`, JSON.stringify({next: safeNext(next)}), {expirationTtl: STATE_TTL_SECONDS});
  const url = new URL(GITHUB_AUTHORIZE);
  url.searchParams.set('client_id', env.ADMIN_GITHUB_CLIENT_ID);
  url.searchParams.set('redirect_uri', new URL('/admin/callback', request.url).toString());
  url.searchParams.set('state', state);
  // No scopes: the unauthenticated user endpoint still returns the login, which is all the
  // identity check needs. Asking for more would be asking for access to Sammy's repositories.
  url.searchParams.set('scope', '');
  url.searchParams.set('allow_signup', 'false');
  return redirect(url.toString(), {cookies: [setCookie(STATE_COOKIE, state, STATE_TTL_SECONDS)]});
}

// GitHub asks every API client to name itself, and the user lookup always did. The token request
// didn't, and a sign-in that came back without a token said only "no_answer".
const GITHUB_USER_AGENT = 'akasammythepuppy-admin';

const SIGN_IN_HINTS = {
  incorrect_client_credentials: 'GitHub didn’t accept this site’s app credentials, so the client ID or secret on the Worker needs checking.',
  bad_verification_code: 'The code from GitHub had expired or was already used.',
  redirect_uri_mismatch: 'The callback address doesn’t match the GitHub app’s settings.',
  timed_out: 'GitHub took too long to answer.',
  unreachable: 'The site couldn’t reach GitHub.',
  not_json: 'GitHub answered with something other than a token.'
};

/**
 * Trades the sign-in code for a token. Whatever happens, the answer says why there's no token:
 * GitHub's own error code, the HTTP status of a reply that wasn't JSON, or that GitHub couldn't
 * be reached. None of that is a credential.
 */
async function githubToken(env, code, redirectUri) {
  let response;
  try {
    response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'user-agent': GITHUB_USER_AGENT},
      body: new URLSearchParams({
        client_id: env.ADMIN_GITHUB_CLIENT_ID,
        client_secret: env.ADMIN_GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: redirectUri
      }),
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    return {error: error?.name === 'TimeoutError' ? 'timed_out' : 'unreachable'};
  }
  const text = await response.text().catch(() => '');
  try {
    return {status: response.ok ? undefined : response.status, ...JSON.parse(text)};
  } catch {
    return {status: response.status, error: 'not_json'};
  }
}

async function finishGithubLogin(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = cookies(request)[STATE_COOKIE];
  const stored = state ? await env.ADMIN_GRANTS.get(`state:github:${state}`) : null;
  if (!code || !state || !stored || !await equals(env.ADMIN_SESSION_KEY, state, cookieState || '')) {
    return html(page('Sign-in failed', '<h1>Sign-in failed</h1><p>The sign-in state did not match. Start again from <a href="/admin/">the admin page</a>.</p>'), 400);
  }
  await env.ADMIN_GRANTS.delete(`state:github:${state}`);

  const token = await githubToken(env, code, new URL('/admin/callback', request.url).toString());
  if (!token.access_token) {
    const reason = String(token.error ?? 'no_error_given').replace(/[^a-z0-9_]/gi, '').slice(0, 60);
    console.log(JSON.stringify({type: 'admin_sign_in_failed', reason, status: token.status ?? null}));
    const hint = SIGN_IN_HINTS[reason] ?? (token.status ? `GitHub answered with HTTP ${token.status} instead of a token.` : 'GitHub sent no token and no reason.');
    return html(page('Sign-in failed', `<h1>Sign-in failed</h1>
<p>${escapeHtml(hint)}</p>
<p class="note">What GitHub answered: <code>${escapeHtml(reason)}</code>${token.status ? `, HTTP ${escapeHtml(token.status)}` : ''}</p>
<p>Start again from <a href="/admin/">the admin page</a>.</p>`), 400);
  }

  const who = await fetch('https://api.github.com/user', {
    headers: {authorization: `Bearer ${token.access_token}`, accept: 'application/vnd.github+json', 'user-agent': GITHUB_USER_AGENT},
    signal: AbortSignal.timeout(15000)
  }).then((response) => response.json()).catch(() => ({}));

  if (who.login !== ADMIN_LOGIN) {
    // Any other GitHub account is refused outright rather than shown a reduced page.
    await audit(env, request, {actor: 'unknown', via: 'github', action: 'sign-in.refused', target: 'github'});
    return html(page('Not permitted', `<h1>Not permitted</h1><p>This admin surface is limited to one account.</p>`), 403);
  }

  return redirect(nextFrom(stored), {cookies: [setCookie(SESSION_COOKIE, await issueSession(env, who.login, token.access_token, 'github', request), SESSION_TTL_SECONDS), setCookie(STATE_COOKIE, '', 0)]});
}

async function startConnect(request, env, platform) {
  const definition = PLATFORMS[platform];
  if (!definition) return errorRedirect('Unknown platform');
  if (request.method !== 'POST') return redirect('/admin/connections');
  for (const name of [definition.clientIdVar, definition.clientSecretVar, ...(platform === 'instagram' ? [definition.configIdVar] : [])]) {
    if (!env[name]) return connectFailed(env, platform, 'start', `${name} is not set on the Worker, so ${definition.label} cannot be connected.`);
  }

  const state = randomToken();
  const verifier = definition.pkce ? randomToken() : null;
  await env.ADMIN_GRANTS.put(`state:${platform}:${state}`, JSON.stringify({verifier}), {expirationTtl: STATE_TTL_SECONDS});

  const url = new URL(definition.authorize);
  url.searchParams.set(definition.clientIdParam, env[definition.clientIdVar]);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', platform === 'instagram'
    ? instagramRedirectUri(platform)
    : new URL(`/admin/oauth/${platform}/callback`, request.url).toString());
  if (platform === 'instagram') {
    url.searchParams.set('config_id', env[definition.configIdVar]);
    url.searchParams.set('display', 'popup');
    url.searchParams.set('override_default_response_type', 'true');
    url.searchParams.set('prompt', 'login');
  } else {
    url.searchParams.set('scope', definition.scopes.join(definition.scopeSeparator));
  }
  url.searchParams.set('state', state);
  if (verifier) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(verifier));
    url.searchParams.set('code_challenge', base64url(digest));
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return redirect(url.toString(), {cookies: [setCookie(STATE_COOKIE, state, STATE_TTL_SECONDS)]});
}

async function finishConnect(request, env, platform) {
  const definition = PLATFORMS[platform];
  if (!definition) return errorRedirect('Unknown platform');
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  const denied = url.searchParams.get('error_description') || url.searchParams.get('error');
  if (denied) return connectFailed(env, platform, 'consent', `${definition.label}: ${String(denied).slice(0, 180)}`);

  const record = state ? await env.ADMIN_GRANTS.get(`state:${platform}:${state}`) : null;
  if (!code || !state || !record || !await equals(env.ADMIN_SESSION_KEY, state, cookies(request)[STATE_COOKIE] || '')) {
    return connectFailed(env, platform, 'state', 'The authorization state did not match. Start again.');
  }
  await env.ADMIN_GRANTS.delete(`state:${platform}:${state}`);
  const {verifier} = JSON.parse(record);

  try {
    const redirectUri = platform === 'instagram'
      ? instagramRedirectUri(platform)
      : new URL(`/admin/oauth/${platform}/callback`, request.url).toString();

    if (platform === 'instagram') {
      const token = await exchangeInstagramCode(env, code, redirectUri);
      const inspected = await inspectInstagramGrant(env, token.access_token);
      requireScopes(definition, inspected.scopes);
      const grant = grantFromToken(definition, {...token, scope: inspected.scopes}, null);
      grant.identity = inspected.identity;
      grant.accountId = inspected.accountId;
      grant.tokenType = inspected.tokenType;
      grant.expiresAt = inspected.expiresAt;
      await writeGrant(env, platform, grant);
      await env.ADMIN_GRANTS.delete(failureKey(platform));
      return redirect(`/admin/connections?connected=${platform}`);
    }

    let token = await exchange(env, definition, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      ...(verifier ? {code_verifier: verifier} : {})
    });

    // Other platforms return the access token that the Worker will keep using.
    if (definition.exchange && token.access_token) {
      const exchangeUrl = new URL(definition.exchange.url);
      exchangeUrl.searchParams.set('grant_type', definition.exchange.grantType);
      exchangeUrl.searchParams.set('client_secret', env[definition.clientSecretVar]);
      exchangeUrl.searchParams.set('access_token', token.access_token);
      const long = await fetch(exchangeUrl, {headers: {accept: 'application/json'}, signal: AbortSignal.timeout(15000)})
        .then((response) => response.json()).catch(() => ({}));
      if (!long.access_token) throw new Error(`${definition.label}: the long-lived token exchange returned nothing`);
      token = {...token, ...long};
    }

    const grant = grantFromToken(definition, token, null);
    requireScopes(definition, grant.scopes);
    grant.identity = await verifyIdentity(definition, env, grant.accessToken);
    await writeGrant(env, platform, grant);
    await env.ADMIN_GRANTS.delete(failureKey(platform));
    return redirect(`/admin/connections?connected=${platform}`);
  } catch (error) {
    return connectFailed(env, platform, 'verify', error.message);
  }
}

async function forgetGrant(request, env, platform) {
  if (request.method !== 'POST') return redirect('/admin/connections');
  if (!PLATFORMS[platform]) return errorRedirect('Unknown platform');
  await env.ADMIN_GRANTS.delete(grantKey(platform));
  return errorRedirect(`${PLATFORMS[platform].label} grant forgotten. The pipeline falls back to its Actions secret until you reconnect.`);
}

// The poller's route. It returns a usable access token and never the refresh token, so the
// long-lived credential stays inside this Worker even if the poller's own secret leaks.
async function machineGrant(request, env, platform) {
  const unauthorized = () => json({error: 'unauthorized'}, 401, {'www-authenticate': 'Bearer'});
  if (!['GET', 'HEAD'].includes(request.method)) return json({error: 'method_not_allowed'}, 405, {allow: 'GET, HEAD'});
  const ready = env.ADMIN_POLLER_TOKEN && env.ADMIN_POLLER_TOKEN.length >= 32 && env.ADMIN_GRANTS && env.ADMIN_GRANT_KEY && env.ADMIN_SESSION_KEY;
  if (!ready) return json({error: 'not_configured'}, 503);
  const offered = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!offered || !await equals(env.ADMIN_SESSION_KEY, offered, env.ADMIN_POLLER_TOKEN)) return unauthorized();
  if (!PLATFORMS[platform]) return json({error: 'unknown_platform'}, 404);

  const {grant, error} = await usableGrant(env, platform);
  if (error) return json({error}, 409);
  return json({
    platform,
    accessToken: grant.accessToken,
    expiresAt: grant.expiresAt,
    scopes: grant.scopes,
    identity: grant.identity,
    accountId: grant.accountId || null,
    tokenType: grant.tokenType || null,
    refreshedAt: grant.refreshedAt
  });
}
