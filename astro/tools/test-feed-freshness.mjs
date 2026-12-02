import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {evaluateFreshness, readBudgets} from './check-feed-freshness.mjs';
import {FEEDS} from './feed-contract.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (relative) => fs.readFile(path.join(root, relative), 'utf8');

// This suite deliberately asserts the mechanism, not today's data. check:freshness itself is
// the data check and runs where a stale pipeline is actionable: in the hourly workflow and in
// the weekly report. A deploy must not be blocked because an upstream platform went quiet.

test('every feed has either a budget or a written exemption', async () => {
  const budgets = await readBudgets();
  for (const name of Object.keys(FEEDS)) {
    const feed = Object.values(budgets.feeds).find((candidate) => candidate.file === FEEDS[name].file);
    assert.ok(feed, `${name}: tools/feed-freshness.json declares no budget for ${FEEDS[name].file}`);
    const enforced = Number.isFinite(feed.maxPollAgeDays) || Number.isFinite(feed.maxPollAgeHours);
    assert.ok(enforced || typeof feed.exempt === 'string' && feed.exempt.length > 40,
      `${name}: declare a staleness budget or a written reason it cannot have one`);
    assert.ok(typeof feed.schedule === 'string' && feed.schedule.includes('.yml') || typeof feed.schedule === 'string' && feed.schedule.length > 8,
      `${name}: name the schedule that is supposed to refresh this feed`);
  }
});

test('the media kit exemptions match what durableSnapshot actually strips', async () => {
  const budgets = await readBudgets();
  const source = await read('src/data/media-kit-collect.mjs');
  const stripped = [...source.matchAll(/copy\.platforms\.([a-z]+)\s*=\s*\{checkedAt:null/g)].map((match) => match[1]);
  assert.deepEqual(Object.keys(budgets.feeds.mediaKit.exempt).sort(), [...new Set(stripped)].sort(),
    'A platform is exempt from the media-kit freshness check only because its figures are deliberately removed before they reach Git. If durableSnapshot changes, this exemption list has to change with it.');
  for (const platform of Object.keys(budgets.feeds.mediaKit.requireCurrentMetric)) {
    assert.ok(!stripped.includes(platform), `${platform}: required to be current but stripped from the committed snapshot`);
  }
});

test('both pollers record a bounded liveness timestamp', async () => {
  for (const file of ['tools/poll-social-feed.mjs', 'tools/poll-mellozone-blog.mjs']) {
    const source = await read(file);
    assert.match(source, /polledAt/, `${file}: must record polledAt so a stalled poller is visible`);
    assert.match(source, /toISOString\(\)\.slice\(0, 10\)/,
      `${file}: polledAt must be the UTC day, not a full timestamp, or a quiet week commits one change per run`);
  }
});

test('check:freshness runs where a stalled pipeline can be seen', async () => {
  const scripts = JSON.parse(await read('astro/package.json').catch(() => read('package.json'))).scripts;
  assert.equal(scripts['check:freshness'], 'node tools/check-feed-freshness.mjs');
  for (const workflow of ['.github/workflows/update-social-feed.yml', '.github/workflows/site-health-report.yml']) {
    const source = await fs.readFile(path.join(root, '..', workflow), 'utf8');
    assert.match(source, /check-feed-freshness\.mjs|check:freshness/,
      `${workflow}: must run the freshness check, or a stalled poller surfaces nowhere`);
  }
});

// The failure paths, proved rather than assumed: the first version of this kind of check
// reported a pass over data it had not actually looked at.
// A project with its public data and the scheduled publisher's evidence, which lives outside public/.
async function fixture(files) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'freshness-'));
  await fs.mkdir(path.join(directory, 'public/assets/data'), {recursive: true});
  await fs.mkdir(path.join(directory, 'src/data'), {recursive: true});
  for (const [name, value] of Object.entries(files)) {
    const folder = name === 'scheduled-publishing.json' ? 'src/data' : 'public/assets/data';
    await fs.writeFile(path.join(directory, folder, name), JSON.stringify(value, null, 2));
  }
  return {publicRoot: path.join(directory, 'public'), projectRoot: directory};
}

const at = Date.parse('2026-10-02T12:00:00Z');
const sources = Object.fromEntries(['tiktok', 'instagram', 'bluesky', 'youtube'].map((platform) => [platform, {ok: true, configured: true, count: 4}]));
const items = ['tiktok', 'instagram', 'bluesky', 'youtube'].map((platform) => ({platform, url: `https://example.com/${platform}`, published: '2026-10-01T00:00:00Z'}));
const metric = (current) => ({value: 10, sampledAt: '2026-10-02T00:00:00Z', current});
const kitPlatforms = (current = true) => ({
  instagram: {metrics: {followers: metric(current)}},
  tiktok: {metrics: {followers: metric(current)}},
  bluesky: {metrics: {followers: metric(current)}},
  github: {metrics: {followers: metric(current)}},
  twitch: {metrics: {followers: metric(current)}},
  kick: {metrics: {followers: metric(current)}}
});
// structuredClone matters here: the cases below mutate one feed each, and a shared object would
// leak a previous case's breakage into the next one.
const healthy = () => structuredClone({
  'social-feed.json': {version: 1, polledAt: '2026-10-02', sources, items},
  'mellozone-blog.json': {version: 1, polledAt: '2026-10-02', items: [{url: 'https://mellozone.site/a/'}]},
  'media-kit.json': {version: 1, generatedAt: '2026-10-02T11:00:00Z', platforms: kitPlatforms()},
  'scheduled-publishing.json': {version: 1, polledAt: '2026-10-02'}
});

test('a current pipeline reports no findings', async () => {
  const {findings} = await evaluateFreshness({at, ...await fixture(healthy())});
  assert.deepEqual(findings, []);
});

test('each failure the check exists for is actually caught', async () => {
  const cases = {
    'a poller that stopped committing': (data) => { data['social-feed.json'].polledAt = '2026-09-18'; },
    'a poller that never recorded a run': (data) => { delete data['social-feed.json'].polledAt; },
    'a source serving its cache': (data) => { data['social-feed.json'].sources.tiktok = {ok: false, configured: true, count: 4, error: 'expired token'}; },
    'a source that lost its credentials': (data) => { data['social-feed.json'].sources.instagram = {ok: true, configured: false, count: 4}; },
    'a platform with no items on the page': (data) => { data['social-feed.json'].items = items.filter((item) => item.platform !== 'youtube'); },
    'a community feed that stopped refreshing': (data) => { data['mellozone-blog.json'].polledAt = '2026-09-01'; },
    'a media kit collected two weeks ago': (data) => { data['media-kit.json'].generatedAt = '2026-09-18T14:31:02.030Z'; },
    'a collector whose core counter is an older snapshot': (data) => { data['media-kit.json'].platforms.bluesky.metrics.followers.current = false; },
    'a platform that never reported its core counter': (data) => { data['media-kit.json'].platforms.github.metrics.followers = {value: null, sampledAt: null, current: false}; },
    'an unreadable feed': (data) => { data['social-feed.json'] = {items: 'not a feed'}; },
    'a scheduled publisher that stopped running': (data) => { data['scheduled-publishing.json'].polledAt = '2026-09-20'; },
    'a scheduled publisher that never recorded a run': (data) => { data['scheduled-publishing.json'].polledAt = null; }
  };
  for (const [description, mutate] of Object.entries(cases)) {
    const data = healthy();
    mutate(data);
    const {findings} = await evaluateFreshness({at, ...await fixture(data)});
    assert.ok(findings.length > 0, `${description}: went unreported`);
  }
});

test('a poll earlier today is never reported as stale', async () => {
  // polledAt is a date, so comparing it against a clock in any timezone must not make a run from
  // this morning look a day old.
  for (const hour of ['00:01', '12:00', '23:59']) {
    const {findings} = await evaluateFreshness({
      at: Date.parse(`2026-10-02T${hour}:00Z`),
      ...await fixture(healthy())
    });
    assert.deepEqual(findings, [], `${hour}: a same-day poll was reported stale`);
  }
});

test('a waiver documents what broke and what will fix it', async () => {
  const budgets = await readBudgets();
  const waived = budgets.feeds.mediaKit.waived;
  for (const [key, entry] of Object.entries(waived)) {
    if (key === 'note') continue;
    const [platform, metric] = key.split('.');
    assert.ok(budgets.feeds.mediaKit.requireCurrentMetric[platform]?.includes(metric),
      `${key}: waives a metric the check does not require, so the waiver does nothing`);
    assert.match(entry.since, /^\d{4}-\d{2}-\d{2}$/, `${key}: record when this was first seen`);
    assert.ok(entry.observed?.length > 30 && entry.action?.length > 30,
      `${key}: a waiver has to say what was observed and what would clear it, or it is just a muted alarm`);
  }
});

test('a waived metric is reported but does not fail the check, and an unwaived one does', async () => {
  const budgets = await readBudgets();
  const stale = {value: null, sampledAt: null, current: false};
  const data = healthy();
  data['media-kit.json'].platforms.tiktok.metrics.followers = stale;
  const waivedRun = await evaluateFreshness({at, budgets, ...await fixture(data)});
  assert.deepEqual(waivedRun.findings, [], 'a waived metric must not fail the run');
  assert.equal(waivedRun.waived.length, 1, 'a waived metric must still be reported');

  const unwaived = healthy();
  unwaived['media-kit.json'].platforms.instagram.metrics.followers = stale;
  const strictRun = await evaluateFreshness({at, budgets, ...await fixture(unwaived)});
  assert.equal(strictRun.findings.length, 1, 'an unwaived metric must fail the run');
  assert.equal(strictRun.waived.length, 0);
});

test('a selection limits the report to the pipelines that run owns', async () => {
  const budgets = await readBudgets();
  const roots = await fixture(healthy());
  const {observations} = await evaluateFreshness({at, budgets, ...roots, only: ['community']});
  assert.ok(observations.length > 0);
  assert.deepEqual([...new Set(observations.map((row) => row.pipeline))], ['community']);
});

test('each workflow checks only pipelines it is responsible for, by their declared names', async () => {
  // A typo here would be the worst kind of failure: a step that checks nothing and passes. The
  // script rejects an unknown name, and these are the names it is actually given.
  const budgets = await readBudgets();
  const declared = Object.keys(budgets.feeds);
  const expected = {
    '.github/workflows/update-social-feed.yml': ['social', 'mediaKit'],
    '.github/workflows/update-community-feed.yml': ['community'],
    '.github/workflows/publish-scheduled-posts.yml': ['scheduledPublishing']
  };
  for (const [workflow, names] of Object.entries(expected)) {
    const source = await fs.readFile(path.join(root, '..', workflow), 'utf8');
    assert.match(source, new RegExp(`check:freshness -- ${names.join(' ')}\\b`), `${workflow}: expected it to check ${names.join(' ')}`);
    for (const name of names) assert.ok(declared.includes(name), `${workflow}: "${name}" is not a declared pipeline`);
  }
  const weekly = await fs.readFile(path.join(root, '..', '.github/workflows/site-health-report.yml'), 'utf8');
  assert.match(weekly, /run: npm run check:freshness\s*$/m, 'the weekly report must check every pipeline, including one whose own workflow is not running');
});

test('an unknown pipeline name is refused rather than silently checking nothing', async () => {
  const {spawnSync} = await import('node:child_process');
  const run = spawnSync(process.execPath, [path.join(root, 'tools/check-feed-freshness.mjs'), 'sociall'], {encoding: 'utf8'});
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /Unknown pipeline "sociall"/);
});
