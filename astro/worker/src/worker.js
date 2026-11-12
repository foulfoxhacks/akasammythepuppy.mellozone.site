import { withSentry } from '@sentry/cloudflare';
import { sentryOptions } from './sentry.js';
import { contentSecurityPolicyFor } from './content-security-policy.js';
import { socialPoller, platformContent } from './social-poller.js';
import { BACKEND_HOST, adminRequest, backendRequest } from './admin-connections.js';
import { feedResponse } from './feeds.js';
import { serveFeedPage } from './feed-pages.js';
import { readSettings, settingsPagePlan } from './site-settings.js';
import { reportRequest } from './report.js';
import { boopRequest } from './boop.js';
import { guestbookRequest } from './guestbook.js';
import { alertsRequest } from './live-alerts.js';
import { eventsubRequest } from './twitch-eventsub.js';
import { hasMarketingConsent } from './consent.js';
import { localeOfPath } from '../../src/i18n/locales.mjs';

const SITE_ORIGIN = 'https://akasammythepuppy.me';
const ALLOWED_EVENTS = new Set(['PageView','ViewContent','Contact','Lead','Subscribe','Search','LeadSubmitted']);
const SAFE_CUSTOM_DATA = new Set(['content_name','content_category','content_type','search_string','status','method','page_title']);
const CRAWLER_RE = /(Googlebot|bingbot|OAI-SearchBot|ChatGPT-User|GPTBot|ClaudeBot|PerplexityBot|Applebot|YandexBot)/i;
const MAX_EVENT_BODY_BYTES = 12000;
const PAGE_CACHE_CONTROL = 'public, no-cache, max-age=0, must-revalidate';
const PRIVATE_REVALIDATE = 'private, no-cache, max-age=0, must-revalidate';
const INDEXABLE_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NON_INDEXABLE_ROBOTS = 'noindex, follow';
const INDEXABLE_PATHS = new Set(['/', '/about/', '/work/', '/community/', '/schedule/', '/live/', '/connect/', '/press/', '/privacy/', '/terms/', '/blog/', '/changelog/', '/projects/']);
INDEXABLE_PATHS.add('/media-kit/');
for (const path of ['/trust/', '/stream-rules/', '/conduct/', '/mellozone/safety/', '/do-not-share/', '/report/', '/trust/gdpr/', '/trust/responsible-ai/', '/trust/coppa/', '/now/', '/avatars/', '/buttons/', '/guestbook/']) INDEXABLE_PATHS.add(path);

function isIndexablePath(pathname) {
  // A translated page is indexable only once its language is marked indexed: until someone fluent
  // has read it, it is served noindex (src/i18n/locales.mjs).
  const translated = localeOfPath(pathname);
  if (translated) return translated.locale.status === 'indexed';
  return INDEXABLE_PATHS.has(pathname) || /^\/(?:blog|changelog)\/[^/]+\/$/.test(pathname);
}

// Addresses that moved. A permanent redirect hands their inbound links and any search-engine
// record to the page that replaced them. tools/test-worker.mjs checks the redirects;
// tools/test-moved-paths.mjs checks against the build that every target is a real page and that
// no old address is still built as one.
export const MOVED_PATHS = new Map([
  // Served for about four hours on 24 October 2026 as a bare Markdown page, before the post
  // joined the blog collection under its own slug.
  ['/blog/2026-10-24-life-update-after-moving/', '/blog/life-update-after-streaming/'],
  // The developer guides moved to foulfoxhacks.dev, Sammy's developer site, in November 2026.
  // /projects/ stays here as the bridge to them.
  ['/projects/seo-index-variscripts/', 'https://foulfoxhacks.dev/tools/seo-index-variscripts/'],
  ['/projects/pearconnect/', 'https://foulfoxhacks.dev/tools/pearconnect/'],
  ['/projects/tikcord/', 'https://foulfoxhacks.dev/tools/tikcord/'],
  ['/projects/unitycord/', 'https://foulfoxhacks.dev/tools/unitycord/'],
  ['/projects/rank-math-nextjs/', 'https://foulfoxhacks.dev/tools/rank-math-nextjs/'],
  ['/projects/sdrnova-t25/', 'https://foulfoxhacks.dev/tools/sdrnova-t25/'],
  ['/projects/furry-con-archives/', 'https://foulfoxhacks.dev/case-studies/furry-con-archives/']
]);

// Old links may name the directory with or without its slash, or its index.html.
function movedTarget(url) {
  const key = url.pathname.replace(/\/index\.html$/, '/').replace(/([^/])$/, '$1/');
  const target = MOVED_PATHS.get(key);
  if (!target) return null;
  const location = new URL(target, url);
  location.search = url.search;
  return location;
}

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
  const revalidatedPage = response.status === 304 && canonicalPage;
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
    headers.set('Content-Security-Policy', contentSecurityPolicyFor(pathname));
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

// Unhandled errors reach Sentry, and still fail the request exactly as before (sentry.js).
export default withSentry(sentryOptions, {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The admin console's calls for data behind this Worker's secrets (admin-connections.js).
    if (url.hostname === BACKEND_HOST) return backendRequest(request, env);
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

    if (url.pathname === '/api/report') {
      return reportRequest(request, env);
    }
    if (url.pathname === '/api/boop') {
      return boopRequest(request, env);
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

    if (url.pathname === '/api/meta/events') {
      return handleMetaCapi(request, env);
    }
    if (url.pathname === '/api/social-poller/media-kit') {
      return socialPoller(request, env);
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

    if (request.method === 'GET' || request.method === 'HEAD') {
      // Settings only ever change pages, so other files skip the settings lookup.
      const isPage = url.pathname.endsWith('/') || url.pathname.endsWith('.html');
      const settingsPlan = isPage ? await settingsPagePlan(await readSettings(env), url.pathname) : null;
      const feedPage = await serveFeedPage(request, env, url.pathname, settingsPlan);
      if (feedPage) return applyPageHeaders(feedPage, url.pathname);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return applyPageHeaders(assetResponse, url.pathname);
  }
});
