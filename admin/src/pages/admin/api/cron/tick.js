// The scheduler's tick (admin/README.md): an outside scheduler POSTs here every minute with the
// bearer token from the System page, and whatever is due runs. No session: the token is the
// credential, compared by hash. The site's Worker forwards this one path without a session.
import { env } from 'cloudflare:workers';
import { tick, validSchedulerToken } from '../../../../lib/jobs.js';
import { writeAudit } from '../../../../lib/audit.js';

export async function POST({ request, locals }) {
  if (!(await validSchedulerToken(env.ADMIN_GRANTS, request.headers.get('authorization')))) {
    return Response.json({ error: 'unauthorized', requestId: locals.requestId }, { status: 401 });
  }
  const result = await tick(env);
  // Only runs that did something are worth a line in the log; an idle tick is recorded as polledAt.
  if (result.ran.length) {
    await writeAudit(env.SITE_DB, { actor: 'scheduler', action: 'cron.run', target: result.ran.map((job) => job.name).join(', '), detail: result.ran, requestId: locals.requestId }).catch(() => {});
  }
  return Response.json({ ok: true, ...result });
}
