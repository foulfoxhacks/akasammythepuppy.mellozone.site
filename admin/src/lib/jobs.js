// Scheduled work without a cron trigger of its own (admin/README.md). The account's five Cloudflare
// cron triggers are all in use, so the creator site's Durable Object clock calls
// POST /admin/api/cron/tick every minute (astro/worker/src/site-clock.js), and the tick runs
// whatever is due. An outside scheduler with the bearer token from the System page can call it too.
//
// A tick is safe to repeat: a job runs only once its next_run_at has passed, and next_run_at moves
// forward before the job's own work, so two overlapping ticks can't both run it. Every tick is
// recorded (polledAt, AGENTS.md rule 13), so the System page shows whether the scheduler is calling.

import { purgeOldAudit } from './audit.js';
import { purgeOldSessions } from './sessions.js';

export const JOBS = [
  {name: 'audit-retention', label: 'Remove audit entries older than 400 days', everyMinutes: 24 * 60, run: (env) => purgeOldAudit(env.SITE_DB)},
  {name: 'session-retention', label: 'Remove session records 30 days after they end', everyMinutes: 24 * 60, run: (env) => purgeOldSessions(env.SITE_DB)},
  // Run by the creator site's Worker, which holds the keys they need (astro/worker/src/site-jobs.js).
  // Listed here so the System page shows them; the tick skips them.
  {name: 'publish-scheduled', label: 'Publish scheduled posts whose time has passed', everyMinutes: 5, site: true},
  {name: 'indexnow', label: 'Send newly changed pages to IndexNow', everyMinutes: 60, site: true},
  {name: 'status-monitors', label: 'Run due status checks, timed messages and webhook deliveries', everyMinutes: 1, site: true},
  {name: 'status-retention', label: 'Remove status checks after 14 days and deliveries after 30', everyMinutes: 24 * 60, site: true},
  {name: 'google-reporting', label: 'Refresh Google search and analytics reports', everyMinutes: 1440, site: true},
  {name: 'google-index-coverage', label: 'Inspect up to 25 sitemap URLs in Google each day', everyMinutes: 1440, site: true},
  {name: 'seo-history', label: 'Store the day’s SEO numbers (kept 400 days)', everyMinutes: 24 * 60, site: true},
  {name: 'seo-links', label: 'Check the links on two built pages and a few outside addresses', everyMinutes: 10, site: true},
  {name: 'social-feed', label: 'Refresh homepage social feed', everyMinutes: 60, site: true},
  {name: 'social-metrics', label: 'Refresh media kit statistics', everyMinutes: 60, site: true},
  {name: 'social-poller-fast', label: 'Refresh social collector profiles', everyMinutes: 5, site: true},
  {name: 'social-poller-history', label: 'Record social statistics history', everyMinutes: 60, site: true},
  {name: 'stratus-handoff-retention', label: 'Expire social OAuth handoffs', everyMinutes: 15, site: true},
  {name: 'admin-search', label: 'Rebuild admin search index', everyMinutes: 30, site: true},
  {name: 'security-watch', label: 'Check dependency security advisories', everyMinutes: 360, site: true},
  {name: 'inbox-retention', label: 'Remove form submissions, spam and marked messages past their retention', everyMinutes: 24 * 60, site: true}
];

// The scheduler is "quiet" when the last tick is older than this, and the System page says so.
export const TICK_FRESH_MS = 10 * 60 * 1000;
const TOKEN_KEY = 'cron:token-sha256';
// Set by the creator site's clock, and only by it: that Worker drops x-admin-* from browsers.
export const SCHEDULER_HEADER = 'x-admin-scheduler';

const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** A new scheduler token. Only its hash is kept; the token itself is shown once, then gone. */
export async function createSchedulerToken(kv) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = `mzt_${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
  await kv.put(TOKEN_KEY, JSON.stringify({hash: await sha256(token), createdAt: new Date().toISOString(), suffix: token.slice(-4)}));
  return token;
}

export async function schedulerTokenInfo(kv) {
  try { return JSON.parse(await kv.get(TOKEN_KEY)) ?? null; } catch { return null; }
}

/** Whether an Authorization header carries the current scheduler token. Compared by hash. */
export async function validSchedulerToken(kv, authorization) {
  const token = /^Bearer\s+(\S{16,200})$/i.exec(authorization ?? '')?.[1];
  const info = await schedulerTokenInfo(kv);
  if (!token || !info?.hash) return false;
  return (await sha256(token)) === info.hash;
}

/** Runs every job that is due, and records the tick. Returns what happened, for the response. */
export async function tick(env, {source = 'scheduler', now = new Date()} = {}) {
  const db = env.SITE_DB;
  const at = now.toISOString();
  await db.prepare(`INSERT INTO cron_ticks (id, polled_at, source) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET polled_at = excluded.polled_at, source = excluded.source`).bind(at, source).run();
  const ran = [];
  for (const job of JOBS) {
    if (job.site) continue;
    const state = await db.prepare('SELECT next_run_at FROM jobs WHERE name = ?').bind(job.name).first();
    if (state && Date.parse(state.next_run_at) > now.getTime()) continue;
    const next = new Date(now.getTime() + job.everyMinutes * 60000).toISOString();
    // Claim the run first. A second tick that arrives meanwhile sees the new next_run_at and skips.
    const claim = await db.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at) VALUES (?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET next_run_at = excluded.next_run_at, every_minutes = excluded.every_minutes
      WHERE jobs.next_run_at <= ?`).bind(job.name, job.everyMinutes, next, at).run();
    // No change means another tick claimed it first, including on a job's very first run.
    if ((claim.meta?.changes ?? 0) === 0) continue;
    let status = 'ok';
    let detail = null;
    try {
      const result = await job.run(env, now);
      detail = result === undefined ? null : String(result).slice(0, 200);
    } catch (error) {
      status = 'failed';
      detail = String(error?.message ?? error).slice(0, 200);
    }
    await db.prepare('UPDATE jobs SET last_run_at = ?, last_status = ?, last_detail = ? WHERE name = ?').bind(at, status, detail, job.name).run();
    ran.push({name: job.name, status, detail});
  }
  return {polledAt: at, ran};
}

export async function jobStates(db) {
  const {results} = await db.prepare('SELECT name, every_minutes, next_run_at, last_run_at, last_status, last_detail FROM jobs').all();
  const byName = new Map((results ?? []).map((row) => [row.name, row]));
  const known = JOBS.map((job) => ({...job, state: byName.get(job.name) ?? null, registered: true}));
  const names = new Set(JOBS.map((job) => job.name));
  return [...known, ...(results ?? []).filter((row) => !names.has(row.name)).map((row) => ({
    name: row.name, label: row.name, everyMinutes: row.every_minutes, state: row, registered: false
  }))];
}

export async function lastTick(db) {
  return db.prepare('SELECT polled_at, source FROM cron_ticks WHERE id = 1').first();
}

/** Display-only classification. Unknown rows may be old jobs or newer deployments. */
export function jobHealth(job, now = Date.now()) {
  if (!job.registered) return 'unlisted';
  if (!job.state?.last_run_at) return 'waiting';
  if (job.state.last_status === 'failed') return 'failed';
  const next = Date.parse(job.state.next_run_at);
  if (Number.isFinite(next) && now > next + 120000) return 'overdue';
  if (/^(Waiting for|Event ledger unavailable)/i.test(job.state.last_detail ?? '')) return 'attention';
  return job.state.last_status === 'ok' ? 'ok' : 'unknown';
}
