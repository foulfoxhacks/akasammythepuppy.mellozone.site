const SITE_ORIGIN = 'https://akasammythepuppy.mellozone.site';
const CLEAN_ROUTES = new Map([
  ['/index.html', '/'],
  ['/about.html', '/about/'],
  ['/work.html', '/work/'],
  ['/community.html', '/community/'],
  ['/schedule.html', '/schedule/'],
  ['/connect.html', '/connect/'],
  ['/live.html', '/live/'],
  ['/about', '/about/'],
  ['/work', '/work/'],
  ['/community', '/community/'],
  ['/schedule', '/schedule/'],
  ['/connect', '/connect/'],
  ['/live', '/live/']
]);
const MARKDOWN_CANONICAL = new Map([
  ['/index.md', '/'], ['/about.md','/about/'], ['/work.md','/work/'],
  ['/community.md','/community/'], ['/schedule.md','/schedule/'],
  ['/connect.md','/connect/'], ['/live.md','/live/']
]);
const ALLOWED_EVENTS = new Set(['PageView','ViewContent','Contact','Lead','Subscribe','Search','LeadSubmitted']);
const SAFE_CUSTOM_DATA = new Set(['content_name','content_category','content_type','search_string','status','method']);
const CRAWLER_RE = /(Googlebot|bingbot|OAI-SearchBot|ChatGPT-User|GPTBot|ClaudeBot|PerplexityBot|Applebot|YandexBot)/i;

function jsonResponse(data, status=200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' }});
}
function parseCookies(header='') {
  return Object.fromEntries(header.split(';').map(v=>v.trim()).filter(Boolean).map(v=>{ const i=v.indexOf('='); return i<0?[v,'']:[v.slice(0,i),decodeURIComponent(v.slice(i+1))]; }));
}
function safeCustomData(input) {
  const out={};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [k,v] of Object.entries(input)) {
    if (!SAFE_CUSTOM_DATA.has(k)) continue;
    if (typeof v === 'string') out[k]=v.slice(0,300);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k]=v;
  }
  return out;
}
function canonicalForMarkdown(pathname) {
  const route=MARKDOWN_CANONICAL.get(pathname); return route ? `${SITE_ORIGIN}${route}` : null;
}
async function handleMetaCapi(request, env) {
  if (request.method !== 'POST') return jsonResponse({error:'method_not_allowed'},405);
  const origin=request.headers.get('origin');
  if (origin && origin !== SITE_ORIGIN) return jsonResponse({error:'origin_not_allowed'},403);
  const length=Number(request.headers.get('content-length')||0);
  if (length > 12000) return jsonResponse({error:'payload_too_large'},413);
  if (request.headers.get('sec-gpc') === '1' || request.headers.get('dnt') === '1') return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
  let body;
  try { body=await request.json(); } catch { return jsonResponse({error:'invalid_json'},400); }
  const eventName=String(body.event_name||'');
  if (!ALLOWED_EVENTS.has(eventName)) return jsonResponse({error:'unsupported_event'},400);
  const eventId=String(body.event_id||'').slice(0,100);
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(eventId)) return jsonResponse({error:'invalid_event_id'},400);
  const now=Math.floor(Date.now()/1000);
  const eventTime=Number(body.event_time||now);
  if (!Number.isInteger(eventTime) || eventTime < now-(7*24*60*60) || eventTime > now+300) return jsonResponse({error:'invalid_event_time'},400);
  let sourceUrl;
  try { sourceUrl=new URL(String(body.event_source_url||SITE_ORIGIN)); } catch { return jsonResponse({error:'invalid_source_url'},400); }
  if (sourceUrl.origin !== SITE_ORIGIN) return jsonResponse({error:'invalid_source_origin'},400);

  const cookies=parseCookies(request.headers.get('cookie')||'');
  const userData={ client_user_agent: request.headers.get('user-agent') || 'unknown' };
  const ip=request.headers.get('CF-Connecting-IP'); if (ip) userData.client_ip_address=ip;
  if (cookies._fbp) userData.fbp=cookies._fbp;
  if (cookies._fbc) userData.fbc=cookies._fbc;
  if (body.page_id && eventName==='LeadSubmitted') userData.page_id=String(body.page_id).slice(0,100);

  const event={
    event_name:eventName,
    event_time:eventTime,
    event_id:eventId,
    action_source:'website',
    event_source_url:sourceUrl.href,
    referrer_url:request.headers.get('referer') || undefined,
    user_data:userData,
    custom_data:safeCustomData(body.custom_data)
  };
  if (eventName==='LeadSubmitted' && body.messaging_channel) event.messaging_channel=String(body.messaging_channel).slice(0,50);

  if (!env.META_CAPI_ACCESS_TOKEN) return jsonResponse({error:'capi_not_configured'},503);
  const apiVersion=env.META_API_VERSION || 'v25.0';
  const pixelId=env.META_PIXEL_ID || '1366628518782776';
  const payload={data:[event]};
  if (env.META_TEST_EVENT_CODE) payload.test_event_code=env.META_TEST_EVENT_CODE;
  const url=`https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(env.META_CAPI_ACCESS_TOKEN)}`;
  const meta=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  if (!meta.ok) {
    const text=(await meta.text()).slice(0,800);
    console.error(JSON.stringify({type:'meta_capi_error',status:meta.status,event_name:eventName,body:text}));
    return jsonResponse({error:'meta_rejected_event'},502);
  }
  return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
}
function applyResponseHeaders(request, response) {
  const url=new URL(request.url); const headers=new Headers(response.headers);
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','strict-origin-when-cross-origin');
  headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  const mdCanonical=canonicalForMarkdown(url.pathname);
  if (mdCanonical) {
    headers.set('X-Robots-Tag','noindex, follow');
    headers.set('Link',`<${mdCanonical}>; rel="canonical"`);
    headers.set('Content-Type','text/markdown; charset=utf-8');
    headers.set('Cache-Control','public, max-age=3600, must-revalidate');
  } else if (/^\/assets\/(?:css|js)\//.test(url.pathname)) {
    headers.set('Cache-Control','public, max-age=31536000, immutable');
  } else if (/^\/assets\/images\//.test(url.pathname)) {
    headers.set('Cache-Control','public, max-age=2592000, stale-while-revalidate=86400');
  } else if (/^\/assets\/data\//.test(url.pathname)) {
    headers.set('Cache-Control','no-cache, max-age=0, must-revalidate');
  } else if (url.pathname.endsWith('.html') || url.pathname.endsWith('/') || url.pathname === '/') {
    headers.set('Cache-Control','no-cache, max-age=0, must-revalidate');
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if (url.pathname === '/api/meta/events') return handleMetaCapi(request,env);
    const redirect=CLEAN_ROUTES.get(url.pathname);
    if (redirect) return Response.redirect(`${SITE_ORIGIN}${redirect}${url.search}`,301);
    const ua=request.headers.get('user-agent')||'';
    if (CRAWLER_RE.test(ua)) console.log(JSON.stringify({type:'crawler',crawler:ua.slice(0,180),path:url.pathname,method:request.method,ray:request.headers.get('cf-ray')||null}));
    const originResponse=await fetch(request);
    return applyResponseHeaders(request,originResponse);
  }
};
