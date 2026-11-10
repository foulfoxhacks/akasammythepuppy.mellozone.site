// Reads a platform access token from the admin grant store on the site Worker.
//
// The store is optional by design. When ADMIN_GRANT_ENDPOINT and ADMIN_POLLER_TOKEN are both
// configured, the poller asks the Worker for a token that the Worker has already refreshed if
// needed; otherwise it falls back to the Actions secrets and the encrypted state file the
// pipeline has always used. So setting the admin page up changes nothing about how the pipeline
// behaves when it is unreachable, and the pipeline never gains a hard dependency on it.
//
// This returns an access token only. The refresh credential stays inside the Worker, so this
// token leaking is a token that expires rather than a grant somebody else can keep renewing.

const ALLOWED_HOSTS = new Set(['akasammythepuppy.me']);

export function grantEndpoint(env = process.env) {
  const origin = env.ADMIN_GRANT_ENDPOINT;
  const token = env.ADMIN_POLLER_TOKEN;
  if (!origin || !token) return null;
  const url = new URL(`/admin/api/grant/`, origin);
  // Pinned the same way publish-social-poller.mjs pins its destination: a mistyped or injected
  // origin must not become somewhere this token is sent.
  if (url.protocol !== 'https:' || url.username || url.password || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error('ADMIN_GRANT_ENDPOINT must be https://akasammythepuppy.me');
  }
  if (token.length < 32) throw new Error('ADMIN_POLLER_TOKEN is too short to be the configured value');
  return {url, token};
}

export async function adminGrant(platform, env = process.env, fetcher = fetch, report = () => {}) {
  let endpoint;
  try { endpoint = grantEndpoint(env); } catch (error) { report(`${platform}: ${error.message}`); return null; }
  if (!endpoint) return null;
  if (!/^[a-z]+$/.test(platform)) throw new Error('Unexpected platform name');

  // Only the request is allowed to fail softly. Everything after it is a contract check, and a
  // contract check must not be swallowed by the fallback.
  let response;
  let body;
  try {
    response = await fetcher(new URL(platform, endpoint.url), {
      headers: {authorization: `Bearer ${endpoint.token}`, accept: 'application/json'},
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    body = await response.json().catch(() => ({}));
  } catch (error) {
    report(`${platform}: admin store unreachable (${error.message}); falling back to the configured secret`);
    return null;
  }

  if (response.status === 401) { report(`${platform}: admin store rejected ADMIN_POLLER_TOKEN`); return null; }
  if (response.status === 404) { report(`${platform}: admin store does not know this platform`); return null; }
  if (response.status === 503) { report(`${platform}: admin store is not configured`); return null; }
  if (!response.ok) {
    // 409 is the interesting one: connected once, not usable now. Naming the reason is the whole
    // point of the store, because the fix is a reconnect on the admin page.
    report(`${platform}: admin store has no usable grant (${body.error || response.status})`);
    return null;
  }
  if (Object.hasOwn(body, 'refreshToken')) {
    // The design is that the long-lived credential never leaves the Worker. If that stops being
    // true it is a defect to fix, not something to carry on past.
    throw new Error(`${platform}: the grant endpoint must never return a refresh token`);
  }
  if (typeof body.accessToken !== 'string' || !body.accessToken) { report(`${platform}: admin store returned no token`); return null; }
  report(`${platform}: using the admin grant for ${body.identity || 'the connected account'}`);
  return {
    accessToken: body.accessToken,
    scopes: Array.isArray(body.scopes) ? body.scopes : [],
    identity: body.identity || null,
    accountId: body.accountId || null,
    tokenType: body.tokenType || null,
    expiresAt: body.expiresAt || null
  };
}

// Convenience for the collectors, which want a plain token or nothing.
export async function adminAccessToken(platform, env = process.env, fetcher = fetch, report = () => {}) {
  return (await adminGrant(platform, env, fetcher, report))?.accessToken || null;
}
