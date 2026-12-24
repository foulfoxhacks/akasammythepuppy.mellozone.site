// Scheduled posts: the editor's "Publish at" (worker/src/entries.js), the publisher the GitHub
// Actions workflow runs as an hourly fallback to the site's own clock (tools/publish-scheduled.mjs), the release audit's rule
// (tools/audit_schedule.py) and the workflow itself. A scheduled post must go live once, at its
// time, never early, and a schedule that stops running must be visible.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PUBLISH_AT, entryFields, frontmatter, publishAtFromLocal, publishAtToLocal, readEntryForm, serializeEntry } from '../worker/src/entries.js';
import { EVIDENCE, commitMessage, publishDue, publishedText } from './publish-scheduled.mjs';
import { evaluateFreshness, readBudgets } from './check-feed-freshness.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (relative) => fs.readFile(path.join(root, relative), 'utf8');
const NOW = Date.parse('2026-11-12T20:00:00Z');

const post = ({title = 'Fall schedule', draft = true, publishAt = '2026-11-12T14:30:00-05:00', extra = ''} = {}) => `---
title: "${title}"
summary: "When I stream this fall."
date: 2026-11-12
slug: fall-schedule
${draft ? 'draft: true\n' : ''}${publishAt ? `publishAt: "${publishAt}"\n` : ''}keywords:
  - "streaming"
  - "schedule"
  - "VRChat"
${extra}---

## Tuesdays

Body text, with draft: true and publishAt: in it, which is not frontmatter.
`;

const form = (fields) => ({get: (name) => (name in fields ? fields[name] : null)});
const FIELDS = {title: 'Fall schedule', summary: 'When I stream this fall.', date: '2026-11-12', keywords: 'streaming\nschedule\nVRChat', body: '## Tuesdays\n\nBody.'};

test('the editor’s time is New York time, stored with its offset, through both clock changes', () => {
  assert.equal(publishAtFromLocal('2026-11-20T09:00'), '2026-11-20T09:00:00-05:00');
  assert.equal(publishAtFromLocal('2026-07-04T12:30'), '2026-07-04T12:30:00-04:00');
  assert.equal(publishAtFromLocal('2026-03-08T02:30'), '2026-03-08T03:30:00-04:00', 'an hour the clocks skip moves forward');
  assert.equal(publishAtFromLocal('2026-11-01T01:30'), '2026-11-01T01:30:00-04:00', 'an hour that happens twice is the first');
  assert.equal(publishAtFromLocal('2026-11-01T02:30'), '2026-11-01T02:30:00-05:00');
  for (const bad of ['2026-02-30T09:00', '2026-11-20T24:00', '2026-11-20', 'tomorrow', '', null]) assert.equal(publishAtFromLocal(bad), null, String(bad));
  assert.equal(publishAtToLocal('2026-11-20T14:00:00Z'), '2026-11-20T09:00');
  assert.equal(publishAtToLocal('2026-11-20 09:00'), '', 'a stored time without an offset is not guessed at');
  for (const stamp of ['2026-11-20T09:00:00-05:00', '2026-11-20T14:00:00Z', '2026-11-20T14:00:00.000Z']) assert.match(stamp, PUBLISH_AT);
});

test('a scheduled form is kept a draft, dated the day it goes live, and refused in the past', () => {
  const scheduled = readEntryForm(form({...FIELDS, publishAt: '2026-11-20T09:00'}), {collection: 'blog', isNew: true, now: NOW});
  assert.equal(scheduled.errors, undefined);
  assert.equal(scheduled.value.publishAt, '2026-11-20T09:00:00-05:00');
  assert.equal(scheduled.value.draft, true);
  assert.equal(scheduled.value.date, '2026-11-20');
  const late = readEntryForm(form({...FIELDS, publishAt: '2026-11-12T14:59'}), {collection: 'blog', isNew: true, now: NOW});
  assert.match(late.errors.publishAt, /Pick a time in the future/, '2:59 PM in New York is 7:59 PM UTC, a minute before now');
  const plain = readEntryForm(form(FIELDS), {collection: 'blog', isNew: true, now: NOW});
  assert.equal(plain.value.publishAt, '');
  assert.equal(plain.value.draft, false);
});

test('the file keeps the schedule beside draft, opens with it, and drops it with the draft', () => {
  const {value} = readEntryForm(form({...FIELDS, publishAt: '2026-11-20T09:00'}), {collection: 'blog', isNew: true, now: NOW});
  const text = serializeEntry(value);
  assert.match(text, /\ndraft: true\npublishAt: "2026-11-20T09:00:00-05:00"\nkeywords:/);
  assert.equal(entryFields(text).publishAt, '2026-11-20T09:00');
  const published = serializeEntry({...value, draft: false, publishAt: ''}, text);
  assert.doesNotMatch(published, /draft|publishAt/, 'a schedule from the previous file isn’t carried over');
  assert.equal(entryFields(post({draft: false})).publishAt, '', 'only a draft is scheduled');
});

test('publishing removes exactly the draft and publishAt lines and nothing else', () => {
  const text = post({extra: 'image: /assets/images/fall.webp\n'});
  const done = publishedText(text);
  assert.equal(done, text.replace('draft: true\n', '').replace('publishAt: "2026-11-12T14:30:00-05:00"\n', ''));
  assert.match(done, /draft: true and publishAt: in it/, 'the body is untouched');
  const {data} = frontmatter(done);
  assert.equal(data.draft, undefined);
  assert.equal(data.publishAt, undefined);
  assert.equal(data.image, '/assets/images/fall.webp');
  const crlf = text.replace(/\n/g, '\r\n');
  assert.equal(publishedText(crlf), done.replace(/\n/g, '\r\n'), 'a file with Windows line endings keeps them');
  assert.equal(publishedText('No frontmatter here.'), null);
});

async function fixture(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'scheduled-'));
  for (const collection of ['blog', 'changelog']) await fs.mkdir(path.join(dir, 'src', 'content', collection), {recursive: true});
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(dir, 'src', 'content', name), text);
  return dir;
}

test('a run publishes what is due, leaves what isn’t, reports what it can’t read, and records itself', async () => {
  const dir = await fixture({
    'blog/2026-11-12-fall-schedule.md': post(),
    'blog/2026-11-30-later.md': post({title: 'Later', publishAt: '2026-11-30T09:00:00-05:00'}),
    'blog/2026-11-12-plain-draft.md': post({title: 'Plain', publishAt: ''}),
    'blog/2026-11-01-already-out.md': post({title: 'Out', draft: false, publishAt: ''}),
    'changelog/2026-11-12-odd.md': post({title: 'Odd', publishAt: 'next week'}),
    'blog/_collection.md': post({title: 'Collection'})
  });
  const result = await publishDue({root: dir, now: NOW});
  assert.deepEqual(result.published.map((item) => item.file), ['blog/2026-11-12-fall-schedule.md']);
  assert.deepEqual(result.waiting.map((item) => item.file), ['blog/2026-11-30-later.md']);
  assert.deepEqual(result.problems.map((item) => item.file), ['changelog/2026-11-12-odd.md']);
  assert.equal(result.polledAt, '2026-11-12');
  assert.equal(result.changed, true);
  const published = await fs.readFile(path.join(dir, 'src/content/blog/2026-11-12-fall-schedule.md'), 'utf8');
  assert.doesNotMatch(published.split('---')[1], /draft|publishAt/);
  assert.equal(await fs.readFile(path.join(dir, 'src/content/blog/2026-11-30-later.md'), 'utf8'), post({title: 'Later', publishAt: '2026-11-30T09:00:00-05:00'}));
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, EVIDENCE), 'utf8')).polledAt, '2026-11-12');

  const again = await publishDue({root: dir, now: NOW + 60_000});
  assert.deepEqual(again.published, [], 'a post is published once');
  assert.equal(again.changed, false, 'a second run the same day has nothing to commit');
  const tomorrow = await publishDue({root: dir, now: NOW + 24 * 3600_000, write: false});
  assert.equal(tomorrow.changed, true, 'the next day records a new run');
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, EVIDENCE), 'utf8')).polledAt, '2026-11-12', 'a dry run writes nothing');
});

test('a post is never published a moment early', async () => {
  const dir = await fixture({'blog/2026-11-12-fall-schedule.md': post()});
  const at = Date.parse('2026-11-12T14:30:00-05:00');
  assert.deepEqual((await publishDue({root: dir, now: at - 1})).published, []);
  assert.equal((await publishDue({root: dir, now: at})).published.length, 1);
});

test('the commit says what was published and when it was scheduled for', () => {
  assert.equal(commitMessage([]), 'Record the scheduled publisher’s daily run');
  const one = commitMessage([{file: 'blog/2026-11-12-fall-schedule.md', collection: 'blog', title: 'Fall schedule', publishAt: '2026-11-12T14:30:00-05:00'}]);
  assert.match(one, /^Publish scheduled blog post “Fall schedule”\n\n- blog\/2026-11-12-fall-schedule\.md: “Fall schedule”, scheduled for Nov 12, 2026, 2:30 PM New York time\n$/);
  const two = commitMessage([{file: 'a', collection: 'blog', title: 'A', publishAt: '2026-11-12T14:30:00-05:00'}, {file: 'b', collection: 'changelog', title: 'B', publishAt: '2026-11-12T14:30:00-05:00'}]);
  assert.match(two, /^Publish 2 scheduled posts\n/);
});

test('the publisher needs nothing installed, since the workflow runs it before npm ci', async () => {
  const local = new Set(['../worker/src/entries.js', '../worker/src/scheduled-publishing.js', './entries.js', './seo-checks.js']);
  for (const file of ['tools/publish-scheduled.mjs', 'worker/src/scheduled-publishing.js', 'worker/src/entries.js', 'worker/src/seo-checks.js']) {
    const imports = [...(await read(file)).matchAll(/^import .* from ['"]([^'"]+)['"];?$/gm)].map((match) => match[1]);
    assert.ok(imports.every((name) => name.startsWith('node:') || local.has(name)), `${file} imports ${imports.join(', ')}`);
  }
});

test('the schema, the editor and the audit hold the same rule for publishAt', async () => {
  const schema = await read('src/content.config.ts');
  const audit = await read('tools/audit_schedule.py');
  assert.ok(schema.includes(`const PUBLISH_AT = ${PUBLISH_AT};`), 'src/content.config.ts has the editor’s PUBLISH_AT');
  assert.ok(audit.includes(`re.compile(r"${PUBLISH_AT.source}")`), 'tools/audit_schedule.py has the editor’s PUBLISH_AT');
  assert.match(schema, /if \(data\.publishAt && !data\.draft\)/, 'the schema allows publishAt only on a draft');
  assert.match(await read('tools/audit.py'), /from audit_schedule import schedule_errors[\s\S]*errors\.extend\(schedule_errors\(/);
});

// The release audit's rule, run by Python the way tools/audit.py runs it.
function python(code) {
  for (const command of ['python3', 'python']) {
    const run = spawnSync(command, ['-I', '-c', code], {cwd: path.join(root, 'tools'), encoding: 'utf8'});
    if (run.status === 0) return run.stdout;
  }
  assert.fail('Python could not run tools/audit_schedule.py');
}

test('the release audit accepts a scheduled draft and refuses a schedule anywhere else', async () => {
  const cases = {
    scheduled: post(),
    published: publishedText(post()),
    'published with a schedule': post({draft: false}),
    'no offset': post({publishAt: '2026-11-12T14:30:00'}),
    'not a date': post({publishAt: '2026-13-45T14:30:00-05:00'}),
    utc: post({publishAt: '2026-11-12T19:30:00Z'})
  };
  const code = `import json, sys\nsys.path.insert(0, ${JSON.stringify(path.join(root, 'tools'))})\nfrom audit_schedule import schedule_errors\ncases = json.loads(${JSON.stringify(JSON.stringify(cases))})\nprint(json.dumps({name: schedule_errors(name, text) for name, text in cases.items()}))`;
  const found = JSON.parse(python(code));
  assert.deepEqual(found.scheduled, []);
  assert.deepEqual(found.published, []);
  assert.deepEqual(found.utc, []);
  assert.match(found['published with a schedule'].join(' '), /publishAt is only for drafts/);
  assert.match(found['no offset'].join(' '), /date and time with its offset/);
  assert.match(found['not a date'].join(' '), /not a real date and time/);
});

test('the fallback workflow runs hourly, validates before it pushes, and checks its own evidence', async () => {
  const workflow = await fs.readFile(path.join(root, '..', '.github/workflows/publish-scheduled-posts.yml'), 'utf8');
  assert.match(workflow, /cron: "34 \* \* \* \*"/, 'hourly: the site publishes every five minutes itself');
  assert.match(workflow, /permissions:\n {2}contents: write\n/);
  assert.match(workflow, /group: sammy-content-feed-writes/, 'it shares the content bots’ queue, so two never push at once');
  const order = ['run: node tools/publish-scheduled.mjs', 'run: npm ci', 'npm run build', 'python3 tools/audit.py', 'git commit -F astro/.astro/scheduled-publish/commit-message.txt', 'run: npm run check:freshness -- scheduledPublishing'];
  const positions = order.map((step) => workflow.indexOf(step));
  assert.ok(positions.every((position) => position >= 0), `missing a step: ${order.filter((_, index) => positions[index] < 0).join(', ')}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'publish, install, build, audit, commit, then check freshness');
  assert.match(workflow, /git add astro\/src\/content\/blog astro\/src\/content\/changelog astro\/src\/data\/scheduled-publishing\.json\n/, 'it commits only posts and its evidence');
});

test('a stopped schedule is a freshness finding, and a run today is not', async () => {
  const budgets = await readBudgets();
  assert.equal(budgets.feeds.scheduledPublishing.path, EVIDENCE);
  const evidence = async (polledAt) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'scheduled-evidence-'));
    await fs.mkdir(path.join(dir, 'src/data'), {recursive: true});
    if (polledAt !== undefined) await fs.writeFile(path.join(dir, EVIDENCE), JSON.stringify({version: 1, polledAt}));
    return evaluateFreshness({budgets, at: NOW, projectRoot: dir, only: ['scheduledPublishing']});
  };
  assert.deepEqual((await evidence('2026-11-12')).findings, []);
  assert.deepEqual((await evidence('2026-11-10')).findings, [], 'within the two-day budget');
  assert.match((await evidence('2026-11-08')).findings.join(' '), /scheduled posts are not going out/);
  assert.match((await evidence(null)).findings.join(' '), /no polledAt recorded/);
  assert.match((await evidence(undefined)).findings.join(' '), /unreadable/);
});
