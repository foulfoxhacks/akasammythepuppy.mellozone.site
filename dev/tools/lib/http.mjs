// The outbound HTTP client for foulfoxhacks.dev's build tools, the same pattern as the creator
// site's astro/tools/lib/http.mjs: Sammy's ametherian-http, with ametherian-guard's default
// public-internet policy checked on the URL, every redirect hop and every resolved address.
// Authorization headers are dropped when a redirect leaves the origin, every response body is
// size-limited and every request has a deadline.
//
// toolFetch() is a standard fetch: same arguments, a standard Response.

import { createFetch } from '@foulfoxhacks/ametherian-http';

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

let shared = createFetch({ timeoutMs: DEFAULT_TIMEOUT_MS, maxResponseBytes: DEFAULT_MAX_RESPONSE_BYTES });

/** The shared fetch: 30-second deadline, 10 MiB per response. */
export const toolFetch = (input, init) => shared(input, init);

/** For tests only: answer toolFetch with `standIn` until the returned function is called. */
export function useFetchForTests(standIn) {
  const previous = shared;
  shared = standIn;
  return () => {
    shared = previous;
  };
}
