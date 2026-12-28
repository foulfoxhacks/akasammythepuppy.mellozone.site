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

import { clearChannelSecret, deliverDue, saveChannelSecret, testChannel } from './notify-delivery.js';
import { clearHookSecret, createHookSecret, hookInfo } from './github-webhook.js';
import { statusCounts } from './status-monitor.js';
import { base64url, encoder, fromBase64url, seal, unseal } from './sealed.js';
import { PLACES, TOPICS, countReports, deleteReport, listAllReports, listReports, sendTestReport } from './report.js';
import { approveEntry, countEntries, deleteEntry, listAllEntries, listEntries } from './guestbook.js';
import { countNewSubmissions, inboxBackend } from './forms.js';
import { boopTotal } from './boop.js';
import { latestLive } from './live-status.js';
import { passesTurnstile } from './turnstile.js';
import { escapeHtml, page } from './admin-ui.js';
import { readSettings, saveSetting } from './site-settings.js';
import { SIGN_IN, changeKeys, finishSignIn, keyGroups, readyProviders, signInUrl } from './admin-keys.js';
import { submitChanged } from './indexnow.js';
import { googleStatus, refreshGoogle, googlePropertiesStatus, refreshGoogleProperties, selectGoogleProperty, googleAnalyticsPropertiesStatus, refreshGoogleAnalyticsProperties, selectGoogleAnalyticsProperty, googleSitemapsStatus, refreshGoogleSitemaps, inspectGoogleUrl, googleCoverageStatus, inspectSitemapBatch, googleGenerativeAiImportsStatus, importGoogleGenerativeAiCsv } from './google-reporting.js';
import { readReport } from './seo-history.js';
import { countSubscriptions, latestAlert, sendAlert, vapidKeys } from './live-alerts.js';
import { appSecretSource, saveAppSecret, subscribe, subscriptionStatus, unsubscribe } from './twitch-eventsub.js';
import { downloadHeaders, fullBackup, guestbookCsv, reportsCsv, settingsBackup } from './admin-backup.js';
import { fetchFeed, htmlToMarkdown, importedEntry } from './feed-import.js';
import { COLLECTIONS, describePublishAt, entryFields, frontmatter, newEntryFile, readEntryForm, serializeEntry } from './entries.js';
import { COMMIT_SHA, ENTRY_FILE, INSTALL_URL, commitDetails, commitFiles, contentPath, entryHistory, headCommit, readEntry, readRecordFile, recordHistory, writeEntry, writeRecordFile } from './github-content.js';
import { BULK_MAX, COMMITTING, recategorizeText, rescheduleText } from './content-workflow.js';
import { createPreview } from './draft-preview.js';
import { MENU_FILE, checkMenu, serializeMenu } from './site-menu.js';
import { webAnalyticsReport } from './web-analytics.js';
import { categoriesFor } from './entries.js';
import { changeAutopost, changeAutopostSettings, testAutopostPlatform, openAutopost } from './admin-autopost.js';
import { changeFeeder, openFeeder } from './feeder.js';
import { changeRestricted, openRestricted } from './restricted.js';
import { KINDS, RECORD_FILES, applyRecordChange, isKind, readRecordForm, recordProblems, serializeRecords } from './records.js';
import { CRON_TICK_PATH, audit, forwardToConsole, isConsolePath, recordSession, revokeSessionRecord, safeNext, sessionStillValid } from './admin-console.js';
import { AUTH_NOTICE, listAccess, moderateAccess, recordAuth, revealAccessIp, sessionReference } from './auth-access.js';
import { CLEAR_SITE_PASS, withSitePass } from './maintenance.js';
import { probePath } from './redirects.js';
import { refreshNow, setHidden, setPlatformShown, socialStatus } from './social-feed.js';
import { testApp } from './github-app.js';
import { latestChecks, runProviderTest } from './provider-tests.js';
import { runSecurityWatchNow, securityReport } from './security-watch.js';
import { CloudflareError, buildLog, deployOverview, purgeCache, rollback, startBuild } from './admin-deploys.js';
import { allNotifications, localNotifications, urgentCount } from './admin-notifications.js';
import {
  CHALLENGE_TTL_SECONDS, MAX_ATTEMPTS, PENDING_TTL_SECONDS, REGISTER_CHALLENGE_KEY, TOTP_PENDING_KEY, attemptsKey, authChallengeKey,
  authenticationOptions, factorSummary, newBackupCodes, newTotpSecret, otpauthUri, readFactors, registrationOptions, relyingParty,
  stepRequired, useBackupCode, verifyAuthentication, verifyRegistration, verifyTotp, writeFactors
} from './admin-mfa.js';
import { THEME_FILE, checkTheme, cleanOverrides, serializeTheme } from './theme-studio.js';
import themeManifest from '../../src/data/theme-manifest.json' with { type: 'json' };
import { checkPage, describeChanges, pageById, pagePath, readPage } from './page-blocks.js';
import pageAnchors from '../../src/data/page-anchors.json' with { type: 'json' };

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
  // Autopost's TikTok photo posts (autopost.js). A TikTok app of its own (its own client key, made
  // in sandbox mode until TikTok audits it) so asking for video.publish can never break the read
  // connection above. Until the audit, TikTok makes every post it sends private.
  tiktokpost: {
    label: 'TikTok posting',
    account: 'akasammythepuppy',
    authorize: 'https://www.tiktok.com/v2/auth/authorize/',
    token: 'https://open.tiktokapis.com/v2/oauth/token/',
    clientIdParam: 'client_key',
    clientIdVar: 'TIKTOK_POST_CLIENT_KEY',
    clientSecretVar: 'TIKTOK_POST_CLIENT_SECRET',
    scopes: ['user.info.basic', 'video.publish'],
    scopeSeparator: ',',
    pkce: false,
    proven: false,
    // The posting app has user.info.basic only, which does not cover the username. TikTok gives one
    // account the same union_id in every app of a developer, so the account is checked against the
    // TikTok connection's own: the same union_id means the same @akasammythepuppy.
    identity: {
      url: 'https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,display_name',
      pick: (body) => body?.data?.user?.union_id,
      sameAs: 'tiktok',
      sameAsUrl: 'https://open.tiktokapis.com/v2/user/info/?fields=union_id,username',
      sameAsPick: (body) => ({union: body?.data?.user?.union_id, name: body?.data?.user?.username})
    },
    why: 'Sends Autopost photo posts. Private until TikTok audits the app.',
    confirm: 'Needs a separate TikTok app with the Content Posting API (Direct Post) and video.publish, its client key and secret saved on the Worker as TIKTOK_POST_CLIENT_KEY and TIKTOK_POST_CLIENT_SECRET, the redirect URI /admin/oauth/tiktokpost/callback, the TikTok connection already connected (the account is matched to it by union_id), and the URL prefix https://akasammythepuppy.me/autopost/ verified for photo pulls. Not yet tried against TikTok; posts stay private until the app passes TikTok’s audit.'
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
  // Instagram through Facebook Login for Business on its own Meta app ("Sammy Site Social", no
  // business portfolio), with a login configuration that grants a user token with instagram_basic
  // and the Page permissions. The Instagram account is found through the Page it is linked to,
  // and what is kept is that Page's own token, which does not expire and reads both the Instagram
  // account and the Page's posts.
  instagram: {
    label: 'Instagram',
    account: 'akasammythepuppy',
    authorize: 'https://www.facebook.com/v26.0/dialog/oauth',
    token: 'https://graph.facebook.com/v26.0/oauth/access_token',
    clientIdParam: 'client_id',
    clientIdVar: 'INSTAGRAM_LOGIN_CLIENT_ID',
    clientSecretVar: 'INSTAGRAM_LOGIN_CLIENT_SECRET',
    configIdVar: 'INSTAGRAM_CONFIG_ID',
    meta: true,
    scopes: ['instagram_basic', 'pages_show_list', 'pages_read_engagement'],
    scopeSeparator: ',',
    pkce: false,
    proven: false,
    identity: {
      // The Page token's /me is the Page, so the check asks for the Instagram account itself.
      url: (grant) => `https://graph.facebook.com/v26.0/${encodeURIComponent(grant.accountId ?? 'me')}?fields=id,username`,
      pick: (body) => body?.username
    },
    why: 'Reads the Instagram account’s posts and counts, and the linked Facebook Page’s posts, with the Page’s own token, which does not expire.',
    confirm: 'Needs the "Sammy Site Social" Meta app: its App ID saved on the Worker as INSTAGRAM_LOGIN_CLIENT_ID, its App Secret as INSTAGRAM_LOGIN_CLIENT_SECRET, its Facebook Login for Business configuration (user access token with instagram_basic, pages_show_list and pages_read_engagement) as INSTAGRAM_CONFIG_ID, and the redirect URI /admin/oauth/instagram/callback. The Instagram account must be a Creator or Business account linked to a Facebook Page you manage. Not yet tried against Meta.'
  },
  // Classic Facebook Login on its own Consumer-type Meta app ("Sammy Site Login"), with public_profile
  // only: a Consumer app cannot ask for Page permissions. It confirms which Facebook account signed
  // in; the Page's posts are read with the Page token the Instagram connection keeps.
  facebook: {
    label: 'Facebook',
    account: null,
    authorize: 'https://www.facebook.com/v26.0/dialog/oauth',
    token: 'https://graph.facebook.com/v26.0/oauth/access_token',
    clientIdParam: 'client_id',
    clientIdVar: 'FACEBOOK_CLIENT_ID',
    clientSecretVar: 'FACEBOOK_CLIENT_SECRET',
    meta: true,
    scopes: ['public_profile'],
    scopeSeparator: ',',
    pkce: false,
    proven: false,
    identity: {
      url: 'https://graph.facebook.com/v26.0/me?fields=id,name',
      pick: (body) => body?.name
    },
    why: 'Confirms the Facebook account with classic Facebook Login (public_profile). The Page’s posts come through the Instagram connection.',
    confirm: 'Needs the "Sammy Site Login" Meta app (Consumer type, classic Facebook Login): its App ID saved on the Worker as FACEBOOK_CLIENT_ID, its App Secret as FACEBOOK_CLIENT_SECRET, and the redirect URI /admin/oauth/facebook/callback. Not yet tried against Meta.'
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
  if (!await sessionStillValid(env, session, request)) return null;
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
    await recordAuth(env,request,{surface:'admin',provider:via,outcome:'success',accountId:login,registered:'yes',sessionRef:await sessionReference(session.sid)});
  }
  return `${payload}.${await sign(env.ADMIN_SESSION_KEY, payload)}`;
}

// ---------------------------------------------------------------------------- second step (admin-mfa.js)

const MFA_COOKIE = 'admin_mfa';
const mfaOrigin = (env) => relyingParty(env.SITE_ORIGIN || SITE_ORIGIN);

/** Finishes a provider sign-in: a session now, or the second step first when a factor is enrolled. */
async function completeSignIn(env, request, {login, githubToken = null, via, next}) {
  const factors = await readFactors(env);
  if (!stepRequired(env, factors)) {
    return redirect(next, {cookies: [setCookie(SESSION_COOKIE, await issueSession(env, login, githubToken, via, request), SESSION_TTL_SECONDS), setCookie(STATE_COOKIE, '', 0)]});
  }
  const pending = {purpose: 'mfa', login, via, next: safeNext(next), nonce: randomToken(), exp: Math.floor(Date.now() / 1000) + PENDING_TTL_SECONDS,
    ...(githubToken ? {gh: await seal(env, {token: githubToken})} : {})};
  const payload = base64url(encoder.encode(JSON.stringify(pending)));
  await audit(env, request, {actor: login, via, action: 'sign-in.second-step', target: via});
  await recordAuth(env,request,{surface:'admin',provider:via,outcome:'mfa',accountId:login,registered:'yes'});
  return redirect('/admin/verify', {cookies: [setCookie(MFA_COOKIE, `${payload}.${await sign(env.ADMIN_SESSION_KEY, payload)}`, PENDING_TTL_SECONDS), setCookie(STATE_COOKIE, '', 0)]});
}

async function readPending(request, env) {
  const raw = cookies(request)[MFA_COOKIE];
  const [payload, signature] = String(raw ?? '').split('.');
  if (!payload || !signature || !await equals(env.ADMIN_SESSION_KEY, signature, await sign(env.ADMIN_SESSION_KEY, payload))) return null;
  let pending;
  try { pending = JSON.parse(new TextDecoder().decode(fromBase64url(payload))); } catch { return null; }
  if (pending.purpose !== 'mfa' || pending.login !== ADMIN_LOGIN || !Number.isFinite(pending.exp) || pending.exp * 1000 <= Date.now()) return null;
  return pending;
}

/** One failed try against this pending sign-in; the fifth ends it. */
async function failedTry(env, pending) {
  const key = attemptsKey(pending.nonce);
  const tries = Number(await env.ADMIN_GRANTS.get(key) ?? 0) + 1;
  await env.ADMIN_GRANTS.put(key, String(tries), {expirationTtl: PENDING_TTL_SECONDS});
  return tries >= MAX_ATTEMPTS;
}
const triesUsed = async (env, pending) => Number(await env.ADMIN_GRANTS.get(attemptsKey(pending.nonce)) ?? 0) >= MAX_ATTEMPTS;

async function verifiedCookies(env, request, pending, method) {
  let githubToken = null;
  try { githubToken = pending.gh ? (await unseal(env, pending.gh))?.token ?? null : null; } catch {}
  await env.ADMIN_GRANTS.delete(attemptsKey(pending.nonce)).catch(() => {});
  const session = await issueSession(env, pending.login, githubToken, pending.via, request);
  await audit(env, request, {actor: pending.login, via: pending.via, action: 'sign-in.verified', target: method});
  return [setCookie(SESSION_COOKIE, session, SESSION_TTL_SECONDS), setCookie(MFA_COOKIE, '', 0)];
}

const VERIFY_CSP = ADMIN_CSP.replace("script-src 'none'", "script-src 'self'; connect-src 'self'");

function verifyPage(factors, {error = '', status = 200} = {}) {
  const parts = [];
  if (factors.totp) parts.push(`<article><form method="post" action="/admin/verify"><label for="code"><strong>Code from your authenticator app</strong></label><br>
<input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus class="code-input totp">
<button>Verify</button></form></article>`);
  if (factors.passkeys.length) parts.push(`<article><button type="button" id="passkey" data-passkey>Use a passkey</button><p id="passkey-status" role="status" class="sub"></p>
<noscript><p class="note">A passkey needs JavaScript in this tab.</p></noscript></article>`);
  if (factors.backup.length) parts.push(`<details><summary>Use a backup code instead</summary><form method="post" action="/admin/verify"><input name="backup" autocomplete="off" aria-label="Backup code" maxlength="20" required class="code-input"><button class="ghost">Use code</button></form><small>Each backup code works once.</small></details>`);
  if (factors.broken) parts.push('<p class="error">The saved sign-in factors couldn’t be read. Turn the step off with ADMIN_MFA_OFF=true on the Worker in the Cloudflare dashboard, sign in, and set them up again.</p>');
  return html(page('Second step', `<h1>One more step</h1><p class="sub">Confirm it’s you with any one of these.</p>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${parts.join('\n')}
<p class="gate-foot"><a href="/admin/">Start again</a></p>${factors.passkeys.length ? '<script src="/assets/js/admin-verify.js" defer></script>' : ''}`), status, {'content-security-policy': VERIFY_CSP});
}

/** /admin/verify and its passkey calls: before any session exists. */
async function verifyRequest(request, env, path) {
  const pending = await readPending(request, env);
  const expired = () => html(page('Sign-in expired', '<h1>That sign-in has expired</h1><p>Start again from <a href="/admin/">the admin page</a>.</p>'), 401, {'set-cookie': setCookie(MFA_COOKIE, '', 0)});
  if (!pending) return path === '/admin/verify' && request.method === 'GET' ? redirect('/admin/') : (path === '/admin/verify' ? expired() : json({error: 'expired'}, 401));
  if (await triesUsed(env, pending)) return path === '/admin/verify' ? expired() : json({error: 'expired'}, 401);
  const factors = await readFactors(env);
  const rp = mfaOrigin(env);

  if (path === '/admin/verify/passkey/options' && request.method === 'POST') {
    if (!factors.passkeys.length) return json({error: 'no_passkeys'}, 400);
    const options = authenticationOptions(rp, factors.passkeys);
    await env.ADMIN_GRANTS.put(authChallengeKey(pending.nonce), options.challenge, {expirationTtl: CHALLENGE_TTL_SECONDS});
    return json(options);
  }
  if (path === '/admin/verify/passkey' && request.method === 'POST') {
    const challenge = await env.ADMIN_GRANTS.get(authChallengeKey(pending.nonce));
    await env.ADMIN_GRANTS.delete(authChallengeKey(pending.nonce));
    const answer = await request.json().catch(() => null);
    const result = challenge ? await verifyAuthentication(answer, challenge, rp, factors.passkeys) : {error: 'The passkey request expired. Try again.'};
    if (result.error) {
      const over = await failedTry(env, pending);
      await recordAuth(env,request,{surface:'admin',provider:pending.via,outcome:'failure',accountId:pending.login,registered:'yes'});
      return json({error: over ? 'Too many tries. Start again from the admin page.' : result.error}, over ? 401 : 400);
    }
    await writeFactors(env, {...factors, passkeys: result.passkeys});
    const response = json({next: pending.next});
    for (const cookie of await verifiedCookies(env, request, pending, 'passkey')) response.headers.append('set-cookie', cookie);
    return response;
  }
  if (path !== '/admin/verify') return json({error: 'not_found'}, 404);
  if (request.method === 'GET') return verifyPage(factors);
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);

  const form = await request.formData().catch(() => null);
  const code = String(form?.get('code') ?? '');
  const backup = String(form?.get('backup') ?? '');
  if (code && factors.totp) {
    const step = await verifyTotp(factors.totp.secret, code, Date.now(), factors.totp.lastStep ?? -1);
    if (step !== null) {
      await writeFactors(env, {...factors, totp: {...factors.totp, lastStep: step}});
      return redirect(pending.next, {cookies: await verifiedCookies(env, request, pending, 'authenticator')});
    }
  } else if (backup && factors.backup.length) {
    const left = await useBackupCode(factors.backup, backup);
    if (left) {
      await writeFactors(env, {...factors, backup: left});
      return redirect(pending.next, {cookies: await verifiedCookies(env, request, pending, 'backup-code')});
    }
  }
  await recordAuth(env,request,{surface:'admin',provider:pending.via,outcome:'failure',accountId:pending.login,registered:'yes'});
  if (await failedTry(env, pending)) return expired();
  return verifyPage(factors, {error: code ? 'That code didn’t match. Codes change every 30 seconds.' : 'That backup code isn’t valid or was already used.', status: 400});
}

/** The console's Sign-in security page, through the backend. Every change needs a fresh sign-in. */
async function mfaBackend(env, session, path, body) {
  const factors = await readFactors(env);
  const rp = mfaOrigin(env);
  const withBackups = async (next) => {
    if (next.backup.length) return {next, codes: null};
    const {codes, hashes} = await newBackupCodes();
    return {next: {...next, backup: hashes}, codes};
  };
  if (path === '/mfa') return [factorSummary(env, factors), 200];
  if (!freshSignIn(session)) return [{error: 'stale_sign_in'}, 403];
  if (factors.broken) return [{error: 'The saved factors couldn’t be read; see the note on this page.'}, 409];
  if (path === '/mfa/totp/start') {
    const secret = newTotpSecret();
    await env.ADMIN_GRANTS.put(TOTP_PENDING_KEY, await seal(env, {secret}), {expirationTtl: 600});
    return [{secret, uri: otpauthUri(secret, session.login)}, 200];
  }
  if (path === '/mfa/totp/confirm') {
    let pending = null;
    try { pending = await unseal(env, await env.ADMIN_GRANTS.get(TOTP_PENDING_KEY)); } catch {}
    if (!pending?.secret) return [{error: 'Start again: the setup code expired after 10 minutes.'}, 400];
    const step = await verifyTotp(pending.secret, body.code, Date.now());
    if (step === null) return [{error: 'That code didn’t match. Check the time on your phone and try the next code.'}, 400];
    const {next, codes} = await withBackups({...factors, totp: {secret: pending.secret, lastStep: step, addedAt: new Date().toISOString()}});
    await writeFactors(env, next);
    await env.ADMIN_GRANTS.delete(TOTP_PENDING_KEY);
    return [{ok: true, codes}, 200];
  }
  if (path === '/mfa/totp/remove') {
    await writeFactors(env, {...factors, totp: null});
    return [{ok: true}, 200];
  }
  if (path === '/mfa/passkey/options') {
    const options = await registrationOptions(rp, session.login, factors.passkeys);
    await env.ADMIN_GRANTS.put(REGISTER_CHALLENGE_KEY, options.challenge, {expirationTtl: CHALLENGE_TTL_SECONDS});
    return [options, 200];
  }
  if (path === '/mfa/passkey/add') {
    const challenge = await env.ADMIN_GRANTS.get(REGISTER_CHALLENGE_KEY);
    await env.ADMIN_GRANTS.delete(REGISTER_CHALLENGE_KEY);
    if (!challenge) return [{error: 'The passkey request expired. Try again.'}, 400];
    if (factors.passkeys.length >= 10) return [{error: 'Ten passkeys is the most the console keeps. Remove one first.'}, 400];
    const result = await verifyRegistration(body.answer, challenge, rp, {name: body.name});
    if (result.error) return [result, 400];
    if (factors.passkeys.some((item) => item.id === result.passkey.id)) return [{error: 'That passkey is already added.'}, 400];
    const {next, codes} = await withBackups({...factors, passkeys: [...factors.passkeys, result.passkey]});
    await writeFactors(env, next);
    return [{ok: true, name: result.passkey.name, codes}, 200];
  }
  if (path === '/mfa/passkey/remove') {
    if (!factors.passkeys.some((item) => item.id === body.id)) return [{error: 'That passkey wasn’t found.'}, 404];
    await writeFactors(env, {...factors, passkeys: factors.passkeys.filter((item) => item.id !== body.id)});
    return [{ok: true}, 200];
  }
  if (path === '/mfa/backup/new') {
    if (!factors.totp && !factors.passkeys.length) return [{error: 'Add an authenticator app or a passkey first.'}, 400];
    const {codes, hashes} = await newBackupCodes();
    await writeFactors(env, {...factors, backup: hashes});
    return [{ok: true, codes}, 200];
  }
  return [{error: 'not_found'}, 404];
}

// A sensitive change needs a sign-in from the last 15 minutes (spec §4.3).
const STEP_UP_SECONDS = 15 * 60;
const freshSignIn = (session) => Date.now() / 1000 - (session?.authAt ?? 0) <= STEP_UP_SECONDS;

/** A Deploys answer: the result, or the CloudflareError's own message and status. */
async function deployAnswer(work) {
  try {
    return json(await work());
  } catch (error) {
    if (error instanceof CloudflareError) return json({error: error.message}, error.status);
    throw error;
  }
}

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

function grantState(grant, now = Date.now(), allowedScopes = []) {
  if (!grant) return {state: 'missing', detail: 'Never connected here.'};
  if (grant.broken) return {state: 'unreadable', detail: 'Stored grant could not be decrypted. ADMIN_GRANT_KEY has probably changed; reconnect.'};
  const expires = Date.parse(grant.expiresAt || '');
  const refreshExpires = Date.parse(grant.refreshExpiresAt || '');
  if (Number.isFinite(refreshExpires) && refreshExpires <= now) return {state: 'expired', detail: 'The refresh credential has lapsed. Reconnect.'};
  if (Number.isFinite(refreshExpires) && refreshExpires - now < 14 * 86400000) {
    return {state: 'expiring', detail: `Refresh credential expires ${grant.refreshExpiresAt.slice(0, 10)}.`};
  }
  if (!grant.refreshToken && Number.isFinite(expires) && expires <= now) return {state: 'expired', detail: 'The access token has lapsed and there is nothing to refresh it with.'};
  const known = Array.isArray(grant.scopes) ? allowedScopes.filter((scope) => grant.scopes.includes(scope)) : [];
  return {state: 'connected', detail: `Account ${grant.identity}. Requested scopes recorded: ${known.join(', ') || 'none'}.`};
}


function graphVersion(env) {
  return /^v\d+\.\d+$/.test(env.INSTAGRAM_API_VERSION || '') ? env.INSTAGRAM_API_VERSION : 'v26.0';
}

function instagramRedirectUri(platform) {
  return new URL(`/admin/oauth/${platform}/callback`, SITE_ORIGIN).toString();
}

async function instagramGraphJson(url, accessToken, label = 'Instagram Graph API') {
  const response = await fetch(url, {
    headers: {authorization: `Bearer ${accessToken}`, accept: 'application/json'},
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    const detail = payload.error?.message || payload.error_description || `HTTP ${response.status}`;
    throw new Error(`${label}: ${String(detail).slice(0, 180)}`);
  }
  return payload;
}

async function metaJson(url, label, init = {}) {
  const response = await fetch(url, {headers: {accept: 'application/json'}, signal: AbortSignal.timeout(15000), ...init});
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error || payload.error_message) {
    const detail = payload.error?.message || payload.error_message || payload.error_description || `HTTP ${response.status}`;
    throw new Error(`${label}: ${String(detail).slice(0, 180)}`);
  }
  return payload;
}

// Facebook's code exchange, for both Meta apps: the one-use code becomes a short-lived user token,
// which is exchanged for a long-lived one, so a Page token taken from it does not expire.
async function exchangeFacebookCode(env, code, redirectUri, definition = PLATFORMS.facebook) {
  const clientId = env[definition.clientIdVar];
  const clientSecret = env[definition.clientSecretVar];
  const graph = `https://graph.facebook.com/${graphVersion(env)}/oauth/access_token`;
  const first = new URL(graph);
  first.searchParams.set('client_id', clientId);
  first.searchParams.set('client_secret', clientSecret);
  first.searchParams.set('redirect_uri', redirectUri);
  first.searchParams.set('code', code);
  const short = await metaJson(first, `${definition.label} code exchange`);
  if (!short.access_token) throw new Error(`${definition.label} code exchange returned no token`);
  const second = new URL(graph);
  second.searchParams.set('grant_type', 'fb_exchange_token');
  second.searchParams.set('client_id', clientId);
  second.searchParams.set('client_secret', clientSecret);
  second.searchParams.set('fb_exchange_token', short.access_token);
  const long = await metaJson(second, `${definition.label} long-lived token exchange`);
  if (!long.access_token) throw new Error(`${definition.label} long-lived token exchange returned no token`);
  return long;
}

async function debugToken(env, definition, token, label) {
  const appToken = `${env[definition.clientIdVar]}|${env[definition.clientSecretVar]}`;
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/debug_token`);
  url.searchParams.set('input_token', token);
  url.searchParams.set('access_token', appToken);
  const data = (await instagramGraphJson(url, appToken, label)).data;
  if (!data?.is_valid) throw new Error(`${label}: the access token is invalid`);
  if (String(data.app_id) !== String(env[definition.clientIdVar])) throw new Error(`${label}: the token belongs to a different Meta app`);
  return data;
}

const expiry = (seconds) => Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? new Date(Number(seconds) * 1000).toISOString() : null;

// The Instagram account is reached through the Facebook Page it is linked to. The Page whose linked
// Instagram account is @akasammythepuppy is the one kept, with its own token.
export async function inspectInstagramPageGrant(env, accessToken) {
  const definition = PLATFORMS.instagram;
  const data = await debugToken(env, definition, accessToken, 'Instagram (Facebook Graph API)');
  const scopes = Array.isArray(data.scopes) ? data.scopes : [];
  requireScopes(definition, scopes);

  const pagesUrl = new URL(`https://graph.facebook.com/${graphVersion(env)}/me/accounts`);
  pagesUrl.searchParams.set('fields', 'id,name,access_token,instagram_business_account{id,username}');
  pagesUrl.searchParams.set('limit', '50');
  const pages = (await instagramGraphJson(pagesUrl, accessToken, 'Instagram (Facebook Graph API)')).data;
  const list = Array.isArray(pages) ? pages : [];
  const page = list.find((item) => /^\d+$/.test(String(item?.id ?? '')) && typeof item.access_token === 'string' && item.access_token &&
    String(item.instagram_business_account?.username ?? '').toLowerCase() === definition.account &&
    /^\d+$/.test(String(item.instagram_business_account?.id ?? '')));
  // No Page at all: Meta's login ran as a Page profile (a Page owns no Pages), or the "Choose the Pages"
  // step left every Page unticked. Say so, since relinking Instagram won't help.
  if (!list.length) {
    throw new Error('Meta granted no Facebook Pages. Switch Facebook back to your personal profile if it is acting as a Page, then connect again and tick Sammy The Femboy Puppy on the Pages step. Nothing was stored.');
  }
  if (!page) {
    throw new Error(list.some((item) => item?.instagram_business_account)
      ? 'The Pages you granted are linked to a different Instagram account, not @akasammythepuppy. Nothing was stored.'
      : 'No Instagram professional account is linked to the Pages you granted. Make @akasammythepuppy a Creator or Business account, link it to your Facebook Page, and grant that Page. Nothing was stored.');
  }
  const pageData = await debugToken(env, definition, page.access_token, 'Instagram (Facebook Graph API)').catch(() => ({}));
  return {
    scopes,
    identity: String(page.instagram_business_account.username),
    accountId: String(page.instagram_business_account.id),
    pageId: String(page.id),
    pageName: String(page.name ?? '').slice(0, 80),
    pageToken: page.access_token,
    // A Page token taken from a long-lived user token does not expire (expires_at 0).
    expiresAt: expiry(pageData.expires_at ?? data.expires_at)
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

async function identityJson(url, accessToken, label) {
  const response = await fetch(url, {headers: {authorization: `Bearer ${accessToken}`, accept: 'application/json'}, signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(`${label} identity check: ${response.status}`);
  return response.json();
}

// An app that may not read the username is matched to another connection's verified account by
// an ID both apps see (TikTok's union_id), and takes that account's name.
async function verifySameAccount(definition, env, accessToken) {
  const mine = definition.identity.pick(await identityJson(definition.identity.url, accessToken, definition.label));
  if (!mine) throw new Error(`${definition.label} identity check returned no account ID`);
  const other = PLATFORMS[definition.identity.sameAs];
  const {grant} = await usableGrant(env, definition.identity.sameAs);
  if (!grant) throw new Error(`Connect ${other.label} first: ${definition.label} is matched to its account. Nothing was stored.`);
  const reference = definition.identity.sameAsPick(await identityJson(definition.identity.sameAsUrl, grant.accessToken, other.label));
  if (!reference.union || String(reference.union) !== String(mine)) {
    throw new Error(`${definition.label} consent completed as a different TikTok account from the ${other.label} connection (${reference.name || 'unknown'}); nothing was stored`);
  }
  if (String(reference.name ?? '').toLowerCase() !== definition.account.toLowerCase()) {
    throw new Error(`The ${other.label} connection is ${reference.name || 'unknown'}, not ${definition.account}; nothing was stored`);
  }
  return String(reference.name);
}

async function verifyIdentity(definition, env, accessToken) {
  if (definition.identity.sameAs) return verifySameAccount(definition, env, accessToken);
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
  const margin = definition.refreshMarginSeconds ?? REFRESH_MARGIN_SECONDS;
  const fresh = !Number.isFinite(expires) || expires - Date.now() > margin * 1000;
  if (fresh) return {grant};
  const refreshConfig = definition.refresh;
  // Instagram extends the access token itself, so it needs no refresh token, only one that works.
  if (!grant.refreshToken && !(refreshConfig && expires > Date.now())) return {error: 'expired_no_refresh'};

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
  if (grant.accountId) next.accountId = grant.accountId;
  if (grant.tokenType) next.tokenType = grant.tokenType;
  await writeGrant(env, platform, next);
  return {grant: next};
}

// ---------------------------------------------------------------------------- pages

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
<p class="note">${AUTH_NOTICE} <a href="/privacy/">Privacy policy</a>.</p>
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

// ---------------------------------------------------------------------------- backup

// Each download reads only the data it writes, and uses the uncapped readers, so the file really is
// every message and every report. The console's Backup page asks for these through the backend.
async function backupDownload(env, path) {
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
  return json({error: 'not_found'}, 404);
}

// ---------------------------------------------------------------------------- overview

const settle = (work) => Promise.resolve().then(work).then((value) => ({ok: true, value}), () => ({ok: false}));

async function connectionStates(env) {
  const states = {};
  for (const id of Object.keys(PLATFORMS)) {
    const definition = PLATFORMS[id];
    const grant = await readGrant(env, id);
    // Only declared scope names leave this Worker. A grant may have inherited requested scopes
    // when the provider omitted them, so this is recorded metadata, not an upstream confirmation.
    const recordedScopes = Array.isArray(grant?.scopes)
      ? definition.scopes.filter((scope) => grant.scopes.includes(scope))
      : null;
    const required = [definition.clientIdVar, definition.clientSecretVar, ...(definition.configIdVar ? [definition.configIdVar] : [])];
    states[id] = {
      ...grantState(grant, Date.now(), definition.scopes),
      credentialsConfigured: required.every((name) => Boolean(env[name])),
      recordedScopes,
      failure: await readFailure(env, id)
    };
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

// ---------------------------------------------------------------------------- post editor

const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date());

// The editor's answers for the console (backendRequest). Reading and committing use the GitHub key
// sealed in this session, so a Discord or Google session can see the library but not open or publish.
async function contentAccess(env, session) {
  const token = await sessionGithubToken(env, session);
  const other = session.via && session.via !== 'github' ? SIGN_IN[session.via]?.label ?? session.via : null;
  return {canPublish: Boolean(token), signedInWith: other, installUrl: INSTALL_URL};
}

/**
 * The GitHub key in this session for reading posts, or the refusal to answer with: posts are read
 * through GitHub, so a Discord or Google session, or one from before keys were sealed, has none.
 * `doing` finishes "sign in with GitHub to ...".
 */
async function readingToken(env, session, doing = 'edit') {
  const token = await sessionGithubToken(env, session);
  if (token) return {token};
  if (session.via && session.via !== 'github') {
    return {refusal: [{error: 'not_github', title: `Sign in with GitHub to ${doing}`, text: `You signed in with ${SIGN_IN[session.via]?.label ?? session.via}. Posts are read and published through GitHub, so sign out and sign in with GitHub to ${doing === 'edit' ? 'edit them' : doing}.`}, 403]};
  }
  return {refusal: [{error: 'no_token', title: `Sign in again to ${doing}`, text: 'This session can’t read or publish posts yet. Sign out and sign in again, so the panel gets a fresh key from GitHub.'}, 403]};
}

async function openEntry(env, session, file) {
  const match = file.match(ENTRY_FILE);
  if (!match) return [{error: 'bad_file', title: 'Not found', text: 'That isn’t a post or changelog file.'}, 404];
  const {token, refusal} = await readingToken(env, session);
  if (refusal) return refusal;
  const loaded = await readEntry(token, file);
  if (loaded.missing) return [{error: 'missing', title: 'Not found', text: 'That file isn’t on GitHub.'}, 404];
  if (loaded.error) return [{error: loaded.error, title: 'Can’t open that file', text: loaded.text}, 502];
  const entry = entryFields(loaded.text);
  return [{collection: match[1], file, sha: loaded.sha, entry, live: entry.draft ? null : `/${match[1]}/${entry.slug || match[3]}/`}, 200];
}

/**
 * A post's versions for the console's history page: the commits on main that changed the file,
 * newest first, and its title now (null once the file is gone from main).
 */
async function historyOfEntry(env, session, file) {
  const match = file.match(ENTRY_FILE);
  if (!match) return [{error: 'bad_file', title: 'Not found', text: 'That isn’t a post or changelog file.'}, 404];
  const {token, refusal} = await readingToken(env, session, 'see its history');
  if (refusal) return refusal;
  const [history, current] = await Promise.all([entryHistory(token, file), readEntry(token, file)]);
  for (const part of [history, current]) if (part.error) return [{error: part.error, title: 'Can’t read the history', text: part.text}, 502];
  const title = current.missing ? null : String(frontmatter(current.text).data.title ?? '') || null;
  return [{collection: match[1], file, title, exists: !current.missing, commits: history.commits, more: history.more}, 200];
}

/**
 * One version of a post and the file as it is now, for the console's comparison. Either text is
 * null when the file didn't exist then, or doesn't now. Only post and changelog files, and only a
 * full commit id, can be asked for.
 */
async function versionOfEntry(env, session, file, sha) {
  const match = file.match(ENTRY_FILE);
  if (!match) return [{error: 'bad_file', title: 'Not found', text: 'That isn’t a post or changelog file.'}, 404];
  if (!COMMIT_SHA.test(sha)) return [{error: 'bad_version', title: 'Not found', text: 'That isn’t a version of this file.'}, 404];
  const {token, refusal} = await readingToken(env, session, 'compare versions');
  if (refusal) return refusal;
  const [commit, then, now] = await Promise.all([commitDetails(token, sha), readEntry(token, file, {ref: sha}), readEntry(token, file)]);
  if (commit.missing) return [{error: 'missing', title: 'Not found', text: 'That version isn’t on GitHub.'}, 404];
  for (const part of [commit, then, now]) if (part.error) return [{error: part.error, title: 'Can’t compare versions', text: part.text}, 502];
  const title = [now, then].map((part) => (part.missing ? '' : String(frontmatter(part.text).data.title ?? ''))).find(Boolean) || null;
  return [{collection: match[1], file, title, version: commit, then: then.missing ? null : then.text, now: now.missing ? null : now.text}, 200];
}

/**
 * Checks and commits an edit from the console. `fields` are the editor's form fields by name. A
 * refusal comes back with the entry as typed, so the editor can show it again.
 */
async function saveEntry(env, session, body) {
  const fields = body.fields && typeof body.fields === 'object' ? body.fields : {};
  const form = {get: (name) => (typeof fields[name] === 'string' ? fields[name] : null)};
  const collection = String(body.collection ?? '');
  const file = String(body.file ?? '');
  const sha = String(body.sha ?? '');
  const isNew = !file;
  if (!Object.hasOwn(COLLECTIONS, collection)) return [{error: 'bad_collection', text: 'That isn’t a blog post or changelog entry.'}, 400];
  if (!isNew && (!ENTRY_FILE.test(file) || file.match(ENTRY_FILE)[1] !== collection)) return [{error: 'bad_file', text: 'That isn’t a post or changelog file.'}, 400];

  const {value, errors} = readEntryForm(form, {collection, isNew});
  // What was typed for the schedule comes back as typed, so the editor shows the same field and tick.
  const typedDraft = form.get('draft') === '1';
  const entry = {...value, keywords: value.keywords.join('\n'), draft: value.publishAt ? typedDraft : value.draft, publishAt: (form.get('publishAt') ?? '').trim()};
  if (errors) return [{errors, entry}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.', entry}, 403];

  let target = file;
  let previous = '';
  if (isNew) {
    target = newEntryFile(collection, value);
    const existing = await readEntry(token, target);
    if (existing.error) return [{error: existing.error, text: existing.text, entry}, 502];
    if (!existing.missing) return [{errors: {slug: 'There’s already a post at that date and address. Change the address or the date.'}, entry}, 409];
  } else {
    const current = await readEntry(token, file);
    if (current.missing) return [{error: 'missing', text: 'That file is gone from GitHub, so nothing was published.', entry}, 409];
    if (current.error) return [{error: current.error, text: current.text, entry}, 502];
    if (current.sha !== sha) return [{error: 'conflict', text: 'The file changed on GitHub since you opened it, so nothing was published. Copy your changes, reload the editor and make them again.', entry}, 409];
    previous = current.text;
    // Scheduling a post that is on the site takes it off until then. That needs the draft tick too,
    // so it never happens by setting a time alone.
    if (value.publishAt && frontmatter(previous).data.draft !== true && !typedDraft) {
      return [{errors: {publishAt: 'This post is on the site. Scheduling it takes it off the site until then, so tick “Keep as a draft” as well if that’s what you want.'}, entry}, 400];
    }
  }

  const kind = COLLECTIONS[collection].toLowerCase();
  const when = value.publishAt ? `${describePublishAt(value.publishAt)} New York time` : '';
  const state = when ? ` (scheduled for ${when})` : value.draft ? ' (draft)' : '';
  const from = value.source ? (() => { try { return ` from ${new URL(value.source).hostname}`; } catch { return ''; } })() : '';
  const message = value.source
    ? `Import ${kind} “${value.title}”${from}${state} via the admin panel`
    : `${isNew ? 'Add' : 'Edit'} ${kind} “${value.title}”${state} from the admin panel`;
  const result = await writeEntry(token, target, serializeEntry(value, previous), {sha: isNew ? undefined : sha, message});
  if (result.error) return [{error: result.error, text: result.text, entry}, result.error === 'conflict' ? 409 : 502];
  const done = when
    ? `Scheduled “${value.title}” for ${when}. It stays a draft until then.`
    : value.draft
      ? `Saved “${value.title}” as a draft. It isn’t on the site.`
      : `Published “${value.title}”. The site rebuilds in about two minutes.`;
  return [{ok: true, file: target, draft: value.draft, scheduled: value.publishAt || null, title: value.title, isNew, message: done}, 200];
}

// ---------------------------------------------------------------------------- content workflow

/** A signed preview link for one draft (draft-preview.js). The link is returned, never stored. */
async function previewForConsole(env, session, body) {
  const file = String(body.file ?? '');
  const match = file.match(ENTRY_FILE);
  if (!match) return [{error: 'bad_file', text: 'That isn’t a post or changelog file.'}, 400];
  const {token, refusal} = await readingToken(env, session, 'make a preview');
  if (refusal) return [{error: refusal[0].error, text: refusal[0].text}, refusal[1]];
  const loaded = await readEntry(token, file);
  if (loaded.missing) return [{error: 'missing', text: 'That file isn’t on GitHub.'}, 404];
  if (loaded.error) return [{error: loaded.error, text: loaded.text}, 502];
  const entry = entryFields(loaded.text);
  if (!entry.draft) return [{error: 'published', text: 'This post is on the site already, so it needs no preview link.'}, 400];
  const made = await createPreview(env, {file, collection: match[1], entry, actor: session.login, hours: body.hours});
  if (made.error === 'no_key') return [{error: 'no_key', text: 'Draft previews aren’t set up. Save a signing key in the Draft previews group on the Keys page first.'}, 409];
  if (made.error === 'no_table' || made.error === 'no_database') return [{error: made.error, text: 'Draft previews need migration 0014 applied to the site database.'}, 503];
  return [{ok: true, id: made.id, url: `${SITE_ORIGIN}${made.path}`, expiresAt: made.expiresAt, title: entry.title}, 200];
}

/**
 * Schedules, unschedules or deletes several drafts in one commit. The console has already shown
 * what will change and checked the review states; every file is checked again here as it is on
 * GitHub now, and a file that no longer fits is skipped and named, never changed.
 */
async function bulkForConsole(env, session, body) {
  const action = String(body.action ?? '');
  if (!COMMITTING.has(action)) return [{error: 'bad_action', text: 'That action wasn’t recognised.'}, 400];
  const files = [...new Set((Array.isArray(body.files) ? body.files : []).map(String))].filter((file) => ENTRY_FILE.test(file)).slice(0, BULK_MAX);
  if (!files.length) return [{error: 'no_files', text: 'Choose at least one entry.'}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.'}, 403];
  const head = await headCommit(token);
  if (head.error) return [{error: head.error, text: head.text}, 502];
  const changes = [];
  const changed = [];
  const skipped = [];
  for (const file of files) {
    const loaded = await readEntry(token, file, {ref: head.sha});
    if (loaded.missing) { skipped.push({file, reason: 'It isn’t on GitHub any more.'}); continue; }
    if (loaded.error) return [{error: loaded.error, text: loaded.text}, 502];
    const {data} = frontmatter(loaded.text);
    const title = String(data.title ?? file);
    if (action === 'delete-drafts') {
      if (data.draft !== true) skipped.push({file, title, reason: 'It is on the site, so it wasn’t deleted.'});
      else if (data.publishAt) skipped.push({file, title, reason: 'It is scheduled, so it wasn’t deleted.'});
      else { changes.push({path: contentPath(file), remove: true}); changed.push({file, title}); }
      continue;
    }
    if (action === 'unschedule' && !data.publishAt) { skipped.push({file, title, reason: 'It isn’t scheduled.'}); continue; }
    if (action === 'schedule' && data.publishAt) { skipped.push({file, title, reason: 'It is already scheduled.'}); continue; }
    const result = rescheduleText(loaded.text, {publishAt: action === 'schedule' ? String(body.publishAt ?? '') : null, collection: file.split('/')[0]});
    if (result.error) { skipped.push({file, title, reason: result.error}); continue; }
    changes.push({path: contentPath(file), text: result.text});
    changed.push({file, title});
  }
  if (!changes.length) return [{ok: true, commit: null, changed, skipped}, 200];
  const verb = {schedule: `Schedule ${changes.length} ${changes.length === 1 ? 'entry' : 'entries'}${body.publishAt ? ` for ${String(body.publishAt).slice(0, 16).replace('T', ' ')} New York time` : ''}`, unschedule: `Unschedule ${changes.length} ${changes.length === 1 ? 'entry' : 'entries'}`, 'delete-drafts': `Delete ${changes.length} ${changes.length === 1 ? 'draft' : 'drafts'}`}[action];
  const message = `${verb} from the admin panel\n\n${changed.map((item) => `- ${item.file}`).join('\n')}`;
  const written = await commitFiles(token, head.sha, changes, {message});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  return [{ok: true, commit: written.commit, changed, skipped}, 200];
}

/**
 * Merges one category into another: every entry of the last build with the first gets the second,
 * and the first leaves taxonomy.json, all in one commit. Entries added since the last build aren't
 * in its report; if one still names the old category, the build refuses it and the site stays as
 * it was until it is fixed.
 */
async function mergeCategory(env, session, body) {
  const collection = String(body.collection ?? '');
  const from = String(body.from ?? '');
  const into = String(body.into ?? '');
  if (!Object.hasOwn(COLLECTIONS, collection)) return [{error: 'bad_collection', text: 'That isn’t a blog or changelog category.'}, 400];
  if (from === into) return [{error: 'same', text: 'Choose two different categories.'}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.'}, 403];
  const head = await headCommit(token);
  if (head.error) return [{error: head.error, text: head.text}, 502];
  const taxonomyFile = await readRecordFile(token, RECORD_FILES.taxonomy, {ref: head.sha});
  if (taxonomyFile.error) return [{error: taxonomyFile.error, text: taxonomyFile.text}, 502];
  const parsed = parseRecords(taxonomyFile.text);
  if (parsed.error) return [{error: 'bad_json', text: `${RECORD_FILES.taxonomy} on GitHub isn’t valid JSON.`}, 502];
  const source = parsed.data.find((item) => item.id === from && item.collection === collection);
  const target = parsed.data.find((item) => item.id === into && item.collection === collection);
  if (!source || !target) return [{error: 'gone', text: 'One of those categories is no longer in this collection.'}, 409];
  const report = await readReport(env).catch(() => null);
  const candidates = (report?.content?.[collection] ?? []).filter((entry) => entry.category === from)
    .map((entry) => String(entry.file ?? '').replace(/^astro\/src\/content\//, '')).filter((file) => ENTRY_FILE.test(file));
  if (candidates.length > 29) return [{error: 'too_many', text: `${candidates.length} entries use ${source.label}. Up to 29 can move in one merge; recategorise some in the editor first.`}, 400];
  const changes = [];
  const moved = [];
  for (const file of candidates) {
    const loaded = await readEntry(token, file, {ref: head.sha});
    if (loaded.missing) continue;
    if (loaded.error) return [{error: loaded.error, text: loaded.text}, 502];
    const result = recategorizeText(loaded.text, from, into);
    if (result.skip) continue;
    changes.push({path: contentPath(file), text: result.text});
    moved.push(file);
  }
  const remaining = parsed.data.filter((item) => item !== source);
  const problems = recordProblems('taxonomy', remaining, {});
  if (problems.length) return [{error: 'invalid', text: `Nothing was changed, because the categories would not pass the site’s checks: ${problems[0]}`}, 400];
  changes.push({path: RECORD_FILES.taxonomy, text: serializeRecords('taxonomy', remaining, taxonomyFile.text)});
  const message = `Merge category “${source.label}” into “${target.label}” from the admin panel\n\n${moved.length} ${moved.length === 1 ? 'entry' : 'entries'} moved.`;
  const written = await commitFiles(token, head.sha, changes, {message});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  return [{ok: true, commit: written.commit, moved, from: source.label, into: target.label, available: categoriesFor(collection).length}, 200];
}

/** Commits a menu (site-menu.js) after checking it again here. */
async function publishMenu(env, session, body) {
  const checked = checkMenu(body.menu);
  if (checked.errors) return [{error: 'invalid', errors: checked.errors, text: checked.errors[0]}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.'}, 403];
  const current = await readRecordFile(token, MENU_FILE);
  if (current.error) return [{error: current.error, text: current.text}, 502];
  const text = serializeMenu(checked.menu);
  if (text === current.text) return [{ok: true, commit: null, unchanged: true}, 200];
  const written = await writeRecordFile(token, MENU_FILE, text, {sha: current.sha, message: 'Update the site navigation from the admin panel'});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  return [{ok: true, commit: written.commit}, 200];
}

// ---------------------------------------------------------------------------- Theme Studio

/** The saved Theme Studio colours on main (theme-studio.js), with the designed values beside them. */
async function openTheme(env, session) {
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t read the theme yet. Sign out and sign in again with GitHub.'}, 403];
  const file = await readRecordFile(token, THEME_FILE);
  if (file.error) return [{error: file.error, text: file.text}, 502];
  let overrides;
  try { overrides = cleanOverrides(JSON.parse(file.text)); } catch { return [{error: 'unreadable', text: 'theme-tokens.json on main isn’t valid JSON. Fix it in the repository, or save here to replace it.'}, 409]; }
  return [{overrides, manifest: themeManifest, ...checkTheme(themeManifest, overrides)}, 200];
}

/** Commits a set of Theme Studio colours after checking every contrast pair again here. */
async function saveTheme(env, session, body) {
  const overrides = cleanOverrides(body.overrides);
  const raw = body.overrides && typeof body.overrides === 'object' ? body.overrides : {};
  const dropped = Object.values(raw).reduce((n, tokens) => n + Object.keys(tokens ?? {}).length, 0) - Object.values(overrides).reduce((n, tokens) => n + Object.keys(tokens).length, 0);
  if (dropped > 0) return [{error: 'invalid', text: 'A colour wasn’t in a form the studio saves. Use #rrggbb.'}, 400];
  const checked = checkTheme(themeManifest, overrides);
  if (checked.errors.length) return [{error: 'contrast', errors: checked.errors, text: checked.errors[0]}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.'}, 403];
  const current = await readRecordFile(token, THEME_FILE);
  if (current.error) return [{error: current.error, text: current.text}, 502];
  const text = serializeTheme(overrides);
  if (text === current.text) return [{ok: true, commit: null, unchanged: true}, 200];
  const count = Object.values(overrides).reduce((n, tokens) => n + Object.keys(tokens).length, 0);
  const written = await writeRecordFile(token, THEME_FILE, text, {sha: current.sha, message: `Update the site's theme colours from the admin panel\n\n${count} ${count === 1 ? 'colour differs' : 'colours differ'} from the design; every contrast pair passes.`});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  return [{ok: true, commit: written.commit, count}, 200];
}

// ---------------------------------------------------------------------------- Page Studio

/** A page's source on main (page-blocks.js), for the console's block editor. */
async function openPage(env, session, id) {
  const page = pageById(id);
  if (!page) return [{error: 'not_found', text: 'That page isn’t one the studio edits.'}, 404];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t read pages yet. Sign out and sign in again with GitHub.'}, 403];
  const file = await readRecordFile(token, pagePath(id));
  if (file.error) return [{error: file.error, text: file.text}, 502];
  if (readPage(file.text).error) return [{error: 'unreadable', text: 'This page’s source can’t be read as sections. Edit it in the repository.'}, 409];
  return [{page, text: file.text, sha: file.sha}, 200];
}

/** Commits an edited page after checking it again here against main. */
async function savePage(env, session, body) {
  const page = pageById(String(body.page ?? ''));
  if (!page) return [{error: 'not_found', text: 'That page isn’t one the studio edits.'}, 404];
  if (typeof body.html !== 'string' || body.html.length > 400000) return [{error: 'invalid', text: 'The edited page is missing or too large.'}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t publish yet. Sign out and sign in again with GitHub.'}, 403];
  const current = await readRecordFile(token, pagePath(page.id));
  if (current.error) return [{error: current.error, text: current.text}, 502];
  if (body.sha && body.sha !== current.sha) return [{error: 'conflict', text: 'The page changed on main after this draft was started, so nothing was published. Your draft is kept: start a fresh draft and make the change again.'}, 409];
  const problems = checkPage(current.text, body.html, {anchors: pageAnchors[page.id] ?? []});
  if (problems.length) return [{error: 'invalid', errors: problems, text: problems[0]}, 400];
  if (body.html === current.text) return [{ok: true, commit: null, unchanged: true}, 200];
  const changes = describeChanges(current.text, body.html);
  const written = await writeRecordFile(token, pagePath(page.id), body.html, {sha: current.sha, message: `Edit the ${page.label} page from Page Studio\n\n${(changes.length ? changes : ['Edited sections']).map((line) => `- ${line}`).join('\n')}`});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  return [{ok: true, commit: written.commit, changes}, 200];
}

// ---------------------------------------------------------------------------- core records

// Identity, accounts, milestones, projects and releases (records.js): JSON files read and committed with the
// GitHub key in this session, like posts. The console renders the forms; every check that decides
// what is committed runs here.

const parseRecords = (text) => {
  try {
    return {data: JSON.parse(text)};
  } catch {
    return {error: true};
  }
};

/** The project slugs and names, for the milestone and release forms. */
async function recordProjects(token, kind, data) {
  if (kind === 'releases') return {list: data};
  if (kind !== 'milestones') return {list: []};
  const file = await readRecordFile(token, RECORD_FILES.releases);
  if (file.error) return file;
  const parsed = parseRecords(file.text);
  return parsed.error ? {error: 'bad_json', text: `${RECORD_FILES.releases} on GitHub isn’t valid JSON.`} : {list: parsed.data};
}

async function openRecords(env, session, kind) {
  if (!isKind(kind)) return [{error: 'bad_kind', title: 'Not found', text: 'There are no records of that kind.'}, 404];
  const {token, refusal} = await readingToken(env, session, 'edit the records');
  if (refusal) return refusal;
  const repoPath = RECORD_FILES[kind];
  const [file, history] = await Promise.all([readRecordFile(token, repoPath), recordHistory(token, repoPath)]);
  if (file.error) return [{error: file.error, title: 'Can’t open the records', text: file.text}, 502];
  const parsed = parseRecords(file.text);
  if (parsed.error) return [{error: 'bad_json', title: 'The record file can’t be read', text: `${repoPath} on GitHub isn’t valid JSON. Fix it in the repository, then reload this page.`}, 502];
  const projects = await recordProjects(token, kind, parsed.data);
  if (projects.error) return [{error: projects.error, title: 'Can’t open the records', text: projects.text}, 502];
  return [{
    kind,
    path: repoPath,
    sha: file.sha,
    data: parsed.data,
    projects: projects.list.map((project) => ({slug: project.slug, name: project.name, repository: project.repository})),
    history: history.error ? null : history.commits
  }, 200];
}

/**
 * Checks and commits one change to a record file: `save` (a new item when `id` is empty) or
 * `delete`. `sha` is the file's version when the console read it, so a change made since is never
 * overwritten. A refusal names the field to fix.
 */
async function saveRecord(env, session, body) {
  const kind = String(body.kind ?? '');
  const action = String(body.action ?? '');
  const id = String(body.id ?? '');
  const sha = String(body.sha ?? '');
  const fields = body.fields && typeof body.fields === 'object' ? body.fields : {};
  if (!isKind(kind)) return [{error: 'bad_kind', text: 'There are no records of that kind.'}, 400];
  if (action !== 'save' && action !== 'delete') return [{error: 'bad_action', text: 'That action wasn’t recognised.'}, 400];
  if (kind === 'identity' && action === 'delete') return [{error: 'bad_action', text: 'The identity record can’t be deleted.'}, 400];
  if (KINDS[kind].editOnly && (action !== 'save' || !id)) return [{error: 'bad_action', text: `Only existing ${KINDS[kind].label.toLowerCase()} can be edited here.`}, 400];
  if (action === 'delete' && !id) return [{error: 'bad_action', text: 'Choose what to delete.'}, 400];
  const token = await sessionGithubToken(env, session);
  if (!token) return [{error: 'no_token', text: 'This session can’t save records yet. Sign out and sign in again with GitHub.'}, 403];

  const repoPath = RECORD_FILES[kind];
  const current = await readRecordFile(token, repoPath);
  if (current.error) return [{error: current.error, text: current.text}, 502];
  if (current.sha !== sha) return [{error: 'conflict', text: 'The records changed on GitHub since you opened them, so nothing was saved. Reload the page to get the latest version, then make your change again.'}, 409];
  const parsed = parseRecords(current.text);
  if (parsed.error) return [{error: 'bad_json', text: `${repoPath} on GitHub isn’t valid JSON, so nothing was saved.`}, 502];
  const projects = await recordProjects(token, kind, parsed.data);
  if (projects.error) return [{error: projects.error, text: projects.text}, 502];
  const slugs = projects.list.map((project) => project.slug);

  const isNew = kind !== 'identity' && !id;
  let value = null;
  if (action === 'save') {
    const get = (name) => (typeof fields[name] === 'string' ? fields[name] : null);
    const read = readRecordForm(kind, get, {isNew, projects: slugs, today: today()});
    if (read.errors) return [{errors: read.errors}, 400];
    value = read.value;
  }
  const result = applyRecordChange(kind, parsed.data, {action, id, value});
  if (result.errors) return [{errors: result.errors}, 400];
  if (result.error) return [{error: 'gone', text: result.error}, 409];
  const problems = recordProblems(kind, result.data, {projects: slugs});
  if (problems.length) return [{error: 'invalid', text: `Nothing was saved, because the file would not pass the site’s checks: ${problems[0]}`}, 400];

  const singular = KINDS[kind].singular;
  const verb = action === 'delete' ? 'Remove' : isNew ? 'Add' : 'Edit';
  const message = `${verb} ${singular} “${result.title}” from the admin panel`;
  const written = await writeRecordFile(token, repoPath, serializeRecords(kind, result.data, current.text), {sha, message});
  if (written.error) return [{error: written.error, text: written.text}, written.error === 'conflict' ? 409 : 502];
  const done = action === 'delete'
    ? `Removed the ${singular} “${result.title}”.`
    : `${isNew ? 'Added' : 'Saved'} the ${singular} “${result.title}”.`;
  return [{ok: true, kind, action, id: result.id, title: result.title, isNew, message: `${done} The site rebuilds in about two minutes.`}, 200];
}

// ---------------------------------------------------------------------------- blog import

const MAX_SAVED_FEEDS = 20;
const savedFeeds = async (env) => (await readSettings(env)).feeds?.list ?? [];

/** Reads a feed for the console, and saves it to the list when asked. */
async function readFeedForConsole(env, body) {
  const feeds = await savedFeeds(env);
  const feed = await fetchFeed(String(body.url ?? '').trim());
  if (feed.error) return [{error: feed.error, feeds}, 400];
  let message = null;
  if (body.remember === true && env.SITE_DB && !feeds.some((item) => item.url === feed.url)) {
    if (feeds.length >= MAX_SAVED_FEEDS) message = `Up to ${MAX_SAVED_FEEDS} feeds can be saved. Forget one to add another.`;
    else {
      await saveSetting(env, 'feeds', {list: [...feeds, {url: feed.url, title: feed.title, addedAt: new Date().toISOString()}]});
      message = 'Feed saved.';
    }
  }
  return [{feed, feeds: await savedFeeds(env), message, saved: message === 'Feed saved.'}, 200];
}

/** One post from a feed, as the editor's starting values. */
async function feedItemForConsole(env, body) {
  const feed = await fetchFeed(String(body.url ?? '').trim());
  if (feed.error) return [{error: feed.error}, 400];
  const link = String(body.link ?? '');
  // The post is found again by its link, so a feed that changed order since still gives the right one.
  const item = feed.items.find((candidate) => link && candidate.link === link) ?? feed.items[Number(body.index)];
  if (!item) return [{error: 'That post isn’t in the feed any more.'}, 404];
  return [{entry: importedEntry(item, {today: today(), markdown: htmlToMarkdown(item.html, item.link || feed.url)})}, 200];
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

/** The numbers on the Guestbook, Reports and Inbox tabs: what waits, what is stored, what is new. */
async function tabCounts(env) {
  const [guestbook, reports, inbox] = await Promise.all([
    settle(() => countEntries(env)), settle(() => countReports(env)), settle(() => countNewSubmissions(env.SITE_DB))
  ]);
  return {guestbook: guestbook.ok ? guestbook.value.pending : 0, reports: reports.ok ? reports.value : 0, inbox: inbox.ok ? inbox.value : 0};
}

// ---------------------------------------------------------------------------- console backend

// The admin console (../admin) renders its pages in its own Worker, which has none of this Worker's
// secrets. For data behind them it calls here over its SITE service binding, at BACKEND_HOST: a
// hostname the internet can't route to this Worker, because Cloudflare routes by hostname and this
// Worker's only routes are its custom domains. Every call carries the browser's own admin_session
// cookie, forwarded by the console, and is checked exactly like an admin page: signature, expiry
// and the session's row in D1. Answers are JSON, or the file itself for a backup download.
export const BACKEND_HOST = 'admin-backend.internal';

export async function backendRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const session = await readSession(request, env);
  if (!session) return json({error: 'signed_out'}, 401);
  const isPost = request.method === 'POST';
  const body = isPost ? await request.json().catch(() => ({})) : {};

  if (path === '/auth-access' && request.method === 'GET') {
    return json(await listAccess(env,{before:Number(url.searchParams.get('before')),surface:url.searchParams.get('surface'),outcome:url.searchParams.get('outcome'),account:url.searchParams.get('account')}));
  }
  if (path === '/auth-access' && isPost) {
    if (!freshSignIn(session) || !body.csrf || body.csrf !== session.csrf) return json({error:'stale_sign_in_or_csrf'},403);
    const id = Number(body.id);
    const safeAction = ['reveal','flag','unflag','revoke','block','unblock'].includes(body.action) ? body.action : null;
    if (!safeAction) return json({error:'invalid_action'},400);
    // The sensitive read must itself have an audit row before any full IP is released.
    const target = safeAction === 'revoke' ? 'community-session' : Number.isSafeInteger(id) && id > 0 ? `event ${id}` : /^\d{17,20}$/.test(body.uid ?? '') ? `community ${body.uid}` : 'community';
    await env.SITE_DB.prepare('INSERT INTO audit_log(at,actor,via,action,target) VALUES (?,?,?,?,?)').bind(new Date().toISOString(),session.login,session.via,`auth-access.${safeAction}`,target).run();
    if (safeAction === 'reveal') return json({ip:await revealAccessIp(env,id)});
    return json({ok:await moderateAccess(env,{action:safeAction,id,uid:body.uid,ref:body.ref})});
  }

  if (path === '/overview' && !isPost) return json(await overviewData(env));
  if (path === '/mfa' && !isPost || path.startsWith('/mfa/') && isPost) {
    const [answer, status] = await mfaBackend(env, session, path, body);
    return json(answer, status);
  }
  if (path === '/counts' && !isPost) {
    const counts = await tabCounts(env);
    return json({...counts, ...(env.SITE_DB ? await statusCounts(env.SITE_DB) : {}), notifications: urgentCount(await localNotifications(env, {counts}))});
  }
  // The notification centre (admin-notifications.js): everything that needs Sammy, worst first.
  if (path === '/notifications' && !isPost) return json({items: await allNotifications(env, {counts: await tabCounts(env)})});
  if (path === '/report' && !isPost) return json({report: await readReport(env)});
  if (path === '/google-reporting' && request.method === 'GET') return json(await googleStatus(env));
  if (path === '/google-reporting/refresh' && isPost) {
    const result = await refreshGoogle(env);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/properties' && !isPost) return json(await googlePropertiesStatus(env));
  if (path === '/google-reporting/properties/refresh' && isPost) {
    const result = await refreshGoogleProperties(env);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/property' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    const result = await selectGoogleProperty(env, String(body.property ?? ''));
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/analytics-properties' && !isPost) return json(await googleAnalyticsPropertiesStatus(env));
  if (path === '/google-reporting/analytics-properties/refresh' && isPost) {
    const result = await refreshGoogleAnalyticsProperties(env);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/analytics-property' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    const result = await selectGoogleAnalyticsProperty(env, String(body.property ?? ''));
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/sitemaps' && !isPost) return json(await googleSitemapsStatus(env));
  if (path === '/google-reporting/sitemaps/refresh' && isPost) {
    const result = await refreshGoogleSitemaps(env);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/inspect' && isPost) {
    const result = await inspectGoogleUrl(env, String(body.url ?? ''));
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/coverage' && !isPost) return json(await googleCoverageStatus(env));
  if (path === '/google-reporting/coverage' && isPost) {
    const result = await inspectSitemapBatch(env, {limit: 10});
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/google-reporting/generative-ai' && !isPost) return json(await googleGenerativeAiImportsStatus(env));
  if (path === '/google-reporting/generative-ai/import' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    const result = await importGoogleGenerativeAiCsv(env, body);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/indexnow' && isPost) {
    const days = [1, 7, 30].includes(Number(body.days)) ? Number(body.days) : 7;
    return json(await submitChanged(env, days));
  }
  if (path === '/guestbook' && !isPost) {
    if (!env.SITE_DB) return json({error: 'no_database'}, 503);
    return json({entries: await listEntries(env)});
  }
  const guestbookAction = path.match(/^\/guestbook\/(approve|delete)$/);
  if (guestbookAction && isPost) {
    const id = String(body.id ?? '');
    const done = guestbookAction[1] === 'approve' ? await approveEntry(env, id) : await deleteEntry(env, id);
    return json({ok: Boolean(done)});
  }
  // The inbox's retention (forms.js): what is due to go, and removing it now. Reports are this
  // Worker's to delete, so the console asks here.
  const inbox = await inboxBackend(env, path, isPost);
  if (inbox) return inbox;
  if (path === '/backup/counts' && !isPost) {
    const [guestbook, reports] = await Promise.all([
      env.SITE_DB ? countEntries(env).then(({pending, approved}) => pending + approved) : 0,
      env.REPORTS ? countReports(env) : 0
    ]);
    return json({guestbook, reports});
  }
  const file = path.match(/^\/backup\/(settings\.json|guestbook\.csv|reports\.csv|all\.json)$/);
  if (file && !isPost) return backupDownload(env, `/admin/backup/${file[1]}`);

  // Reports (report.js), opened with the sealing key only this Worker has. The labels come along so
  // the console shows them exactly as the report form offered them.
  if (path === '/reports' && !isPost) {
    if (!env.REPORTS) return json({error: 'no_reports_binding'}, 503);
    return json({reports: await listReports(env), topics: TOPICS, places: PLACES});
  }
  if (path === '/reports/delete' && isPost) return json({ok: Boolean(env.REPORTS) && await deleteReport(env, String(body.handle ?? ''))});
  if (path === '/reports/test' && isPost) {
    if (!env.REPORTS) return json({error: 'no_reports_binding'}, 503);
    return json({ok: true, emailed: Boolean(await sendTestReport(env))});
  }

  // Platform connections: each grant's state, never the grant. Connecting is /admin/connect/<id>.
  if (path === '/connections' && !isPost) {
    const states = await connectionStates(env);
    return json({platforms: Object.entries(PLATFORMS).map(([id, definition]) => ({
      id,
      label: definition.label,
      scopes: definition.scopes,
      why: definition.why,
      proven: definition.proven,
      confirm: definition.confirm ?? null,
      authorizeOrigin: new URL(definition.authorize).origin,
      ...states[id]
    }))});
  }
  if (path === '/connections/forget' && isPost) {
    const platform = String(body.platform ?? '');
    if (!Object.hasOwn(PLATFORMS, platform)) return json({error: 'unknown_platform'}, 404);
    await env.ADMIN_GRANTS.delete(grantKey(platform));
    return json({ok: true, label: PLATFORMS[platform].label});
  }

  // Keys (admin-keys.js): what is set and where from, a secret only by its last four characters.
  // A change needs a sign-in from the last 15 minutes, checked here as well as in the console.
  // Platform integrations (provider-tests.js): the newest test run of each provider, and a run now.
  if (path === '/integrations/checks' && !isPost) return json({checks: await latestChecks(env.SITE_DB)});
  if (path === '/integrations/test' && isPost) {
    const result = await runProviderTest(env, String(body.provider ?? ''));
    return json(result, result.status ?? 200);
  }
  if (path === '/keys' && !isPost) return json({groups: await keyGroups(env, SITE_ORIGIN)});
  if (path === '/keys/test' && isPost) {
    if (String(body.group ?? '') !== 'github-app') return json({error: 'Only Scheduled publishing can be tested here.'}, 400);
    const result = await testApp(env);
    return json(result, result.error ? 400 : 200);
  }
  const keysAction = path.match(/^\/keys\/(save|clear)$/);
  if (keysAction && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    const result = await changeKeys(env, String(body.group ?? ''), keysAction[1], body.values ?? {});
    return json(result, result.error === 'unknown_group' ? 404 : result.error ? 400 : 200);
  }

  // The security watch (security-watch.js): the latest report, and a run now.
  if (path === '/security' && !isPost) return json({report: await securityReport(env)});
  if (path === '/security/run' && isPost) {
    const result = await runSecurityWatchNow(env);
    return json(result, result.error ? 409 : 200);
  }

  // Deploys (admin-deploys.js): what each Worker runs, its builds and versions, a build, a rollback
  // and a cache purge. A rollback, and purging everything, need a sign-in from the last 15 minutes.
  if (path === '/deploys' && !isPost) return deployAnswer(() => deployOverview(env));
  if (path === '/deploys/log' && !isPost) return deployAnswer(() => buildLog(env, url.searchParams.get('build')));
  if (path === '/deploys/build' && isPost) return deployAnswer(() => startBuild(env, String(body.worker ?? ''), body.reason));
  if (path === '/deploys/rollback' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    return deployAnswer(() => rollback(env, String(body.worker ?? ''), String(body.version ?? ''), body.reason));
  }
  if (path === '/deploys/purge' && isPost) {
    if (body.everything === true && !freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    return deployAnswer(() => purgeCache(env, {urls: body.urls, everything: body.everything === true}));
  }

  // Notification channels (notify-delivery.js): their sealed addresses, a test, sending what's
  // queued now, and the GitHub webhook's secret (github-webhook.js). Saving an address or making a
  // secret is a key change, so it needs a sign-in from the last 15 minutes.
  if (path === '/notify/secret' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    const result = await saveChannelSecret(env, String(body.id ?? ''), {url: body.url ? String(body.url) : null, rotate: body.rotate === true});
    return json(result, result.status ?? (result.error ? 400 : 200));
  }
  if (path === '/notify/clear' && isPost) return json(await clearChannelSecret(env, String(body.id ?? '')));
  if (path === '/notify/test' && isPost) {
    const result = await testChannel(env, String(body.id ?? ''));
    return json(result, result.error === 'unknown_channel' ? 404 : 200);
  }
  if (path === '/notify/flush' && isPost) {
    const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 20) : null;
    return json({counts: await deliverDue(env, {ids, limit: ids?.length || 10})});
  }
  if (path === '/github-hook' && !isPost) return json(await hookInfo(env));
  if (path === '/github-hook/secret' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    return json({...(await hookInfo(env)), secret: await createHookSecret(env)});
  }
  if (path === '/github-hook/clear' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    await clearHookSecret(env);
    return json(await hookInfo(env));
  }

  // The social feed (social-feed.js): its state, a refresh now, and the hide list.
  if (path === '/social' && !isPost) return json(await socialStatus(env));
  if (path === '/social/refresh' && isPost) {
    const result = await refreshNow(env);
    return json(result, result.error ? 409 : 200);
  }
  if (path === '/social/hide' && isPost) {
    const result = await setHidden(env, body.key, body.hidden !== false);
    return json(result, result.error ? 400 : 200);
  }
  if (path === '/social/platform' && isPost) {
    const result = await setPlatformShown(env, String(body.platform ?? ''), body.shown !== false);
    return json(result, result.error ? 400 : 200);
  }

  // Live alerts (live-alerts.js, twitch-eventsub.js). Saving the Twitch secret is a key change too.
  if (path === '/alerts' && !isPost) return json(await alertsStatus(env));
  if (path === '/alerts/secret' && isPost) {
    if (!freshSignIn(session)) return json({error: 'stale_sign_in'}, 403);
    return json(await saveAppSecret(env, String(body.secret ?? '')));
  }
  if (path === '/alerts/setup' && isPost) {
    await vapidKeys(env, {create: true});
    return json(await subscribe(env, SITE_ORIGIN));
  }
  if (path === '/alerts/stop' && isPost) return json(await unsubscribe(env, SITE_ORIGIN));
  if (path === '/alerts/send' && isPost) {
    const text = String(body.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Streaming now on Twitch. Come hang out.';
    return json(await sendAlert(env, {title: 'Sammy is live!', body: text, url: `${SITE_ORIGIN}/live/`}));
  }

  // Posts and changelog entries, and importing them from a feed.
  if (path === '/content/access' && !isPost) return json(await contentAccess(env, session));
  if (path === '/content/entry' && !isPost) return json(...await openEntry(env, session, url.searchParams.get('file') ?? ''));
  if (path === '/content/history' && !isPost) return json(...await historyOfEntry(env, session, url.searchParams.get('file') ?? ''));
  if (path === '/content/version' && !isPost) return json(...await versionOfEntry(env, session, url.searchParams.get('file') ?? '', url.searchParams.get('sha') ?? ''));
  if (path === '/content/save' && isPost) return json(...await saveEntry(env, session, body));
  // Autopost (admin-autopost.js): the weeks, the switches and each post's figures.
  if (path === '/autopost' && !isPost) return json(...await openAutopost(env, await sessionGithubToken(env, session), {refresh: url.searchParams.get('refresh') === '1'}));
  if (path === '/autopost/change' && isPost) return json(...await changeAutopost(env, await sessionGithubToken(env, session), body));
  if (path === '/autopost/settings' && isPost) return json(...await changeAutopostSettings(env, body));
  if (path === '/autopost/test' && isPost) return json(...await testAutopostPlatform(env, body));
  if (path === '/feeder' && !isPost) return json(...await openFeeder(env));
  if (path === '/feeder/change' && isPost) return json(...await changeFeeder(env, body));
  if (path === '/restricted' && !isPost) return json(...await openRestricted(env));
  if (path === '/restricted/change' && isPost) return json(...await changeRestricted(env, body));
  // The core records: identity, accounts, milestones, projects and releases.
  if (path === '/records/open' && !isPost) return json(...await openRecords(env, session, url.searchParams.get('kind') ?? ''));
  if (path === '/records/save' && isPost) return json(...await saveRecord(env, session, body));
  if (path === '/import/feeds' && !isPost) return json({feeds: await savedFeeds(env)});
  if (path === '/import/read' && isPost) return json(...await readFeedForConsole(env, body));
  if (path === '/import/item' && isPost) return json(...await feedItemForConsole(env, body));
  // The content workflow (content-workflow.js, draft-preview.js) and the menu builder (site-menu.js):
  // the parts that read or commit files with the session's GitHub key, or sign with a secret.
  if (path === '/content/preview' && isPost) return json(...await previewForConsole(env, session, body));
  if (path === '/content/bulk' && isPost) return json(...await bulkForConsole(env, session, body));
  if (path === '/taxonomy/merge' && isPost) return json(...await mergeCategory(env, session, body));
  if (path === '/menu/publish' && isPost) return json(...await publishMenu(env, session, body));
  if (path === '/theme' && !isPost) return json(...await openTheme(env, session));
  if (path === '/pages/open' && !isPost) return json(...await openPage(env, session, url.searchParams.get('page') ?? ''));
  if (path === '/pages/save' && isPost) return json(...await savePage(env, session, body));
  if (path === '/theme/save' && isPost) return json(...await saveTheme(env, session, body));
  // Cloudflare Web Analytics (web-analytics.js): figures, or which keys are missing. Never a key.
  if (path === '/analytics' && !isPost) {
    const {configured, missing, report, error} = await webAnalyticsReport(env, {days: Number(url.searchParams.get('days')) || 7});
    return json({configured, missing: missing ?? [], report: report ?? null, error: error ?? null});
  }
  // What the built site answers at a path, for the console's redirect checks (redirects.js).
  if (path === '/structure/probe' && !isPost) {
    const probe = await probePath(env, url.searchParams.get('path'));
    return json(probe, probe.error === 'bad_path' ? 400 : probe.error ? 503 : 200);
  }
  if (path === '/import/forget' && isPost) {
    const address = String(body.url ?? '').trim();
    if (env.SITE_DB) await saveSetting(env, 'feeds', {list: (await savedFeeds(env)).filter((item) => item.url !== address)});
    return json({feeds: await savedFeeds(env)});
  }
  return json({error: 'not_found'}, 404);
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
      const failed = async (message, status) => {
        await recordAuth(env,request,{surface:'admin',provider,outcome:'denied'});
        return html(gatePage(request, {error: message, providers: await readyProviders(env)}), status, {'content-security-policy': GATE_CSP});
      };
      try {
        if (!await passesGate(request, env)) return failed('The security check didn’t finish. Please try again.', 403);
      } catch {
        return failed('The security check could not be reached. Please try again.', 503);
      }
    }
    if (request.method === 'HEAD') return redirect('/admin/');
    await recordAuth(env,request,{surface:'admin',provider:Object.hasOwn(SIGN_IN,provider)?provider:'github',outcome:'attempt'});
    if (Object.hasOwn(SIGN_IN, provider)) return startProviderLogin(request, env, provider, next);
    return startGithubLogin(request, env, next);
  }
  // Signing in again for a sensitive change (spec §4.3): the same check and providers, then back.
  if (path === '/admin/reauth') {
    const next = safeNext(url.searchParams.get('next'));
    if (env.TURNSTILE_SECRET_KEY) return html(gatePage(request, {providers: await readyProviders(env), next, reauth: true}), 200, {'content-security-policy': GATE_CSP});
    return html(page('Sign in again', `<h1>Sign in again</h1><p class="sub">This change needs a sign-in from the last 15 minutes.</p><p class="note">${AUTH_NOTICE} <a href="/privacy/">Privacy policy</a>.</p>
<form method="get" action="/admin/login"><input type="hidden" name="next" value="${escapeHtml(next)}"/><button name="provider" value="github">Sign in with GitHub</button>${(await readyProviders(env)).map(([id, label]) => ` <button class="ghost" name="provider" value="${id}">Sign in with ${label}</button>`).join('')}</form>`));
  }
  if (path === '/admin/callback') {
    if (request.method === 'HEAD') return redirect('/admin/');
    const response = await finishGithubLogin(request, env);
    if (response.status >= 400) await recordAuth(env,request,{surface:'admin',provider:'github',outcome:response.status===403?'denied':'failure',registered:response.status===403?'no':'unknown'});
    return response;
  }
  if (path === '/admin/verify' || path.startsWith('/admin/verify/')) return verifyRequest(request, env, path);
  const providerCallback = path.match(/^\/admin\/callback\/([a-z]+)$/);
  if (providerCallback && Object.hasOwn(SIGN_IN, providerCallback[1])) {
    if (request.method === 'HEAD') return redirect('/admin/');
    const response=await finishProviderLogin(request,env,providerCallback[1]);
    if (response.status>=400) await recordAuth(env,request,{surface:'admin',provider:providerCallback[1],outcome:response.status===403?'denied':'failure',registered:response.status===403?'no':'unknown'});
    return response;
  }

  const session = await readSession(request, env);
  if (!session) {
    if (path === '/admin' && env.TURNSTILE_SECRET_KEY) {
      return html(gatePage(request, {providers: await readyProviders(env)}), 200, {'content-security-policy': GATE_CSP});
    }
    if (path === '/admin') {
      return html(page('Sign in', `<h1>Platform connections</h1>
<p class="sub">This page holds the credentials the content pipeline uses. Sign in with the ${ADMIN_LOGIN} GitHub account.</p><p class="note">${AUTH_NOTICE} <a href="/privacy/">Privacy policy</a>.</p>
<form method="get" action="/admin/login"><button name="provider" value="github">Sign in with GitHub</button>${(await readyProviders(env)).map(([id, label]) => ` <button class="ghost" name="provider" value="${id}">Sign in with ${label}</button>`).join('')}</form>`));
    }
    return redirect('/admin/');
  }

  // Each console page also hands over the site pass, so the admin sees the real site during
  // maintenance (maintenance.js).
  if (isConsolePath(path)) return withSitePass(request, env, session, await forwardToConsole(request, env, session));

  if (path === '/admin/logout') {
    if (request.method !== 'POST') return redirect('/admin/');
    await revokeSessionRecord(env, session.sid, session.login);
    await audit(env, request, {actor: session.login, via: session.via, action: 'sign-out', target: session.via});
    await recordAuth(env,request,{surface:'admin',provider:session.via,outcome:'logout',accountId:session.login,registered:'yes',sessionRef:await sessionReference(session.sid)});
    return redirect('/admin/', {cookies: [setCookie(SESSION_COOKIE, '', 0), CLEAR_SITE_PASS]});
  }

  const response = await signedInRequest(request, env, path);
  // Every write in the pages still served here is recorded, by path and result (spec §18).
  if (request.method === 'POST' && response.status < 400) {
    await audit(env, request, {actor: session.login, via: session.via, action: 'admin.write', target: path, detail: {status: response.status}});
  }
  return response;
}

/** The admin pages this Worker still serves itself, for a verified session. */
async function signedInRequest(request, env, path) {
  // Connecting is a browser round trip through the platform's consent screen, so it starts and
  // finishes here; the console's Connections page posts to it.
  const connect = path.match(/^\/admin\/connect\/([a-z]+)$/);
  if (connect) return startConnect(request, env, connect[1]);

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
  return completeSignIn(env, request, {login: ADMIN_LOGIN, via: id, next: nextFrom(stored)});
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
  not_json: 'GitHub answered with something other than a token.',
  rate_limited: 'GitHub is limiting sign-ins from this site’s network for a moment. Wait a minute, then start again.'
};

// GitHub's token endpoint answers 429 when too many requests come from one network, and a Worker
// shares Cloudflare's. A 429 doesn't use up the sign-in code, so one more try after a short wait
// usually gets the token; a second 429 is shown as rate_limited.
export const TOKEN_RETRY_MAX_MS = 3000;
function retryDelay(response) {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, TOKEN_RETRY_MAX_MS) : 1500;
}

/**
 * Trades the sign-in code for a token. Whatever happens, the answer says why there's no token:
 * GitHub's own error code, the HTTP status of a reply that wasn't JSON, or that GitHub couldn't
 * be reached. None of that is a credential.
 */
export async function githubToken(env, code, redirectUri, {fetchImpl = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))} = {}) {
  let response;
  for (let attempt = 0; attempt < 2; attempt += 1) {
  try {
    response = await fetchImpl('https://github.com/login/oauth/access_token', {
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
  if (response.status !== 429) break;
  if (attempt === 0) await sleep(retryDelay(response));
  }
  if (response.status === 429) return {status: 429, error: 'rate_limited'};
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

  return completeSignIn(env, request, {login: who.login, githubToken: token.access_token, via: 'github', next: nextFrom(stored)});
}

async function startConnect(request, env, platform) {
  const definition = PLATFORMS[platform];
  if (!definition) return errorRedirect('Unknown platform');
  if (request.method !== 'POST') return redirect('/admin/connections');
  for (const name of [definition.clientIdVar, definition.clientSecretVar, ...(definition.configIdVar ? [definition.configIdVar] : [])]) {
    if (!env[name]) return connectFailed(env, platform, 'start', `${name} is not set on the Worker, so ${definition.label} cannot be connected.`);
  }

  const state = randomToken();
  const verifier = definition.pkce ? randomToken() : null;
  await env.ADMIN_GRANTS.put(`state:${platform}:${state}`, JSON.stringify({verifier}), {expirationTtl: STATE_TTL_SECONDS});

  const url = new URL(definition.authorize);
  url.searchParams.set(definition.clientIdParam, env[definition.clientIdVar]);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', definition.meta
    ? instagramRedirectUri(platform)
    : new URL(`/admin/oauth/${platform}/callback`, request.url).toString());
  if (definition.configIdVar) {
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
  const cookies = [setCookie(STATE_COOKIE, state, STATE_TTL_SECONDS)];
  return definition.meta ? handOff(url.toString(), definition.label, cookies) : redirect(url.toString(), {cookies});
}

// Meta's login does not stay on www.facebook.com: a browser already signed in to Facebook is sent on
// to business.facebook.com (and Meta may add other hosts). A browser checks the Connections page's
// form-action against every redirect that follows the form, so a 303 chain into Meta was silently
// stopped there and the Connect button did nothing. This page ends the form's navigation on the
// site; its refresh starts a new one that form-action does not govern, wherever Meta sends it next.
function handOff(location, label, cookies) {
  const target = escapeHtml(location);
  const response = html(page(`Continuing to ${label}`, `<meta http-equiv="refresh" content="0; url=${target}"><h1>Continuing to ${escapeHtml(label)}…</h1><p>If nothing happens, <a id="continue" href="${target}">continue to Meta</a>.</p>`));
  for (const cookie of cookies) response.headers.append('set-cookie', cookie);
  return response;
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
    const redirectUri = definition.meta
      ? instagramRedirectUri(platform)
      : new URL(`/admin/oauth/${platform}/callback`, request.url).toString();

    if (platform === 'facebook') {
      const token = await exchangeFacebookCode(env, code, redirectUri, definition);
      const data = await debugToken(env, definition, token.access_token, 'Facebook Graph API');
      const scopes = Array.isArray(data.scopes) ? data.scopes : [];
      requireScopes(definition, scopes);
      const meUrl = new URL(`https://graph.facebook.com/${graphVersion(env)}/me`);
      meUrl.searchParams.set('fields', 'id,name');
      const me = await instagramGraphJson(meUrl, token.access_token, 'Facebook Graph API');
      if (!/^\d+$/.test(String(me.id ?? ''))) throw new Error('Facebook returned no account ID. Nothing was stored.');
      const grant = grantFromToken(definition, {...token, scope: scopes}, null);
      grant.identity = String(me.name || me.id).slice(0, 80);
      grant.accountId = String(me.id);
      grant.tokenType = 'USER';
      grant.expiresAt = expiry(data.expires_at) ?? grant.expiresAt;
      await writeGrant(env, platform, grant);
      await env.ADMIN_GRANTS.delete(failureKey(platform));
      return redirect(`/admin/connections?connected=${platform}`);
    }

    if (platform === 'instagram') {
      const token = await exchangeFacebookCode(env, code, redirectUri, definition);
      const inspected = await inspectInstagramPageGrant(env, token.access_token);
      const grant = grantFromToken(definition, {access_token: inspected.pageToken, scope: inspected.scopes}, null);
      grant.identity = inspected.identity;
      grant.accountId = inspected.accountId;
      grant.pageId = inspected.pageId;
      grant.pageName = inspected.pageName;
      grant.tokenType = 'PAGE';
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
