// The admin console's notification centre (admin/README.md, phase 9): everything that needs Sammy,
// gathered from what the site already records, worst first. Nothing is stored for it: each item is
// worked out when the page or the sidebar asks, so it can't go stale or pile up unread.
//
// The sidebar's badge (`localNotifications`) reads only D1 and KV, never another service, because it
// is asked on every console page. The page itself (`allNotifications`) also asks Cloudflare whether
// any Worker's latest build failed, when the Deploys keys are set up.

import { deployOverview } from './admin-deploys.js';
import { securityReport } from './security-watch.js';

const CLOCK_QUIET_MS = 10 * 60 * 1000;
const SECURITY_STALE_MS = 24 * 3600 * 1000;
const RANK = {bad: 0, warn: 1, info: 2};
const JOB_LABELS = {
  'publish-scheduled': 'Publishing scheduled posts',
  'indexnow': 'Sending changed pages to IndexNow',
  'audit-retention': 'Removing old activity entries',
  'session-retention': 'Removing old session records',
  'security-watch': 'The security watch',
  'social-feed': 'Refreshing the social feed',
  'status-monitors': 'The status monitors and notifications',
  'status-retention': 'Pruning old status history'
};
const jobLabel = (name) => JOB_LABELS[name] ?? String(name);
const text = (value, length = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length);

async function rows(env, sql, ...binds) {
  try { return (await env.SITE_DB.prepare(sql).bind(...binds).all()).results ?? []; } catch { return null; }
}

/** What D1 and KV say needs attention. Each source that can't be read is itself an item. */
export async function localNotifications(env, {now = Date.now(), counts = {}} = {}) {
  const items = [];
  const jobs = await rows(env, 'SELECT name, last_run_at, last_status, last_detail FROM jobs');
  if (jobs === null) {
    items.push({id: 'jobs-unreadable', tone: 'warn', title: 'The scheduled jobs couldn’t be read', detail: 'The site’s database didn’t answer.', href: '/admin/system'});
  } else {
    for (const job of jobs) {
      if (job.last_status === 'failed') {
        items.push({id: `job-${job.name}`, tone: 'bad', title: `${jobLabel(job.name)} failed`, detail: text(job.last_detail), href: '/admin/system', at: job.last_run_at});
      } else if (job.name === 'publish-scheduled' && /Waiting for the GitHub App/.test(job.last_detail ?? '')) {
        items.push({id: 'publish-waiting', tone: 'warn', title: 'Scheduled posts can’t publish themselves yet', detail: 'Add the GitHub App’s ID and private key in the Scheduled publishing group.', href: '/admin/keys', at: job.last_run_at});
      }
    }
  }
  const tick = (await rows(env, 'SELECT polled_at, source FROM cron_ticks WHERE id = 1'))?.[0] ?? null;
  if (!tick || now - Date.parse(tick.polled_at) > CLOCK_QUIET_MS) {
    items.push({id: 'clock-quiet', tone: 'bad', title: 'The site’s clock has stopped', detail: tick ? 'No scheduled job has run for over ten minutes, so posts, IndexNow and clean-up are waiting.' : 'Nothing has run the scheduled jobs yet.', href: '/admin/system', at: tick?.polled_at ?? null});
  }
  const report = await securityReport(env).catch(() => null);
  if (report) {
    const findings = Array.isArray(report.findings) ? report.findings : [];
    const exploited = findings.filter((finding) => finding.kev).length;
    const serious = findings.filter((finding) => /^(critical|high)$/i.test(String(finding?.nvd?.severity ?? finding?.severity ?? ''))).length;
    if (exploited) items.push({id: 'security-kev', tone: 'bad', title: `${exploited} known-exploited ${exploited === 1 ? 'vulnerability' : 'vulnerabilities'} in installed packages`, detail: 'Listed by CISA as exploited in the wild. Update the packages named on the Security page.', href: '/admin/security', at: report.checkedAt});
    else if (serious) items.push({id: 'security-high', tone: 'warn', title: `${serious} high or critical ${serious === 1 ? 'advisory' : 'advisories'} in installed packages`, detail: 'See which packages and the fixed versions on the Security page.', href: '/admin/security', at: report.checkedAt});
    if (report.checkedAt && now - Date.parse(report.checkedAt) > SECURITY_STALE_MS) {
      items.push({id: 'security-stale', tone: 'warn', title: 'The security watch hasn’t run for over a day', detail: 'It should run every six hours on the site’s clock.', href: '/admin/security', at: report.checkedAt});
    }
  }
  // Status monitors that are down, and notifications that couldn't be delivered (status-monitor.js,
  // notify-delivery.js). Missing tables (before migration 0005) are simply skipped.
  const down = await rows(env, `SELECT m.id, m.name, s.since, s.last_reason FROM status_monitors m JOIN status_state s ON s.monitor_id = m.id WHERE m.enabled = 1 AND s.state = 'down' ORDER BY s.since`);
  for (const monitor of down ?? []) {
    items.push({id: `monitor-${monitor.id}`, tone: 'bad', title: `${monitor.name} is down`, detail: text(monitor.last_reason), href: `/admin/status/monitors/${monitor.id}`, at: monitor.since});
  }
  const slow = await rows(env, `SELECT COUNT(*) AS n FROM status_monitors m JOIN status_state s ON s.monitor_id = m.id WHERE m.enabled = 1 AND s.state = 'degraded'`);
  if (slow?.[0]?.n) items.push({id: 'monitors-degraded', tone: 'warn', title: `${slow[0].n} ${slow[0].n === 1 ? 'monitor is' : 'monitors are'} slow`, detail: 'Response times are above their objective.', href: '/admin/status'});
  const dead = await rows(env, `SELECT COUNT(*) AS n, MAX(created_at) AS at FROM notify_outbox WHERE status = 'dead' AND created_at >= ?`, new Date(now - 86400000).toISOString());
  if (dead?.[0]?.n) items.push({id: 'notify-dead', tone: 'warn', title: `${dead[0].n} ${dead[0].n === 1 ? 'notification' : 'notifications'} couldn’t be delivered today`, detail: 'See why, fix the channel and replay them.', href: '/admin/webhooks?status=dead#deliveries', at: dead[0].at});
  if (counts.guestbook > 0) items.push({id: 'guestbook', tone: 'info', title: `${counts.guestbook} guestbook ${counts.guestbook === 1 ? 'message' : 'messages'} waiting`, detail: 'Approve or delete them.', href: '/admin/guestbook'});
  if (counts.reports > 0) items.push({id: 'reports', tone: 'info', title: `${counts.reports} ${counts.reports === 1 ? 'report' : 'reports'} stored`, detail: 'Read and act on them, then delete them.', href: '/admin/reports'});
  return sort(items);
}

/** The page's list: the local items, plus any Worker whose latest build failed. */
export async function allNotifications(env, options = {}) {
  const items = await localNotifications(env, options);
  const deploys = await (options.deploys ?? deployOverview)(env).catch(() => null);
  for (const worker of deploys?.workers ?? []) {
    const latest = worker.builds?.ok ? worker.builds.value[0] : null;
    if (latest && ['fail', 'terminated'].includes(latest.outcome)) {
      items.push({id: `build-${worker.name}`, tone: 'bad', title: `${worker.label}’s latest build failed`, detail: text(`${latest.message || 'No commit message'} (${String(latest.commit ?? '').slice(0, 7)})`), href: `/admin/deploys?log=${latest.id}`, at: latest.createdOn});
    }
  }
  return sort(items);
}

const sort = (items) => items.sort((a, b) => RANK[a.tone] - RANK[b.tone] || String(b.at ?? '').localeCompare(String(a.at ?? '')));

/** The badge: how many items are bad or need a look, not the informational ones. */
export const urgentCount = (items) => items.filter((item) => item.tone !== 'info').length;
