import { withSentry } from '@sentry/cloudflare';
import { sentryOptions } from './sentry.js';
import { contentSecurityPolicyFor, scriptNonce } from './content-security-policy.js';
import { mediaKit, platformContent } from './social-metrics.js';
import { socialPollerFetch } from '../../../social-poller/src/index.ts';
import { STRATUS_HOST, stratusRequest } from './stratus-host.js';
import { BACKEND_HOST, adminRequest, backendRequest } from './admin-connections.js';
import { feedResponse } from './feeds.js';
import { mergePlans, serveFeedPage, serveStaticPage } from './feed-pages.js';
import { readSettings, settingsPagePlan } from './site-settings.js';
import { MOVED_PATHS, datedEntryTarget, isIndexablePath, movedTarget } from './site-paths.js';
import { archiveNoindex } from '../../src/lib/search-inventory.mjs';
import { managedRedirect } from './redirects.js';
import { hasSitePass, isMaintainedPath, maintenanceActive, maintenanceNoticePlan, maintenanceResponse } from './maintenance.js';
import { reportRequest } from './report.js';
import { boopRequest } from './boop.js';
import { DONE_PATH, OUTBOX_PATH, PUSH_PATH, redditOutbox, redditOutboxDone, redditPush } from './reddit-push.js';
import { guestbookRequest } from './guestbook.js';
import { formsRequest } from './forms.js';
import { alertsRequest } from './live-alerts.js';
import { eventsubRequest } from './twitch-eventsub.js';
import { hasMarketingConsent } from './consent.js';
import { SiteClock, startClock } from './site-clock.js';
import { statusHostRedirect, statusRequest } from './status-pages.js';
import { PREVIEW_PATH, draftPreviewRequest } from './draft-preview.js';
import { HOOK_PATH, githubHookRequest } from './github-webhook.js';
import { MEDIA_PREFIX, mediaResponse } from './media.js';
import { sitePostsPlan } from './site-posts.js';
import { restrictedRequest } from './restricted.js';
import { observeCrawler } from './crawlers.js';
import { localInstant } from './autopost-rules.js';

const SITE_ORIGIN = 'https://akasammythepuppy.me';
const ALLOWED_EVENTS = new Set(['PageView','ViewContent','Contact','Lead','Subscribe','Search','LeadSubmitted']);
const SAFE_CUSTOM_DATA = new Set(['content_name','content_category','content_type','search_string','status','method','page_title']);
const CRAWLER_RE = /(Googlebot|bingbot|OAI-SearchBot|ChatGPT-User|GPTBot|ClaudeBot|PerplexityBot|Applebot|YandexBot)/i;
const MAX_EVENT_BODY_BYTES = 12000;
const PAGE_CACHE_CONTROL = 'public, no-cache, max-age=0, must-revalidate';
const PRIVATE_REVALIDATE = 'private, no-cache, max-age=0, must-revalidate';
const INDEXABLE_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NON_INDEXABLE_ROBOTS = 'noindex, follow';
// The canonical pages and the old addresses the code redirects are in site-paths.js, shared with
// the admin console's redirect checks. MOVED_PATHS is re-exported for tools/test-moved-paths.mjs.
export { MOVED_PATHS };
// The Durable Object behind scheduled work (site-clock.js). Wrangler finds it by this export.
export { SiteClock };

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': PRIVATE_REVALIDATE
    }
  });
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';')
      .map(v => v.trim())
      .filter(Boolean)
      .map(v => {
        const i = v.indexOf('=');
        if (i < 0) return [v, ''];
        try {
          return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
        } catch {
          return [v.slice(0, i), v.slice(i + 1)];
        }
      })
  );
}

function safeCustomData(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input)) {
    if (!SAFE_CUSTOM_DATA.has(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 300);
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  return out;
}

function makeFbc(sourceUrl, eventTime) {
  const fbclid = sourceUrl.searchParams.get('fbclid');
  if (!fbclid) return null;
  return `fb.1.${eventTime * 1000}.${fbclid.slice(0, 500)}`;
}

async function readBodyWithinLimit(request) {
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_EVENT_BODY_BYTES) {
    return { tooLarge: true };
  }
  if (!request.body) return { raw: '' };

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let raw = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_EVENT_BODY_BYTES) {
        await reader.cancel();
        return { tooLarge: true };
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return { raw };
  } catch {
    try { await reader.cancel(); } catch {}
    return { invalid: true };
  }
}

async function handleMetaCapi(request, env) {
  if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);

  const origin = request.headers.get('origin');
  if (origin !== SITE_ORIGIN) return jsonResponse({ error: 'origin_not_allowed' }, 403);

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return jsonResponse({ error: 'content_type_not_allowed' }, 415);
  }

  if (request.headers.get('sec-gpc') === '1' || request.headers.get('dnt') === '1') {
    return new Response(null, {
      status: 204,
      headers: { 'cache-control': PRIVATE_REVALIDATE }
    });
  }
  if (!hasMarketingConsent(request)) {
    return new Response(null, {
      status: 204,
      headers: { 'cache-control': PRIVATE_REVALIDATE, 'x-capi-status': 'no-consent' }
    });
  }

  const bodyRead = await readBodyWithinLimit(request);
  if (bodyRead.tooLarge) {
    return jsonResponse({ error: 'payload_too_large' }, 413);
  }
  if (bodyRead.invalid) return jsonResponse({ error: 'invalid_body' }, 400);
  const raw = bodyRead.raw;

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }

  const eventName = String(body.event_name || '');
  if (!ALLOWED_EVENTS.has(eventName)) return jsonResponse({ error: 'unsupported_event' }, 400);

  const eventId = String(body.event_id || '').slice(0, 100);
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(eventId)) {
    return jsonResponse({ error: 'invalid_event_id' }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const eventTime = Number(body.event_time || now);
  if (!Number.isInteger(eventTime) || eventTime < now - 7 * 24 * 60 * 60 || eventTime > now + 300) {
    return jsonResponse({ error: 'invalid_event_time' }, 400);
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(String(body.event_source_url || SITE_ORIGIN));
  } catch {
    return jsonResponse({ error: 'invalid_source_url' }, 400);
  }
  if (sourceUrl.origin !== SITE_ORIGIN) return jsonResponse({ error: 'invalid_source_origin' }, 400);

  const cookies = parseCookies(request.headers.get('cookie') || '');
  const userData = {
    client_user_agent: request.headers.get('user-agent') || 'unknown'
  };

  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) userData.client_ip_address = ip;
  if (cookies._fbp) userData.fbp = cookies._fbp;
  if (cookies._fbc) userData.fbc = cookies._fbc;
  else {
    const derivedFbc = makeFbc(sourceUrl, eventTime);
    if (derivedFbc) userData.fbc = derivedFbc;
  }

  if (body.page_id && eventName === 'LeadSubmitted') {
    userData.page_id = String(body.page_id).slice(0, 100);
  }

  const event = {
    event_name: eventName,
    event_time: eventTime,
    event_id: eventId,
    action_source: 'website',
    event_source_url: sourceUrl.href,
    referrer_url: request.headers.get('referer') || undefined,
    user_data: userData,
    custom_data: safeCustomData(body.custom_data)
  };

  if (eventName === 'LeadSubmitted' && body.messaging_channel) {
    event.messaging_channel = String(body.messaging_channel).slice(0, 50);
  }

  if (!env.META_CAPI_ACCESS_TOKEN) {
    return new Response(null, {
      status: 204,
      headers: {
        'cache-control': PRIVATE_REVALIDATE,
        'x-capi-status': 'not-configured'
      }
    });
  }

  const apiVersion = env.META_API_VERSION || 'v25.0';
  const pixelId = env.META_PIXEL_ID || '1366628518782776';
  const payload = { data: [event] };
  if (env.META_TEST_EVENT_CODE) payload.test_event_code = env.META_TEST_EVENT_CODE;

  const url =
    `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/` +
    `${encodeURIComponent(pixelId)}/events?access_token=` +
    encodeURIComponent(env.META_CAPI_ACCESS_TOKEN);

  let meta;
  try {
    meta = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    console.error(JSON.stringify({
      type: 'meta_capi_network_error',
      event_name: eventName
    }));
    return jsonResponse({ error: 'meta_unavailable' }, 502);
  }

  if (!meta.ok) {
    let metaError = {};
    try {
      const data = await meta.json();
      metaError = {
        code: data?.error?.code ?? null,
        subcode: data?.error?.error_subcode ?? null,
        type: String(data?.error?.type || '').slice(0, 80)
      };
    } catch {}
    console.error(JSON.stringify({
      type: 'meta_capi_error',
      status: meta.status,
      event_name: eventName,
      ...metaError
    }));
    return jsonResponse({ error: 'meta_rejected_event' }, 502);
  }

  return new Response(null, {
    status: 204,
    headers: { 'cache-control': PRIVATE_REVALIDATE }
  });
}

function applyPageHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  const isHtml = (headers.get('Content-Type') || '').toLowerCase().includes('text/html');
  const canonicalPage = isIndexablePath(pathname);
  // 304 confirms a cached representation; it is not an error or a redirect.
  // Its headers update the cached 200 response, so never change it to noindex.
  // Content-Type is optional on 304, hence the explicit canonical-path check.
  const revalidatedPage = response.status === 304 && (canonicalPage || archiveNoindex(pathname));
  const vary = new Set(
    (headers.get('Vary') || '')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean)
  );
  vary.add('Accept-Encoding');
  headers.set('Vary', Array.from(vary).join(', '));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  if (isHtml || revalidatedPage) {
    headers.set('Content-Security-Policy', contentSecurityPolicyFor(pathname, isHtml ? scriptNonce() : ''));
    headers.set('Cache-Control', PAGE_CACHE_CONTROL);
    const robots = canonicalPage && ((response.status >= 200 && response.status < 300) || revalidatedPage)
      ? INDEXABLE_ROBOTS
      : NON_INDEXABLE_ROBOTS;
    headers.set('X-Robots-Tag', robots);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

// The site's request handler. The crawler report (crawlers.js) runs pages through it directly, as
// each crawler, so it sees exactly what the Worker serves.
export const siteHandler = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    startClock(env, ctx);
    // The admin console's calls for data behind this Worker's secrets (admin-connections.js).
    if (url.hostname === BACKEND_HOST) return backendRequest(request, env);
    // Stratus Social's own address, answered by its unchanged code (stratus-host.js).
    if (url.hostname === STRATUS_HOST) return stratusRequest(request, env, ctx);
    // status.akasammythepuppy.me only ever redirects to the status pages here (status-pages.js).
    const statusHost = statusHostRedirect(url);
    if (statusHost) return statusHost;
    const isLocalHost = url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '[::1]';

    if (url.protocol === 'http:' && !isLocalHost) {
      url.protocol = 'https:';
      return Response.redirect(url, 308);
    }

    const moved = movedTarget(url);
    if (moved) {
      return new Response(null, {
        status: 301,
        headers: { location: moved.href, 'cache-control': 'public, max-age=86400' }
      });
    }

    // The media library's images (media.js): content-addressed objects in R2, served for a year.
    // Before maintenance and redirects, like the files the asset layer serves.
    if (url.pathname.startsWith(MEDIA_PREFIX)) return mediaResponse(request, env);

    // Before anything that reads assets or logs crawler traffic: /admin/* is never a page of the
    // site, is never cached and is never indexed, and its own module owns every response.
    // The admin console's own scripts and styles (../admin builds them under /_admin/). They are
    // public code with nothing secret in them, and the session cookie doesn't reach this path.
    if (url.pathname.startsWith('/_admin/')) {
      return env.ADMIN ? env.ADMIN.fetch(new Request(request.url, {method: request.method === 'HEAD' ? 'HEAD' : 'GET'})) : new Response('Not found', {status: 404});
    }
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      return adminRequest(request, env);
    }
    // Signed draft previews (draft-preview.js): never a page of the site, never cached, never indexed.
    // The restricted section (restricted.js): Discord sign-in and role check, never cached or indexed.
    if (url.pathname === '/restricted' || url.pathname.startsWith('/restricted/')) {
      const served = applyPageHeaders(await restrictedRequest(request, env, ctx), url.pathname);
      served.headers.set('Cache-Control', 'private, no-store');
      return served;
    }
    if (url.pathname.startsWith(PREVIEW_PATH)) {
      return draftPreviewRequest(request, env);
    }

    if (url.pathname === '/api/report') {
      return reportRequest(request, env);
    }
    if (url.pathname === '/api/boop') {
      return boopRequest(request, env);
    }
    // Sammy's Reddit posts, pushed by the Devvit app (reddit-push.js).
    if (url.pathname === PUSH_PATH) {
      return redditPush(request, env);
    }
    // Autopost's Reddit queue, collected and reported on by the same app.
    if (url.pathname === OUTBOX_PATH) {
      return redditOutbox(request, env);
    }
    if (url.pathname === DONE_PATH) {
      return redditOutboxDone(request, env);
    }
    if (url.pathname === '/api/alerts' || url.pathname.startsWith('/api/alerts/')) {
      return alertsRequest(request, env);
    }
    if (url.pathname === '/api/twitch/eventsub') {
      return eventsubRequest(request, env, ctx);
    }
    if (url.pathname === '/api/guestbook') {
      return guestbookRequest(request, env);
    }
    // Forms made in the console (forms.js). Only enabled forms answer; no page carries one yet.
    const formPath = url.pathname.match(/^\/api\/forms\/([a-z0-9-]{1,40})\/?$/);
    if (formPath) {
      return formsRequest(request, env, formPath[1]);
    }
    // GitHub webhooks into the notification channels (github-webhook.js).
    if (url.pathname === HOOK_PATH) {
      return githubHookRequest(request, env);
    }
    // The status pages, their feeds and API, and heartbeat intake (status-pages.js), from D1.
    const status = await statusRequest(request, env, url);
    if (status) {
      const served = applyPageHeaders(status, url.pathname);
      // A status response that says it isn't for indexing (a paged archive) keeps saying so.
      const robots = status.headers.get('x-robots-tag');
      if (robots) served.headers.set('X-Robots-Tag', robots);
      return served;
    }

    if (url.pathname === '/api/meta/events') {
      return handleMetaCapi(request, env);
    }
    // Stratus Social reaches the former Social Poller API through this Worker's service binding.
    // The /collector prefix keeps the legacy API namespace isolated from the creator site's routes.
    if (url.pathname.startsWith('/api/social-poller/collector/')) {
      const collectorUrl = new URL(request.url);
      collectorUrl.pathname = collectorUrl.pathname.replace(/^\/api\/social-poller\/collector(?=\/|$)/, '') || '/';
      // The standalone explorer is retired in favor of Stratus Social. Only the JSON API and
      // authenticated imports are mounted here; old browser UI routes are not re-exposed.
      if (collectorUrl.pathname !== '/health' && !collectorUrl.pathname.startsWith('/v1/')) {
        return jsonResponse({error: 'not_found'}, 404);
      }
      return socialPollerFetch(new Request(collectorUrl, request), env);
    }
    if (url.pathname === '/api/social-poller/media-kit') {
      return mediaKit(request, env);
    }
    const contentRoute=url.pathname.match(/^\/api\/social-poller\/content\/([a-z]+)$/);
    if(contentRoute)return platformContent(request,env,contentRoute[1]);
    const feedRoute = url.pathname.match(/^\/api\/feeds\/([a-z]+)$/);
    if (feedRoute) return feedResponse(request, env, feedRoute[1]);

    const ua = request.headers.get('user-agent') || '';
    if (CRAWLER_RE.test(ua)) {
      console.log(JSON.stringify({
        type: 'crawler',
        crawler: ua.slice(0, 180),
        path: url.pathname,
        method: request.method,
        ray: request.headers.get('cf-ray') || null
      }));
    }

    const readable = request.method === 'GET' || request.method === 'HEAD';
    let response = null;
    let admin = false;
    let isPage = false;
    if (readable) {
      // Settings only ever change pages, so other files skip the settings lookup.
      isPage = url.pathname.endsWith('/') || url.pathname.endsWith('.html');
      const maintained = isMaintainedPath(url.pathname);
      const settings = isPage || maintained ? await readSettings(env) : null;
      // Maintenance mode (maintenance.js): a 503 for every page, except to a signed-in admin, who
      // gets the real page with a strip saying maintenance is on.
      let notice = null;
      if (maintained && maintenanceActive(settings.maintenance)) {
        if (!await hasSitePass(request, env)) return maintenanceResponse(request, settings.maintenance);
        admin = true;
        notice = await maintenanceNoticePlan(settings.maintenance);
      }
      // /social/posts/ also gets Sammy's site posts from the Feeder (site-posts.js).
      const settingsPlan = isPage ? mergePlans(await settingsPagePlan(settings, url.pathname), notice, await sitePostsPlan(env, url.pathname, Date.now(), localInstant)) : null;
      response = await serveFeedPage(request, env, url.pathname, settingsPlan);
    }
    response ??= readable && isPage && !admin ? await serveStaticPage(request, env) : await env.ASSETS.fetch(request);

    // A redirect from the console (redirects.js) answers only where the site has nothing, so it can
    // never hide a page.
    if (readable && response.status === 404) {
      const redirect = await managedRedirect(request, env, ctx);
      if (redirect) {
        await response.body?.cancel();
        return redirect;
      }
      // An entry's old dated address goes to its page, if that page exists (site-paths.js).
      const entry = datedEntryTarget(url);
      if (entry && (await env.ASSETS.fetch(new Request(new URL(entry.pathname, entry), {method: 'HEAD'}))).ok) {
        await response.body?.cancel();
        return new Response(null, {status: 301, headers: {location: entry.href, 'cache-control': 'public, max-age=86400'}});
      }
    }
    const served = applyPageHeaders(response, url.pathname);
    // The real page during maintenance is for the admin alone: no shared cache may keep it.
    if (admin) served.headers.set('Cache-Control', PRIVATE_REVALIDATE);
    return served;
  }
};

// Unhandled errors reach Sentry, and still fail the request exactly as before (sentry.js). Crawler
// visits are counted after the answer is ready, without slowing it (crawlers.js).
export default withSentry(sentryOptions, {
  async fetch(request, env, ctx) {
    const response = await siteHandler.fetch(request, env, ctx);
    observeCrawler(request, response, env, ctx);
    return response;
  }
});
