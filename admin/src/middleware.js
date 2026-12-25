// Every console request passes through here, in the order of spec §3.3. Each step can stop it.
//
//   1. request id and timing          5. route permission (unlisted routes are refused)
//   2. path match                     6. the page or endpoint itself
//   3. identity from the site Worker  7. audit entry for a successful write
//   4. CSRF on every unsafe method    8. security and caching headers on every response
//
// Astro's own security.checkOrigin also refuses a cross-site form post before this runs.

import { defineMiddleware } from 'astro:middleware';
import { env } from 'cloudflare:workers';
import { REQUEST_ID_HEADER, readIdentity } from './lib/identity.js';
import { can, requirementFor, routeFor } from './lib/permissions.js';
import { writeAudit } from './lib/audit.js';
import { readPreferences } from './lib/preferences.js';
import { backendJson } from './lib/backend.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// What Astro's policy (security.csp in astro.config.mjs: the script and style hashes) leaves out.
// Both policies apply, so this one only adds restrictions.
// form-action is 'self' unless a page names more: a browser applies it to the redirect after a form
// is sent, so the Connections page lists the platforms its Connect buttons lead to
// (Astro.locals.formActions, https origins only).
const headerPolicy = (formActions = []) => [
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  // The sign-out form posts to the site Worker, which then redirects to /admin/.
  `form-action 'self'${[...new Set(formActions.filter((origin) => /^https:\/\/[a-z0-9.-]+$/.test(origin)))].sort().map((origin) => ` ${origin}`).join('')}`
].join('; ');

export function securityHeaders(headers, requestId, formActions = []) {
  // Astro sends its own policy (the script and style hashes) as a header on rendered pages. Ours is
  // added beside it, never over it: two policies are both enforced.
  const policy = headerPolicy(formActions);
  if (headers.has('content-security-policy')) headers.append('content-security-policy', policy);
  else headers.set('content-security-policy', policy);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex, nofollow');
  headers.set('vary', 'Cookie');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-frame-options', 'DENY');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  headers.set(REQUEST_ID_HEADER, requestId);
  return headers;
}

const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/**
 * A plain page for the refusals middleware returns before any layout renders (spec §6.6). It carries
 * no style or script of its own (AGENTS.md rule 28): only what Astro builds can be hashed into the
 * policy, so the browser's own defaults draw it.
 */
export function refusal(status, title, message, requestId) {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${escape(title)} · Sammy admin</title></head>`
    + `<body><main><h1>${escape(title)}</h1><p>${escape(message)}</p><p><a href="/admin/">Back to the dashboard</a></p>`
    + `<p><small>Request <code>${escape(requestId)}</code></small></p></main></body></html>`;
  return new Response(body, {status, headers: {'content-type': 'text/html; charset=utf-8'}});
}

const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8'}});

async function submittedCsrf(request) {
  const header = request.headers.get('x-csrf-token');
  if (header) return header;
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await request.clone().formData().catch(() => null);
    const field = form?.get('_csrf');
    return typeof field === 'string' ? field : null;
  }
  return null;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const {request, url, locals} = context;
  const requestId = (request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID()).slice(0, 64);
  const started = Date.now();
  locals.requestId = requestId;
  const finish = (response) => {
    const out = new Response(response.body, response);
    securityHeaders(out.headers, requestId, locals.formActions);
    out.headers.set('server-timing', `admin;dur=${Date.now() - started}`);
    return out;
  };

  // 2. Only the console's own paths. Its static files under /_admin/ pass straight through.
  const path = url.pathname;
  if (path.startsWith('/_admin/')) return next();
  if (!(path === '/admin' || path.startsWith('/admin/'))) return finish(refusal(404, 'Not found', 'There is no console page here.', requestId));

  const route = routeFor(path);
  const needed = requirementFor(path, request.method);
  const api = path.startsWith('/admin/api/');
  if (!route) return finish(api ? json(404, {error: 'not_found', requestId}) : refusal(404, 'Not found', 'There is no console page here.', requestId));
  if (!needed) return finish(api ? json(405, {error: 'method_not_allowed', requestId}) : refusal(405, 'Not allowed', 'This page doesn’t accept that kind of request.', requestId));

  // Token routes (the scheduler) check their own bearer token and carry no session.
  if (needed === 'token') return finish(await next());

  // 3. Identity, as verified by the site Worker.
  const identity = readIdentity(request);
  if (!identity) return finish(api ? json(401, {error: 'signed_out', requestId}) : refusal(401, 'Signed out', 'Your session has ended. Sign in again from the dashboard.', requestId));
  locals.identity = identity;

  // 4. CSRF: every unsafe request carries the session's token (double submit), in a form field or
  // a header. checkOrigin has already refused a foreign Origin on form posts.
  if (!SAFE.has(request.method)) {
    if ((await submittedCsrf(request)) !== identity.csrf) {
      return finish(api ? json(403, {error: 'csrf', requestId}) : refusal(403, 'Form expired', 'That form was out of date. Go back, reload the page and try again.', requestId));
    }
  }

  // 5. Permission for this route and method.
  if (!can(identity, needed)) {
    return finish(api ? json(403, {error: 'forbidden', needed, requestId}) : refusal(403, 'Not permitted', `This needs the ${needed} permission.`, requestId));
  }

  // The sidebar's badges, for pages only. A failed lookup just leaves them off.
  const page = request.method === 'GET' && !api;
  const [preferences, counts] = await Promise.all([
    readPreferences(env.SITE_DB, identity.login),
    page ? backendJson(env, request, '/counts').catch(() => ({})) : Promise.resolve({})
  ]);
  locals.preferences = preferences;
  locals.counts = counts;
  locals.environment = env.ADMIN_ENVIRONMENT ?? 'production';

  // 6. The page or endpoint.
  const response = await next();

  // 7. Audit every successful write, with what the page reported about it.
  if (!SAFE.has(request.method) && response.status < 400 && locals.audit !== false) {
    await writeAudit(env.SITE_DB, {
      actor: identity.login,
      via: identity.via,
      action: locals.audit?.action ?? route.action ?? `${request.method.toLowerCase()} ${path}`,
      target: locals.audit?.target ?? path,
      detail: locals.audit?.detail ?? null,
      requestId,
      request
    }).catch(() => {});
  }
  return finish(response);
});
