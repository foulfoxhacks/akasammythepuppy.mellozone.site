// /api/report and the private inbox, through the Worker's real routes.
//
// Reports can hold the most sensitive things anyone sends this site. So these checks care most about
// what must not happen: a report lost to a failed email, an address or IP address kept, report text
// reaching a log, a token from another page accepted, or report text run as HTML in the inbox.

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/worker.js';
import { deleteReport, listReports, notify, readForm, sendTestReport } from '../worker/src/report.js';
import { unseal } from '../worker/src/sealed.js';
import { reportsPage } from '../worker/src/admin-connections.js';

const SITE = 'https://akasammythepuppy.me';
const context = { waitUntil() {}, passThroughOnException() {} };
const form = (extra = {}) => ({
  topic: 'scam',
  place: 'discord',
  link: 'someone#1234',
  when: 'last night',
  details: 'An account using my art asked people for gift cards.',
  email: 'person@example.com',
  ageConfirmed: true,
  token: 'browser-token',
  ...extra
});

function kv() {
  const values = new Map();
  return {
    values,
    writes: [],
    async get(key) { return values.get(key) ?? null; },
    async put(key, value, options) { this.writes.push({ key, value, options }); values.set(key, value); },
    async delete(key) { values.delete(key); },
    async list({ prefix, limit }) {
      return { keys: [...values.keys()].filter((key) => key.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name })) };
    }
  };
}

function setup({ emailFails = false, limited = false } = {}) {
  const sent = [];
  return {
    sent,
    SITE_ORIGIN: SITE,
    ADMIN_GRANT_KEY: 'ab'.repeat(32),
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    REPORT_TO: 'owner@example.com',
    REPORTS: kv(),
    REPORT_LIMIT: { limit: async ({ key }) => ({ success: !limited, key }) },
    REPORT_EMAIL: {
      send: async (message) => {
        if (emailFails) throw Object.assign(Error('sending failed'), { code: 'E_DELIVERY_FAILED' });
        sent.push(message);
        return { messageId: 'id' };
      }
    }
  };
}

// Answers as Turnstile would, and records what it was asked.
function turnstile({ success = true, hostname = 'akasammythepuppy.me', action = 'report', status = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return Response.json({ success, hostname, action }, { status });
  };
  return calls;
}

const post = (env, body, { origin = SITE, ip = '203.0.113.9', raw } = {}) => worker.fetch(new Request(`${SITE}/api/report`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), 'cf-connecting-ip': ip },
  body: raw ?? JSON.stringify(body)
}), env, context);

async function stored(env) {
  const [write] = env.REPORTS.writes;
  return { write, report: await unseal(env, write.value) };
}

test('a good report is saved, sealed and emailed', async () => {
  const calls = turnstile();
  const env = setup();
  const response = await post(env, form());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(calls[0].body.secret, 'turnstile-secret');
  assert.equal(calls[0].body.response, 'browser-token');

  const { write, report } = await stored(env);
  assert.equal(report.details, form().details);
  assert.doesNotMatch(write.value, /gift cards|person@example\.com/, 'KV holds ciphertext');
  assert.equal(write.options.expirationTtl, 365 * 24 * 60 * 60);

  const [message] = env.sent;
  assert.equal(message.to, 'owner@example.com');
  assert.equal(message.from.email, 'noreply-form@foulfoxhacks.dev');
  assert.equal(message.subject, 'New report: Scam or impersonation');
  assert.equal(message.replyTo, 'person@example.com');
  assert.match(message.text, /gift cards/);
  assert.match(message.text, /Where: Discord/);
});

test('an anonymous report has no reply address', async () => {
  turnstile();
  const env = setup();
  await post(env, form({ email: '', link: '', when: '' }));
  const [message] = env.sent;
  assert.equal('replyTo' in message, false);
  assert.match(message.text, /Reply to: none given/);
  assert.doesNotMatch(message.text, /Link or username|When:/);
});

test('the IP address is not kept', async () => {
  turnstile();
  const env = setup();
  await post(env, form(), { ip: '203.0.113.9' });
  const { report } = await stored(env);
  assert.doesNotMatch(JSON.stringify(report), /203\.0\.113\.9/);
  assert.deepEqual(Object.keys(report).sort(), ['details', 'email', 'id', 'link', 'place', 'receivedAt', 'topic', 'when']);
});

test('the rate limit key is not the IP address', async () => {
  turnstile();
  const env = setup();
  let key;
  env.REPORT_LIMIT.limit = async (input) => { key = input.key; return { success: true }; };
  await post(env, form(), { ip: '203.0.113.9' });
  assert.match(key, /^[0-9a-f]{32}$/);
});

test('a failed email loses nothing, and the text stays out of the logs', async () => {
  turnstile();
  const env = setup({ emailFails: true });
  const logged = [];
  const original = console.log;
  console.log = (line) => logged.push(String(line));
  try {
    const response = await post(env, form());
    assert.equal(response.status, 200);
  } finally {
    console.log = original;
  }
  assert.equal(env.REPORTS.writes.length, 1);
  assert.equal(logged.length, 1);
  assert.deepEqual(JSON.parse(logged[0]), { type: 'report_email_failed', code: 'E_DELIVERY_FAILED' });
});

const refused = {
  'a failed challenge': [{ success: false }, 403, 'verification_failed'],
  'a token from another site': [{ hostname: 'example.com' }, 403, 'verification_failed'],
  'a token from another form': [{ action: 'guestbook' }, 403, 'verification_failed'],
  'Turnstile being down': [{ status: 500 }, 503, 'unavailable']
};
for (const [name, [answer, status, error]] of Object.entries(refused)) {
  test(`${name} saves and sends nothing`, async () => {
    turnstile(answer);
    const env = setup();
    const response = await post(env, form());
    assert.equal(response.status, status);
    assert.equal((await response.json()).error, error);
    assert.equal(env.REPORTS.writes.length, 0);
    assert.equal(env.sent.length, 0);
  });
}

test('no token never reaches Turnstile', async () => {
  const calls = turnstile();
  const response = await post(setup(), form({ token: '' }));
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});

test('a mistake in the form does not use up the token', async () => {
  const calls = turnstile();
  const response = await post(setup(), form({ details: 'short' }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid', fields: ['details'] });
  assert.equal(calls.length, 0);
});

test('each field is checked', () => {
  const invalid = (extra) => readForm(form(extra)).invalid ?? [];
  assert.deepEqual(invalid({}), []);
  assert.deepEqual(invalid({ topic: 'constructor' }), ['topic'], 'inherited names are not topics');
  assert.deepEqual(invalid({ place: 'mars' }), ['place']);
  assert.deepEqual(invalid({ link: 'x'.repeat(501) }), ['link']);
  assert.deepEqual(invalid({ when: 'x'.repeat(101) }), ['when']);
  assert.deepEqual(invalid({ details: '         ' }), ['details']);
  assert.deepEqual(invalid({ details: 'x'.repeat(5001) }), ['details']);
  assert.deepEqual(invalid({ email: 'not-an-address' }), ['email']);
  assert.deepEqual(invalid({ email: 'a@b.co\nBcc: other@example.com' }), ['email'], 'no header injection');
  assert.deepEqual(invalid({ ageConfirmed: false }), ['ageConfirmed']);
  assert.deepEqual(invalid({ ageConfirmed: 'true' }), ['ageConfirmed']);
  assert.equal(readForm(form({ email: '' })).invalid, undefined, 'the email is optional');
});

test('only this site can post', async () => {
  turnstile();
  for (const origin of ['https://example.com', null]) {
    const response = await post(setup(), form(), { origin });
    assert.equal(response.status, 403, String(origin));
  }
});

test('only POST is answered', async () => {
  const response = await worker.fetch(new Request(`${SITE}/api/report`), setup(), context);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'POST');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
});

test('too many reports are refused before anything is read', async () => {
  const calls = turnstile();
  const env = setup({ limited: true });
  const response = await post(env, form());
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '60');
  assert.equal(calls.length, 0);
});

test('an oversized or malformed body is refused', async () => {
  turnstile();
  assert.equal((await post(setup(), null, { raw: 'x'.repeat(17000) })).status, 413);
  assert.equal((await post(setup(), null, { raw: 'not json' })).status, 400);
});

test('it is unavailable, not broken, until everything is bound', async () => {
  turnstile();
  for (const name of ['REPORTS', 'REPORT_EMAIL', 'REPORT_TO', 'TURNSTILE_SECRET_KEY']) {
    const env = setup();
    delete env[name];
    assert.equal((await post(env, form())).status, 503, name);
  }
});

test('the inbox lists the newest first, and deletes by handle', async () => {
  turnstile();
  const env = setup();
  await post(env, form({ details: 'The first report to arrive.' }));
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  await post(env, form({ details: 'The second report to arrive.' }));
  const reports = await listReports(env);
  assert.deepEqual(reports.map(({ details }) => details), ['The second report to arrive.', 'The first report to arrive.']);

  assert.equal(await deleteReport(env, reports[0].handle), true);
  assert.equal((await listReports(env)).length, 1);
  assert.equal(await deleteReport(env, '../../other-key'), false);
  assert.equal(await deleteReport(env, 'feed:live'), false);
  assert.equal((await listReports(env)).length, 1);
});

test('a report that cannot be opened still shows up', async () => {
  const env = setup();
  env.REPORTS.values.set('report:0000000000001:00000000-0000-0000-0000-000000000000', '{"broken":true');
  const [report] = await listReports(env);
  assert.equal(report.unreadable, true);
});

test('a test report takes the same path as a real one', async () => {
  const env = setup();
  assert.equal(await sendTestReport(env), true);
  assert.equal(env.REPORTS.writes.length, 1);
  assert.equal(env.sent[0].subject, 'Test report');
  assert.equal(await sendTestReport(setup({ emailFails: true })), false);
});

test('the notification carries every field', async () => {
  const env = setup();
  await notify(env, { ...readForm(form()).fields, receivedAt: '2026-11-04T20:00:00.000Z' });
  const { text } = env.sent[0];
  for (const part of ['Topic: Scam or impersonation', 'Where: Discord', 'Link or username: someone#1234', 'When: last night', 'Reply to: person@example.com', 'Received: 2026-11-04T20:00:00.000Z', 'gift cards']) {
    assert.ok(text.includes(part), part);
  }
});

test('report text cannot run as HTML in the inbox', () => {
  const attack = `<script>alert(1)</script><img src=x onerror=alert(2)>"'`;
  const html = reportsPage([{
    handle: '0000000000001:00000000-0000-0000-0000-000000000000',
    topic: attack,
    place: attack,
    link: attack,
    when: attack,
    details: attack,
    email: attack,
    receivedAt: attack
  }], { message: attack });
  assert.doesNotMatch(html, /<script>alert|<img src=x/);
  assert.match(html, /&lt;script&gt;alert/);
});

test('the inbox says so when it is empty', () => {
  assert.match(reportsPage([]), /No reports\./);
});

test('the inbox is behind the admin sign-in', async () => {
  const env = {
    ...setup(),
    ADMIN_GRANTS: kv(),
    ADMIN_SESSION_KEY: 'k'.repeat(48),
    ADMIN_GITHUB_CLIENT_ID: 'id',
    ADMIN_GITHUB_CLIENT_SECRET: 'secret',
    ADMIN_POLLER_TOKEN: 'p'.repeat(48)
  };
  await sendTestReport(env);
  for (const [path, method] of [['/admin/reports', 'GET'], ['/admin/reports/test', 'POST'], ['/admin/reports/delete/x', 'POST']]) {
    const response = await worker.fetch(new Request(`${SITE}${path}`, { method }), env, context);
    assert.ok([302, 303].includes(response.status), `${path} answered ${response.status}`);
    assert.doesNotMatch(await response.text(), /test report/i);
  }
  assert.equal(env.REPORTS.values.size, 1, 'nothing was deleted or added without a session');
});
