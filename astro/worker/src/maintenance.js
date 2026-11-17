// Maintenance mode, switched from the admin console's Maintenance page and kept with the site
// settings in D1 (site-settings.js).
//
// While it is on, every public page answers 503 Service Unavailable with Retry-After and a plain
// page in the site's colours. 503 is how a site tells search engines "temporarily down, come back":
// they keep the pages they have and retry, where a 200 maintenance page would replace every page's
// content and a 404 would drop it. So the 503 carries no robots directive and no canonical, is never
// stored by any cache, and when maintenance ends the next request gets the page exactly as built,
// with its own canonical and robots directives.
//
// Everything that isn't a page keeps working: robots.txt, the sitemaps, feeds, files under /assets/,
// the APIs and the admin console. A signed-in admin still sees the real site, through a pass cookie
// (below) the site Worker gives them with every console page.
//
// An end time, if set, ends maintenance on its own, so a forgotten switch can't keep the site down.
// The console imports this file at build time to check the form with the same code.

import { base64url, encoder, fromBase64url } from './sealed.js';
import { sessionStillValid } from './admin-console.js';
import { tagOf } from './site-settings.js';

export const TIME_ZONE = 'America/New_York';
export const LIMITS = {message: 300, days: 7};
// Retry-After when no end time is set: an hour, so crawlers come back soon but not constantly.
export const DEFAULT_RETRY_SECONDS = 3600;
export const DEFAULT_MESSAGE = 'The site is being worked on and will be back soon.';
const SITE_NAME = 'Sammy The Femboy Puppy';
// The header logo (LOGO in src/lib/site-chrome.ts), served from /assets/, which keeps working.
const LOGO = '/assets/images/site-logo-96.webp';

const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

/** Whether maintenance is in force now: switched on, and its end time (if any) not yet reached. */
export function maintenanceActive(maintenance, now = Date.now()) {
  if (!maintenance?.on) return false;
  const end = Date.parse(maintenance.until ?? '');
  return !maintenance.until || Number.isNaN(end) || end > now;
}

/**
 * Whether a request for `pathname` is for a page, which maintenance replaces. A path ending in /
 * or whose last part has no file extension is a page; anything with an extension (robots.txt,
 * sitemap.xml, feeds, images, scripts, verification files) is a file and keeps being served.
 */
export function isMaintainedPath(pathname) {
  if (pathname === '/admin' || /^\/(?:admin|_admin|api|cdn-cgi|\.well-known)\//.test(pathname)) return false;
  if (pathname.endsWith('/')) return true;
  return !pathname.slice(pathname.lastIndexOf('/') + 1).includes('.');
}

// ---------------------------------------------------------------------------- times

const WALL = new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});

// The wall-clock time in TIME_ZONE at `ms`, as if it were UTC.
function wallClock(ms) {
  const parts = Object.fromEntries(WALL.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
}

/** A <input type="datetime-local"> value, read as New York time, as an ISO string in UTC. */
export function easternToIso(local) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local ?? ''));
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  let guess = asUtc - (wallClock(asUtc) - asUtc);
  guess = asUtc - (wallClock(guess) - guess);
  const iso = new Date(guess).toISOString();
  // A date that doesn't exist (February 30th, or the hour skipped when clocks go forward) comes
  // back as a different wall time.
  return isoToEastern(iso) === local ? iso : null;
}

/** An ISO time as a datetime-local value in New York time, or ''. */
export function isoToEastern(iso) {
  const ms = Date.parse(iso ?? '');
  return Number.isNaN(ms) ? '' : new Date(wallClock(ms)).toISOString().slice(0, 16);
}

/** "Nov 12, 2026, 10:00 PM EST". */
export function easternWhen(iso) {
  const ms = Date.parse(iso ?? '');
  return Number.isNaN(ms) ? '' : new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}).format(new Date(ms));
}

// ---------------------------------------------------------------------------- the setting

/**
 * Checks the console's form. `previous` is the setting in force, so turning it on keeps the time it
 * was first switched on. Returns {value} to save, or {error} saying what to fix.
 */
export function readMaintenance(form, previous = {}, now = Date.now()) {
  const on = form.get('on') === '1';
  const message = String(form.get('message') ?? '').replace(/\s+/g, ' ').trim();
  if (message.length > LIMITS.message) return {error: `Keep the message to ${LIMITS.message} characters.`};
  const typed = String(form.get('until') ?? '').trim();
  let until = '';
  if (typed) {
    until = easternToIso(typed);
    if (!until) return {error: 'That end time couldn’t be read. Pick a date and time, or leave it empty.'};
    const end = Date.parse(until);
    if (on && end <= now) return {error: 'That end time has already passed. Pick a later one, or leave it empty.'};
    if (end - now > LIMITS.days * 86400000) return {error: `Pick an end time within ${LIMITS.days} days. Search engines start dropping pages that answer 503 for longer than a few days.`};
  }
  const since = on ? (maintenanceActive(previous, now) && previous.since ? previous.since : new Date(now).toISOString()) : '';
  return {value: {on, message, until, since}};
}

/** Seconds a crawler should wait: until the end time, or DEFAULT_RETRY_SECONDS without one. */
export function retryAfterSeconds(maintenance, now = Date.now()) {
  const end = Date.parse(maintenance?.until ?? '');
  if (Number.isNaN(end)) return DEFAULT_RETRY_SECONDS;
  return Math.min(LIMITS.days * 86400, Math.max(60, Math.ceil((end - now) / 1000)));
}

// ---------------------------------------------------------------------------- what visitors get

// The page has no scripts, loads only the logo from this site, and allows its own inline style.
const PAGE_POLICY = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

// The site's colours (src/styles/site-display.css), dark by default and light when asked.
const PAGE_STYLE = `:root{color-scheme:dark light;--surface:#120c08;--raised:#1b120b;--text:#fff3e4;--muted:#cdb89f;--line:rgba(255,200,87,.26);--accent:#ffc857}
@media (prefers-color-scheme:light){:root{--surface:#fbf7f1;--raised:#f4ede3;--text:#1d150d;--muted:#5e4c39;--line:rgba(122,80,30,.3);--accent:#8f520c}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem 1rem;background:var(--surface);color:var(--text);font:1.05rem/1.65 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{width:min(100%,34rem);padding:2rem 1.5rem;border:1px solid var(--line);border-radius:18px;background:var(--raised);text-align:center}
img{width:5rem;height:5rem;border-radius:50%}
.site{margin:.75rem 0 0;color:var(--accent);font-weight:700;letter-spacing:.04em}
h1{margin:.25rem 0 .75rem;font-size:clamp(1.6rem,5vw,2.2rem);line-height:1.2}
p{margin:0 0 .75rem;overflow-wrap:anywhere}
.when{margin:0;color:var(--muted)}`;

/** The maintenance page: the site's name, a heading, the console's message and the end time. */
export function maintenancePage(maintenance = {}) {
  const until = Number.isNaN(Date.parse(maintenance.until ?? '')) ? null : maintenance.until;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Down for maintenance | ${SITE_NAME}</title>
<link rel="icon" href="/favicon.ico">
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<img src="${LOGO}" alt="" width="96" height="96">
<p class="site">${SITE_NAME}</p>
<h1>Down for maintenance</h1>
<p>${escape(maintenance.message || DEFAULT_MESSAGE)}</p>
${until ? `<p class="when">Expected back by <time datetime="${escape(until)}">${escape(easternWhen(until))}</time>.</p>\n` : ''}</main>
</body>
</html>
`;
}

/** The 503 for a page while maintenance is on. Never cached, and never a robots directive. */
export function maintenanceResponse(request, maintenance, now = Date.now()) {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'retry-after': String(retryAfterSeconds(maintenance, now)),
    'content-security-policy': PAGE_POLICY,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'x-frame-options': 'SAMEORIGIN',
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
    vary: 'Accept-Encoding'
  });
  return new Response(request.method === 'HEAD' ? null : maintenancePage(maintenance), {status: 503, headers});
}

/**
 * What an admin sees on the real site while maintenance is on: a strip at the top saying so, as a
 * plan for feed-pages.js like the settings', with a tag for the page's ETag.
 */
export async function maintenanceNoticePlan(maintenance) {
  const until = maintenance.until ? ` It ends on its own at ${escape(easternWhen(maintenance.until))}.` : '';
  const html = `<div class="site-maintenance-notice" role="status" lang="en" style="box-sizing:border-box;width:min(100% - 2rem,72rem);margin:1rem auto;padding:.75rem 1rem;border:2px dashed #ffc857;border-radius:12px;background:#1d1309;color:#fff3e4;font:600 1rem/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center">Maintenance mode is on. Visitors get the maintenance page; you see the site because you’re signed in to the console.${until} <a href="/admin/maintenance" style="color:#ffc857;font-weight:700;text-decoration:underline;text-underline-offset:.2em">Manage</a></div>`;
  return {rewrites: [['#main-content', {prepend: html}]], tag: `m${(await tagOf(maintenance)).slice(1)}`};
}

// ---------------------------------------------------------------------------- the admin's pass

// The session cookie is scoped to /admin, so public pages never see it. The site Worker gives a
// signed-in admin this second cookie with each console page instead: HttpOnly, for the whole site,
// signed with ADMIN_SESSION_KEY in its own context (so it can't stand in for a session or the other
// way round), naming the session and lapsing with it. It is honoured only while that session's row
// in D1 is current, so signing out or revoking the session from the console ends it too.
export const PASS_COOKIE = '__Host-site-pass';
const PASS_CONTEXT = 'site-pass.';
export const CLEAR_SITE_PASS = `${PASS_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

const hmacKey = (secret, usage) => crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, [usage]);

function cookieValue(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

export async function sitePassValue(env, session) {
  const payload = base64url(encoder.encode(JSON.stringify({sid: session.sid, exp: session.exp})));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(env.ADMIN_SESSION_KEY, 'sign'), encoder.encode(PASS_CONTEXT + payload));
  return `${payload}.${base64url(signature)}`;
}

/** The pass this request carries, {sid, exp}, if its signature checks out and it hasn't lapsed. */
export async function readSitePass(request, env, now = Date.now()) {
  const raw = cookieValue(request, PASS_COOKIE);
  if (!raw || !env.ADMIN_SESSION_KEY) return null;
  const [payload, signature, extra] = raw.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  try {
    const key = await hmacKey(env.ADMIN_SESSION_KEY, 'verify');
    if (!await crypto.subtle.verify('HMAC', key, fromBase64url(signature), encoder.encode(PASS_CONTEXT + payload))) return null;
    const pass = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    if (typeof pass?.sid !== 'string' || !Number.isFinite(pass.exp) || pass.exp * 1000 <= now) return null;
    return pass;
  } catch {
    return null;
  }
}

/** Whether this request is from a signed-in admin: a valid pass whose session is still current. */
export async function hasSitePass(request, env) {
  const pass = await readSitePass(request, env);
  return Boolean(pass) && await sessionStillValid(env, {sid: pass.sid});
}

/** A console response with the pass added, unless the browser already holds this session's. */
export async function withSitePass(request, env, session, response) {
  if (!session?.sid || !Number.isFinite(session.exp) || !env.ADMIN_SESSION_KEY) return response;
  const held = await readSitePass(request, env);
  if (held && held.sid === session.sid && held.exp === session.exp) return response;
  const maxAge = Math.max(0, Math.floor(session.exp - Date.now() / 1000));
  const out = new Response(response.body, response);
  out.headers.append('set-cookie', `${PASS_COOKIE}=${await sitePassValue(env, session)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  return out;
}
