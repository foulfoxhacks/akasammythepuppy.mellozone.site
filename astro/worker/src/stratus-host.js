// Stratus Social (stratussocial.mellozone.site), served by this Worker since 2026-12-26.
//
// Stratus was a separate Worker (social-poller/wrangler.stratus.jsonc) that read everything it
// showed from this Worker's collector API over a service binding. That Worker is no longer
// deployed, so its address answered with a Cloudflare error and the media kit's history embed
// was empty. Its code is unchanged in social-poller/src/stratus.ts. Here it is handed the same
// bindings it had, built from this Worker's own:
// - COLLECTOR: the collector API, called in-process instead of over a service binding;
// - BRAND_ASSETS: its logo, shipped in this site's assets as /stratus-logo.png;
// - OAUTH_HANDOFFS and STRATUS_READ_LIMIT: bound to this Worker under the same names.
//
// The asset layer answers *.txt, *.xml and image paths before this code runs (wrangler.jsonc
// run_worker_first), on every host. So /robots.txt and /sitemap.xml on the Stratus host are the
// creator site's, and /stratus-logo.png is the static file. Everything else on the host is
// Stratus's own response, with its own headers.

import stratus from '../../../social-poller/src/stratus.ts';
import { socialPollerFetch } from '../../../social-poller/src/index.ts';

export const STRATUS_HOST = 'stratussocial.mellozone.site';
const COLLECTOR_PREFIX = '/api/social-poller/collector';

/** The collector, as Stratus called it: only /health and /v1/* paths, as on the public route. */
export function collectorBinding(env) {
  return {
    fetch(request) {
      const url = new URL(request.url);
      if (!url.pathname.startsWith(COLLECTOR_PREFIX)) return Response.json({error: 'not_found'}, {status: 404});
      url.pathname = url.pathname.slice(COLLECTOR_PREFIX.length) || '/';
      if (url.pathname !== '/health' && !url.pathname.startsWith('/v1/')) return Response.json({error: 'not_found'}, {status: 404});
      return socialPollerFetch(new Request(url, request), env);
    }
  };
}

export function stratusEnv(env) {
  return {
    COLLECTOR: collectorBinding(env),
    OAUTH_HANDOFFS: env.OAUTH_HANDOFFS,
    BRAND_ASSETS: {fetch: () => env.ASSETS.fetch(new Request('https://assets.internal/stratus-logo.png'))},
    // Without the binding (local tests), reads aren't limited rather than refused.
    STRATUS_READ_LIMIT: env.STRATUS_READ_LIMIT ?? {limit: async () => ({success: true})}
  };
}

export function stratusRequest(request, env, ctx) {
  return stratus.fetch(request, stratusEnv(env), ctx);
}
