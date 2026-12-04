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
  // One clock for the whole turn: the tick's time plus what has elapsed since it began. Alerts a
  // check queues are stamped with it, so the delivery pass below (run at the turn's end) sends them
  // this turn instead of a minute later.
  const started = Date.now();
  const clock = () => now + (Date.now() - started);
  const checks = await runDueMonitors(env, {now, fetchImpl, clock});
  const announced = await maintenanceEvents(db, now);
  const timed = await runSchedules(db, now);
  const jobs = await drainAutomationEvents(env, now);
  const delivered = await deliverDue(env, {now: clock(), fetchImpl});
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
