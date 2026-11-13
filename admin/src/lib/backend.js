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
