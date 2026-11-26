// One outbound HTTP client for the Node tools that call outside services (indexing APIs, the
// social platforms, the Mello Zone feed, Google), built on Sammy's ametherian-http.
//
// toolFetch() is a standard fetch: same arguments, a standard Response, `ok` and `status` as
// before. What it adds over Node's own fetch:
//   - destinations are checked by ametherian-guard with its default public-internet policy, on
//     the URL, on every redirect hop and on every resolved address, so a tool can't be pointed at
//     loopback, a private network or a cloud metadata address;
//   - Authorization and Cookie headers are dropped when a redirect leaves the origin;
//   - every response body is size-limited after decompression, and every request has a deadline.
//
// Failures reject with Ametherian's own errors (AMETHERIAN_TIMEOUT, AMETHERIAN_NETWORK,
// AMETHERIAN_DESTINATION_BLOCKED...), each an Error with a message, so a tool's existing
// `catch (error) { ... error.message ... }` keeps working.
//
// Tools that check the site itself, either production or the local preview (`npm run preview` on
// localhost / 127.0.0.1), use siteFetch(base). For the public site that is toolFetch. Only when
// `base` is itself a loopback origin does it return a second client whose policy also allows
// loopback; private and metadata addresses stay blocked there too, and toolFetch's policy is never
// widened. In-process Worker tests (worker.fetch, env.X.fetch) are not network requests and are
// left alone.

import { createFetch } from '@foulfoxhacks/ametherian-http';
import { createDestinationPolicy } from '@foulfoxhacks/ametherian-guard';

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

/**
 * A fetch with its own limits, for a tool whose responses are unusually large or slow (images,
 * long polls). Everything else uses toolFetch.
 */
export function createToolFetch({ timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES } = {}) {
  return createFetch({ timeoutMs, maxResponseBytes });
}

let shared = createToolFetch();

/** The shared fetch: 30-second deadline, 10 MiB per response. */
export const toolFetch = (input, init) => shared(input, init);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True when `base` is the local preview (a loopback origin), not a public site. */
export function isLocalPreview(base) {
  try { return LOOPBACK_HOSTS.has(new URL(String(base)).hostname); } catch { return false; }
}

let preview = null;
let previewStandIn = null;

/**
 * The fetch for a tool that checks the site at `base`: toolFetch for a public origin; for the local
 * preview, a client that also allows loopback (and nothing else beyond the default policy).
 */
export function siteFetch(base) {
  if (!isLocalPreview(base)) return toolFetch;
  return (input, init) => {
    if (previewStandIn) return previewStandIn(input, init);
    preview ??= createFetch({
      timeoutMs: DEFAULT_TIMEOUT_MS,
      maxResponseBytes: DEFAULT_MAX_RESPONSE_BYTES,
      policy: createDestinationPolicy({ allowCategories: ['loopback'] }),
    });
    return preview(input, init);
  };
}

/**
 * For tests only: answer toolFetch with `stand-in` until the returned function is called. Tests use
 * this instead of replacing globalThis.fetch, which the migrated tools no longer call.
 */
export function useFetchForTests(standIn) {
  const previous = [shared, previewStandIn];
  shared = standIn;
  previewStandIn = standIn;
  return () => { [shared, previewStandIn] = previous; };
}
