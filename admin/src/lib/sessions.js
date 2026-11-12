// Signed-in sessions (spec §4.7). The creator site's Worker writes a row when it issues a session
// and refuses a session whose row is revoked, so revoking here signs that device out on its next
// request.

export async function listSessions(db, now = Date.now()) {
  const {results} = await db.prepare(`SELECT sid, login, via, created_at, last_seen_at, expires_at, ip_prefix, user_agent, country, revoked_at
    FROM admin_sessions ORDER BY (revoked_at IS NULL) DESC, last_seen_at DESC LIMIT 100`).all();
  return (results ?? []).map((row) => ({
    ...row,
    active: !row.revoked_at && Date.parse(row.expires_at) > now
  }));
}

export async function revokeSession(db, sid, by, now = new Date()) {
  const result = await db.prepare('UPDATE admin_sessions SET revoked_at = ?, revoked_by = ? WHERE sid = ? AND revoked_at IS NULL')
    .bind(now.toISOString(), by, sid).run();
  return (result.meta?.changes ?? 0) > 0;
}

/** Signs out every other device: the "revoke all" for a lost laptop (spec §4.7). */
export async function revokeOthers(db, keepSid, by, now = new Date()) {
  const result = await db.prepare('UPDATE admin_sessions SET revoked_at = ?, revoked_by = ? WHERE sid <> ? AND revoked_at IS NULL')
    .bind(now.toISOString(), by, keepSid).run();
  return result.meta?.changes ?? 0;
}

/** Rows for sessions that ended over 30 days ago, kept that long for the record, then removed. */
export async function purgeOldSessions(db, now = Date.now()) {
  const cutoff = new Date(now - 30 * 86400000).toISOString();
  const result = await db.prepare('DELETE FROM admin_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)')
    .bind(cutoff, cutoff).run();
  return result.meta?.changes ?? 0;
}

/** A short, readable description of a browser from its user agent: "Chrome on Windows". */
export function describeDevice(userAgent = '') {
  const ua = String(userAgent);
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'A browser';
  const system = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return system ? `${browser} on ${system}` : browser;
}
