// The site's own jobs (worker/src/site-jobs.js) and its GitHub App access (worker/src/github-app.js):
// scheduled publishing and IndexNow, run by the site's clock without GitHub Actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { generateKeyPairSync, verify } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { appJwt, forgetTokenForTests, installationToken, privateKeyBytes, testApp } from '../worker/src/github-app.js';
import { REPOSITORY_ID } from '../worker/src/github-content.js';
import { SITE_JOBS, indexNowChanged, publishScheduled, runSiteJobs } from '../worker/src/site-jobs.js';
import { enqueueEvent, jobFailure } from '../worker/src/automation-events.js';
import { KEY_GROUPS, keyGroups } from '../worker/src/admin-keys.js';
import { googleAccessToken, googleReports, googleStatus, refreshGoogle, googlePropertiesStatus, refreshGoogleProperties, selectGoogleProperty, googleAnalyticsPropertiesStatus, refreshGoogleAnalyticsProperties, selectGoogleAnalyticsProperty, googleSitemapsStatus, refreshGoogleSitemaps, inspectGoogleUrl, googleCoverageStatus, inspectSitemapBatch } from '../worker/src/google-reporting.js';
import { googleGenerativeAiImportsStatus, importGoogleGenerativeAiCsv } from '../worker/src/google-reporting.js';
import { parseGoogleGenerativeAiCsv } from '../worker/src/google-generative-ai-csv.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const PKCS1 = privateKey.export({type: 'pkcs1', format: 'pem'});
const PKCS8 = privateKey.export({type: 'pkcs8', format: 'pem'});

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({results: statement.all(...args)}),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}

const kv = () => {
  const store = new Map();
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
};

const decodeJwtPart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

test('a GitHub PKCS#1 key and a PKCS#8 key both sign a JWT GitHub can verify', async () => {
  const now = Date.parse('2026-11-24T12:00:00Z');
  for (const pem of [PKCS1, PKCS8]) {
    const jwt = await appJwt('123456', pem, now);
    const [header, payload, signature] = jwt.split('.');
    assert.deepEqual(decodeJwtPart(header), {alg: 'RS256', typ: 'JWT'});
    const claims = decodeJwtPart(payload);
    assert.equal(claims.iss, '123456');
    assert.equal(claims.iat, now / 1000 - 60, 'backdated for clock drift');
    assert.ok(claims.exp - claims.iat <= 600, 'GitHub refuses a JWT longer than ten minutes');
    assert.ok(verify('sha256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')));
  }
  assert.throws(() => privateKeyBytes('not a key'), /isn’t a PEM private key/);
});

test('the Keys page takes the App ID and the whole private key, and only those', () => {
  const group = KEY_GROUPS.find((item) => item.id === 'github-app');
  const [id, key] = group.fields;
  assert.ok(id.pattern.test('2214790') && !id.pattern.test('abc'));
  assert.ok(key.secret && key.multiline);
  assert.ok(key.pattern.test(PKCS1.trim()) && key.pattern.test(PKCS8.trim()));
  assert.ok(!key.pattern.test('-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----'));
  assert.equal(group.redirect, undefined, 'no OAuth redirect: the App signs its own tokens');
});

/** A GitHub stand-in: the App endpoints, the repository, GraphQL reads and the commit mutation. */
function fakeGitHub({files, evidence = '{"polledAt":null}', status = 200}) {
  const calls = [];
  const commits = [];
  let treeOid = 1;
  const handler = async (url, init = {}) => {
    const href = String(url);
    calls.push({href, init});
    if (href === `https://api.github.com/repositories/${REPOSITORY_ID}/installation`) return Response.json({id: 77}, {status});
    if (href === 'https://api.github.com/app/installations/77/access_tokens') {
      const body = JSON.parse(init.body);
      assert.deepEqual(body, {repository_ids: [REPOSITORY_ID], permissions: {contents: 'write'}}, 'one repository, contents only');
      return Response.json({token: 'ghs_installation', expires_at: new Date(Date.now() + 3600000).toISOString()}, {status: 201});
    }
    if (href === `https://api.github.com/repositories/${REPOSITORY_ID}`) return Response.json({full_name: 'owner/repo'});
    if (href === 'https://api.github.com/graphql') {
      assert.equal(init.headers.authorization, 'Bearer ghs_installation');
      const {query, variables} = JSON.parse(init.body);
      if (query.startsWith('mutation')) {
        commits.push(variables.input);
        for (const change of variables.input.fileChanges.additions) {
          const text = Buffer.from(change.contents, 'base64').toString('utf8');
          if (change.path.endsWith('scheduled-publishing.json')) evidence = text;
          else files[change.path.replace('astro/src/content/', '')] = text;
        }
        treeOid += 1;
        return Response.json({data: {createCommitOnBranch: {commit: {oid: 'abcdef1234567890', url: 'https://github.com/owner/repo/commit/abcdef1'}}}});
      }
      const folder = (collection) => ({
        oid: `${collection}-${treeOid}`,
        entries: Object.entries(files).filter(([file]) => file.startsWith(`${collection}/`)).map(([file, text]) => ({
          name: file.slice(collection.length + 1),
          ...(variables.withText ? {object: {text}} : {})
        }))
      });
      return Response.json({data: {repository: {ref: {target: {oid: `head-${treeOid}`}}, blog: folder('blog'), changelog: folder('changelog'), evidence: {text: evidence}}}});
    }
    throw new Error(`unexpected fetch ${href}`);
  };
  return {calls, commits, handler, files, get evidence() { return evidence; }};
}

const post = (title, extra) => `---\ntitle: "${title}"\ndate: "2026-11-24"\n${extra}keywords:\n  - a\n---\n\nBody of ${title}.\n`;

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  forgetTokenForTests();
  try { return await run(); } finally { globalThis.fetch = original; forgetTokenForTests(); }
}

test('without the App set up, the publisher waits and says so', async () => {
  assert.match(await publishScheduled({FEEDS: kv()}), /Waiting for the GitHub App/);
});

test('due posts are published in one commit with the day’s evidence; waiting ones are left alone', async () => {
  const now = Date.parse('2026-11-24T15:00:00Z');
  const github = fakeGitHub({files: {
    'blog/2026-11-24-due.md': post('Due', 'draft: true\npublishAt: 2026-11-24T09:00:00-05:00\n'),
    'blog/2026-11-30-later.md': post('Later', 'draft: true\npublishAt: 2026-11-30T09:00:00-05:00\n'),
    'changelog/2026-11-20-old.md': post('Old', ''),
    'blog/2026-11-24-broken.md': post('Broken', 'draft: true\npublishAt: tomorrow\n')
  }});
  const env = {GITHUB_APP_ID: '123456', GITHUB_APP_PRIVATE_KEY: PKCS1, FEEDS: kv(), SITE_DB: d1()};
  await withFetch(github.handler, async () => {
    const result = await publishScheduled(env, now);
    assert.match(result, /Published blog\/2026-11-24-due\.md in abcdef1/);
    assert.equal(github.commits.length, 1);
    const [commit] = github.commits;
    assert.equal(commit.branch.branchName, 'main');
    assert.equal(commit.expectedHeadOid, 'head-1', 'the commit fails if main moved meanwhile');
    assert.match(commit.message.headline, /Publish scheduled blog post “Due”/);
    assert.deepEqual(commit.fileChanges.additions.map((change) => change.path).sort(), ['astro/src/content/blog/2026-11-24-due.md', 'astro/src/data/scheduled-publishing.json']);
    assert.doesNotMatch(github.files['blog/2026-11-24-due.md'], /draft: true|publishAt/);
    assert.match(github.files['blog/2026-11-30-later.md'], /publishAt/);
    assert.equal(JSON.parse(github.evidence).polledAt, '2026-11-24');
    const audit = env.SITE_DB.raw.prepare(`SELECT actor, action, target FROM audit_log`).all();
    assert.deepEqual(audit.map((row) => [row.actor, row.action, row.target]), [['site-clock', 'post.publish-scheduled', 'blog/2026-11-24-due.md']]);

    const before = github.calls.length;
    const idle = await publishScheduled(env, now + 300000);
    assert.match(idle, /Nothing due\. 1 waiting\. 1 can’t be published: blog\/2026-11-24-broken\.md/);
    assert.equal(github.commits.length, 1, 'no commit when nothing is due and today is recorded');

    const quiet = await publishScheduled(env, now + 600000);
    assert.match(quiet, /Nothing due/);
    const graphqlCalls = github.calls.slice(before).filter((call) => call.href.endsWith('/graphql'));
    assert.ok(graphqlCalls.every((call) => JSON.parse(call.init.body).variables.withText === false || graphqlCalls.indexOf(call) === 1), 'an unchanged repository is not re-read in full');

    const nextDay = await publishScheduled(env, Date.parse('2026-11-25T15:00:00Z'));
    assert.match(nextDay, /Recorded today’s run/);
    assert.equal(JSON.parse(github.evidence).polledAt, '2026-11-25');
  });
  assert.ok(github.calls.every((call) => !JSON.stringify(call).includes('BEGIN RSA PRIVATE KEY')), 'the key never leaves the Worker');
});

test('GitHub refusing the App is a failed run with a plain reason, never a credential', async () => {
  const github = fakeGitHub({files: {}, status: 404});
  const env = {GITHUB_APP_ID: '123456', GITHUB_APP_PRIVATE_KEY: PKCS8, FEEDS: kv(), SITE_DB: d1()};
  await withFetch(github.handler, async () => {
    await assert.rejects(installationToken(env), (error) => /GitHub answered 404/.test(error.message) && !error.message.includes('PRIVATE KEY'));
    const [ran] = await runSiteJobs(env, {jobs: [SITE_JOBS[0]], now: Date.now()});
    assert.equal(ran.status, 'failed');
    assert.match(ran.detail, /GitHub answered 404/);
  });
});

test('IndexNow gets each recently changed page once per lastmod', async () => {
  const now = Date.parse('2026-11-24T15:00:00Z');
  let sitemap = `<urlset><url><loc>https://akasammythepuppy.me/</loc><lastmod>2026-11-24</lastmod></url><url><loc>https://akasammythepuppy.me/about/</loc><lastmod>2026-10-01</lastmod></url><url><loc>https://akasammythepuppy.me/blog/</loc><lastmod>2026-11-23</lastmod></url></urlset>`;
  const german = '<urlset><url><loc>https://akasammythepuppy.me/de/</loc><lastmod>2026-11-24</lastmod></url></urlset>';
  const robots = ['User-agent: *', 'Sitemap: https://akasammythepuppy.me/sitemap.xml', 'Sitemap: https://akasammythepuppy.me/video-sitemap.xml',
    'Sitemap: https://akasammythepuppy.me/de/sitemap.xml', 'Sitemap: https://elsewhere.example/sitemap.xml', ''].join('\n');
  const served = [];
  const env = {FEEDS: kv(), ASSETS: {fetch: async (request) => {
    const {pathname} = new URL(request.url);
    served.push(pathname);
    if (pathname === '/robots.txt') return new Response(robots);
    if (pathname === '/de/sitemap.xml') return new Response(german);
    if (pathname === '/sitemap.xml') return new Response(sitemap);
    return new Response('not found', {status: 404});
  }}};
  const sent = [];
  await withFetch(async (url, init) => { sent.push(JSON.parse(init.body).urlList); return new Response(null, {status: 202}); }, async () => {
    assert.match(await indexNowChanged(env, now), /Sent 3 pages; IndexNow answered HTTP 202/);
    assert.deepEqual(sent[0], ['https://akasammythepuppy.me/', 'https://akasammythepuppy.me/blog/', 'https://akasammythepuppy.me/de/'], 'every language, from robots.txt');
    assert.ok(!served.includes('/video-sitemap.xml'), 'the video sitemap lists videos, not pages');
    assert.equal(await indexNowChanged(env, now + 3600000), 'No new changes to send.');
    sitemap = sitemap.replace('<lastmod>2026-11-23</lastmod>', '<lastmod>2026-11-24T12:00:00Z</lastmod>');
    assert.match(await indexNowChanged(env, now + 7200000), /Sent 1 page/);
    assert.deepEqual(sent.at(-1), ['https://akasammythepuppy.me/blog/']);
  });
  let calls = 0;
  await withFetch(async () => { calls += 1; return new Response(null, {status: 429}); }, async () => {
    sitemap = sitemap.replace('<lastmod>2026-11-24</lastmod>', '<lastmod>2026-11-24T13:00:00Z</lastmod>');
    assert.match(await indexNowChanged(env, now + 8000000), /HTTP 429 .*pausing a day with 1 waiting/);
    assert.match(await indexNowChanged(env, now + 8000000 + 3600000), /asked for a pause; 1 waiting/);
    assert.equal(calls, 1, 'no second try during the pause');
  });
  await env.FEEDS.delete('jobs:indexnow:paused-until');
  await withFetch(async () => new Response(null, {status: 403}), async () => {
    sitemap = sitemap.replace('<lastmod>2026-11-24</lastmod>', '<lastmod>2026-11-24T14:00:00Z</lastmod>');
    await assert.rejects(indexNowChanged(env, now + 9000000), /HTTP 403/);
  });
});

test('IndexNow retains rate-limited URLs beyond the discovery window and deduplicates sitemap entries', async () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const url = 'https://akasammythepuppy.me/about/';
  const entry = '<url><loc>' + url + '</loc><lastmod>2026-12-05T13:00:00Z</lastmod></url>';
  const sitemap = '<urlset>' + entry + entry + '</urlset>';
  const env = {FEEDS:kv(), ASSETS:{fetch:async request => new Response(new URL(request.url).pathname === '/robots.txt' ? 'User-agent: *\nSitemap: https://akasammythepuppy.me/sitemap.xml\n' : sitemap)}};
  let calls = 0;
  await withFetch(async (url, init) => {
    calls += 1;
    assert.equal(JSON.parse(init.body).urlList.length, 1);
    return new Response(null, {status:calls === 1 ? 429 : 202});
  }, async () => {
    assert.match(await indexNowChanged(env, now), /HTTP 429/);
    assert.match(await indexNowChanged(env, now + 2*3600000), /asked for a pause; 1 waiting/);
    assert.match(await indexNowChanged(env, now + 25*3600000), /Sent 1 page/);
    assert.equal(await indexNowChanged(env, now + 26*3600000), 'No new changes to send.');
    assert.equal(calls, 2);
  });
});

test('the runner claims each job before running it, so overlapping alarms run it once', async () => {
  const env = {SITE_DB: d1()};
  let runs = 0;
  const jobs = [{name: 'counted', everyMinutes: 5, run: async () => { runs += 1; return 'did it'; }}];
  const now = Date.parse('2026-11-24T15:00:00Z');
  const [first, second] = await Promise.all([runSiteJobs(env, {jobs, now}), runSiteJobs(env, {jobs, now})]);
  assert.equal(runs, 1);
  assert.equal(first.length + second.length, 1);
  assert.deepEqual(await runSiteJobs(env, {jobs, now: now + 60000}), [], 'not due yet');
  assert.equal((await runSiteJobs(env, {jobs, now: now + 300000})).length, 1);
  const row = env.SITE_DB.raw.prepare('SELECT last_status, last_detail FROM jobs WHERE name = ?').get('counted');
  assert.deepEqual({...row}, {last_status: 'ok', last_detail: 'did it'});
});

test('the Keys page can test the App: a fresh token every time, and a plain reason when it fails', async () => {
  const env = {GITHUB_APP_ID: '4540226', GITHUB_APP_PRIVATE_KEY: PKCS1};
  const good = fakeGitHub({files: {}});
  const ok = await withFetch(good.handler, async () => {
    await testApp(env);
    return testApp(env);
  });
  assert.match(ok.message, /^Scheduled publishing works: .* owner\/repo\.$/);
  assert.equal(good.calls.filter((call) => call.href.endsWith('/access_tokens')).length, 2, 'never the cached token');
  const missing = fakeGitHub({files: {}, status: 404});
  const failed = await withFetch(missing.handler, () => testApp(env));
  assert.match(failed.error, /404.*installed on the repository/);
  assert.ok(!failed.error.includes('PRIVATE KEY') && !failed.error.includes('ghs_'), 'no credential in the message');
  assert.match((await testApp({})).error, /isn’t set up yet/);
});

test('the Keys page offers a .pem file and a Test button for the App only', async () => {
  const groups = await keyGroups({}, 'https://akasammythepuppy.me');
  const app = groups.find((group) => group.id === 'github-app');
  assert.equal(app.testable, true);
  assert.equal(app.fields.find((field) => field.name === 'GITHUB_APP_PRIVATE_KEY').file, '.pem');
  assert.ok(groups.filter((group) => group.id !== 'github-app').every((group) => !group.testable));
});

test('failed jobs create one private, minimal event only after failure; repeat events keep their identity', async () => {
  const db = d1();
  const time = Date.parse('2026-12-03T10:00:00.000Z');
  let during;
  const jobs = [
    {name:'failed-job', everyMinutes:5, run:async () => {
      during = db.raw.prepare('SELECT COUNT(*) AS n FROM automation_event_outbox').get().n;
      throw new Error('synthetic-private-token');
    }},
    {name:'healthy-job', everyMinutes:5, run:async () => 'ok'}
  ];
  const result = await runSiteJobs({SITE_DB:db}, {jobs, now:time, clock:() => time+2000});
  assert.equal(during,0, 'event exists only once the job has failed');
  assert.deepEqual(result.map(({status}) => status), ['failed','ok']);
  const events = db.raw.prepare('SELECT * FROM automation_event_outbox').all();
  assert.equal(events.length,1);
  assert.equal(events[0].event_type,'system.job.failed');
  assert.equal(events[0].visibility,'internal');
  assert.equal(events[0].status,'pending');
  assert.equal(events[0].occurred_at, '2026-12-03T10:00:02.000Z');
  assert.deepEqual(JSON.parse(events[0].event_json), {job:'failed-job',runAt:'2026-12-03T10:00:00.000Z'});
  assert.doesNotMatch(JSON.stringify(events), /synthetic-private-token/);
  const event = jobFailure('failed-job',new Date(time).toISOString());
  assert.equal(events[0].id,event.id);
  await enqueueEvent(db,event).run();
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM automation_event_outbox').get().n,1);
  assert.throws(() => enqueueEvent(db,{...event,data:{...event.data,token:'secret'}}), /Invalid internal event/);
  assert.throws(() => jobFailure('../unsafe', event.occurredAt), /Invalid job/);
  db.raw.close();
});

test('a missing event ledger preserves job status and lets the next job run', async () => {
  const db = d1();
  db.raw.exec('DROP TABLE automation_event_outbox');
  const jobs = [
    {name:'failed-job',everyMinutes:5,run:async () => {throw new Error('broken');}},
    {name:'healthy-job',everyMinutes:5,run:async () => 'ok'}
  ];
  const result = await runSiteJobs({SITE_DB:db},{jobs,now:Date.parse('2026-12-03T10:00:00Z')});
  assert.deepEqual(result.map(({status})=>status),['failed','ok']);
  assert.match(db.raw.prepare("SELECT last_detail FROM jobs WHERE name='failed-job'").get().last_detail, /^Event ledger unavailable; event not recorded\./);
  assert.equal(db.raw.prepare("SELECT last_status FROM jobs WHERE name='healthy-job'").get().last_status,'ok');
  db.raw.close();
});

test('the event migration is additive, idempotent, and matches the database snapshot', async () => {
  const db = new DatabaseSync(':memory:');
  const reference = new DatabaseSync(':memory:');
  try {
    db.exec(await fs.readFile(path.join(root, 'migrations/0001_creator_site_baseline.sql'), 'utf8'));
    db.exec("UPDATE counters SET value=17 WHERE name='boops'");
    const change = await fs.readFile(path.join(root, 'migrations/0004_automation_events.sql'), 'utf8');
    db.exec(change);
    db.exec(change);
    reference.exec(schema);
    const definition = "SELECT sql FROM sqlite_schema WHERE name='automation_event_outbox'";
    // SQLite preserves line endings from the CREATE statement; compare the same schema on
    // Windows CRLF checkouts and Linux without treating line endings as a schema change.
    assert.equal(db.prepare(definition).get().sql.replace(/\r\n/g,'\n'), reference.prepare(definition).get().sql.replace(/\r\n/g,'\n'));
    assert.equal(db.prepare("SELECT value FROM counters WHERE name='boops'").get().value,17);
  } finally { db.close(); reference.close(); }
});


test('a daily job that fails, or finds its tables missing, tries again in 15 minutes, not a day later', async () => {
  const env = {SITE_DB: d1()};
  const now = Date.parse('2026-12-04T15:00:00Z');
  let reply = 'Waiting for migration 0007_seo_history_and_alert_rules.sql.';
  const jobs = [{name: 'daily', everyMinutes: 24 * 60, run: async () => { if (reply === 'boom') throw new Error('boom'); return reply; }}];
  await runSiteJobs(env, {jobs, now});
  const due = () => env.SITE_DB.raw.prepare('SELECT next_run_at FROM jobs WHERE name = ?').get('daily').next_run_at;
  assert.equal(due(), '2026-12-04T15:15:00.000Z');
  reply = 'boom';
  await runSiteJobs(env, {jobs, now: now + 15 * 60000});
  assert.equal(due(), '2026-12-04T15:30:00.000Z', 'a failure retries soon too');
  reply = 'Recorded.';
  await runSiteJobs(env, {jobs, now: now + 30 * 60000});
  assert.equal(due(), '2026-12-05T15:30:00.000Z', 'a success waits its full interval');
});

test('Google reporting is read-only, private, cached and distinct from sign-in', async () => {
  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString(),
    GOOGLE_SEARCH_PROPERTY:'sc-domain:akasammythepuppy.me',
    GOOGLE_GA4_PROPERTY:'123456'};
  const now = Date.parse('2026-12-07T12:00:00Z');
  const calls = [];
  const fake = async (url,init) => {
    calls.push(url);
    if (url === 'https://oauth2.googleapis.com/token') {
      const jwt = init.body.get('assertion').split('.');
      const claim = JSON.parse(Buffer.from(jwt[1],'base64url').toString());
      assert.equal(claim.iss,env.GOOGLE_REPORTING_EMAIL);
      assert.equal(claim.scope,'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly');
      assert.ok(verify('RSA-SHA256',Buffer.from(jwt.slice(0,2).join('.')),publicKey,Buffer.from(jwt[2],'base64url')));
      return Response.json({access_token:'private-test-token'});
    }
    assert.equal(init.headers.authorization,'Bearer private-test-token');
    const body = JSON.parse(init.body);
    if (url.includes('/searchAnalytics/query')) {
      assert.equal(body.startDate,'2026-09-06');
      assert.equal(body.endDate,'2026-12-04');
      assert.equal(body.dataState,'final');
      if (body.type === 'webMultimodal') {
        const key = body.dimensions[0] === 'date' ? '2026-12-04'
          : body.dimensions[0] === 'page' ? 'https://akasammythepuppy.me/about/'
            : body.dimensions[0] === 'country' ? 'USA'
              : body.dimensions[0] === 'device' ? 'MOBILE' : '';
        return Response.json({rows:[{keys:key ? [key] : [],clicks:3,impressions:12,ctr:0.25,position:4}]});
      }
      if (body.dimensions.includes('brandedClassification')) {
        assert.ok(!body.dimensions.includes('query'));
        assert.ok(!(body.dimensionFilterGroups ?? []).some((group) => (group.filters ?? []).some((filter) => filter.dimension === 'query')));
        const keys = body.dimensions[0] === 'date' ? ['2026-12-04','BRANDED'] : ['BRANDED'];
        return Response.json({rows:[{keys,clicks:2,impressions:8,ctr:0.25,position:3}]});
      }
      return Response.json({rows:[{keys:[body.dimensions[0]==='date'?'2026-12-04':'sample'],clicks:4,impressions:20,ctr:0.2,position:5}]});
    }
    assert.equal(url,'https://analyticsdata.googleapis.com/v1beta/properties/123456:runReport');
    return Response.json({rows:[{dimensionValues:[{value:'20261204'}],metricValues:[{value:'4'},{value:'6'},{value:'10'}]}]});
  };
  assert.equal((await googleStatus(env)).snapshot,null);
  const result = await refreshGoogle(env,{fetcher:fake,now});
  assert.equal(result.report.search.totals.clicks,4);
  assert.equal(result.report.analytics.daily[0].date,'2026-12-04');
  assert.equal(result.report.rangeDays,90);
  assert.equal(result.report.search.countries[0].key,'sample');
  assert.equal(result.report.search.devices[0].key,'sample');
  assert.equal(result.report.search.webMultimodal.totals.clicks,3);
  assert.equal(result.report.search.webMultimodal.countries[0].key,'USA');
  assert.equal(result.report.search.brandedClassification.rows[0].classification,'BRANDED');
  assert.equal(result.report.search.brandedClassification.daily[0].classification,'BRANDED');
  assert.equal(calls.length,16);
  assert.doesNotMatch(JSON.stringify(await googleStatus(env)), /private-test-token|PRIVATE KEY/);
  assert.doesNotMatch(await env.ADMIN_GRANTS.get('google-reporting:snapshot:v2'), /sample|private-test-token/);
  assert.equal((await googleStatus(env)).snapshot.search.totals.impressions,20);
  assert.match((await refreshGoogle(env,{fetcher:fake,now:now+1000})).error,/recently/);
  assert.equal(calls.length,16);
  env.GOOGLE_SEARCH_PROPERTY='sc-domain:example.com';
  assert.equal((await googleStatus(env)).snapshot,null);
  assert.equal((await googleStatus({})).configured,false);
});


test('Google branded classification may return no rows for a property without eligibility', async () => {
  const report = await googleReports(
    {search:'sc-domain:small-property.example',analytics:''},
    'read-only-test-token',
    async () => Response.json({rows:[]}),
    Date.parse('2026-12-07T12:00:00Z')
  );
  assert.equal(report.search.brandedClassification.available,false);
  assert.equal(report.search.webMultimodal.available,false);
  assert.equal(report.errors.searchBrandedClassification,undefined);
  assert.equal(report.errors.searchWebMultimodal,undefined);
});

test('official Search Console Generative AI CSV imports are parsed, encrypted and property-scoped', async () => {
  const property = 'sc-domain:akasammythepuppy.me';
  const pagesCsv = '\uFEFFTop pages,Clicks,Impressions,CTR\r\n"https://akasammythepuppy.me/about/?q=a,b",12,100,12%\r\nhttps://akasammythepuppy.me/work/,~,-,-\r\n';
  const parsedPages = parseGoogleGenerativeAiCsv(pagesCsv,'pages',property);
  assert.equal(parsedPages.length,2);
  assert.equal(parsedPages[0].clicks,12);
  assert.equal(parsedPages[0].ctr,0.12);
  assert.equal(parsedPages[1].impressions,0);
  assert.throws(() => parseGoogleGenerativeAiCsv(pagesCsv,'pages','sc-domain:example.com'),/outside the selected/);
  assert.throws(() => parseGoogleGenerativeAiCsv('Query,Clicks,Impressions,CTR\nhttps://akasammythepuppy.me/,1,2,50%','pages',property),/headers/);
  assert.throws(() => parseGoogleGenerativeAiCsv('Top pages,Clicks,Impressions,CTR\n"https://akasammythepuppy.me/,1,2,50%','pages',property),/unterminated/);
  const datesCsv = 'Date,Clicks,Impressions,CTR\n2026-11-30,5,100,5%\n2026-12-01,~, -, -\n';
  const dateRows = parseGoogleGenerativeAiCsv(datesCsv,'dates',property);
  assert.deepEqual(dateRows.map((row) => row.date),['2026-11-30','2026-12-01']);
  assert.equal(dateRows[1].clicks,0);
  const countriesCsv = 'Top countries,Clicks,Impressions,CTR\nUSA,4,20,20%\nUnited Kingdom,2,10,20%\n';
  assert.equal(parseGoogleGenerativeAiCsv(countriesCsv,'countries',property)[0].key,'USA');
  const devicesCsv = 'Device,Clicks,Impressions,CTR\nmobile,3,10,30%\nDESKTOP,1,5,20%\n';
  assert.equal(parseGoogleGenerativeAiCsv(devicesCsv,'devices',property)[0].key,'MOBILE');

  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString(),
    GOOGLE_SEARCH_PROPERTY:property};
  const imported = await importGoogleGenerativeAiCsv(env,{
    csv:pagesCsv,dimension:'pages',startDate:'2026-09-01',endDate:'2026-12-01',filename:'pages-export.csv'
  },{now:Date.parse('2026-12-07T12:00:00Z')});
  assert.equal(imported.rowCount,2);
  assert.equal(imported.dimension,'pages');
  const dates = await importGoogleGenerativeAiCsv(env,{
    csv:datesCsv,dimension:'dates',searchMode:'text',startDate:'2026-11-30',endDate:'2026-12-01',filename:'dates-export.csv'
  },{now:Date.parse('2026-12-07T12:05:00Z')});
  assert.equal(dates.rowCount,2);
  const multimodalDates = await importGoogleGenerativeAiCsv(env,{
    csv:datesCsv,dimension:'dates',searchMode:'multimodal',startDate:'2026-11-30',endDate:'2026-12-01',filename:'dates-multimodal-export.csv'
  },{now:Date.parse('2026-12-07T12:10:00Z')});
  assert.equal(multimodalDates.searchMode,'multimodal');
  const status = await googleGenerativeAiImportsStatus(env);
  assert.equal(status.dimensions.pages.rows.length,2);
  assert.equal(status.dimensions.dates.rows.length,2);
  assert.equal(status.dimensions.dates.searchMode,'multimodal');
  assert.equal(status.history.length,3);
  assert.equal((await env.ADMIN_GRANTS.get('google-generative-ai:imports:v1')).includes('akasammythepuppy.me/about'),false);
  const wrongRange = await importGoogleGenerativeAiCsv(env,{
    csv:pagesCsv,dimension:'pages',startDate:'2026-12-02',endDate:'2026-12-01'
  });
  assert.match(wrongRange.error,/valid start and end date/);
  env.GOOGLE_SEARCH_PROPERTY='sc-domain:example.com';
  assert.equal((await googleGenerativeAiImportsStatus(env)).history.length,0);
});

test('Google property discovery, selection, sitemap inventory and URL inspection are read-only', async () => {
  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString()};
  const calls = [];
  const fake = async (url, init = {}) => {
    calls.push({url, method:init.method ?? 'GET'});
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token:'google-test-token'});
    assert.equal(init.headers.authorization,'Bearer google-test-token');
    if (url === 'https://www.googleapis.com/webmasters/v3/sites') {
      return Response.json({siteEntry:[
        {siteUrl:'sc-domain:akasammythepuppy.me',permissionLevel:'siteOwner'},
        {siteUrl:'https://akasammythepuppy.me/',permissionLevel:'siteFullUser'}
      ]});
    }
    if (url.endsWith('/sitemaps')) {
      assert.equal(init.method ?? 'GET','GET');
      return Response.json({sitemap:[{path:'https://akasammythepuppy.me/sitemap.xml',lastSubmitted:'2026-12-01T00:00:00Z',lastDownloaded:'2026-12-02T00:00:00Z',isPending:false,contents:[{type:'web',submitted:218,indexed:201,warnings:2,errors:1}]}]});
    }
    if (url === 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect') {
      const body = JSON.parse(init.body);
      assert.equal(body.siteUrl,'sc-domain:akasammythepuppy.me');
      assert.equal(body.inspectionUrl,'https://akasammythepuppy.me/about/');
      return Response.json({inspectionResult:{
        inspectionResultLink:'https://search.google.com/search-console/inspect?resource_id=example',
        indexStatusResult:{verdict:'PASS',coverageState:'Submitted and indexed',robotsTxtState:'ALLOWED',indexingState:'INDEXING_ALLOWED',pageFetchState:'SUCCESSFUL',lastCrawlTime:'2026-12-06T00:00:00Z',googleCanonical:'https://akasammythepuppy.me/about/',userCanonical:'https://akasammythepuppy.me/about/',sitemap:['https://akasammythepuppy.me/sitemap.xml'],referringUrls:[]},
        richResultsResult:{detectedItems:[{richResultType:'Article',items:[]}]}
      }});
    }
    throw new Error('Unexpected URL '+url);
  };
  const discovered = await refreshGoogleProperties(env,{fetcher:fake,now:Date.parse('2026-12-07T12:00:00Z')});
  assert.equal(discovered.properties.length,2);
  assert.equal((await googlePropertiesStatus(env,{now:Date.parse('2026-12-07T12:00:00Z')})).properties.length,2);
  const selected = await selectGoogleProperty(env,'sc-domain:akasammythepuppy.me',{fetcher:fake,now:Date.parse('2026-12-07T12:10:00Z')});
  assert.equal(selected.selected,'sc-domain:akasammythepuppy.me');
  assert.equal((await googleStatus(env)).configured,true);
  assert.equal((await googleStatus(env)).searchProperty,'sc-domain:akasammythepuppy.me');
  const sitemaps = await refreshGoogleSitemaps(env,{fetcher:fake,now:Date.parse('2026-12-07T12:20:00Z')});
  assert.equal(sitemaps.sitemaps[0].contents[0].indexed,201);
  assert.equal((await googleSitemapsStatus(env,{now:Date.parse('2026-12-07T12:20:00Z')})).sitemaps.length,1);
  const denied = await inspectGoogleUrl(env,'https://attacker.example/about/',{fetcher:fake});
  assert.match(denied.error,/belongs to the selected/);
  const inspected = await inspectGoogleUrl(env,'https://akasammythepuppy.me/about/',{fetcher:fake,now:Date.parse('2026-12-07T12:30:00Z')});
  assert.equal(inspected.inspection.verdict,'PASS');
  assert.equal(inspected.inspection.richResults[0].richResultType,'Article');
  assert.equal((await inspectGoogleUrl(env,'https://akasammythepuppy.me/about/',{fetcher:fake,now:Date.parse('2026-12-07T12:31:00Z')})).cached,true);
  assert.ok(calls.every((call) => call.method !== 'DELETE' && call.method !== 'PUT'));
});

test('Google sitemap coverage inspects at most ten same-site URLs per batch', async () => {
  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString(),
    GOOGLE_SEARCH_PROPERTY:'sc-domain:akasammythepuppy.me',
    ASSETS:{fetch:async () => new Response('<urlset>'+Array.from({length:12},(_,i)=>'<url><loc>https://akasammythepuppy.me/page-'+i+'/</loc></url>').join('')+'</urlset>')}};
  let inspected = 0;
  const fake = async (url,init={}) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token:'coverage-test-token'});
    assert.equal(url,'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
    assert.equal(init.headers.authorization,'Bearer coverage-test-token');
    inspected++;
    return Response.json({inspectionResult:{indexStatusResult:{verdict:'PASS',coverageState:'Submitted and indexed'}}});
  };
  const result = await inspectSitemapBatch(env,{fetcher:fake,now:Date.parse('2026-12-07T12:00:00Z')});
  assert.equal(result.batch,10);
  assert.equal(inspected,10);
  assert.equal(result.remaining,2);
  assert.equal((await googleCoverageStatus(env)).inspected,10);
  const next = await inspectSitemapBatch(env,{fetcher:fake,now:Date.parse('2026-12-07T12:05:00Z')});
  assert.equal(next.batch,2);
  assert.equal(inspected,12);
  assert.equal(next.remaining,0);
});

test('Google index coverage is registered as a daily, bounded site-clock job', async () => {
  const job = SITE_JOBS.find((item) => item.name === 'google-index-coverage');
  assert.ok(job);
  assert.equal(job.everyMinutes, 24 * 60);
  assert.match(await job.run({}, Date.parse('2026-12-07T12:00:00Z')), /Waiting for Google reporting keys/);
});

test('GA4 properties are discoverable and selectable with analytics.readonly only', async () => {
  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString(),
    GOOGLE_SEARCH_PROPERTY:'sc-domain:akasammythepuppy.me'};
  const calls = [];
  const fake = async (url, init = {}) => {
    calls.push(url);
    if (url === 'https://oauth2.googleapis.com/token') {
      const claim = decodeJwtPart(init.body.get('assertion').split('.')[1]);
      assert.equal(claim.scope,'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly');
      return Response.json({access_token:'ga4-test-token'});
    }
    assert.equal(url,'https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200');
    assert.equal(init.headers.authorization,'Bearer ga4-test-token');
    return Response.json({accountSummaries:[{displayName:'Creator Analytics',propertySummaries:[
      {property:'properties/123456',displayName:'akasammythepuppy.me',propertyType:'PROPERTY'},
      {property:'properties/789012',displayName:'Other property',propertyType:'PROPERTY'}
    ]}]});
  };
  const result = await refreshGoogleAnalyticsProperties(env,{fetcher:fake,now:Date.parse('2026-12-07T12:00:00Z')});
  assert.equal(result.properties.length,2);
  assert.equal((await googleAnalyticsPropertiesStatus(env,{now:Date.parse('2026-12-07T12:00:00Z')})).properties[0].id,'123456');
  const selected = await selectGoogleAnalyticsProperty(env,'123456',{fetcher:fake,now:Date.parse('2026-12-07T12:10:00Z')});
  assert.equal(selected.selected,'123456');
  assert.equal((await googleStatus(env)).analyticsProperty,'123456');
  assert.equal(calls.length,4);
  const locked = {...env,GOOGLE_GA4_PROPERTY:'999999'};
  assert.equal((await selectGoogleAnalyticsProperty(locked,'123456',{fetcher:fake})).error.includes('fixed by the Worker environment'),true);
});

test('Google discovery and sitemap errors identify authorization failure without exposing secrets', async () => {
  const env = {ADMIN_GRANTS:kv(),ADMIN_GRANT_KEY:'a'.repeat(64),
    GOOGLE_REPORTING_EMAIL:'reporter@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY:PKCS8.toString(),
    GOOGLE_SEARCH_PROPERTY:'sc-domain:akasammythepuppy.me'};
  const fake = async (url) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    return new Response('private-upstream-body', {status: 400});
  };
  for (const operation of [refreshGoogleProperties, refreshGoogleAnalyticsProperties, refreshGoogleSitemaps]) {
    const result = await operation(env, {fetcher:fake});
    assert.match(result.error, /Google authorization HTTP 400/);
    assert.doesNotMatch(result.error, /private-upstream-body|PRIVATE KEY/);
  }
  env.GOOGLE_REPORTING_PRIVATE_KEY = 'invalid-key';
  assert.match((await refreshGoogleProperties(env, {fetcher:fake})).error, /private key could not be loaded/);
});

test('a Google key pasted as the whole JSON file or with escaped line breaks still signs in, and a failed sign-in is named', async () => {
  const pem = PKCS8.toString();
  for (const pasted of [JSON.stringify({type: 'service_account', private_key: pem}), pem.replace(/\n/g, '\\n')]) {
    let asserted = '';
    const fetcher = async (url, init) => { asserted = new URLSearchParams(init.body).get('assertion'); return Response.json({access_token: 'ok'}); };
    assert.equal(await googleAccessToken({email: 'r@example.iam.gserviceaccount.com', key: pasted}, fetcher), 'ok');
    assert.equal(asserted.split('.').length, 3, 'a signed JWT was sent');
  }
  // The sitemap batch used to throw "error is not defined" when sign-in failed.
  const env = {ADMIN_GRANTS: kv(), ADMIN_GRANT_KEY: 'a'.repeat(64), GOOGLE_REPORTING_EMAIL: 'r@example.iam.gserviceaccount.com',
    GOOGLE_REPORTING_PRIVATE_KEY: pem, GOOGLE_SEARCH_PROPERTY: 'sc-domain:akasammythepuppy.me',
    ASSETS: {fetch: async () => new Response('<urlset><url><loc>https://akasammythepuppy.me/about/</loc></url></urlset>')}};
  const refused = await inspectSitemapBatch(env, {fetcher: async () => new Response('{}', {status: 400})});
  assert.match(refused.error, /^Google authorization HTTP 400 — verify the service account email/);
  const noToken = await inspectSitemapBatch(env, {fetcher: async () => Response.json({})});
  assert.match(noToken.error, /did not issue an access token/);
});

test('the site clock jobs that report to the status page name their heartbeat monitors', async () => {
  const { SITE_JOBS } = await import('../worker/src/site-jobs.js');
  const registry = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../../admin/src/lib/status-monitor-registry.json', import.meta.url), 'utf8'));
  const reporting = Object.fromEntries(SITE_JOBS.filter((job) => job.heartbeat).map((job) => [job.name, job.heartbeat]));
  assert.deepEqual(reporting, { 'publish-scheduled': 'creator-publishing', 'social-feed': 'creator-social-sync', 'status-monitors': 'status-clock', 'seo-history': 'creator-seo-sync', autopost: 'creator-autopost' });
  for (const id of Object.values(reporting)) {
    const monitor = registry.monitors.find((item) => item.id === id);
    assert.equal(monitor?.kind, 'heartbeat', id);
    assert.equal(monitor.enabled, true, id);
    assert.ok(monitor.interval_minutes + monitor.heartbeat_grace_minutes >= SITE_JOBS.find((job) => job.heartbeat === id).everyMinutes, `${id} allows for its job's interval`);
  }
});

test('Google calls never send redirect: error, which the Workers runtime refuses before the request leaves', async () => {
  const seen = [];
  const fetcher = async (url, init) => { seen.push(init.redirect); return new Response(JSON.stringify({access_token: 'x', expires_in: 3600}), {status: 200, headers: {'content-type': 'application/json'}}); };
  const { generateKeyPairSync: keys } = await import('node:crypto');
  const pem = keys('rsa', {modulusLength: 2048}).privateKey.export({type: 'pkcs8', format: 'pem'});
  await googleAccessToken({email: 'reporting@example.iam.gserviceaccount.com', key: pem}, fetcher);
  assert.ok(seen.length > 0);
  assert.ok(seen.every((value) => value === 'manual'), JSON.stringify(seen));
  // Plain fetch is only reached through this module; nothing else in the Worker may ask for 'error'.
  const sources = (await fs.readdir(path.resolve(import.meta.dirname, '../worker/src'))).filter((name) => name.endsWith('.js'));
  for (const name of sources) {
    const code = await fs.readFile(path.resolve(import.meta.dirname, '../worker/src', name), 'utf8');
    for (const match of code.matchAll(/redirect:\s*'error'/g)) {
      const before = code.slice(Math.max(0, match.index - 600), match.index);
      assert.match(before, /createFetch|guarded|fetcher\(env\)/, `${name} sends redirect: 'error' to plain fetch`);
    }
  }
});


test('IndexNow retains removed URLs across rate limits and refuses false removals when a sitemap fails', async () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const entry = (path) => '<url><loc>https://akasammythepuppy.me'+path+'</loc><lastmod>2026-11-01</lastmod></url>';
  let primary = '<urlset>'+entry('/')+entry('/retired/')+'</urlset>';
  let translated = '<urlset>'+entry('/de/about/')+'</urlset>';
  const env = {FEEDS:kv(), ASSETS:{fetch:async request => {
    const path = new URL(request.url).pathname;
    if(path==='/robots.txt') return new Response('Sitemap: https://akasammythepuppy.me/sitemap.xml\nSitemap: https://akasammythepuppy.me/de/sitemap.xml');
    return new Response(path==='/sitemap.xml'?primary:translated);
  }}};
  let calls=0;
  await withFetch(async (_url, options) => {
    calls++;
    assert.deepEqual(JSON.parse(options.body).urlList,['https://akasammythepuppy.me/retired/']);
    return new Response(null,{status:calls===1?429:202});
  },async()=>{
    assert.equal(await indexNowChanged(env,now),'No new changes to send.');
    primary = '<urlset>'+entry('/')+'</urlset>';
    translated = '';
    assert.match(await indexNowChanged(env,now+3600000),/couldn’t be read/);
    assert.equal(calls,0);
    translated = '<urlset>'+entry('/de/about/')+'</urlset>';
    assert.match(await indexNowChanged(env,now+7200000),/HTTP 429/);
    assert.match(await indexNowChanged(env,now+3*3600000),/asked for a pause/);
    assert.match(await indexNowChanged(env,now+27*3600000),/Sent 1 page/);
    assert.equal(await indexNowChanged(env,now+28*3600000),'No new changes to send.');
    assert.equal(calls,2);
  });
});
