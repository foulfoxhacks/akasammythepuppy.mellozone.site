// The site Worker's half of the admin console (../../admin, admin/README.md).
//
// - Sessions are recorded in D1 when they're issued and checked on every admin request, so the
//   console's Sessions page can list them and sign any of them out.
// - Admin writes, sign-ins and sign-outs are written to the audit log the console shows.
// - The console's pages are forwarded to its own Worker over the ADMIN service binding, with the
//   identity this Worker has just verified. That Worker has no public route, and any x-admin-*
//   header a browser sends is dropped here first, so the identity can only come from this code.
//
// The schema is in tools/site-db.sql; the console reads the same tables.

import { recordAuth, sessionReference } from './auth-access.js';

const SESSION_TOUCH_SECONDS = 60;

/** Pages served by the console's Worker. Everything else under /admin is still served here. */
export const CONSOLE_PATHS = [
  /^\/admin\/?$/,
  /^\/admin\/(activity|sessions|system|security|deploys|notifications|search|events)\/?$/,
  /^\/admin\/(guestbook|settings|seo|backup)(\/.*)?$/,
  /^\/admin\/(reports|keys|connections|alerts|social|autopost|restricted)(\/.*)?$/,
  /^\/admin\/content(\/.*)?$/,
  /^\/admin\/records(\/.*)?$/,
  /^\/admin\/(redirects|maintenance|flags|menu|analytics)\/?$/,
  /^\/admin\/(status|webhooks)(\/.*)?$/,
  /^\/admin\/(inbox|forms)(\/.*)?$/,
  /^\/admin\/api\/console\//,
  /^\/admin\/media(\/.*)?$/,
  /^\/admin\/api\/media\//
];
export const CRON_TICK_PATH = '/admin/api/cron/tick';
export const isConsolePath = (path) => CONSOLE_PATHS.some((pattern) => pattern.test(path));

/** The /24 or /48 a request came from, never the full address. */
export function ipPrefix(address = '') {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) return `${address.split('.').slice(0, 3).join('.')}.0/24`;
  if (address.includes(':')) return `${address.split(':').slice(0, 3).join(':')}::/48`;
  return null;
}

const clientIp = (request) => request.headers.get('cf-connecting-ip') ?? '';
const userAgent = (request) => (request.headers.get('user-agent') ?? '').slice(0, 300) || null;

export async function recordSession(env, request, session) {
  if (!env.SITE_DB) return;
  const now = new Date().toISOString();
  await env.SITE_DB.prepare(`INSERT INTO admin_sessions (sid, login, via, created_at, last_seen_at, expires_at, ip_prefix, user_agent, country)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(session.sid, session.login, session.via, now, now, new Date(session.exp * 1000).toISOString(),
      ipPrefix(clientIp(request)), userAgent(request), request.cf?.country ?? null)
    .run();
}

/**
 * Whether a signed, unexpired session is still on record and not signed out. Read on every admin
 * request; the last-seen time is written at most once a minute. A database that can't be read
 * refuses the session: the console can't show or revoke what it can't check.
 */
export async function sessionStillValid(env, session, request = null) {
  if (!env.SITE_DB) return true;
  if (typeof session.sid !== 'string') return false;
  try {
    const row = await env.SITE_DB.prepare('SELECT revoked_at, last_seen_at FROM admin_sessions WHERE sid = ?').bind(session.sid).first();
    if (!row || row.revoked_at) return false;
    if (Date.now() - Date.parse(row.last_seen_at) > SESSION_TOUCH_SECONDS * 1000) {
      await env.SITE_DB.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE sid = ?').bind(new Date().toISOString(), session.sid).run();
      if (request && new URL(request.url).hostname !== 'admin-backend.internal') await recordAuth(env,request,{surface:'admin',provider:session.via,outcome:'access',accountId:session.login,registered:'yes',sessionRef:await sessionReference(session.sid)});
    }
    return true;
  } catch {
    return false;
  }
}

export async function revokeSessionRecord(env, sid, by) {
  if (!env.SITE_DB || typeof sid !== 'string') return;
  await env.SITE_DB.prepare('UPDATE admin_sessions SET revoked_at = ?, revoked_by = ? WHERE sid = ? AND revoked_at IS NULL')
    .bind(new Date().toISOString(), by, sid).run();
}

/** One audit row. `detail` holds names and counts, never a secret. Never throws. */
export async function audit(env, request, {actor, via = null, action, target = null, detail = null}) {
  if (!env.SITE_DB) return;
  try {
    await env.SITE_DB.prepare(`INSERT INTO audit_log (at, actor, via, action, target, detail, request_id, ip_prefix, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(new Date().toISOString(), actor, via, action, target, detail ? JSON.stringify(detail).slice(0, 2000) : null,
        request.headers.get('cf-ray'), ipPrefix(clientIp(request)), userAgent(request))
      .run();
  } catch {
    // The write itself has happened; a missing audit row must not undo it or fail the response.
  }
}

const base64url = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/** The request the console's Worker receives: the browser's, minus any x-admin-* header, plus ours. */
export function consoleRequest(request, session) {
  const headers = new Headers();
  for (const [name, value] of request.headers) if (!name.toLowerCase().startsWith('x-admin-')) headers.append(name, value);
  if (session) {
    headers.set('x-admin-identity', base64url(JSON.stringify({
      login: session.login, via: session.via ?? 'github', sid: session.sid, csrf: session.csrf, authAt: session.authAt ?? 0, exp: session.exp
    })));
  }
  headers.set('x-admin-client-ip', clientIp(request));
  const ray = request.headers.get('cf-ray');
  if (ray) headers.set('x-request-id', ray);
  const hasBody = !['GET', 'HEAD'].includes(request.method) && request.body;
  // duplex: Node's fetch needs it to send a streamed body (the tests run there); workerd ignores it.
  return new Request(request.url, {method: request.method, headers, body: hasBody ? request.body : null, redirect: 'manual', ...(hasBody ? {duplex: 'half'} : {})});
}

/** Hands a request to the console, or says plainly that it isn't deployed. */
export async function forwardToConsole(request, env, session) {
  if (!env.ADMIN) {
    return new Response('The admin console isn’t deployed here yet.', {status: 503, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow'}});
  }
  return env.ADMIN.fetch(consoleRequest(request, session));
}

/** Where to go after signing in: a path inside /admin, or the dashboard. */
export function safeNext(value) {
  const next = String(value ?? '');
  return /^\/admin(\/[A-Za-z0-9/_.?=&%-]*)?$/.test(next) && !next.includes('//') && !next.includes('..') ? next : '/admin/';
}
