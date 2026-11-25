// The scheduler's tick (admin/README.md). The site's own clock (astro/worker/src/site-clock.js)
// calls it every minute over this Worker's binding, marked with x-admin-scheduler; an outside
// scheduler may also POST here with the bearer token from the System page. No session either way.
//
// The header is trusted for the same reason x-admin-identity is: the creator site's Worker is this
// Worker's only caller, and it drops every x-admin-* header a browser sends before forwarding.
import { env } from 'cloudflare:workers';
import { SCHEDULER_HEADER, tick, validSchedulerToken } from '../../../../lib/jobs.js';
import { writeAudit } from '../../../../lib/audit.js';

export async function POST({ request, locals }) {
  const fromClock = request.headers.get(SCHEDULER_HEADER) === 'site-clock';
  if (!fromClock && !(await validSchedulerToken(env.ADMIN_GRANTS, request.headers.get('authorization')))) {
    return Response.json({ error: 'unauthorized', requestId: locals.requestId }, { status: 401 });
  }
  const result = await tick(env, { source: fromClock ? 'site-clock' : 'scheduler' });
  // Only runs that did something are worth a line in the log; an idle tick is recorded as polledAt.
  if (result.ran.length) {
    await writeAudit(env.SITE_DB, { actor: 'scheduler', action: 'cron.run', target: result.ran.map((job) => job.name).join(', '), detail: result.ran, requestId: locals.requestId }).catch(() => {});
  }
  return Response.json({ ok: true, ...result });
}
