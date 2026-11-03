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
  return null;
}

export function withSecurityHeaders(response, pathname = '/') {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  const cache = response.status === 200 ? cacheControl(pathname) : null;
  if (cache) headers.set('Cache-Control', cache);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
