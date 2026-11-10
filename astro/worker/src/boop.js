// /api/boop: a running total of boops on Sammy's snoot.
//
// It stores one number and nothing about who booped. D1 increments it in a single statement, so
// two boops at once cannot overwrite each other, which a read-then-write on KV could.

import { captureException } from '@sentry/cloudflare';
import { visitorKey } from './turnstile.js';

const headers = {
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow'
};
const answer = (body, status, cacheControl = 'no-store', extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { ...headers, 'cache-control': cacheControl, ...extra }
});

/** The running total, for the now page and the admin overview. */
export async function boopTotal(env) {
  const row = await env.SITE_DB.prepare("SELECT value FROM counters WHERE name = 'boops'").first();
  return row?.value ?? 0;
}

async function handle(request, env) {
  if (request.method === 'GET') {
    return answer({ boops: await boopTotal(env) }, 200, 'public, max-age=30');
  }
  if (request.method !== 'POST') return answer({ error: 'method_not_allowed' }, 405, 'no-store', { allow: 'GET, POST' });
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return answer({ error: 'wrong_origin' }, 403);

  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const { success } = (await env.BOOP_LIMIT?.limit({ key: await visitorKey(ip) })) ?? { success: true };
  if (!success) return answer({ error: 'too_many_boops' }, 429, 'no-store', { 'retry-after': '60' });

  const row = await env.SITE_DB.prepare("UPDATE counters SET value = value + 1 WHERE name = 'boops' RETURNING value").first();
  return answer({ boops: row?.value ?? 0 }, 200);
}

// A boop is never worth an error page: if the database is down, the total just stays hidden.
export async function boopRequest(request, env) {
  if (!env.SITE_DB) return answer({ error: 'unavailable' }, 503);
  try {
    return await handle(request, env);
  } catch (error) {
    captureException(error);
    return answer({ error: 'unavailable' }, 503);
  }
}
