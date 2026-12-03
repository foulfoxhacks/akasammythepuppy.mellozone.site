// The core records (worker/src/records.js): the committed files pass the same checks the Worker
// applies before it commits, a change from the console touches only what it changes, and the
// public pages' timeline leaves hidden milestones out.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { KINDS, RECORD_FILES, applyRecordChange, formatRecordDate, formatRecords, itemsOf, readRecordForm, recordProblems, serializeRecords, timelineEntries } from '../worker/src/records.js';

const read = async (repoPath) => fs.readFile(new URL(`../../${repoPath}`, import.meta.url), 'utf8');
const files = Object.fromEntries(await Promise.all(Object.entries(RECORD_FILES).map(async ([kind, repoPath]) => [kind, await read(repoPath)])));
const data = Object.fromEntries(Object.entries(files).map(([kind, text]) => [kind, JSON.parse(text)]));
const slugs = data.releases.map((project) => project.slug);
const form = (values) => (name) => (values[name] === undefined ? null : String(values[name]));

test('every committed record file passes the checks the Worker applies before committing', () => {
  for (const kind of Object.keys(KINDS)) assert.deepEqual(recordProblems(kind, data[kind], {projects: slugs}), [], kind);
});

test('the identity and accounts files are written as the console writes them', () => {
  for (const kind of ['identity', 'accounts', 'milestones']) assert.equal(formatRecords(data[kind]), files[kind], `${RECORD_FILES[kind]} is not in the console's format`);
  assert.equal(serializeRecords('releases', data.releases, files.releases), files.releases, 'saving unchanged releases leaves projects.json byte for byte');
});

test('a release is saved into its project without reformatting the rest of projects.json', () => {
  const {value, errors} = readRecordForm('releases', form({project: 'tikcord', version: 'v1.0.2', channel: 'stable', date: '2026-11-20', url: 'https://github.com/foulfoxhacks/TikCord-Presence/releases/tag/v1.0.2', notes: 'Fixes.'}), {isNew: true, projects: slugs, today: '2026-12-02'});
  assert.equal(errors, null);
  const result = applyRecordChange('releases', data.releases, {action: 'save', id: '', value});
  assert.equal(result.id, 'tikcord@v1.0.2');
  const text = serializeRecords('releases', result.data, files.releases);
  const before = files.releases.split('\n');
  const after = text.split('\n');
  assert.equal(after.length - before.length, 7, 'one release object, with its five fields, is seven lines');
  const added = after.filter((line) => !before.includes(line));
  assert.ok(added.every((line) => /^ {6,8}/.test(line)), 'only lines inside a releases array are new');
  assert.equal(JSON.parse(text).find((project) => project.slug === 'tikcord').releases[0].version, 'v1.0.2', 'newest first');
  for (const project of JSON.parse(text)) assert.deepEqual({...project, releases: undefined}, {...data.releases.find((item) => item.slug === project.slug), releases: undefined});
});

test('the project editor updates the public fields without changing source evidence or releases', () => {
  const original = data.projects.find((project) => project.slug === 'tikcord');
  const fields = {summary: 'A reviewed summary with enough text for the developer page metadata.', status: 'Paused', statusDetail: 'Maintenance is paused.', lifecycle: 'paused', repository: 'https://example.com'};
  const {value, errors} = readRecordForm('projects', form(fields));
  assert.equal(errors, null);
  const result = applyRecordChange('projects', data.projects, {action: 'save', id: original.slug, value});
  const updated = {...original, ...value};
  const text = serializeRecords('projects', result.data, files.projects);
  assert.deepEqual(JSON.parse(text), data.projects.map((project) => project.slug === original.slug ? updated : project));
  assert.equal(updated.repository, original.repository);
  const nextSlug = '"slug": "unitycord"';
  assert.equal(text.slice(text.indexOf(nextSlug)), files.projects.slice(files.projects.indexOf(nextSlug)));
  assert.deepEqual(recordProblems('releases', result.data), []);

  const inferred = readRecordForm('projects', form({...fields, lifecycle: ''}));
  const reset = applyRecordChange('projects', result.data, {action: 'save', id: original.slug, value: inferred.value});
  assert.ok(!Object.hasOwn(reset.data.find((project) => project.slug === original.slug), 'lifecycle'));
  assert.match(readRecordForm('projects', form({...fields, lifecycle: 'archived'})).errors.lifecycle, /options/);
  assert.match(readRecordForm('projects', form({...fields, summary: 'Too short'})).errors.summary, /50 characters/);
});

test('a release must be on the project’s own repository, and a version is listed once', () => {
  const base = {project: 'tikcord', version: 'v9', channel: 'stable', date: '2026-11-20'};
  const elsewhere = readRecordForm('releases', form({...base, url: 'https://example.com/releases/v9'}), {isNew: true, projects: slugs});
  assert.match(applyRecordChange('releases', data.releases, {action: 'save', value: elsewhere.value}).errors.url, /project’s own repository/);
  const twice = readRecordForm('releases', form({...base, version: 'V1.0.1', url: 'https://github.com/foulfoxhacks/TikCord-Presence/releases/tag/x'}), {isNew: true, projects: slugs});
  assert.match(applyRecordChange('releases', data.releases, {action: 'save', value: twice.value}).errors.version, /already has a release/);
  assert.match(readRecordForm('releases', form({...base, url: 'http://github.com/x'}), {isNew: true, projects: slugs}).errors.url, /https/);
  assert.match(readRecordForm('releases', form({...base, date: '2027-01-01', url: 'https://github.com/x'}), {isNew: true, projects: slugs, today: '2026-12-02'}).errors.date, /hasn’t happened/);
});

test('a milestone’s date must match its precision, and its evidence must be a page or an https address', () => {
  const base = {title: 'T', description: 'D', category: 'story', evidence: '/about/', visibility: 'public'};
  assert.equal(readRecordForm('milestones', form({...base, date: '2024-08', precision: 'month'}), {projects: slugs}).errors, null);
  assert.match(readRecordForm('milestones', form({...base, date: '2024-08', precision: 'day'}), {projects: slugs}).errors.date, /YYYY-MM-DD/);
  assert.match(readRecordForm('milestones', form({...base, date: '2024-02-30', precision: 'day'}), {projects: slugs}).errors.date, /YYYY-MM-DD/);
  assert.match(readRecordForm('milestones', form({...base, date: '2024', precision: 'year', evidence: 'javascript:alert(1)'}), {projects: slugs}).errors.evidence, /page on this site/);
  assert.match(readRecordForm('milestones', form({...base, date: '2024', precision: 'year', evidence: '//evil.example/'}), {projects: slugs}).errors.evidence, /page on this site/);
  assert.match(readRecordForm('milestones', form({...base, date: '2024', precision: 'year', project: 'nope'}), {projects: slugs}).errors.project, /projects/);
  assert.match(readRecordForm('milestones', form({...base, date: '2024', precision: 'sometime'}), {projects: slugs}).errors.precision, /options/);
});

test('an account’s verification needs both a day and a method, and can’t be unverified', () => {
  const base = {platform: 'Example', handle: '@me', url: 'https://example.com/me', group: 'elsewhere', status: 'official'};
  assert.equal(readRecordForm('accounts', form(base)).errors, null, 'no verification recorded is allowed');
  assert.match(readRecordForm('accounts', form({...base, verified: '2026-12-01'})).errors.method, /how it was verified/);
  assert.match(readRecordForm('accounts', form({...base, method: 'owner'})).errors.verified, /day it was verified/);
  assert.match(readRecordForm('accounts', form({...base, status: 'unverified', verified: '2026-12-01', method: 'owner'})).errors.status, /isn’t unverified/);
  const added = applyRecordChange('accounts', data.accounts, {action: 'save', value: readRecordForm('accounts', form(base)).value});
  assert.equal(added.id, 'example-me');
  assert.match(applyRecordChange('accounts', added.data, {action: 'save', value: readRecordForm('accounts', form(base)).value}).errors.url, /already listed/);
  const removed = applyRecordChange('accounts', added.data, {action: 'delete', id: 'example-me'});
  assert.deepEqual(removed.data, data.accounts);
  assert.match(applyRecordChange('accounts', data.accounts, {action: 'delete', id: 'gone'}).error, /isn’t in the records/);
});

test('control characters and stray spaces are removed, and paragraphs are kept', () => {
  const {value} = readRecordForm('identity', form({canonicalName: '  Sammy\u0007  The   Puppy ', handle: 'H', quickBio: 'One.', fullBio: 'First\nline.\r\n\r\n\r\nSecond.', aliases: 'A\n\n B \nA'}));
  assert.equal(value.canonicalName, 'Sammy The Puppy');
  assert.equal(value.fullBio, 'First line.\n\nSecond.');
  assert.match(readRecordForm('identity', form({canonicalName: 'S', handle: 'H', quickBio: 'Q', aliases: 'A\na'})).errors.aliases, /twice/);
});

test('the timeline lists public milestones and every release, newest first, never a hidden one', () => {
  const milestones = [...data.milestones, {id: 'secret', date: '2026-12-01', precision: 'day', title: 'Hidden', description: 'x', category: 'story', evidence: '/about/', visibility: 'hidden'}];
  const entries = timelineEntries(milestones, data.releases);
  assert.ok(!entries.some((entry) => entry.title === 'Hidden'));
  assert.equal(entries.length, data.milestones.length + itemsOf('releases', data.releases).length);
  assert.deepEqual(entries.map((entry) => entry.date), [...entries.map((entry) => entry.date)].sort().reverse());
  assert.equal(formatRecordDate('2023-12-23', 'day'), 'December 23, 2023');
  assert.equal(formatRecordDate('2023-05', 'month'), 'May 2023');
  assert.equal(formatRecordDate('2023', 'year'), '2023');
});

test('category labels can change without changing references or moving existing entries', () => {
  const item = {id:'fix',label:'Fix',collection:'changelog'};
  const updated = applyRecordChange('taxonomy',[item],{id:'fix',action:'save',value:{label:'Bug fixes',collection:'blog'}});
  assert.deepEqual(updated.data,[{...item,label:'Bug fixes'}]);
  assert.ok(applyRecordChange('taxonomy',[item],{id:'fix',action:'delete'}).error);
  assert.ok(applyRecordChange('taxonomy',[item],{action:'save',value:{label:'Fix',collection:'blog'}}).errors);
});

test('editorial categories are collection-specific and an older client preserves the assignment', async () => {
  const {readEntryForm,serializeEntry,entryFields} = await import('../worker/src/entries.js');
  const fields = new URLSearchParams({title:'Update', summary:'Test summary', body:'Body text.', date:'2026-12-02', keywords:'one,two,three',category:'fix'});
  const read = (collection) => readEntryForm(fields,{collection,isNew:true});
  assert.match(read('blog').errors.category,/collection/);
  const value = read('changelog').value;
  const file = serializeEntry(value);
  assert.equal(entryFields(file).category,'fix');
  fields.delete('category');
  assert.equal(entryFields(serializeEntry(read('changelog').value,file)).category,'fix');
  fields.set('category','');
  assert.ok(!entryFields(serializeEntry(read('changelog').value,file)).category);
});
