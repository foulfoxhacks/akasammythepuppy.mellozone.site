// Cloudflare Turnstile, shared by the report form, the guestbook and the admin sign-in.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** True when Cloudflare says this token was earned on this site, for this action. */
export async function passesTurnstile(env, token, ip, action) {
  const response = await fetch(SITEVERIFY, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw Error(`siteverify ${response.status}`);
  const result = await response.json();
  // A token proves a browser passed on some page, so it must be from this site's own form.
  return result.success === true && result.hostname === new URL(env.SITE_ORIGIN).hostname && result.action === action;
}

/** A stable key per visitor for rate limits. The hash keeps the address itself out of it. */
export async function visitorKey(ip) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
