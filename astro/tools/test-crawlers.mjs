// The crawler report (worker/src/crawlers.js): visits are counted by crawler without storing an
// address or user agent, and checked against the operators' published lists; robots.txt is read
// the way crawlers read it; pages are run through the Worker's handler as each crawler and
// compared with a browser; the console report reads it all back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  BOTS, RANGES_KEY, forgetRangesForTests, identifyBot, inPrefixes, observeCrawler, openCrawlers, pageIssues, parseIp, parsePrefix,
  parseRobots, readPage, recordVisit, refreshRanges, restartCrawlerPass, robotsAllows, runCrawlerAudit, verifyVisit
} from '../worker/src/crawlers.js';
import { SITE_JOBS } from '../worker/src/site-jobs.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = await fs.readFile(path.join(root, 'tools/site-db.sql'), 'utf8');
const migration = await fs.readFile(path.join(root, 'migrations/0015_crawler_report.sql'), 'utf8');
const robotsText = await fs.readFile(path.join(root, 'public/robots.txt'), 'utf8');
const SITE = 'https://akasammythepuppy.me';
const NOW = Date.parse('2026-12-27T15:00:00Z');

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
        all: async () => ({results: statement.all(...args)}),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}
const kv = () => { const store = new Map(); return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }}; };
const GOOGLE_UA = BOTS.find((bot) => bot.id === 'googlebot').render;

test('migration 0015 applies twice and is mirrored in site-db.sql', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  db.exec(migration);
  for (const table of ['crawler_visits', 'crawler_pages', 'crawler_state']) assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
});

test('crawlers are recognised by user agent; browsers are not', () => {
  assert.equal(identifyBot(GOOGLE_UA)?.id, 'googlebot');
  assert.equal(identifyBot('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)')?.id, 'bingbot');
  assert.equal(identifyBot('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)')?.id, 'gptbot');
  assert.equal(identifyBot('Mozilla/5.0 (Applebot-Extended)')?.id, undefined, 'Applebot-Extended is not Applebot');
  assert.equal(identifyBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36'), null);
});

test('addresses are matched against published prefixes, IPv4 and IPv6', () => {
  const prefixes = ['66.249.64.0/27', '2001:4860:4801:10::/64'].map(parsePrefix);
  assert.ok(inPrefixes('66.249.64.5', prefixes));
  assert.ok(!inPrefixes('66.249.64.40', prefixes));
  assert.ok(inPrefixes('2001:4860:4801:10::1', prefixes));
  assert.ok(inPrefixes('2001:4860:4801:10:ffff:ffff:ffff:ffff', prefixes));
  assert.ok(!inPrefixes('2001:4860:4801:11::1', prefixes));
  assert.equal(parseIp('::ffff:1.2.3.4')?.family, 6);
  assert.equal(parseIp('999.1.1.1'), null);
  assert.equal(parsePrefix('1.2.3.4/33'), null);
});

test('the published lists are refreshed daily; a failing list keeps its last copy', async () => {
  const env = {FEEDS: kv()};
  const answers = (failing) => async (url) => failing.some((name) => url.includes(name)) ? new Response('no', {status: 500}) : Response.json({prefixes: [{ipv4Prefix: '66.249.64.0/27'}, {ipv6Prefix: '2001:db8::/32'}, {ipv4Prefix: 'bad'}]});
  assert.match(await refreshRanges(env, NOW, {fetchImpl: answers([])}), /google 8/);
  assert.match(await refreshRanges(env, NOW, {fetchImpl: answers(['bing.com'])}), /kept the last copy for bing/);
  assert.equal(JSON.parse(env.FEEDS.store.get(RANGES_KEY)).lists.bing.length, 2);
  assert.equal(SITE_JOBS.find((job) => job.name === 'crawler-ranges')?.everyMinutes, 1440);
});

test('a visit is counted as verified, fake or unknown; no address or user agent is stored', async () => {
  forgetRangesForTests();
  const db = d1();
  const env = {SITE_DB: db, FEEDS: kv()};
  await env.FEEDS.put(RANGES_KEY, JSON.stringify({lists: {google: ['66.249.64.0/27']}}));
  const visit = (ua, ip, pathname = '/about/', status = 200, headers = {}) => recordVisit(env, new Request(`${SITE}${pathname}?q=1`, {headers: {'user-agent': ua, 'cf-connecting-ip': ip}}), new Response('', {status, headers}), NOW);
  assert.deepEqual(await visit(GOOGLE_UA, '66.249.64.5'), {bot: 'googlebot', verified: 'yes'});
  await visit(GOOGLE_UA, '66.249.64.6');
  assert.deepEqual(await visit(GOOGLE_UA, '203.0.113.9'), {bot: 'googlebot', verified: 'no'});
  assert.deepEqual(await visit('Twitterbot/1.0', '203.0.113.9', '/restricted/', 200, {'x-robots-tag': 'noindex, nofollow'}), {bot: 'twitterbot', verified: 'unknown'});
  assert.equal(await visit('Mozilla/5.0 Chrome/131', '203.0.113.9'), null, 'browsers are never counted');
  const rows = db.raw.prepare('SELECT * FROM crawler_visits ORDER BY bot, verified').all();
  assert.deepEqual(rows.map((row) => [row.bot, row.path, row.verified, row.hits, row.noindex_hits]), [['googlebot', '/about/', 'no', 1, 0], ['googlebot', '/about/', 'yes', 2, 0], ['twitterbot', '/restricted/', 'unknown', 1, 1]]);
  assert.ok(!JSON.stringify(rows).includes('203.0.113.9') && !JSON.stringify(rows).includes('Mozilla'), 'nothing identifying is kept');
  // observeCrawler only hands crawlers to waitUntil.
  const waited = [];
  observeCrawler(new Request(SITE, {headers: {'user-agent': 'Mozilla/5.0 Chrome/131'}}), new Response(''), env, {waitUntil: (promise) => waited.push(promise)});
  observeCrawler(new Request(SITE, {headers: {'user-agent': GOOGLE_UA}}), new Response(''), env, {waitUntil: (promise) => waited.push(promise)});
  assert.equal(waited.length, 1);
  assert.equal(await verifyVisit({FEEDS: kv()}, BOTS.find((bot) => bot.id === 'claudebot'), '1.2.3.4', NOW), 'unknown', 'no published list');
});

test('the site’s robots.txt is read the way crawlers read it', () => {
  const groups = parseRobots(robotsText);
  for (const token of ['Googlebot', 'Bingbot', 'Applebot', 'OAI-SearchBot', 'PerplexityBot', 'facebookexternalhit', 'Discordbot', 'SomeNewBot']) assert.equal(robotsAllows(groups, token, '/about/'), true, token);
  for (const token of ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended']) assert.equal(robotsAllows(groups, token, '/about/'), false, token);
  const custom = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/ok$\n');
  assert.equal(robotsAllows(custom, 'x', '/private/no'), false);
  assert.equal(robotsAllows(custom, 'x', '/private/ok'), true);
  assert.equal(robotsAllows(custom, 'x', '/private/ok/more'), false);
});

const PAGE = (title = 'About Sammy', extra = '') => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="About the pup"><link rel="canonical" href="${SITE}/about/"><meta property="og:title" content="About"><meta property="og:image" content="${SITE}/a.jpg"><script type="application/ld+json">{}</script>${extra}</head><body><h1>About</h1><p>${'word '.repeat(200)}</p><a href="/">Home</a><img src="/a.jpg" alt="pup"><img src="/b.jpg"><script>var hidden = "not counted";</script></body></html>`;

test('a page is read for the signals crawlers use', () => {
  const page = readPage(PAGE());
  assert.equal(page.title, 'About Sammy');
  assert.equal(page.canonical, `${SITE}/about/`);
  assert.equal(page.h1, 1);
  assert.equal(page.words, 202, 'heading, 200 words and the link; the script is not counted');
  assert.equal(page.imagesWithoutAlt, 1);
  assert.equal(page.structuredData, 1);
  assert.equal(page.lang, 'en');
});

test('pages are run through the Worker as each crawler; differences and blocks are flagged', async () => {
  const db = d1();
  const assets = {fetch: async (request) => {
    const {pathname} = new URL(request.url);
    if (pathname === '/sitemap.xml') return new Response(`<urlset><url><loc>${SITE}/</loc></url><url><loc>${SITE}/about/</loc></url><url><loc>${SITE}/gone/</loc></url></urlset>`);
    if (pathname === '/robots.txt') return new Response(robotsText);
    return new Response('', {status: 404});
  }};
  const seen = [];
  // The fake Worker: Googlebot is given another title on /about/ (cloaking), /gone/ is a 404.
  const render = async (request, env) => {
    seen.push([new URL(request.url).pathname, request.headers.get('user-agent'), env.SITE_CLOCK]);
    const {pathname} = new URL(request.url);
    if (pathname === '/gone/') return new Response('<html><title>Gone</title></html>', {status: 404, headers: {'content-type': 'text/html'}});
    if (pathname === '/restricted/') return new Response('<html lang="en"><title>Restricted</title></html>', {headers: {'content-type': 'text/html', 'x-robots-tag': 'noindex, nofollow'}});
    const googlebot = /Googlebot/.test(request.headers.get('user-agent'));
    return new Response(PAGE(googlebot && pathname === '/about/' ? 'Different' : 'About Sammy').replace(`${SITE}/about/`, `${SITE}${pathname}`), {headers: {'content-type': 'text/html'}});
  };
  const env = {SITE_DB: db, ASSETS: assets, SITE_CLOCK: {}};
  assert.match(await runCrawlerAudit(env, NOW, {render}), /Checked 2 pages as 11 crawlers and a browser \(2 of 4\)/);
  assert.ok(seen.every(([, , clock]) => clock === undefined), 'the audit never asks the clock to start');
  assert.match(await runCrawlerAudit(env, NOW + 600000, {render}), /\(4 of 4\).*Pass complete/);
  assert.match(await runCrawlerAudit(env, NOW + 1200000, {render}), /the next starts a day later/);
  const issuesOf = (pathname, bot) => JSON.parse(db.raw.prepare('SELECT issues FROM crawler_pages WHERE path = ? AND bot = ?').get(pathname, bot).issues);
  assert.deepEqual(issuesOf('/about/', 'googlebot'), ['images-without-alt', 'differs']);
  assert.deepEqual(issuesOf('/about/', 'bingbot'), ['images-without-alt']);
  assert.ok(issuesOf('/about/', 'gptbot').includes('robots-reserved'));
  assert.ok(issuesOf('/gone/', 'googlebot').includes('status'));
  assert.ok(!issuesOf('/restricted/', 'googlebot').includes('noindex'), 'noindex is right for the restricted section');
  const [report] = await openCrawlers({SITE_DB: db}, NOW + 1200000);
  assert.equal(report.audit.state.pages, 4);
  assert.ok(report.audit.issues.some((row) => row.path === '/about/' && row.bot === 'googlebot' && row.issues.includes('differs')));
  assert.equal(SITE_JOBS.find((job) => job.name === 'crawler-audit')?.everyMinutes, 10);
  assert.equal(await restartCrawlerPass(db), 1);
  assert.match(await runCrawlerAudit(env, NOW + 1800000, {render}), /\(2 of 4\)/, 'a restart begins a new pass at once');
});

test('the report names the missing migration instead of failing', async () => {
  const [answer, status] = await openCrawlers({SITE_DB: d1('CREATE TABLE x (a)')}, NOW);
  assert.equal(status, 503);
  assert.match(answer.text, /0015_crawler_report\.sql/);
  assert.match(await runCrawlerAudit({SITE_DB: d1('CREATE TABLE x (a)'), ASSETS: {}}, NOW, {render: async () => new Response('')}), /Waiting for migration 0015/);
  assert.deepEqual(pageIssues({bot: {purpose: 'search'}, path: '/x/', inSitemap: false, result: {status: 200, html: false, robotsAllowed: true, ms: 10, bytes: 0}}), []);
});
