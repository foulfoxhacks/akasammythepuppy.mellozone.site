// The status system's turn of the site clock (site-jobs.js runs it every minute): due checks,
// maintenance announcements, timed messages, job-failure events, then deliveries. Each step is
// bounded so one turn stays inside Workers Free's limits (50 subrequests, six connections): four
// checks, five timed messages, ten job events and eight deliveries at most.

import { maintenanceEvents, purgeStatusHistory, runDueMonitors } from './status-monitor.js';
import { purgeOutbox } from './notify-events.js';
import { runSchedules } from './notify-schedules.js';
import { deliverDue, drainAutomationEvents } from './notify-delivery.js';

export async function runStatusClock(env, now = Date.now(), {fetchImpl = fetch} = {}) {
  const db = env.SITE_DB;
  let count;
  try { count = await db.prepare('SELECT COUNT(*) AS n FROM status_monitors').first(); } catch { return 'Waiting for migration 0005_status_monitoring.sql.'; }
  const checks = await runDueMonitors(env, {now, fetchImpl});
  const announced = await maintenanceEvents(db, now);
  const timed = await runSchedules(db, now);
  const jobs = await drainAutomationEvents(env, now);
  // Checks record their results, and queue alerts, at the time they finish (runDueMonitors'
  // clock), which is later than the tick's start. Delivering as of the later of the two sends what
  // this tick queued now instead of a tick later, whichever clock the caller passed.
  const delivered = await deliverDue(env, {now: Math.max(now, Date.now()), fetchImpl});
  const parts = [];
  const ran = checks.filter((check) => !check.skipped);
  if (ran.length) parts.push(`${ran.length} ${ran.length === 1 ? 'check' : 'checks'} (${ran.map((check) => `${check.id} ${check.outcome}`).join(', ')})`);
  if (announced) parts.push(`${announced} maintenance ${announced === 1 ? 'notice' : 'notices'}`);
  if (timed) parts.push(`${timed} timed ${timed === 1 ? 'message' : 'messages'}`);
  if (jobs) parts.push(`${jobs} job ${jobs === 1 ? 'alert' : 'alerts'}`);
  const sent = Object.entries(delivered).map(([status, n]) => `${n} ${status}`);
  if (sent.length) parts.push(`deliveries: ${sent.join(', ')}`);
  return parts.length ? parts.join('; ') : `Nothing due. ${count.n} ${count.n === 1 ? 'monitor' : 'monitors'}.`;
}

export async function statusRetention(env, now = Date.now()) {
  const removed = (await purgeStatusHistory(env.SITE_DB, now)) + (await purgeOutbox(env.SITE_DB, now));
  return `Removed ${removed} old ${removed === 1 ? 'row' : 'rows'}.`;
}
