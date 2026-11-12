// Who is asking. The console trusts exactly one thing: the identity the creator site's Worker
// attaches after verifying the signed admin_session cookie (astro/worker/src/admin-connections.js).
// This Worker has no route, no workers.dev address and no preview URLs, so the only way to reach it
// is that Worker's service binding, and that Worker drops any x-admin-* header a browser sends
// before adding its own.

export const IDENTITY_HEADER = 'x-admin-identity';
export const REQUEST_ID_HEADER = 'x-request-id';

const decode = (value) => {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
};

export const encodeIdentity = (identity) => {
  const bytes = new TextEncoder().encode(JSON.stringify(identity));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

/**
 * The forwarded identity, or null. Every field the console relies on is checked, and an expired
 * session is refused here as well as in the creator site's Worker.
 */
export function readIdentity(request, now = Date.now()) {
  const raw = request.headers.get(IDENTITY_HEADER);
  if (!raw || raw.length > 2000) return null;
  let identity;
  try { identity = decode(raw); } catch { return null; }
  const text = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200;
  if (!text(identity?.login) || !text(identity.sid) || !text(identity.csrf)) return null;
  if (!Number.isFinite(identity.exp) || identity.exp * 1000 <= now) return null;
  return {
    login: identity.login,
    via: text(identity.via) ? identity.via : 'github',
    sid: identity.sid,
    csrf: identity.csrf,
    authAt: Number.isFinite(identity.authAt) ? identity.authAt : 0,
    exp: identity.exp,
    // One person runs this site, so every signed-in identity is its Owner (admin/README.md).
    role: 'owner'
  };
}

/** Whether the last real sign-in is recent enough for a sensitive action (spec §4.3: 15 minutes). */
export const STEP_UP_SECONDS = 15 * 60;
export const freshlySignedIn = (identity, now = Date.now()) =>
  Boolean(identity) && now / 1000 - identity.authAt <= STEP_UP_SECONDS;
