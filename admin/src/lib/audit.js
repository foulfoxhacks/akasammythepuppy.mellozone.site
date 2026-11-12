// The audit log (spec §18): who did what, to what, when, from where. Rows are only ever inserted;
// nothing in the console updates or deletes one, except the retention job after 400 days.
//
// `detail` is a small JSON object describing the change. It never holds a secret or a token: callers
// pass names and counts, not values.

export const AUDIT_RETENTION_DAYS = 400;
const PAGE_SIZE = 50;

/** The /24 (IPv4) or /48 (IPv6) a request came from, not the address itself. */
export function ipPrefix(address = '') {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) return `${address.split('.').slice(0, 3).join('.')}.0/24`;
  if (address.includes(':')) return `${address.split(':').slice(0, 3).join(':')}::/48`;
  return null;
}

export async function writeAudit(db, {actor, via = null, action, target = null, detail = null, requestId = null, request = null, at = new Date()}) {
  if (!db) return false;
  const headers = request?.headers;
  await db.prepare(`INSERT INTO audit_log (at, actor, via, action, target, detail, request_id, ip_prefix, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      at.toISOString(), actor, via, action, target,
      detail ? JSON.stringify(detail).slice(0, 2000) : null,
      requestId,
      ipPrefix(headers?.get('x-admin-client-ip') ?? headers?.get('cf-connecting-ip') ?? ''),
      (headers?.get('x-admin-client-ua') ?? headers?.get('user-agent') ?? '').slice(0, 300) || null
    )
    .run();
  return true;
}

/**
 * One page of the log, newest first. Paged by id, never by offset (spec §3.4), so a page is as fast
 * deep in the log as at the top. `before` is the id to continue below.
 */
export async function listAudit(db, {before = null, action = null, limit = PAGE_SIZE} = {}) {
  const clauses = [];
  const values = [];
  if (Number.isInteger(before) && before > 0) { clauses.push('id < ?'); values.push(before); }
  if (action) { clauses.push('action LIKE ?'); values.push(`${action.replace(/[%_]/g, '')}%`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const {results} = await db.prepare(`SELECT id, at, actor, via, action, target, detail, request_id, ip_prefix, user_agent
    FROM audit_log ${where} ORDER BY id DESC LIMIT ?`).bind(...values, limit + 1).all();
  const rows = (results ?? []).slice(0, limit);
  return {rows, next: (results ?? []).length > limit ? rows.at(-1).id : null};
}

/** The actions in the log, for the filter. */
export async function auditActions(db) {
  const {results} = await db.prepare('SELECT DISTINCT action FROM audit_log ORDER BY action').all();
  return (results ?? []).map((row) => row.action);
}

export async function purgeOldAudit(db, now = Date.now()) {
  const cutoff = new Date(now - AUDIT_RETENTION_DAYS * 86400000).toISOString();
  const result = await db.prepare('DELETE FROM audit_log WHERE at < ?').bind(cutoff).run();
  return result.meta?.changes ?? 0;
}
