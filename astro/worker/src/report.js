// /api/report: abuse and problem reports from the report form.
//
// A report is checked, sealed and saved before anything else happens, so a failed email loses
// nothing: it still waits in the private inbox at /admin/reports. The notification goes to REPORT_TO,
// a secret, so the address stays out of the repository and off every public page.
//
// The sender is on foulfoxhacks.dev because Zoho handles mail for this domain, and Email Routing
// needs a domain's MX records to itself. Cloudflare sends for free only to verified addresses, so
// the person reporting gets no automatic reply.
//
// Nothing here stores the visitor's IP address, and report text never reaches a log.

import { captureException } from '@sentry/cloudflare';
import { seal, unseal } from './sealed.js';
import { passesTurnstile, visitorKey } from './turnstile.js';

const SENDER = { email: 'noreply-form@foulfoxhacks.dev', name: 'Site reports' };
const MAX_BODY_BYTES = 16 * 1024;
// Sammy has not confirmed this period yet: see the report page draft.
const RETENTION_SECONDS = 365 * 24 * 60 * 60;
const KEY_PREFIX = 'report:';

export const TOPICS = {
  harassment: 'Harassment or hate',
  scam: 'Scam or impersonation',
  'private-information': 'Private information shared',
  'young-person': "Worry about a young person's safety",
  'site-content': 'Content on this site',
  'privacy-request': 'Privacy or data request',
  'ban-appeal': 'Appeal a ban',
  bug: 'Broken page or bug',
  other: 'Something else'
};

export const PLACES = {
  twitch: 'Twitch',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  kick: 'Kick',
  discord: 'Discord',
  vrchat: 'VRChat',
  website: 'This website',
  'in-person': 'In person',
  elsewhere: 'Somewhere else'
};

const headers = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow'
};
const answer = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max + 1) : '');
const isEmail = (value) => value.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(value);

/** Returns { fields } for what the form sent, or { invalid } naming what has to change. */
export function readForm(body) {
  const fields = {
    topic: text(body?.topic, 40),
    place: text(body?.place, 40),
    link: text(body?.link, 500),
    when: text(body?.when, 100),
    details: text(body?.details, 5000),
    email: text(body?.email, 254)
  };
  const invalid = [];
  if (!Object.hasOwn(TOPICS, fields.topic)) invalid.push('topic');
  if (!Object.hasOwn(PLACES, fields.place)) invalid.push('place');
  if (fields.link.length > 500) invalid.push('link');
  if (fields.when.length > 100) invalid.push('when');
  if (fields.details.length < 10 || fields.details.length > 5000) invalid.push('details');
  if (fields.email && !isEmail(fields.email)) invalid.push('email');
  if (body?.ageConfirmed !== true) invalid.push('ageConfirmed');
  return invalid.length ? { invalid } : { fields };
}

// KV lists keys in order, so counting down from a large number puts the newest report first.
const keyFor = (time, id) => `${KEY_PREFIX}${String(9999999999999 - time).padStart(13, '0')}:${id}`;

async function save(env, fields) {
  const now = Date.now();
  const report = { ...fields, id: crypto.randomUUID(), receivedAt: new Date(now).toISOString() };
  await env.REPORTS.put(keyFor(now, report.id), await seal(env, report), { expirationTtl: RETENTION_SECONDS });
  return report;
}

function message(report) {
  return [
    `Topic: ${TOPICS[report.topic]}`,
    `Where: ${PLACES[report.place]}`,
    ...(report.link ? [`Link or username: ${report.link}`] : []),
    ...(report.when ? [`When: ${report.when}`] : []),
    `Reply to: ${report.email || 'none given'}`,
    `Received: ${report.receivedAt}`,
    '',
    report.details
  ].join('\n');
}

/** Emails the notification. A failure is reported to Sentry, and the report stays in the inbox. */
export async function notify(env, report, subject = `New report: ${TOPICS[report.topic]}`) {
  try {
    await env.REPORT_EMAIL.send({
      to: env.REPORT_TO,
      from: SENDER,
      subject,
      text: message(report),
      ...(report.email ? { replyTo: report.email } : {})
    });
    return true;
  } catch (error) {
    // Only the error's own code and text: never the report.
    console.log(JSON.stringify({ type: 'report_email_failed', code: error?.code ?? null }));
    captureException(error);
    return false;
  }
}

export async function reportRequest(request, env) {
  if (request.method !== 'POST') return answer({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return answer({ error: 'wrong_origin' }, 403);
  if (!env.REPORTS || !env.REPORT_EMAIL || !env.REPORT_TO || !env.TURNSTILE_SECRET_KEY) return answer({ error: 'unavailable' }, 503);

  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const { success } = (await env.REPORT_LIMIT?.limit({ key: await visitorKey(ip) })) ?? { success: true };
  if (!success) return answer({ error: 'too_many_reports' }, 429, { 'retry-after': '60' });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return answer({ error: 'too_large' }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return answer({ error: 'not_json' }, 400);
  }

  // Before Turnstile, because a token works once and a typo should not cost the visitor another.
  const { fields, invalid } = readForm(body);
  if (invalid) return answer({ error: 'invalid', fields: invalid }, 400);

  let passed = false;
  try {
    passed = typeof body.token === 'string' && body.token.length > 0 && await passesTurnstile(env, body.token, ip, 'report');
  } catch (error) {
    captureException(error);
    return answer({ error: 'unavailable' }, 503);
  }
  if (!passed) return answer({ error: 'verification_failed' }, 403);

  const report = await save(env, fields);
  await notify(env, report);
  return answer({ ok: true });
}

const readReport = async (env, name) => {
  const handle = name.slice(KEY_PREFIX.length);
  try {
    return { handle, ...await unseal(env, await env.REPORTS.get(name)) };
  } catch {
    return { handle, unreadable: true };
  }
};

/** The newest reports, for the admin inbox. One that cannot be opened is shown as unreadable. */
export async function listReports(env, limit = 100) {
  const { keys } = await env.REPORTS.list({ prefix: KEY_PREFIX, limit });
  return Promise.all(keys.map(({ name }) => readReport(env, name)));
}

/** Every stored key, following KV's cursor: a list call returns at most 1000 keys. */
const allKeys = async (env) => {
  const names = [];
  let cursor;
  do {
    const page = await env.REPORTS.list({ prefix: KEY_PREFIX, ...(cursor ? { cursor } : {}) });
    names.push(...page.keys.map(({ name }) => name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return names;
};

/** Every report, for a backup export. Unsealing runs in small batches, not a thousand at once. */
export async function listAllReports(env) {
  const names = await allKeys(env);
  const reports = [];
  for (let index = 0; index < names.length; index += 25) {
    reports.push(...await Promise.all(names.slice(index, index + 25).map((name) => readReport(env, name))));
  }
  return reports;
}

/** How many reports are stored, for the admin overview and the backup page. */
export async function countReports(env) {
  return (await allKeys(env)).length;
}

export async function deleteReport(env, handle) {
  if (!/^\d{13}:[0-9a-f-]{36}$/.test(handle)) return false;
  await env.REPORTS.delete(`${KEY_PREFIX}${handle}`);
  return true;
}

/** Sends a sample through the same save and email steps, to prove the path works. */
export async function sendTestReport(env) {
  const report = await save(env, {
    topic: 'other',
    place: 'website',
    link: '',
    when: '',
    details: 'This is a test report sent from the admin area. It can be deleted.',
    email: ''
  });
  return notify(env, report, 'Test report');
}
