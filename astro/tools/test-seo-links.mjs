// The link checker (worker/src/seo-links.js, the seo-links site job) and the build report's SEO
// additions (worker/src/seo-checks.js): pages read a few at a time, links recorded where they
// appear, checks kept inside their budgets, bot-walled hosts skipped, and evidence of every run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BOT_WALLED_HOSTS, LINK_JOB, botWalled, classify, publicHost, runLinkCheck } from '../worker/src/seo-links.js';
import { SITE_JOBS } from '../worker/src/site-jobs.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const SITE = 'https://akasammythepuppy.me';

function d1(sql = schema) {
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  let queries = 0;
  return {
    raw: db,
    get queries() { return queries; },
    reset() { queries = 0; },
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
    prepare(text) {
      const statement = db.prepare(text);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => { queries += 1; return {results: statement.all(...args)}; },
        first: async () => { queries += 1; return statement.get(...args) ?? null; },
        run: async () => { queries += 1; return {meta: {changes: Number(statement.run(...args).changes)}}; }
      };
      return api;
    }
  };
}

const PAGES = {
  '/': '<a href="/about/">About</a><a href="/missing/">Old</a><a href="https://x.com/akasammythepup">X</a><a href="https://example.org/a">A</a><a href="https://example.org/b">B</a>',
  '/about/': '<a href="/">Home</a><img src="/assets/images/a.jpg" alt="A"><a href="/api/boop">Boop</a><a href="https://slow.example.net/">Slow</a>',
  '/blog/': '<a href="/moved">Moved</a><a href="https://nohead.example.com/">No HEAD</a><a href="https://walled.example.com/">Walled</a><a href="http://127.0.0.1/">Local</a>'
};
const FILES = {'/assets/images/a.jpg': 200, '/moved': 308};

function assets(pages = PAGES, report = null) {
  const asked = [];
  return {
    asked,
    async fetch(request) {
      const {pathname} = new URL(request.url);
      if (pathname === '/admin/report.json') return Response.json(report);
      asked.push(`${request.method} ${pathname}`);
      if (Object.hasOwn(pages, pathname)) return new Response(pages[pathname], {headers: {'content-type': 'text/html'}});
      if (FILES[pathname] === 308) return new Response(null, {status: 308, headers: {location: `${pathname}/`}});
      if (FILES[pathname]) return new Response('file');
      return new Response('not found', {status: 404});
    }
  };
}

const reportFor = (build, paths = Object.keys(PAGES)) => ({
  build, generatedAt: '2026-12-24T00:00:00Z', content: {blog: [], changelog: []},
  pages: paths.map((route) => ({path: route})),
  sitemapEntries: [...paths, '/listed-only/'].map((route) => ({path: route, lastmod: '2026-12-01'}))
});

function outside() {
  const calls = [];
  const fetcher = async (request) => {
    const {hostname} = new URL(request.url);
    calls.push(`${request.method} ${request.url}`);
    if (hostname === 'slow.example.net') throw Object.assign(new Error('The operation was aborted due to timeout'), {name: 'TimeoutError'});
    if (hostname === 'nohead.example.com') return new Response(null, {status: request.method === 'HEAD' ? 405 : 200});
    if (hostname === 'walled.example.com') return new Response(null, {status: 403});
    if (request.url.endsWith('/b')) return new Response(null, {status: 404});
    return new Response(null, {status: 200});
  };
  return {calls, fetcher};
}

const row = (db, target) => db.raw.prepare('SELECT * FROM seo_links WHERE target = ?').get(target);

test('the job is on the site clock every ten minutes, within a small budget', () => {
  const job = SITE_JOBS.find((item) => item.name === 'seo-links');
  assert.equal(job?.everyMinutes, 10);
  assert.ok(LINK_JOB.pagesPerRun <= 3 && LINK_JOB.internalPerRun <= 15 && LINK_JOB.externalPerRun <= 3);
  assert.equal(botWalled('www.instagram.com'), true);
  assert.equal(botWalled('example.org'), false);
  assert.ok(BOT_WALLED_HOSTS.includes('x.com'));
  for (const host of ['localhost', '127.0.0.1', 'printer.local', 'api.internal', '[::1]', 'nodot']) assert.equal(publicHost(host), false, host);
  assert.equal(publicHost('example.org'), true);
  assert.deepEqual(classify(403), {state: 'blocked', status: 403, location: null, note: 'The site refused an automated check; open it by hand'});
  assert.equal(classify(403, {internal: true}).state, 'error', 'our own assets never block us');
});

test('before the migration the job waits and says so; without a report it says that', async () => {
  const bare = d1('CREATE TABLE jobs (name TEXT)');
  assert.equal(await runLinkCheck({SITE_DB: bare, ASSETS: assets()}), 'Waiting for migration 0013_seo_entries_links.sql.');
  const db = d1();
  assert.equal(await runLinkCheck({SITE_DB: db, ASSETS: assets(PAGES, null)}), 'No build report to read.');
});

test('a pass reads two pages a run, records where each link appears, and checks within budget', async () => {
  const db = d1();
  const site = assets(PAGES, reportFor('b1'));
  const {calls, fetcher} = outside();
  const env = {SITE_DB: db, ASSETS: site};
  const now = Date.parse('2026-12-24T10:00:00Z');

  db.reset();
  const first = await runLinkCheck(env, now, {fetcher});
  assert.match(first, /^Read 2 pages \(2 of 3\)/);
  assert.ok(db.queries <= 20, `a run makes few D1 queries (made ${db.queries})`);
  const state = db.raw.prepare('SELECT * FROM seo_link_state').get();
  assert.equal(state.build, 'b1');
  assert.equal(state.cursor, 2);
  assert.equal(state.polled_at, '2026-12-24T10:00:00.000Z', 'every run leaves evidence that it ran');
  assert.deepEqual(db.raw.prepare("SELECT source FROM seo_link_sources WHERE target = '/missing/'").all().map((item) => item.source), ['/']);
  assert.deepEqual(db.raw.prepare("SELECT source FROM seo_link_sources WHERE target = '/listed-only/'").all().map((item) => item.source), ['/sitemap.xml'], 'the sitemap’s addresses are links too');
  // Built pages are known without asking; other files are asked of the assets.
  assert.equal(row(db, '/about/').state, 'ok');
  assert.equal(row(db, '/missing/').state, 'broken');
  assert.equal(row(db, '/missing/').status, 404);
  assert.equal(row(db, '/listed-only/').state, 'broken');
  assert.equal(row(db, '/assets/images/a.jpg').state, 'ok');
  assert.equal(row(db, '/api/boop').state, 'skipped');
  assert.ok(!site.asked.includes('HEAD /about/'), 'a built page costs no request');
  assert.ok(!site.asked.some((line) => line.endsWith('/api/boop')), 'the Worker’s own paths are left alone');
  // Outside: bot-walled hosts skipped without asking, one request per host, at most two a run.
  assert.equal(row(db, 'https://x.com/akasammythepup').state, 'skipped');
  assert.ok(!calls.some((line) => line.includes('x.com')));
  assert.ok(calls.length <= LINK_JOB.externalPerRun, `at most ${LINK_JOB.externalPerRun} outside requests (made ${calls.length})`);
  const hosts = calls.map((line) => new URL(line.split(' ')[1]).hostname);
  assert.equal(new Set(hosts).size, hosts.length, 'never two requests to one host in a run');

  // The rest of the pass.
  for (let minute = 10; minute <= 60; minute += 10) await runLinkCheck(env, now + minute * 60000, {fetcher});
  const done = db.raw.prepare('SELECT * FROM seo_link_state').get();
  assert.equal(done.cursor, 3);
  assert.ok(done.pass_completed_at, 'the pass is marked finished');
  assert.equal(row(db, '/moved').state, 'redirect');
  assert.equal(row(db, '/moved').location, '/moved/');
  assert.equal(row(db, 'https://example.org/a').state, 'ok');
  assert.equal(row(db, 'https://example.org/b').state, 'broken');
  assert.equal(row(db, 'https://slow.example.net/').state, 'error');
  assert.match(row(db, 'https://slow.example.net/').note, /No answer within 8 seconds/);
  assert.equal(row(db, 'https://nohead.example.com/').state, 'ok', 'a GET is tried when HEAD isn’t allowed');
  assert.deepEqual(calls.filter((line) => line.includes('nohead')).map((line) => line.split(' ')[0]), ['HEAD', 'GET']);
  assert.equal(row(db, 'https://walled.example.com/').state, 'blocked', 'a 403 is blocked, not broken');
  assert.equal(row(db, 'http://127.0.0.1/').state, 'skipped');
  assert.equal(calls.filter((line) => line.includes('example.org/a')).length, 1, 'an address is checked once a week at most');
});

test('a new build starts a new pass, and links nothing points to any more are forgotten', async () => {
  const db = d1();
  const {fetcher} = outside();
  const now = Date.parse('2026-12-24T10:00:00Z');
  for (let run = 0; run < 3; run += 1) await runLinkCheck({SITE_DB: db, ASSETS: assets(PAGES, reportFor('b1'))}, now + run * 600000, {fetcher});
  assert.ok(row(db, '/missing/'));
  const pages = {...PAGES, '/': '<a href="/about/">About</a>'};
  const env = {SITE_DB: db, ASSETS: assets(pages, reportFor('b2'))};
  const restarted = await runLinkCheck(env, now + 3 * 600000, {fetcher});
  assert.match(restarted, /^Read 2 pages \(2 of 3\)/);
  assert.equal(db.raw.prepare('SELECT build FROM seo_link_state').get().build, 'b2');
  await runLinkCheck(env, now + 4 * 600000, {fetcher});
  assert.equal(row(db, '/missing/'), undefined, 'the old link is gone once no page has it');
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM seo_link_sources WHERE source = '/' AND target = '/missing/'").get().n, 0);
  assert.equal(row(db, '/about/').checked_build, 'b2', 'internal links are checked again against the new build');
});
