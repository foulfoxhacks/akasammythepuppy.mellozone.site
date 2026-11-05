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
//   - A long-lived Instagram token expires sixty days after it is issued.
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
import { PLACES, TOPICS, deleteReport, listReports, sendTestReport } from './report.js';
import { approveEntry, deleteEntry, listEntries } from './guestbook.js';
import { passesTurnstile } from './turnstile.js';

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
    authorize: 'https://www.instagram.com/oauth/authorize',
    token: 'https://api.instagram.com/oauth/access_token',
    exchange: {
      url: 'https://graph.instagram.com/access_token',
      grantType: 'ig_exchange_token'
    },
    refresh: {
      url: 'https://graph.instagram.com/refresh_access_token',
      grantType: 'ig_refresh_token'
    },
    clientIdParam: 'client_id',
    clientIdVar: 'INSTAGRAM_CLIENT_ID',
    clientSecretVar: 'INSTAGRAM_CLIENT_SECRET',
    scopes: ['instagram_business_basic', 'instagram_business_manage_insights'],
    scopeSeparator: ',',
    pkce: false,
    proven: false,
    identity: {
      url: 'https://graph.instagram.com/me?fields=username',
      pick: (body) => body?.username
    },
    why: 'A long-lived token expires sixty days after it is issued and can only be extended while it is still valid.',
    confirm: 'Instagram-Login endpoints and scope names could not be read from the build environment (Meta documentation requires a login). Confirm them against the app in the Meta dashboard; a wrong value fails on the consent screen with a named error rather than silently.'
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

function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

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
// at all, no framing, no base-tag rewriting. form-action has to name every consent screen a form
// leads to, because a browser applies it to the redirect that follows a form submission: each
// Connect button redirects to a platform, and Sign in with GitHub redirects to GitHub. Leaving
// GitHub out made the sign-in button silently do nothing in Chrome.
const FORM_TARGETS = [GITHUB_AUTHORIZE, ...Object.values(PLATFORMS).map((definition) => definition.authorize)];
const ADMIN_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "script-src 'none'",
  "img-src 'none'",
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
function redirect(location, extra = {}) {
  // Set-Cookie cannot be folded into one comma-joined value, so cookies are appended
  // individually: `cookies` takes a list and each one becomes its own header.
  const {cookies: list = [], ...rest} = extra;
  const response = new Response(null, {status: 303, headers: headers({location, ...rest})});
  for (const cookie of list) response.headers.append('set-cookie', cookie);
  return response;
}

// One way to build an error redirect, so every message decodes the same way wherever it is read.
const errorRedirect = (message) => redirect(`/admin/?error=${encodeURIComponent(String(message).slice(0, 300))}`);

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
  return session;
}

async function issueSession(env, login) {
  const payload = base64url(encoder.encode(JSON.stringify({
    login,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    csrf: randomToken()
  })));
  return `${payload}.${await sign(env.ADMIN_SESSION_KEY, payload)}`;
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

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} · Sammy admin</title>
<style>
:root{color-scheme:dark;--ink:#f7f3ea;--muted:#b9b2a6;--line:#39332c;--panel:#1b1814;--bg:#120f0c;--gold:#efba65;--bad:#f08a7a;--ok:#8fd19e}
*{box-sizing:border-box}body{margin:0;padding:2rem 1rem;background:var(--bg);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:46rem;margin:0 auto}h1{font-size:1.5rem;margin:0 0 .25rem}p{margin:.4rem 0}
.sub{color:var(--muted);margin-bottom:1.5rem}
article{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:1rem 1.1rem;margin:.75rem 0}
h2{font-size:1.1rem;margin:0 0 .35rem;display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap}
.tag{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;border:1px solid var(--line);border-radius:999px;padding:.15rem .55rem;color:var(--muted)}
.tag.connected{color:var(--ok);border-color:var(--ok)}.tag.expiring{color:var(--gold);border-color:var(--gold)}
.tag.missing,.tag.expired,.tag.unreadable{color:var(--bad);border-color:var(--bad)}
small{color:var(--muted);display:block;margin-top:.4rem}
button{font:inherit;cursor:pointer;background:var(--gold);color:#241c10;border:0;border-radius:8px;padding:.5rem 1rem;font-weight:600}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line);font-weight:400}
form{display:inline-block;margin:.6rem .4rem 0 0}
.note{border-left:3px solid var(--gold);padding-left:.75rem;color:var(--muted);font-size:.92rem}
.error{border-left:3px solid var(--bad);padding-left:.75rem;color:var(--ink)}
a{color:var(--gold)}
.gate{max-width:34rem;margin:8vh auto 0}
.gate-site{display:flex;align-items:center;gap:.7rem;margin-bottom:1.5rem;font-size:1.15rem;font-weight:700}
.gate-site img{border-radius:.7rem}
.gate h1{font-size:2rem}
.gate form{display:block;margin:1rem 0}
.gate .cf-turnstile{min-height:65px;margin-bottom:.9rem}
.gate details{margin-top:1.5rem;color:var(--muted)}
.gate summary{cursor:pointer;color:var(--ink)}
.gate-foot{margin-top:2rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem}
</style></head><body><main>${body}</main></body></html>`;
}

function dashboard(states, {message, error} = {}) {
  const cards = Object.entries(PLATFORMS).map(([id, definition]) => {
    const {state, detail} = states[id];
    return `<article>
<h2>${escapeHtml(definition.label)} <span class="tag ${state}">${state}</span></h2>
<p>${escapeHtml(detail)}</p>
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
<p><a href="/admin/reports">Reports</a> · <a href="/admin/guestbook">Guestbook</a></p>
${cards}
<form method="post" action="/admin/logout"><button class="ghost">Sign out</button></form>`);
}

export function reportsPage(reports, {message} = {}) {
  const cards = reports.map((report) => {
    const remove = `<form method="post" action="/admin/reports/delete/${escapeHtml(report.handle)}"><button class="ghost">Delete</button></form>`;
    if (report.unreadable) return `<article><h2>Unreadable report</h2><p>This one could not be opened.</p>${remove}</article>`;
    return `<article>
<h2>${escapeHtml(TOPICS[report.topic] ?? report.topic)} <span class="tag">${escapeHtml(PLACES[report.place] ?? report.place)}</span></h2>
<small>${escapeHtml(report.receivedAt)}${report.when ? ` · happened: ${escapeHtml(report.when)}` : ''}</small>
${report.link ? `<p>${escapeHtml(report.link)}</p>` : ''}
<p style="white-space:pre-wrap">${escapeHtml(report.details)}</p>
<small>Reply to: ${report.email ? escapeHtml(report.email) : 'none given'}</small>
${remove}
</article>`;
  }).join('');
  return page('Reports', `
<h1>Reports</h1>
<p class="sub"><a href="/admin/">Back to connections</a></p>
${message ? `<p class="note">${escapeHtml(message)}</p>` : ''}
${cards || '<p>No reports.</p>'}
<form method="post" action="/admin/reports/test"><button class="ghost">Send a test report</button></form>`);
}

async function reportsRequest(request, env, path, url) {
  if (!env.REPORTS) return html(page('Reports', '<h1>Reports</h1><p>The REPORTS binding is missing.</p>'), 503);
  if (path === '/admin/reports') {
    return html(reportsPage(await listReports(env), {message: url.searchParams.get('message')}));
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
  .replace("img-src 'none'", "img-src 'self'")
  .replace("default-src 'none'", "default-src 'none'; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com");

// The way in. It is real Cloudflare Turnstile in this site's own look, and it says so. The Ray ID is
// Cloudflare's own for this request, which is what anyone would quote if the check went wrong.
function gatePage(request, {error} = {}) {
  const ray = String(request.headers.get('cf-ray') ?? '').slice(0, 40);
  return page('Security check', `
<div class="gate">
<p class="gate-site"><img alt="" height="44" src="/assets/images/site-logo-96.webp" width="44"/><span>akasammythepuppy.me</span></p>
<h1>Security check</h1>
<p class="sub">This is the way into the site’s admin area. A quick check makes sure you’re a person and not a bot, and then GitHub takes it from there.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/admin/login">
<div class="cf-turnstile" data-action="admin" data-sitekey="${TURNSTILE_SITE_KEY}" data-theme="dark"></div>
<button>Sign in with GitHub</button>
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

export function guestbookAdminPage(entries, {message} = {}) {
  const cards = entries.map((entry) => `<article>
<h2>${escapeHtml(entry.name)} <span class="tag ${entry.status === 'approved' ? 'connected' : 'expiring'}">${escapeHtml(entry.status)}</span></h2>
<small>${escapeHtml(entry.date)}</small>
<p style="white-space:pre-wrap">${escapeHtml(entry.message)}</p>
${entry.status === 'approved' ? '' : `<form method="post" action="/admin/guestbook/approve/${escapeHtml(entry.id)}"><button>Approve</button></form>`}
<form method="post" action="/admin/guestbook/delete/${escapeHtml(entry.id)}"><button class="ghost">Delete</button></form>
</article>`).join('');
  return page('Guestbook', `
<h1>Guestbook</h1>
<p class="sub"><a href="/admin/">Back to connections</a></p>
${message ? `<p class="note">${escapeHtml(message)}</p>` : ''}
${cards || '<p>No messages.</p>'}`);
}

async function guestbookAdmin(request, env, path, url) {
  if (!env.SITE_DB) return html(page('Guestbook', '<h1>Guestbook</h1><p>The SITE_DB binding is missing.</p>'), 503);
  if (path === '/admin/guestbook') {
    return html(guestbookAdminPage(await listEntries(env), {message: url.searchParams.get('message')}));
  }
  if (request.method !== 'POST') return redirect('/admin/guestbook');
  const approve = path.match(/^\/admin\/guestbook\/approve\/(.+)$/);
  if (approve && await approveEntry(env, decodeURIComponent(approve[1]))) return redirect('/admin/guestbook?message=Approved.');
  const remove = path.match(/^\/admin\/guestbook\/delete\/(.+)$/);
  if (remove && await deleteEntry(env, decodeURIComponent(remove[1]))) return redirect('/admin/guestbook?message=Deleted.');
  return redirect('/admin/guestbook');
}

// ---------------------------------------------------------------------------- routes

export async function adminRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  // The machine route is checked before anything session-shaped, so a browser cookie can never
  // reach it and its bearer check is the only way in.
  const grantRoute = path.match(/^\/admin\/api\/grant\/([a-z]+)$/);
  if (grantRoute) return machineGrant(request, env, grantRoute[1]);

  const ready = configured(env);
  if (!ready.ok) {
    return html(page('Not configured', `<h1>Admin is not configured</h1>
<p class="sub">These bindings and secrets are missing, so the admin surface is switched off.</p>
<article><p>${ready.missing.map(escapeHtml).join('<br>')}</p>
<small>See the "Platform connections" section of the README. Until they exist the content pipeline keeps using its GitHub Actions secrets, unchanged.</small></article>`), 503);
  }

  if (path === '/admin/login') {
    // Without a Turnstile secret there is nothing to check against, and GitHub is still the gate.
    if (env.TURNSTILE_SECRET_KEY) {
      if (request.method !== 'POST') return redirect('/admin/');
      const failed = (message, status) => html(gatePage(request, {error: message}), status, {'content-security-policy': GATE_CSP});
      try {
        if (!await passesGate(request, env)) return failed('The security check didn’t finish. Please try again.', 403);
      } catch {
        return failed('The security check could not be reached. Please try again.', 503);
      }
    }
    return startGithubLogin(request, env);
  }
  if (path === '/admin/callback') return finishGithubLogin(request, env);

  const session = await readSession(request, env);
  if (!session) {
    if (path === '/admin' && env.TURNSTILE_SECRET_KEY) {
      return html(gatePage(request), 200, {'content-security-policy': GATE_CSP});
    }
    if (path === '/admin') {
      return html(page('Sign in', `<h1>Platform connections</h1>
<p class="sub">This page holds the credentials the content pipeline uses. Sign in with the ${ADMIN_LOGIN} GitHub account.</p>
<form method="get" action="/admin/login"><button>Sign in with GitHub</button></form>`));
    }
    return redirect('/admin/');
  }

  if (path === '/admin/logout') {
    if (request.method !== 'POST') return redirect('/admin/');
    return redirect('/admin/', {cookies: [setCookie(SESSION_COOKIE, '', 0)]});
  }

  if (path === '/admin') {
    const states = {};
    for (const id of Object.keys(PLATFORMS)) states[id] = grantState(await readGrant(env, id));
    return html(dashboard(states, {
      message: url.searchParams.get('connected') ? `${PLATFORMS[url.searchParams.get('connected')]?.label ?? 'Platform'} connected.` : null,
      error: url.searchParams.get('error')
    }));
  }

  if (path === '/admin/reports' || path.startsWith('/admin/reports/')) return reportsRequest(request, env, path, url);
  if (path === '/admin/guestbook' || path.startsWith('/admin/guestbook/')) return guestbookAdmin(request, env, path, url);

  const connect = path.match(/^\/admin\/connect\/([a-z]+)$/);
  if (connect) return startConnect(request, env, connect[1]);

  const disconnect = path.match(/^\/admin\/disconnect\/([a-z]+)$/);
  if (disconnect) return forgetGrant(request, env, disconnect[1]);

  const callback = path.match(/^\/admin\/oauth\/([a-z]+)\/callback$/);
  if (callback) return finishConnect(request, env, callback[1]);

  return html(page('Not found', '<h1>Not found</h1><p><a href="/admin/">Back to connections</a></p>'), 404);
}

async function startGithubLogin(request, env) {
  const state = randomToken();
  await env.ADMIN_GRANTS.put(`state:github:${state}`, '1', {expirationTtl: STATE_TTL_SECONDS});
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

  const token = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded', accept: 'application/json'},
    body: new URLSearchParams({
      client_id: env.ADMIN_GITHUB_CLIENT_ID,
      client_secret: env.ADMIN_GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: new URL('/admin/callback', request.url).toString()
    }),
    signal: AbortSignal.timeout(15000)
  }).then((response) => response.json()).catch(() => ({}));
  if (!token.access_token) {
    const reason = String(token.error ?? 'no_answer').slice(0, 60);
    console.log(JSON.stringify({type: 'admin_sign_in_failed', reason}));
    return html(page('Sign-in failed', `<h1>Sign-in failed</h1><p>GitHub did not return a token (${escapeHtml(reason)}). Start again from <a href="/admin/">the admin page</a>.</p>`), 400);
  }

  const who = await fetch('https://api.github.com/user', {
    headers: {authorization: `Bearer ${token.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'akasammythepuppy-admin'},
    signal: AbortSignal.timeout(15000)
  }).then((response) => response.json()).catch(() => ({}));

  if (who.login !== ADMIN_LOGIN) {
    // Any other GitHub account is refused outright rather than shown a reduced page.
    return html(page('Not permitted', `<h1>Not permitted</h1><p>This admin surface is limited to one account.</p>`), 403);
  }

  return redirect('/admin/', {cookies: [setCookie(SESSION_COOKIE, await issueSession(env, who.login), SESSION_TTL_SECONDS), setCookie(STATE_COOKIE, '', 0)]});
}

async function startConnect(request, env, platform) {
  const definition = PLATFORMS[platform];
  if (!definition) return errorRedirect('Unknown platform');
  if (request.method !== 'POST') return redirect('/admin/');
  for (const name of [definition.clientIdVar, definition.clientSecretVar]) {
    if (!env[name]) return errorRedirect(`${name} is not set on the Worker, so ${definition.label} cannot be connected.`);
  }

  const state = randomToken();
  const verifier = definition.pkce ? randomToken() : null;
  await env.ADMIN_GRANTS.put(`state:${platform}:${state}`, JSON.stringify({verifier}), {expirationTtl: STATE_TTL_SECONDS});

  const url = new URL(definition.authorize);
  url.searchParams.set(definition.clientIdParam, env[definition.clientIdVar]);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', new URL(`/admin/oauth/${platform}/callback`, request.url).toString());
  url.searchParams.set('scope', definition.scopes.join(definition.scopeSeparator));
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
  if (denied) return errorRedirect(`${definition.label}: ${String(denied).slice(0, 180)}`);

  const record = state ? await env.ADMIN_GRANTS.get(`state:${platform}:${state}`) : null;
  if (!code || !state || !record || !await equals(env.ADMIN_SESSION_KEY, state, cookies(request)[STATE_COOKIE] || '')) {
    return errorRedirect('The authorization state did not match. Start again.');
  }
  await env.ADMIN_GRANTS.delete(`state:${platform}:${state}`);
  const {verifier} = JSON.parse(record);

  try {
    let token = await exchange(env, definition, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: new URL(`/admin/oauth/${platform}/callback`, request.url).toString(),
      ...(verifier ? {code_verifier: verifier} : {})
    });

    // Instagram's authorization code buys a short-lived token that must then be exchanged for
    // the long-lived one; every other platform here returns what it will keep using.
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
    return redirect(`/admin/?connected=${platform}`);
  } catch (error) {
    return errorRedirect(error.message);
  }
}

async function forgetGrant(request, env, platform) {
  if (request.method !== 'POST') return redirect('/admin/');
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
    refreshedAt: grant.refreshedAt
  });
}
