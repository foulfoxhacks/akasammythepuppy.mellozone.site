// Forms and the inbox (worker/src/forms.js): POST /api/forms/<slug> through the Worker's real
// routes, spam scoring, the inbox list, retention and the inbox-retention site job.
//
// D1 is Node's built-in SQLite with the real schema (tools/site-db.sql), so the SQL itself runs.
// What matters most: a disabled or unknown form takes nothing, another origin is refused, nothing
// about the visitor is stored, and every reading degrades to "waiting for migration 0011" before
// the tables exist.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/worker.js';
import { SITE_JOBS, runSiteJobs } from '../worker/src/site-jobs.js';
import {
  MIGRATION, addBlock, checkBlock, checkForm, checkInboxSettings, contentHash, countNewSubmissions, embedMarkup, fieldsFromRows, filterInbox,
  formsRequest, getForm, inboxBackend, inboxItems, listSubmissions, markItems, parseItemKeys, purgeExpired, readBlocklist, readInboxFilters,
  readInboxSettings, readInboxStates, readSubmission, reportTime, runInboxRetention, saveForm, saveInboxSettings, scoreSubmission, storeSubmission
} from '../worker/src/forms.js';
import { CONSOLE_PATHS } from '../worker/src/admin-console.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const migration = await fs.readFile(path.join(root, 'migrations/0011_forms_inbox.sql'), 'utf8');
const SITE = 'https://akasammythepuppy.me';
const context = { waitUntil() {}, passThroughOnException() {} };

function d1(sql = schema) {
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  return {
    raw: db,
    prepare(text) {
      const statement = db.prepare(text);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
      };
      return api;
    }
  };
}

function kv() {
  const values = new Map();
  return { values, async get(key) { return values.get(key) ?? null; }, async put(key, value) { values.set(key, value); }, async delete(key) { values.delete(key); } };
}

const CONTACT = {
  name: 'Contact', slug: 'contact', submitLabel: '', successPath: '', rateLimit: '30', enabled: true,
  fields: [
    { key: 'name', label: 'Your name', type: 'text', required: true, help: '', options: [] },
    { key: 'email', label: 'Email', type: 'email', required: false, help: 'Only to reply.', options: [] },
    { key: 'topic', label: 'Topic', type: 'select', required: true, help: '', options: ['Collab', 'Other'] },
    { key: 'message', label: 'Message', type: 'textarea', required: true, help: '', options: [] },
    { key: 'agree', label: 'I am 18 or older', type: 'checkbox', required: true, help: '', options: [] }
  ]
};

async function withForm(extra = {}) {
  const db = d1();
  const { value } = checkForm({ ...CONTACT, ...extra });
  await saveForm(db, value);
  return db;
}

const env = (db, extra = {}) => ({ SITE_ORIGIN: SITE, SITE_DB: db, FORMS_LIMIT: { limit: async () => ({ success: true }) }, ...extra });
const good = { name: 'Fennec', email: 'fen@example.com', topic: 'Collab', message: 'Hello there, I would like to collab on a stream.', agree: true };
const send = (environment, slug, body, headers = {}) => worker.fetch(new Request(`${SITE}/api/forms/${slug}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: SITE, 'cf-connecting-ip': '203.0.113.9', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body)
}), environment, context);

test('a form definition is checked and normalised, and reserved names are refused', () => {
  const ok = checkForm(CONTACT);
  assert.ok(ok.value, ok.error);
  assert.equal(ok.value.rateLimit, 30);
  assert.equal(checkForm({ ...CONTACT, slug: 'new' }).field, 'slug');
  assert.equal(checkForm({ ...CONTACT, slug: 'Has Space' }).field, 'slug');
  assert.equal(checkForm({ ...CONTACT, slug: 'contact' }, { existing: [{ id: 2, slug: 'contact' }], id: 1 }).field, 'slug');
  assert.ok(checkForm({ ...CONTACT, slug: 'contact' }, { existing: [{ id: 1, slug: 'contact' }], id: 1 }).value, 'its own slug is fine');
  assert.equal(checkForm({ ...CONTACT, fields: [] }).field, 'fields');
  assert.match(checkForm({ ...CONTACT, fields: [{ ...CONTACT.fields[0], key: '_hp' }] }).error, /field name|used by the form/);
  assert.match(checkForm({ ...CONTACT, fields: [CONTACT.fields[0], CONTACT.fields[0]] }).error, /two fields/);
  assert.match(checkForm({ ...CONTACT, fields: [{ ...CONTACT.fields[2], options: ['Only'] }] }).error, /at least two options/);
  assert.equal(checkForm({ ...CONTACT, successPath: '//evil.example/' }).field, 'successPath');
  assert.equal(checkForm({ ...CONTACT, successPath: 'https://evil.example/' }).field, 'successPath');
  assert.ok(checkForm({ ...CONTACT, successPath: '/thanks/' }).value);
  assert.equal(checkForm({ ...CONTACT, rateLimit: '0' }).field, 'rateLimit');
});

test('field rows from the editor skip blanks and removals, and order numbers move rows', () => {
  const posted = new Map(Object.entries({
    field_0_key: 'message', field_0_label: 'Message', field_0_type: 'textarea', field_0_order: '2',
    field_1_key: 'name', field_1_label: 'Name', field_1_type: 'text', field_1_required: '1', field_1_order: '1',
    field_2_key: 'gone', field_2_label: 'Gone', field_2_remove: '1',
    field_3_key: '', field_3_label: '',
    field_4_key: 'topic', field_4_label: 'Topic', field_4_type: 'select', field_4_options: 'A\r\n\r\nB\n'
  }));
  const fields = fieldsFromRows((name) => posted.get(name) ?? '', 5);
  assert.deepEqual(fields.map((field) => field.key), ['name', 'message', 'topic']);
  assert.equal(fields[0].required, true);
  assert.deepEqual(fields[2].options, ['A', 'B']);
});

test('the embed markup posts to the form, escapes labels and carries the honeypot', () => {
  const { value } = checkForm({ ...CONTACT, fields: [{ ...CONTACT.fields[0], label: 'Name <b>' }, CONTACT.fields[2]] });
  const html = embedMarkup(value);
  assert.match(html, /<form method="post" action="\/api\/forms\/contact">/);
  assert.match(html, /Name &lt;b&gt;/);
  assert.match(html, /name="_hp"/);
  assert.match(html, /name="_started"/);
  assert.match(html, /<option>Collab<\/option>/);
  assert.doesNotMatch(html, /style=|<script/);
});

test('submissions are checked against the definition', () => {
  const { value } = checkForm(CONTACT);
  assert.ok(readSubmission(value, good).values);
  assert.deepEqual(readSubmission(value, { ...good, topic: 'Not listed' }).invalid, ['topic']);
  assert.deepEqual(readSubmission(value, { ...good, email: 'nope' }).invalid, ['email']);
  assert.deepEqual(readSubmission(value, { ...good, agree: false }).invalid, ['agree']);
  assert.deepEqual(readSubmission(value, { ...good, message: 'x'.repeat(5001) }).invalid, ['message']);
  assert.equal(readSubmission(value, { ...good, extra: 'ignored' }).values.extra, undefined, 'only the form’s own fields are kept');
  assert.equal(readSubmission(value, { ...good, agree: 'on' }).values.agree, true, 'a plain form post sends “on”');
});

test('the spam score is the same every time and gives its reasons', () => {
  const blocklist = { word: ['casino', 'free money'], domain: ['spam.example'], email: ['bot@bad.example'] };
  const clean = scoreSubmission({ texts: ['Hi Sammy, nice stream'] }, blocklist);
  assert.deepEqual(clean, { score: 0, reasons: [] });
  const input = {
    texts: ['Win at the CASINO! Free money at https://www.spam.example/x and http://a.example http://b.example', 'casinos are not casino'],
    emails: ['bot@bad.example'], honeypot: 'filled', startedAt: 1000, receivedAt: 2500, repeated: true
  };
  const first = scoreSubmission(input, blocklist);
  assert.deepEqual(scoreSubmission(input, blocklist), first, 'deterministic');
  assert.deepEqual(first.reasons.map((reason) => reason.code), ['links', 'word', 'word', 'domain', 'email', 'honeypot', 'fast', 'repeated']);
  assert.equal(first.score, 3 + 3 + 3 + 5 + 10 + 10 + 4 + 4);
  assert.equal(scoreSubmission({ texts: ['the casinos'] }, blocklist).score, 0, 'whole words only');
  assert.equal(scoreSubmission({ texts: ['mail me at x@sub.spam.example'] }, blocklist).score, 5, 'an address under a blocked domain');
  assert.equal(scoreSubmission({ texts: [Array.from({ length: 9 }, (_, i) => `https://l${i}.example`).join(' ')] }).score, 5, 'links count up to five');
  assert.equal(scoreSubmission({ texts: ['x'], startedAt: 5000, receivedAt: 1000 }).score, 0, 'a time from the future is ignored');
});

test('blocklist entries are normalised and checked', () => {
  assert.deepEqual(checkBlock({ kind: 'domain', value: ' https://www.Spam.Example/path ' }).value, { kind: 'domain', value: 'spam.example', note: '' });
  assert.equal(checkBlock({ kind: 'domain', value: 'not a domain' }).field, 'value');
  assert.equal(checkBlock({ kind: 'email', value: 'nope' }).field, 'value');
  assert.equal(checkBlock({ kind: 'word', value: 'a' }).field, 'value');
  assert.equal(checkBlock({ kind: 'colour', value: 'red' }).field, 'kind');
  assert.equal(checkBlock({ kind: 'word', value: '  Free   Money ' }).value.value, 'free money');
});

test('settings are checked and saved over the defaults', async () => {
  const db = d1();
  assert.deepEqual(await readInboxSettings(db), { threshold: 5, retention: { forms: 365, spam: 30, guestbook: 30, reports: 90 } });
  assert.equal(checkInboxSettings({ threshold: '0' }).field, 'threshold');
  assert.equal(checkInboxSettings({ threshold: '4', retention_forms: '-1' }).field, 'retention_forms');
  const { value } = checkInboxSettings({ threshold: '4', retention_forms: '0', retention_spam: '7', retention_guestbook: '14', retention_reports: '30' });
  await saveInboxSettings(db, value);
  assert.deepEqual(await readInboxSettings(db), value);
});

test('POST /api/forms/<slug> stores a valid submission with no visitor details', async () => {
  const db = await withForm();
  const response = await send(env(db), 'contact', { ...good, _started: String(Date.now() - 60000) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const rows = db.raw.prepare('SELECT * FROM form_submissions').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'new');
  assert.equal(rows[0].form_slug, 'contact');
  assert.deepEqual(Object.keys(JSON.parse(rows[0].data)), ['name', 'email', 'topic', 'message', 'agree']);
  assert.doesNotMatch(JSON.stringify(rows), /203\.0\.113/, 'no address is stored');
  assert.equal(await countNewSubmissions(db), 1);
});

test('the endpoint refuses other origins, unknown or disabled forms, bad input and oversize bodies', async () => {
  const db = await withForm();
  assert.equal((await send(env(db), 'contact', good, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await send(env(db), 'nothing-here', good)).status, 404);
  assert.equal((await send(env(db), 'contact', { ...good, topic: 'Nope' })).status, 400);
  assert.deepEqual((await (await send(env(db), 'contact', { ...good, topic: 'Nope' })).json()).fields, ['topic']);
  assert.equal((await send(env(db), 'contact', `{"message":"${'x'.repeat(40000)}"}`)).status, 413);
  assert.equal((await send(env(db), 'contact', 'not json')).status, 400);
  assert.equal((await send(env(db), 'contact', 'a=b', { 'content-type': 'text/plain' })).status, 415);
  const get = await worker.fetch(new Request(`${SITE}/api/forms/contact`), env(db), context);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
  db.raw.exec('UPDATE forms SET enabled = 0');
  assert.equal((await send(env(db), 'contact', good)).status, 404, 'a disabled form takes nothing');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM form_submissions').get().n, 0);
});

test('a plain form post works, and goes to the page after sending when one is set', async () => {
  const db = await withForm({ successPath: '/thanks/' });
  const body = new URLSearchParams({ ...good, agree: 'on' }).toString();
  const response = await send(env(db), 'contact', body, { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/thanks/');
  const json = await send(env(db), 'contact', { ...good, message: 'A different message for the second time.' });
  assert.equal(json.status, 200, 'a script asking for JSON gets JSON');
});

test('the visitor limit and the form’s hourly ceiling both answer 429', async () => {
  const db = await withForm({ rateLimit: '2' });
  let key = null;
  const limited = env(db, { FORMS_LIMIT: { limit: async (options) => { key = options.key; return { success: false }; } } });
  assert.equal((await send(limited, 'contact', good)).status, 429);
  assert.match(key, /^[0-9a-f]{32}$/, 'the limit is keyed by a hash');
  assert.equal((await send(env(db), 'contact', good)).status, 200);
  assert.equal((await send(env(db), 'contact', { ...good, message: 'Another message entirely.' })).status, 200);
  const third = await send(env(db), 'contact', { ...good, message: 'And a third one.' });
  assert.equal(third.status, 429);
  assert.equal(third.headers.get('retry-after'), '600');
});

test('honeypot, blocklists, fast and repeated submissions go to spam with their reasons', async () => {
  const db = await withForm();
  await addBlock(db, checkBlock({ kind: 'word', value: 'casino' }).value);
  const honeypot = await send(env(db), 'contact', { ...good, _hp: 'http://x' });
  assert.equal(honeypot.status, 200, 'a bot is answered like anyone else');
  await send(env(db), 'contact', { ...good, message: 'Visit my casino please, it is great' });
  await send(env(db), 'contact', { ...good, message: 'Just a normal note here.', _started: String(Date.now() - 500) });
  await send(env(db), 'contact', { ...good, message: 'Just a normal note here.' });
  const rows = db.raw.prepare('SELECT state, spam_score, spam_reasons FROM form_submissions ORDER BY rowid').all();
  assert.deepEqual(rows.map((row) => row.state), ['spam', 'new', 'new', 'new'], 'below the threshold of 5 stays new');
  assert.match(rows[0].spam_reasons, /honeypot/);
  assert.match(rows[1].spam_reasons, /Blocked word/);
  assert.match(rows[2].spam_reasons, /"fast"/);
  assert.match(rows[3].spam_reasons, /"repeated"/);
  await saveInboxSettings(db, { threshold: 3, retention: { forms: 365, spam: 30, guestbook: 30, reports: 90 } });
  await send(env(db), 'contact', { ...good, message: 'Visit my casino again' });
  assert.equal(db.raw.prepare('SELECT state FROM form_submissions ORDER BY rowid DESC LIMIT 1').get().state, 'spam', 'the threshold setting applies');
});

test('the inbox merges sources, scores guestbook messages and reports, and filters', async () => {
  const db = await withForm();
  const form = await getForm(db, 'contact');
  const { id } = await storeSubmission(db, form, { ...good, agree: true }, { blocklist: {}, threshold: 5, now: Date.parse('2026-12-20T10:00:00Z') });
  const { rows } = await listSubmissions(db);
  const handle = `${String(9999999999999 - Date.parse('2026-12-21T10:00:00Z')).padStart(13, '0')}:aaaaaaaa-1111-4111-8111-111111111111`;
  assert.equal(reportTime(handle), '2026-12-21T10:00:00.000Z');
  const guestbook = [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Pup', message: 'buy pills at http://pills.example', date: '2026-12-22T10:00:00Z', status: 'pending' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Wolf', message: 'Up already', date: '2026-12-22T11:00:00Z', status: 'approved' }
  ];
  const reports = [{ handle, topic: 'scam', place: 'discord', link: '', when: '', details: 'Someone used my art.', email: '', receivedAt: '2026-12-21T10:00:00Z' }];
  await markItems(db, parseItemKeys([`reports:${handle}`]), 'read');
  const items = inboxItems({ submissions: rows, guestbook, reports, states: await readInboxStates(db), blocklist: { domain: ['pills.example'] }, threshold: 5, forms: [form], topics: { scam: 'Scam or impersonation' } });
  assert.deepEqual(items.map((item) => item.source), ['guestbook', 'reports', 'forms'], 'newest first, approved messages left out');
  assert.equal(items[0].state, 'spam', 'a blocked domain and a link pass the threshold');
  assert.equal(items[0].score, 6);
  assert.equal(items[1].state, 'read');
  assert.equal(items[1].title, 'Scam or impersonation');
  assert.equal(items[2].title, 'Contact');
  assert.equal(items[2].key, `forms:${id}`);
  assert.deepEqual(filterInbox(items, {}).map((item) => item.source), ['reports', 'forms'], 'spam is left out by default');
  assert.deepEqual(filterInbox(items, { state: 'spam' }).map((item) => item.source), ['guestbook']);
  assert.deepEqual(filterInbox(items, { source: 'forms' }).map((item) => item.source), ['forms']);
  assert.deepEqual(filterInbox(items, { from: '2026-12-21', to: '2026-12-21' }).map((item) => item.source), ['reports'], 'to includes its day');
  assert.deepEqual(readInboxFilters(new URLSearchParams('source=evil&state=spam&from=2026-1-1&to=2026-12-31&form=contact')), { source: null, state: 'spam', from: null, to: '2026-12-31', form: 'contact' });
  assert.deepEqual(parseItemKeys(['forms:not-an-id', 'evil:x', `forms:${id}`, `forms:${id}`]).length, 1);
});

test('retention removes what is past its time, keeps approved guestbook messages, and deletes marked reports', async () => {
  const db = await withForm();
  const form = await getForm(db, 'contact');
  const now = Date.parse('2026-12-24T12:00:00Z');
  const day = 86400000;
  const store = (values, at) => storeSubmission(db, form, values, { blocklist: {}, threshold: 5, now: at });
  await store({ ...good, message: 'old one' }, now - 400 * day);
  await store({ ...good, message: 'recent' }, now - 10 * day);
  const spam = await store({ ...good, message: 'old spam' }, now - 40 * day);
  await markItems(db, [{ source: 'forms', id: spam.id }], 'spam');
  const old = new Date(now - 60 * day).toISOString();
  db.raw.prepare("INSERT INTO guestbook (id, name, message, created_at, status) VALUES (?, 'a', 'spammy', ?, 'pending'), (?, 'b', 'kept', ?, 'approved'), (?, 'c', 'unmarked', ?, 'pending')")
    .run('11111111-1111-4111-8111-111111111111', old, '22222222-2222-4222-8222-222222222222', old, '33333333-3333-4333-8333-333333333333', old);
  await markItems(db, parseItemKeys(['guestbook:11111111-1111-4111-8111-111111111111', 'guestbook:22222222-2222-4222-8222-222222222222']), 'spam');
  const handle = `${String(9999999999999 - (now - 100 * day)).padStart(13, '0')}:aaaaaaaa-1111-4111-8111-111111111111`;
  const fresh = `${String(9999999999999 - (now - day)).padStart(13, '0')}:bbbbbbbb-1111-4111-8111-111111111111`;
  const REPORTS = kv();
  await REPORTS.put(`report:${handle}`, 'sealed');
  await REPORTS.put(`report:${fresh}`, 'sealed');
  await markItems(db, parseItemKeys([`reports:${handle}`, `reports:${fresh}`]), 'archived');

  const preview = await purgeExpired({ SITE_DB: db, REPORTS }, now);
  assert.deepEqual(preview, { forms: 1, spam: 1, guestbook: 1, reports: 1 });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM form_submissions').get().n, 3, 'a preview removes nothing');

  const line = await runInboxRetention({ SITE_DB: db, REPORTS }, now);
  assert.equal(line, 'Removed 2 form submissions (1 spam), 1 guestbook message and 1 report.');
  assert.deepEqual(db.raw.prepare("SELECT json_extract(data, '$.message') AS m FROM form_submissions").all().map((row) => row.m), ['recent']);
  assert.deepEqual(db.raw.prepare('SELECT name FROM guestbook ORDER BY name').all().map((row) => row.name), ['b', 'c'], 'approved and unmarked messages stay');
  assert.deepEqual([...REPORTS.values.keys()], [`report:${fresh}`]);
  assert.equal(await runInboxRetention({ SITE_DB: db, REPORTS }, now), 'Nothing past its retention.');
});

test('before migration 0011 everything says so instead of failing', async () => {
  const db = d1(schema.slice(0, schema.indexOf('-- Forms and the inbox (migration 0011)')));
  assert.equal((await readInboxSettings(db)).missing, true);
  assert.deepEqual(await readBlocklist(db), { word: [], domain: [], email: [] });
  assert.equal((await listSubmissions(db)).missing, true);
  assert.equal(await countNewSubmissions(db), 0);
  assert.equal((await readInboxStates(db)).size, 0);
  assert.deepEqual(await purgeExpired({ SITE_DB: db }), { missing: true });
  assert.equal(await runInboxRetention({ SITE_DB: db }), MIGRATION);
  assert.equal((await send(env(db), 'contact', good)).status, 503);
  const backend = await inboxBackend({ SITE_DB: db }, '/inbox/retention', false);
  assert.equal(backend.status, 503);
  assert.equal((await backend.json()).message, MIGRATION);
  assert.equal(await inboxBackend({ SITE_DB: db }, '/elsewhere', false), null);
  // The site clock retries a job waiting for its migration in 15 minutes, not a day.
  db.raw.exec(`CREATE TABLE IF NOT EXISTS jobs (name TEXT PRIMARY KEY, every_minutes INTEGER, next_run_at TEXT, last_run_at TEXT, last_status TEXT, last_detail TEXT)`);
  const job = SITE_JOBS.find((item) => item.name === 'inbox-retention');
  assert.equal(job.everyMinutes, 24 * 60);
  const now = Date.parse('2026-12-24T12:00:00Z');
  const [ran] = await runSiteJobs({ SITE_DB: db }, { jobs: [job], now });
  assert.equal(ran.detail, MIGRATION);
  assert.equal(db.raw.prepare("SELECT next_run_at FROM jobs WHERE name = 'inbox-retention'").get().next_run_at, new Date(now + 15 * 60000).toISOString());
});

test('the migration and the schema snapshot define the same tables, and the console paths are forwarded', async () => {
  const tables = (text) => [...text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((match) => match[1]);
  const added = tables(migration);
  assert.deepEqual(added, ['forms', 'form_submissions', 'inbox_states', 'inbox_blocklist', 'inbox_settings']);
  for (const table of added) assert.ok(tables(schema).includes(table), `site-db.sql has ${table}`);
  const fresh = d1(schema.slice(0, schema.indexOf('-- Forms and the inbox (migration 0011)')));
  fresh.raw.exec(migration);
  fresh.raw.exec(migration);
  assert.ok(true, 'the migration applies twice without error');
  for (const page of ['/admin/inbox', '/admin/inbox/settings', '/admin/forms', '/admin/forms/new', '/admin/forms/contact', '/admin/forms/blocklists']) {
    assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test(page)), page);
  }
  assert.match(await contentHash(['A  b', 'C']), /^[0-9a-f]{64}$/);
  assert.equal(await contentHash(['A  b ']), await contentHash(['a b']), 'spacing and case don’t hide a repeat');
});

test('the backend answers the retention preview and the purge for a signed-in console only', async () => {
  const db = await withForm();
  const preview = await inboxBackend({ SITE_DB: db }, '/inbox/retention', false);
  assert.deepEqual(await preview.json(), { due: { forms: 0, spam: 0, guestbook: 0, reports: 0 }, reportsBinding: false });
  const purge = await inboxBackend({ SITE_DB: db }, '/inbox/purge', true);
  assert.deepEqual(await purge.json(), { ok: true, removed: { forms: 0, spam: 0, guestbook: 0, reports: 0 } });
  assert.equal((await inboxBackend({ SITE_DB: db }, '/inbox/purge', false)).status, 405);
  // Through the Worker without a session: refused before anything runs.
  const signedOut = await worker.fetch(new Request('https://admin-backend.internal/inbox/retention'), { SITE_ORIGIN: SITE, SITE_DB: db }, context);
  assert.equal(signedOut.status, 401);
});

test('formsRequest without a database is unavailable, not an error page', async () => {
  const response = await formsRequest(new Request(`${SITE}/api/forms/contact`, { method: 'POST' }), { SITE_ORIGIN: SITE });
  assert.equal(response.status, 503);
});
