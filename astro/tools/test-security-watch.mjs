// The security watch (worker/src/security-watch.js) and the dependency inventory it checks
// (tools/dependency-inventory.mjs), against stand-ins for OSV, NVD and CISA's KEV catalog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import inventory from '../worker/src/generated/dependency-inventory.js';
import { buildInventory, render } from './dependency-inventory.mjs';
import { SITE_JOBS } from '../worker/src/site-jobs.js';
import {
  KEV_URL, MAX_DETAILS, MAX_NVD, REPORT_KEY, kevEntry, packagesToCheck, runSecurityWatch, runSecurityWatchNow,
  securityReport, summarizeAdvisory, summarizeNvd
} from '../worker/src/security-watch.js';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const kv = () => {
  const store = new Map();
  return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }, delete: async (key) => { store.delete(key); }};
};

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try { return await run(); } finally { globalThis.fetch = original; }
}

test('the committed inventory matches the lockfiles, and the watch is on the clock every six hours', async () => {
  const fresh = await buildInventory();
  assert.equal(render(fresh), render(inventory), 'run node tools/dependency-inventory.mjs from astro/');
  assert.ok(inventory.packages.length > 100);
  const job = SITE_JOBS.find((entry) => entry.name === 'security-watch');
  assert.equal(job?.everyMinutes, 360);
});

test('packages from outside the npm registry are reported as unchecked, not as clean', () => {
  const {checked, unchecked} = packagesToCheck([
    ['astro', '7.4.13', 1, 0, 1],
    ['@foulfoxhacks/ametherian-http', '0.1.0', 1, 0, 0],
    ['vitest', '3.0.0', 6, 1, 1]
  ]);
  assert.deepEqual(checked.map((pkg) => pkg.name), ['astro', 'vitest']);
  assert.deepEqual(checked[1].projects, ['admin', 'dev']);
  assert.equal(checked[1].dev, true);
  assert.deepEqual(unchecked.map((pkg) => pkg.name), ['@foulfoxhacks/ametherian-http']);
});

test('an OSV advisory, an NVD answer and a KEV entry are read into plain fields', () => {
  const advisory = summarizeAdvisory({
    id: 'GHSA-aaaa-bbbb-cccc', aliases: ['CVE-2026-1234'], summary: '  Prototype   pollution  ',
    database_specific: {severity: 'HIGH'},
    affected: [{package: {name: 'lodash'}, ranges: [{events: [{introduced: '0'}, {fixed: '4.17.21'}]}]}, {package: {name: 'other'}, ranges: [{events: [{fixed: '9'}]}]}]
  }, 'lodash');
  assert.deepEqual(advisory, {id: 'GHSA-aaaa-bbbb-cccc', cve: 'CVE-2026-1234', summary: 'Prototype pollution', severity: 'HIGH', fixed: ['4.17.21'], url: 'https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc'});
  assert.equal(summarizeAdvisory({id: 'X', database_specific: {severity: '<script>'}}, 'a').severity, null, 'only known severities');
  const nvd = summarizeNvd({vulnerabilities: [{cve: {cisaExploitAdd: '2026-11-01', cisaActionDue: '2026-11-22', cisaRequiredAction: 'Patch.', metrics: {cvssMetricV31: [{type: 'Primary', cvssData: {baseScore: 9.8, baseSeverity: 'CRITICAL', version: '3.1'}}]}}}]});
  assert.deepEqual(nvd, {score: 9.8, severity: 'CRITICAL', version: '3.1', kev: {added: '2026-11-01', due: '2026-11-22', action: 'Patch.'}});
  assert.equal(summarizeNvd({vulnerabilities: []}), null);
  const catalog = JSON.stringify({vulnerabilities: [{cveID: 'CVE-2026-1234', dateAdded: '2026-11-01', dueDate: '2026-11-22', requiredAction: 'Apply updates.', knownRansomwareCampaignUse: 'Known'}]}, null, 2);
  assert.deepEqual(kevEntry(catalog, 'CVE-2026-1234'), {added: '2026-11-01', due: '2026-11-22', action: 'Apply updates.', ransomware: true});
  assert.equal(kevEntry(catalog, 'CVE-2026-9999'), null);
});

/** OSV, NVD and CISA stand-ins: every inventory package is clean except lodash-like targets. */
function databases({vulnerable = {}, nvd = {}, kev = []} = {}) {
  const requests = [];
  const handler = async (url, init = {}) => {
    const href = String(url);
    requests.push(href);
    if (href === 'https://api.osv.dev/v1/querybatch') {
      const {queries} = JSON.parse(init.body);
      assert.ok(queries.length <= 1000);
      return Response.json({results: queries.map((query) => ({vulns: (vulnerable[query.package.name] ?? []).map((id) => ({id}))}))});
    }
    const vuln = href.match(/^https:\/\/api\.osv\.dev\/v1\/vulns\/(.+)$/);
    if (vuln) {
      const id = decodeURIComponent(vuln[1]);
      const name = Object.keys(vulnerable).find((key) => vulnerable[key].includes(id));
      return Response.json({id, aliases: [`CVE-2026-${id.slice(-4)}`], summary: `Problem ${id}`, database_specific: {severity: 'MODERATE'}, affected: [{package: {name}, ranges: [{events: [{fixed: '99.0.0'}]}]}]});
    }
    const cve = href.match(/cveId=(CVE-[\d-]+)/)?.[1];
    if (cve) return Response.json({vulnerabilities: [{cve: {metrics: {cvssMetricV31: [{cvssData: {baseScore: nvd[cve] ?? 5, baseSeverity: (nvd[cve] ?? 5) >= 9 ? 'CRITICAL' : 'MEDIUM', version: '3.1'}}]}}}]});
    if (href === KEV_URL) return new Response(JSON.stringify({vulnerabilities: kev.map((id) => ({cveID: id, dateAdded: '2026-11-01', dueDate: '2026-11-22', requiredAction: 'Patch.'}))}, null, 2));
    throw new Error(`unexpected fetch ${href}`);
  };
  return {requests, handler};
}

const sample = (index) => inventory.packages.filter((row) => row[4])[index][0];

test('a run finds advisories, ranks exploited and critical first, and stays inside its request budget', async () => {
  const names = [sample(0), sample(1), sample(2)];
  const ids = (prefix, count) => Array.from({length: count}, (_, index) => `GHSA-${prefix}-${String(1000 + index)}`);
  const world = databases({
    vulnerable: {[names[0]]: ids('aa', 6), [names[1]]: ids('bb', 6), [names[2]]: ['GHSA-cc-2001']},
    nvd: {'CVE-2026-1000': 9.8},
    kev: ['CVE-2026-2001']
  });
  const env = {FEEDS: kv()};
  const line = await withFetch(world.handler, () => runSecurityWatch(env, NOW));
  assert.equal(world.requests.filter((href) => href.includes('/v1/vulns/')).length, MAX_DETAILS);
  assert.ok(world.requests.filter((href) => href.includes('cveId=')).length <= MAX_NVD);
  assert.ok(world.requests.length <= 1 + MAX_DETAILS + MAX_NVD + 1, `${world.requests.length} requests`);
  assert.match(line, /13 advisories/);
  assert.match(line, /next run/, 'what didn’t fit is said to come next run');
  const report = await securityReport(env);
  assert.equal(report.findings.length, 13);
  assert.ok(report.unchecked.some((pkg) => pkg.name.startsWith('@foulfoxhacks/ametherian')));
  assert.ok(report.pending > 0);

  // NVD allows few requests without a key, so scores fill in over several runs; each run only asks
  // for what the cache doesn't hold yet, and the report is complete within a bounded number of runs.
  let runs = 1;
  let line2 = line;
  while (/next run/.test(line2) && runs < 6) {
    const before = world.requests.length;
    line2 = await withFetch(world.handler, () => runSecurityWatch(env, NOW + runs * 6 * 3600000));
    assert.ok(world.requests.length - before <= 1 + MAX_DETAILS + MAX_NVD + 1);
    runs += 1;
  }
  assert.doesNotMatch(line2, /next run/, `complete after ${runs} runs`);
  assert.equal(world.requests.filter((href) => href.includes('/v1/vulns/')).length, 13, 'each advisory fetched once');
  const uniqueCves = new Set((await securityReport(env)).findings.map((finding) => finding.cve)).size;
  assert.equal(uniqueCves, 7, 'the stand-in gives aa-1000 and bb-1000 the same CVE');
  assert.equal(world.requests.filter((href) => href.includes('cveId=')).length, uniqueCves, 'each CVE looked up once, shared findings from the cache');
  const done = await securityReport(env);
  assert.equal(done.pending, 0);
  const exploited = done.findings.find((finding) => finding.cve === 'CVE-2026-2001');
  assert.deepEqual(exploited.kev, {added: '2026-11-01', due: '2026-11-22', action: 'Patch.', ransomware: false});
  assert.equal(done.findings[0], exploited, 'exploited first');
  assert.equal(done.findings[1].nvd?.severity, 'CRITICAL', 'then critical');
});

test('a clean inventory makes one request and stores an empty report', async () => {
  const world = databases();
  const env = {FEEDS: kv()};
  const line = await withFetch(world.handler, () => runSecurityWatch(env, NOW));
  assert.equal(world.requests.length, 1);
  assert.match(line, /: 0 advisories\.$/);
  assert.equal(JSON.parse(env.FEEDS.store.get(REPORT_KEY)).findings.length, 0);
});

test('Run now waits five minutes between runs and records each run', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE jobs (name TEXT PRIMARY KEY, every_minutes INTEGER NOT NULL, next_run_at TEXT NOT NULL, last_run_at TEXT, last_status TEXT, last_detail TEXT)');
  const SITE_DB = {prepare(sql) {
    const statement = db.prepare(sql);
    let args = [];
    const api = {bind: (...values) => { args = values; return api; }, first: async () => statement.get(...args) ?? null, run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})};
    return api;
  }};
  const env = {FEEDS: kv(), SITE_DB};
  const world = databases();
  assert.ok((await withFetch(world.handler, () => runSecurityWatchNow(env, NOW))).message);
  assert.equal(db.prepare('SELECT last_status FROM jobs').get().last_status, 'ok');
  assert.match((await withFetch(world.handler, () => runSecurityWatchNow(env, NOW + 60000))).error, /five minutes/);
  const failing = {FEEDS: kv(), SITE_DB};
  db.exec('DELETE FROM jobs');
  const broken = await withFetch(async () => new Response('busy', {status: 503}), () => runSecurityWatchNow(failing, NOW));
  assert.match(broken.error, /api\.osv\.dev answered HTTP 503/);
  assert.equal(db.prepare('SELECT last_status FROM jobs').get().last_status, 'failed');
});
