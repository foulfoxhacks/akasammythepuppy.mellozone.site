// /api/guestbook: messages for the guestbook, held for Sammy to approve.
//
// Nothing appears until it is approved at /admin/guestbook, so the public list only ever holds
// messages a person has read. Like reports, entries carry no IP address.

import { captureException } from '@sentry/cloudflare';
import { passesTurnstile, visitorKey } from './turnstile.js';
import { readSettings } from './site-settings.js';

const MAX_BODY_BYTES = 8 * 1024;
const PUBLIC_LIMIT = 100;
const SENDER = { email: 'noreply-form@foulfoxhacks.dev', name: 'Site guestbook' };

const headers = {
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow'
};
const answer = (body, status = 200, cacheControl = 'no-store', extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { ...headers, 'cache-control': cacheControl, ...extra }
});

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max + 1) : '');

/** Returns { fields } for what the form sent, or { invalid } naming what has to change. */
export function readEntry(body) {
  const fields = { name: text(body?.name, 40), message: text(body?.message, 500) };
  const invalid = [];
  if (fields.name.length < 1 || fields.name.length > 40) invalid.push('name');
  if (fields.message.length < 2 || fields.message.length > 500) invalid.push('message');
  if (body?.ageConfirmed !== true) invalid.push('ageConfirmed');
  return invalid.length ? { invalid } : { fields };
}

async function notify(env, entry) {
  try {
    await env.REPORT_EMAIL.send({
      to: env.REPORT_TO,
      from: SENDER,
      subject: 'New guestbook message to review',
      text: `From: ${entry.name}\n\n${entry.message}\n\nReview it at ${env.SITE_ORIGIN}/admin/guestbook`
    });
  } catch (error) {
    console.log(JSON.stringify({ type: 'guestbook_email_failed', code: error?.code ?? null }));
    captureException(error);
  }
}

async function publicList(env) {
  const { results } = await env.SITE_DB
    .prepare("SELECT name, message, created_at AS date FROM guestbook WHERE status = 'approved' ORDER BY created_at DESC LIMIT ?")
    .bind(PUBLIC_LIMIT)
    .all();
  return answer({ entries: results ?? [] }, 200, 'public, max-age=60');
}

async function handle(request, env) {
  if (request.method === 'GET') return publicList(env);
  if (request.method !== 'POST') return answer({ error: 'method_not_allowed' }, 405, 'no-store', { allow: 'GET, POST' });
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return answer({ error: 'wrong_origin' }, 403);
  // Closed from the admin panel's Settings tab. Checked before the bot check, so nothing is spent.
  if ((await readSettings(env)).guestbook.open === false) return answer({ error: 'guestbook_closed' }, 403);
  if (!env.TURNSTILE_SECRET_KEY) return answer({ error: 'unavailable' }, 503);

  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const { success } = (await env.GUESTBOOK_LIMIT?.limit({ key: await visitorKey(ip) })) ?? { success: true };
  if (!success) return answer({ error: 'too_many_messages' }, 429, 'no-store', { 'retry-after': '60' });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return answer({ error: 'too_large' }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return answer({ error: 'not_json' }, 400);
  }

  // Before Turnstile, because a token works once and a typo should not cost the visitor another.
  const { fields, invalid } = readEntry(body);
  if (invalid) return answer({ error: 'invalid', fields: invalid }, 400);

  let passed = false;
  try {
    passed = typeof body.token === 'string' && body.token.length > 0 && await passesTurnstile(env, body.token, ip, 'guestbook');
  } catch (error) {
    captureException(error);
    return answer({ error: 'unavailable' }, 503);
  }
  if (!passed) return answer({ error: 'verification_failed' }, 403);

  const entry = { ...fields, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  await env.SITE_DB
    .prepare("INSERT INTO guestbook (id, name, message, created_at, status) VALUES (?, ?, ?, ?, 'pending')")
    .bind(entry.id, entry.name, entry.message, entry.createdAt)
    .run();
  if (env.REPORT_EMAIL && env.REPORT_TO) await notify(env, entry);
  return answer({ ok: true });
}

export async function guestbookRequest(request, env) {
  if (!env.SITE_DB) return answer({ error: 'unavailable' }, 503);
  try {
    return await handle(request, env);
  } catch (error) {
    captureException(error);
    return answer({ error: 'unavailable' }, 503);
  }
}

/** Every message, waiting ones first, for the admin page. */
export async function listEntries(env) {
  const { results } = await env.SITE_DB
    .prepare("SELECT id, name, message, created_at AS date, status FROM guestbook ORDER BY status = 'pending' DESC, created_at DESC LIMIT 200")
    .all();
  return results ?? [];
}

/** Every message, for a backup export. The admin page reads only the newest 200. */
export async function listAllEntries(env) {
  const { results } = await env.SITE_DB
    .prepare("SELECT id, name, message, created_at AS date, status FROM guestbook ORDER BY status = 'pending' DESC, created_at DESC")
    .all();
  return results ?? [];
}

const validId = (id) => /^[0-9a-f-]{36}$/.test(id);

/** How many messages wait for review and how many are public, for the admin overview. */
export async function countEntries(env) {
  const { results } = await env.SITE_DB.prepare('SELECT status, COUNT(*) AS total FROM guestbook GROUP BY status').all();
  const counts = { pending: 0, approved: 0 };
  for (const row of results ?? []) counts[row.status] = row.total;
  return counts;
}

export async function approveEntry(env, id) {
  if (!validId(id)) return false;
  await env.SITE_DB.prepare("UPDATE guestbook SET status = 'approved' WHERE id = ?").bind(id).run();
  return true;
}

export async function deleteEntry(env, id) {
  if (!validId(id)) return false;
  await env.SITE_DB.prepare('DELETE FROM guestbook WHERE id = ?').bind(id).run();
  return true;
}
