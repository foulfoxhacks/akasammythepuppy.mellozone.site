// Hostname policy and response headers for the foulfoxhacks.dev Worker. Kept out of worker.js
// because the runtime reads every named export of the entry module as an entrypoint, and a string
// or a plain function there stops the Worker from starting.

export const CANONICAL_HOST = 'foulfoxhacks.dev';
export const ALIAS_HOSTS = new Set(['dev.akasammythepuppy.me', 'www.foulfoxhacks.dev']);

export const SECURITY_HEADERS = Object.freeze({
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY'
});

/**
 * Addresses this site has moved: /projects/ became /tools/ when the tool pages moved here. A 301,
 * so links and search history carry over. The blog's first page is /blog/, so /blog/1/ goes there
 * too; its later pages are /blog/2/ and on.
 */
export function legacyRedirect(request) {
  const url = new URL(request.url);
  if (/^\/blog\/1\/?$/.test(url.pathname)) {
    url.pathname = '/blog/';
    return new Response(null, { status: 301, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=86400' } });
  }
  const moved = url.pathname.match(/^\/projects(?:\/([a-z0-9-]+))?\/?$/);
  if (!moved) return null;
  url.pathname = moved[1] ? `/tools/${moved[1]}/` : '/tools/';
  return new Response(null, { status: 301, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=86400' } });
}

/**
 * The asset layer adds a missing trailing slash with a 307, a temporary redirect, so search
 * engines would keep both addresses. The move is permanent; this answers it as a 301.
 */
export function permanentSlash(request, response) {
  if (response.status !== 307) return response;
  const location = response.headers.get('Location');
  if (!location) return response;
  const from = new URL(request.url);
  const to = new URL(location, from);
  if (to.origin !== from.origin || to.pathname !== `${from.pathname}/` || to.search !== from.search) return response;
  return new Response(null, { status: 301, headers: { Location: to.pathname + to.search, 'Cache-Control': 'public, max-age=86400' } });
}

/** A 301 to the same path on the canonical origin for an alternate hostname, otherwise null. */
export function canonicalRedirect(request) {
  const url = new URL(request.url);
  if (!ALIAS_HOSTS.has(url.hostname)) return null;
  url.protocol = 'https:';
  url.hostname = CANONICAL_HOST;
  url.port = '';
  return new Response(null, { status: 301, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=86400' } });
}

/**
 * Browser caching by path. Astro fingerprints everything in /_astro/, so it never changes under the
 * same name and is cached for a year; shared images and fonts for a week; HTML keeps the asset
 * server's revalidation so a deploy shows at once.
 */
export function cacheControl(pathname) {
  if (pathname.startsWith('/_astro/')) return 'public, max-age=31536000, immutable';
  if (pathname.startsWith('/assets/')) return 'public, max-age=604800, stale-while-revalidate=86400';
  // The logo and social cards keep their names when they are rebuilt, so they are cached for a day.
  if (pathname.startsWith('/brand/') || pathname.startsWith('/og/')) return 'public, max-age=86400, stale-while-revalidate=604800';
  return null;
}

/**
 * HTML leaves the edge exactly as it was built. The pages' CSP lists a hash for every script, so
 * anything Cloudflare adds on the way out is blocked and logged as an error in the visitor's
 * console; on production it was adding its Web Analytics beacon to every page, which this site
 * does not use. no-transform tells the edge to leave the response alone.
 */
export function withNoTransform(headers) {
  const current = headers.get('Cache-Control');
  headers.set('Cache-Control', current ? `${current}, no-transform` : 'no-transform');
}

/**
 * no-transform also stops the edge compressing, which sent HTML at four times its size, so the
 * Worker gzips it instead. encodeBody: 'manual' tells the runtime the bytes are already encoded.
 */
export function compressHtml(request, response) {
  const html = response.headers.get('Content-Type')?.includes('text/html');
  const accepted = /\bgzip\b/i.test(request.headers.get('Accept-Encoding') ?? '');
  if (!html || !accepted || !response.body || request.method !== 'GET' || response.headers.has('Content-Encoding')) return response;
  const headers = new Headers(response.headers);
  headers.set('Content-Encoding', 'gzip');
  headers.delete('Content-Length');
  headers.append('Vary', 'Accept-Encoding');
  const etag = headers.get('ETag');
  if (etag && !etag.startsWith('W/')) headers.set('ETag', `W/${etag}`);
  return new Response(response.body.pipeThrough(new CompressionStream('gzip')), { status: response.status, statusText: response.statusText, headers, encodeBody: 'manual' });
}

export function withSecurityHeaders(response, pathname = '/') {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  const cache = response.status === 200 ? cacheControl(pathname) : null;
  if (cache) headers.set('Cache-Control', cache);
  else if (headers.get('Content-Type')?.includes('text/html')) withNoTransform(headers);
  // Markdown versions are for language-model readers; the HTML page is the search landing page.
  if (pathname.endsWith('.md')) headers.set('X-Robots-Tag', 'noindex, follow');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
