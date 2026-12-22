// The foulfoxhacks.dev Worker.
//
// In front of the static build in dist/ it:
//   1. answers every alternate hostname with a 301 to the same path on the canonical origin, so
//      dev.akasammythepuppy.me never serves a second copy of the site;
//   2. serves the recently played ticker's data at /api/spotify/recent (spotify.js);
//   3. answers a missing trailing slash with a 301 rather than the asset layer's 307;
//   4. adds security headers and long-lived caching for fingerprinted assets (hosts.js).
// The page CSP is emitted by Astro as a <meta> tag with per-page hashes (astro.config.mjs).
// Only the default export may live here; the runtime reads named exports as entrypoints.

import { canonicalRedirect, compressHtml, legacyRedirect, permanentSlash, withSecurityHeaders } from './hosts.js';
import { allowRetroSite, recentlyPlayed } from './spotify.js';

export default {
  async fetch(request, env, ctx) {
    const redirect = canonicalRedirect(request) ?? legacyRedirect(request);
    if (redirect) return redirect;
    const { pathname } = new URL(request.url);
    if (pathname === '/api/spotify/recent') return allowRetroSite(withSecurityHeaders(await recentlyPlayed(request, env, ctx), pathname));
    return compressHtml(request, withSecurityHeaders(permanentSlash(request, await env.ASSETS.fetch(request)), pathname));
  }
};
