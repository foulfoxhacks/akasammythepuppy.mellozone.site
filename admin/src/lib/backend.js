// The creator site's Worker, for the data behind its secrets (astro/worker/src/admin-connections.js,
// backendRequest): sealed reports and grants, the build's SEO report, guestbook moderation, the
// overview's lookups. It answers at BACKEND, a hostname only a service binding can reach, and
// checks the browser's own admin_session cookie, which is passed along unchanged.

export const BACKEND = 'https://admin-backend.internal';

export class BackendError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function backend(env, request, path, {method = 'GET', body} = {}) {
  if (!env.SITE) throw new BackendError('The site Worker binding (SITE) is missing.', 503);
  const headers = new Headers({accept: 'application/json'});
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  if (body !== undefined) headers.set('content-type', 'application/json');
  return env.SITE.fetch(new Request(`${BACKEND}${path}`, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
}

/**
 * The status and JSON answer whatever the status, for pages that show the site Worker's own reason
 * (the editor's checks). {status: 503, data: null} when it couldn't be asked at all.
 */
export async function backendAnswer(env, request, path, options) {
  try {
    const response = await backend(env, request, path, options);
    return {status: response.status, data: await response.json().catch(() => null)};
  } catch {
    return {status: 503, data: null};
  }
}

/** The JSON answer, or a BackendError saying what went wrong. */
export async function backendJson(env, request, path, options) {
  const response = await backend(env, request, path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new BackendError(data?.error ?? `The site Worker answered ${response.status}.`, response.status);
  return data;
}

// The site Worker's refusals carry a sentence written for Sammy (400, 409, 422 and the like); a
// signed-out or forbidden answer carries a code, and a thrown fetch or a 5xx carries nothing fit to
// show. Only the first kind is shown, so no internal error or upstream text reaches the page.
const SHOWN = new Set([400, 404, 409, 410, 413, 422, 429]);
const CODE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

/** What to tell Sammy about a failed backend call: the site Worker's own sentence, or `fallback`. */
export function failureText(failure, fallback) {
  if (!(failure instanceof BackendError) || !SHOWN.has(failure.status)) return fallback;
  const text = String(failure.message ?? '').trim();
  return text && !CODE.test(text) && !/^The site Worker answered \d+\.$/.test(text) ? text.slice(0, 500) : fallback;
}
