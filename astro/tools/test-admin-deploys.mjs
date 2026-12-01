// The Deploys page's backend (worker/src/admin-deploys.js): Cloudflare's API with Sammy's token,
// limited to the site's four Workers, versions it has just listed, and the site's own addresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PURGE_URLS, WORKERS, buildLog, cleanReason, deployOverview, purgeCache, purgeTargets, rollback, startBuild } from '../worker/src/admin-deploys.js';

const ACCOUNT = 'a'.repeat(32);
const ZONE = 'b'.repeat(32);
const TOKEN = 'cf-test-token-0123456789abcdefghijkl';
const env = () => ({CF_ACCOUNT_ID: ACCOUNT, CF_ZONE_ID: ZONE, CF_API_TOKEN: TOKEN});
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const tagOf = (name) => name.replace(/[^a-z]/g, '').padEnd(32, '0').slice(0, 32).replace(/[^0-9a-f]/g, 'c');
const VERSIONS = [{id: uuid(3), number: 3, metadata: {created_on: '2026-11-30T10:00:00Z', source: 'wrangler'}}, {id: uuid(2), number: 2, metadata: {created_on: '2026-11-29T10:00:00Z', source: 'wrangler'}}];

function stub({fail = new Set(), status = 200} = {}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input));
    const headers = new Headers(request ? request.headers : init.headers);
    const method = (request?.method ?? init.method ?? 'GET').toUpperCase();
    const raw = init.body ?? (request && method !== 'GET' ? await request.text() : null);
    const body = raw == null ? null : JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    calls.push({method, path: url.pathname.replace('/client/v4', ''), search: url.search, auth: headers.get('authorization'), body});
    const ok = (result) => Response.json({success: true, errors: [], result});
    const path = url.pathname.replace('/client/v4', '');
    for (const part of fail) if (path.includes(part)) return Response.json({success: false, errors: [{code: 10000, message: `refused ${TOKEN}`}]}, {status: 403});
    if (status !== 200) return Response.json({success: false, errors: [{code: 9109, message: 'Invalid access token'}]}, {status});
    if (path === `/accounts/${ACCOUNT}/workers/scripts`) return ok(WORKERS.map((worker) => ({id: worker.name, tag: tagOf(worker.name)})).concat([{id: 'someone-elses-worker', tag: 'f'.repeat(32)}]));
    let match = path.match(/^\/accounts\/a+\/workers\/scripts\/([^/]+)\/deployments$/);
    if (match && method === 'GET') return ok({deployments: [{id: uuid(90), created_on: '2026-11-30T10:01:00Z', source: 'wrangler', versions: [{version_id: uuid(3), percentage: 100}], annotations: {'workers/message': 'Build 3'}}]});
    if (match && method === 'POST') return ok({id: uuid(91)});
    match = path.match(/^\/accounts\/a+\/workers\/scripts\/([^/]+)\/versions$/);
    if (match) return ok({items: VERSIONS});
    match = path.match(/^\/accounts\/a+\/builds\/workers\/([0-9a-f]{32})\/builds$/);
    if (match) return ok([{build_uuid: uuid(7), status: 'stopped', build_outcome: 'success', created_on: '2026-11-30T10:00:00Z', build_trigger_metadata: {branch: 'main', commit_hash: 'c'.repeat(40), commit_message: 'Ship it\n\nbody', build_trigger_source: 'push'}}]);
    match = path.match(/^\/accounts\/a+\/builds\/workers\/([0-9a-f]{32})\/triggers$/);
    if (match) return ok([{trigger_uuid: uuid(5), branch_includes: ['preview']}, {trigger_uuid: uuid(6), branch_includes: ['main']}]);
    if (/^\/accounts\/a+\/builds\/triggers\/[^/]+\/builds$/.test(path)) return ok({build_uuid: uuid(8), status: 'queued', build_trigger_metadata: {branch: 'main', build_trigger_source: 'api'}});
    if (/^\/accounts\/a+\/builds\/builds\/[^/]+\/logs$/.test(path)) return ok({lines: [[1764496800000, 'Installing'], [1764496801000, 'Done']], truncated: false});
    if (path === `/zones/${ZONE}/purge_cache`) return ok({id: 'purge'});
    return Response.json({success: false, errors: [{code: 7003, message: 'no route'}]}, {status: 404});
  };
  return {calls, restore: () => { globalThis.fetch = previous; }};
}

test('the overview lists each of the four Workers with what it runs, its versions and builds, and never the token', async () => {
  const cf = stub();
  try {
    const overview = await deployOverview(env());
    assert.deepEqual(overview.configured, {account: true, token: true, zone: true});
    assert.deepEqual(overview.workers.map((worker) => worker.name), WORKERS.map((worker) => worker.name), 'only the site’s Workers, never another in the account');
    const creator = overview.workers[0];
    assert.deepEqual(creator.live.versions, [{id: uuid(3), percentage: 100}]);
    assert.equal(creator.versions.value.length, 2);
    assert.equal(creator.builds.value[0].message, 'Ship it', 'one line of the commit message');
    assert.ok(cf.calls.every((call) => call.auth === `Bearer ${TOKEN}`));
    assert.ok(!JSON.stringify(overview).includes(TOKEN));
  } finally { cf.restore(); }
});

test('one part failing is reported on its own, scrubbed of the token, with a hint about permissions', async () => {
  const cf = stub({fail: new Set(['/builds/workers/'])});
  try {
    const overview = await deployOverview(env());
    assert.equal(overview.workers[0].versions.ok, true);
    assert.equal(overview.workers[0].builds.ok, false);
    assert.match(overview.workers[0].builds.error, /Check the token’s permissions/);
    assert.match(overview.workers[0].builds.error, /refused \[token\]/, 'an echoed token is taken out of the message');
    assert.ok(!JSON.stringify(overview).includes(TOKEN));
  } finally { cf.restore(); }
});

test('without the account and token nothing is asked', async () => {
  const cf = stub();
  try {
    const overview = await deployOverview({});
    assert.deepEqual(overview, {configured: {account: false, token: false, zone: false}, workers: []});
    assert.equal(cf.calls.length, 0);
  } finally { cf.restore(); }
});

test('a build needs one of the four Workers and a reason, and runs main through its main trigger', async () => {
  const cf = stub();
  try {
    await assert.rejects(startBuild(env(), 'someone-elses-worker', 'why'), /isn’t one of the site’s Workers/);
    await assert.rejects(startBuild(env(), 'foulfoxhacks-dev', '   '), /Say why/);
    const result = await startBuild(env(), 'foulfoxhacks-dev', 'Rebuild\nafter the outage');
    assert.equal(result.reason, 'Rebuild after the outage');
    const post = cf.calls.find((call) => call.method === 'POST');
    assert.equal(post.path, `/accounts/${ACCOUNT}/builds/triggers/${uuid(6)}/builds`, 'the trigger that builds main');
    assert.deepEqual(post.body, {branch: 'main'});
    assert.equal(result.build.id, uuid(8));
  } finally { cf.restore(); }
});

test('a rollback goes only to a version just listed for that Worker, with the reason on the deployment', async () => {
  const cf = stub();
  try {
    await assert.rejects(rollback(env(), 'akasammythepuppy-admin', 'not-a-uuid', 'x'), /isn’t a version id/);
    await assert.rejects(rollback(env(), 'akasammythepuppy-admin', uuid(99), 'x'), /isn’t one of this Worker’s recent versions/);
    await assert.rejects(rollback(env(), 'akasammythepuppy-admin', uuid(2), ''), /Say why/);
    assert.equal(cf.calls.filter((call) => call.method === 'POST').length, 0, 'nothing was deployed');
    const result = await rollback(env(), 'akasammythepuppy-admin', uuid(2), 'Version 3 broke sign-in');
    const post = cf.calls.find((call) => call.method === 'POST');
    assert.equal(post.path, `/accounts/${ACCOUNT}/workers/scripts/akasammythepuppy-admin/deployments`);
    assert.deepEqual(post.body, {strategy: 'percentage', versions: [{version_id: uuid(2), percentage: 100}], annotations: {'workers/message': 'Rollback from the admin console: Version 3 broke sign-in'}});
    assert.equal(result.number, 2);
  } finally { cf.restore(); }
});

test('a purge takes only this site’s addresses, deduplicated and capped, or everything', async () => {
  assert.deepEqual(purgeTargets('/about/ https://akasammythepuppy.me/about/#top /work/').urls, ['https://akasammythepuppy.me/about/', 'https://akasammythepuppy.me/work/']);
  assert.match(purgeTargets('https://example.com/').error, /Only https:\/\/akasammythepuppy\.me\//);
  assert.match(purgeTargets('http://akasammythepuppy.me/').error, /Only/);
  assert.match(purgeTargets('').error, /at least one/);
  assert.match(purgeTargets(Array.from({length: MAX_PURGE_URLS + 1}, (_, i) => `/p${i}/`)).error, /At most 30/);
  const cf = stub();
  try {
    assert.deepEqual(await purgeCache(env(), {urls: '/about/'}), {everything: false, count: 1, urls: ['https://akasammythepuppy.me/about/']});
    assert.deepEqual(cf.calls.at(-1).body, {files: ['https://akasammythepuppy.me/about/']});
    await purgeCache(env(), {everything: true});
    assert.deepEqual(cf.calls.at(-1).body, {purge_everything: true});
    await assert.rejects(purgeCache({...env(), CF_ZONE_ID: ''}, {everything: true}), /zone ID/);
  } finally { cf.restore(); }
});

test('a build log comes back as timed lines, only for a build id', async () => {
  const cf = stub();
  try {
    await assert.rejects(buildLog(env(), '../../secrets'), /isn’t a build id/);
    const log = await buildLog(env(), uuid(7));
    assert.deepEqual(log.lines.map((line) => line.text), ['Installing', 'Done']);
    assert.equal(log.lines[0].at, new Date(1764496800000).toISOString());
  } finally { cf.restore(); }
});

test('a rejected token says to check the Keys page, and reasons are one clean line', async () => {
  const cf = stub({status: 401});
  try {
    await assert.rejects(startBuild(env(), 'foulfoxhacks-dev', 'x'), (error) => /Invalid access token.*Keys page/.test(error.message) && !error.message.includes(TOKEN));
  } finally { cf.restore(); }
  assert.equal(cleanReason(' a\u0000b\n\tc '.repeat(1)), 'a b c');
  assert.equal(cleanReason('x'.repeat(300)).length, 200);
});
