// Saves the signed-in user's preferences: the theme, for now (spec §6.7). JSON in, JSON out.
// The middleware has already checked the identity, the CSRF token and the permission.
import { env } from 'cloudflare:workers';
import { savePreferences } from '../../../../lib/preferences.js';

export async function POST({ request, locals }) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    locals.audit = false;
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const saved = await savePreferences(env.SITE_DB, locals.identity.login, body);
  locals.audit = { action: 'preferences.update', target: 'theme', detail: { theme: saved.theme } };
  return Response.json({ ok: true, preferences: saved });
}
