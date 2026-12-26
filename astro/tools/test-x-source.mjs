// The X source setting (worker/src/x-source.js): which public mirror the site reads Sammy's X
// profile and posts from, the console form that changes it, and the readers that follow it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILT_IN_SOURCES, X_ID, activeSource, allSources, cleanBase, profileUrl, readProfile, readXSourceForm, statusesUrl, xSourceSettings } from '../worker/src/x-source.js';
import { DEFAULTS } from '../worker/src/site-settings.js';
import { xCounters } from '../worker/src/public-counters.js';
import { contentCollectors } from './content-collectors.mjs';

const form = (fields) => new Map(Object.entries(fields));
const fxProfile = {code: 200, user: {screen_name: 'akasammythepup', id: X_ID, protected: false, followers: 82, following: 205, statuses: 300}};
const vxProfile = {screen_name: 'akasammythepup', id: Number(X_ID), protected: false, followers_count: 82, following_count: 205, tweet_count: 300};
const db = (xSource) => ({prepare: () => ({all: async () => ({results: xSource ? [{key: 'xSource', value: JSON.stringify(xSource)}] : []})})});

test('fxtwitter is used until a source is chosen, and an unknown choice falls back to it', () => {
  assert.equal(DEFAULTS.xSource.selected, 'fxtwitter');
  assert.equal(activeSource(DEFAULTS.xSource).base, 'https://api.fxtwitter.com');
  assert.equal(activeSource({selected: 'custom-gone'}).id, 'fxtwitter');
  assert.deepEqual(BUILT_IN_SOURCES.map((item) => item.id), ['self', 'fxtwitter', 'vxtwitter']);
  assert.equal(activeSource({selected: 'self'}).base, 'https://embed-api.foulfoxhacks.dev');
});

test('a source address is a public https hostname and nothing else', () => {
  assert.equal(cleanBase(' https://Embed.Example.com/ '), 'https://embed.example.com');
  for (const bad of ['http://embed.example.com', 'https://127.0.0.1', 'https://localhost', 'https://x.internal', 'https://a.example.com:8443', 'https://a.example.com/api', 'https://u:p@a.example.com', 'https://a.example.com/?q=1', 'javascript:alert(1)', '']) {
    assert.equal(cleanBase(bad), null, bad);
  }
});

test('each dialect has its own addresses; only FxEmbed lists posts', () => {
  const [self, fx, vx] = BUILT_IN_SOURCES;
  assert.equal(profileUrl(self), 'https://embed-api.foulfoxhacks.dev/2/profile/akasammythepup');
  assert.equal(statusesUrl(fx), 'https://api.fxtwitter.com/2/profile/akasammythepup/statuses?count=20');
  assert.equal(profileUrl(vx), 'https://api.vxtwitter.com/akasammythepup');
  assert.equal(statusesUrl(vx), null);
});

test('a profile answer is checked against Sammy’s account in both dialects', () => {
  const [, fx, vx] = BUILT_IN_SOURCES;
  assert.deepEqual(readProfile(fx, fxProfile), {followers: 82, following: 205, posts: 300});
  assert.deepEqual(readProfile(vx, vxProfile), {followers: 82, following: 205, posts: 300});
  assert.throws(() => readProfile(vx, {...vxProfile, id: 12}), /identity_mismatch/);
  assert.throws(() => readProfile(fx, {...fxProfile, user: {...fxProfile.user, protected: true}}), /profile_not_public/);
  assert.throws(() => readProfile(vx, {error: 'Extract error'}), /profile_not_public/);
});

test('the console form chooses, adds, edits and removes sources, and refuses the rest', () => {
  assert.deepEqual(readXSourceForm(form({intent: 'select', selected: 'vxtwitter'}), {}).value, {selected: 'vxtwitter', custom: []});
  assert.match(readXSourceForm(form({intent: 'select', selected: 'nope'}), {}).error, /isn’t in the list/);
  const added = readXSourceForm(form({intent: 'add', label: 'Mine', base: 'https://mirror.example.com', style: 'vx'}), {selected: 'self'});
  assert.equal(added.value.selected, 'self');
  const [mine] = added.value.custom;
  assert.match(mine.id, /^custom-[a-z0-9]+$/);
  assert.deepEqual({...mine, id: 'x'}, {id: 'x', label: 'Mine', base: 'https://mirror.example.com', style: 'vx'});
  assert.equal(allSources(added.value).at(-1).label, 'Mine');
  assert.match(readXSourceForm(form({intent: 'add', base: 'https://api.fxtwitter.com', style: 'fx'}), {}).error, /already in the list/);
  assert.match(readXSourceForm(form({intent: 'add', base: 'http://mirror.example.com', style: 'fx'}), {}).error, /https address/);
  assert.match(readXSourceForm(form({intent: 'add', base: 'https://mirror.example.com', style: 'zz'}), {}).error, /which API/);
  const chosen = readXSourceForm(form({intent: 'select', selected: mine.id}), added.value).value;
  const edited = readXSourceForm(form({intent: 'edit', id: mine.id, label: 'Renamed', base: 'https://mirror2.example.com', style: 'fx'}), chosen).value;
  assert.deepEqual(edited, {selected: mine.id, custom: [{id: mine.id, label: 'Renamed', base: 'https://mirror2.example.com', style: 'fx'}]});
  assert.match(readXSourceForm(form({intent: 'edit', id: 'fxtwitter', base: 'https://a.example.com', style: 'fx'}), edited).error, /Only a source you added/);
  const removed = readXSourceForm(form({intent: 'remove', id: mine.id}), edited);
  assert.deepEqual(removed.value, {selected: 'fxtwitter', custom: []}, 'removing the source in use goes back to the default');
  assert.match(readXSourceForm(form({intent: 'delete-all'}), edited).error, /wasn’t recognised/);
  let full = {custom: []};
  for (let index = 0; index < 5; index += 1) full = readXSourceForm(form({intent: 'add', base: `https://m${index}.example.com`, style: 'fx'}), full).value;
  assert.match(readXSourceForm(form({intent: 'add', base: 'https://m9.example.com', style: 'fx'}), full).error, /Up to 5/);
});

test('the X counters read the chosen source and check the account', async () => {
  const asked = [];
  const answer = (body) => async (url) => { asked.push(String(url)); return Response.json(body); };
  const vx = await xCounters({SITE_DB: db({selected: 'vxtwitter'}), COUNTER_FETCH: answer(vxProfile)});
  assert.equal(asked.at(-1), 'https://api.vxtwitter.com/akasammythepup');
  assert.equal(vx.metrics.followers.value, 82);
  const self = await xCounters({SITE_DB: db({selected: 'self'}), COUNTER_FETCH: answer(fxProfile)});
  assert.equal(asked.at(-1), 'https://embed-api.foulfoxhacks.dev/2/profile/akasammythepup');
  assert.equal(self.metrics.posts.value, 300);
  await xCounters({SITE_DB: db(null), COUNTER_FETCH: answer(fxProfile)});
  assert.equal(asked.at(-1), 'https://api.fxtwitter.com/2/profile/akasammythepup', 'no saved choice means fxtwitter');
  await assert.rejects(xCounters({SITE_DB: db({selected: 'vxtwitter'}), COUNTER_FETCH: answer({...vxProfile, screen_name: 'someone'})}), /identity_mismatch/);
});

test('the post collector follows the source, and a vxTwitter source has no post list', async () => {
  const asked = [];
  const fetcher = async (url) => { asked.push(String(url)); return Response.json({code: 200, results: []}); };
  await contentCollectors(xSourceSettings({selected: 'self'}), {}, fetcher).x();
  assert.equal(asked.at(-1), 'https://embed-api.foulfoxhacks.dev/2/profile/akasammythepup/statuses?count=20');
  await contentCollectors({}, {}, fetcher).x();
  assert.equal(asked.at(-1), 'https://api.fxtwitter.com/2/profile/akasammythepup/statuses?count=20', 'the workflow without settings keeps fxtwitter');
  await assert.rejects(contentCollectors(xSourceSettings({selected: 'vxtwitter'}), {}, fetcher).x(), /no post list/);
});
