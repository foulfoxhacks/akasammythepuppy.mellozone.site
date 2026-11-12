// The backup files. The site Worker makes each one (only it can open the sealed reports); this passes
// it through as an attachment and records the export, since the file can hold visitors' details.
import { env } from 'cloudflare:workers';
import { backend } from '../../../lib/backend.js';
import { writeAudit } from '../../../lib/audit.js';

const FILES = new Set(['settings.json', 'guestbook.csv', 'reports.csv', 'all.json']);

export async function GET({ params, request, locals }) {
  if (!FILES.has(params.file)) return new Response('Not found', { status: 404 });
  const answer = await backend(env, request, `/backup/${params.file}`).catch(() => null);
  if (!answer || !answer.ok) {
    return new Response('The backup couldn’t be made just now. Go back and try again.', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  }
  const identity = locals.identity;
  await writeAudit(env.SITE_DB, {
    actor: identity.login,
    via: identity.via,
    action: 'backup.export',
    target: params.file,
    detail: null,
    requestId: locals.requestId,
    request
  }).catch(() => {});
  const headers = new Headers();
  for (const name of ['content-type', 'content-disposition']) {
    const value = answer.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(answer.body, { status: 200, headers });
}
