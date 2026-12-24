// Forms and moderation in the console (phase 6), without a build: the route map, the sidebar, the
// palette, the job list, and the site Worker's forms module as the console's pages use it, against
// Node's built-in SQLite with the site's real schema (../astro/tools/site-db.sql).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { ROUTES, requirementFor, routeFor } from '../src/lib/permissions.js';
import { GROUPS, paletteEntries } from '../src/lib/navigation.js';
import { ICONS } from '../src/lib/icons.js';
import { JOBS } from '../src/lib/jobs.js';
import { CONSOLE_PATHS } from '../../astro/worker/src/admin-console.js';
import {
  BLOCK_KINDS, RESERVED_SLUGS, addBlock, checkBlock, checkForm, deleteForm, embedMarkup, getForm, listBlocklist, listForms, listSubmissions,
  markItems, parseItemKeys, readInboxStates, removeBlock, saveForm, setFormEnabled, storeSubmission
} from '../../astro/worker/src/forms.js';

const schema = await fs.readFile(new URL('../../astro/tools/site-db.sql', import.meta.url), 'utf8');
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    prepare(sql) {
      const statement = db.prepare(sql);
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

const FORM = {
  name: 'Contact', slug: 'contact', submitLabel: 'Send it', successPath: '', rateLimit: '30', enabled: false,
  fields: [{ key: 'message', label: 'Message', type: 'textarea', required: true, help: '', options: [] }]
};

test('every forms and inbox page is mapped with the permission each method needs', () => {
  const pages = {
    '/admin/inbox': ['forms:read:all', 'forms:moderate:all'],
    '/admin/inbox/settings': ['forms:read:all', 'forms:manage:all'],
    '/admin/forms': ['forms:read:all', 'forms:manage:all'],
    '/admin/forms/new': ['forms:read:all', 'forms:manage:all'],
    '/admin/forms/contact-us': ['forms:read:all', 'forms:manage:all'],
    '/admin/forms/blocklists': ['forms:read:all', 'forms:manage:all']
  };
  for (const [path, [read, write]] of Object.entries(pages)) {
    assert.equal(requirementFor(path, 'GET'), read, path);
    assert.equal(requirementFor(`${path}/`, 'GET'), read, `${path}/`);
    assert.equal(requirementFor(path, 'POST'), write, path);
    assert.equal(requirementFor(path, 'DELETE'), null, `${path} refuses DELETE`);
    assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test(path)), `the site Worker forwards ${path}`);
  }
  assert.equal(routeFor('/admin/forms/blocklists').action, 'blocklists.update', 'the blocklists page is matched before a form called “blocklists”');
  assert.equal(requirementFor('/admin/forms/Bad_Slug', 'GET'), null);
  assert.equal(requirementFor('/admin/forms/a/b', 'GET'), null);
  assert.equal(requirementFor('/admin/inbox/x', 'GET'), null);
  for (const slug of ['new', 'blocklists', 'settings']) assert.ok(RESERVED_SLUGS.has(slug), `${slug} can't be a form's address`);
  assert.ok(ROUTES.filter((route) => /forms|inbox/.test(String(route.pattern))).every((route) => route.action), 'every write route names its audit action');
});

test('the sidebar lists the inbox with a badge, forms, blocklists and the settings, each with an icon', () => {
  const engagement = GROUPS.find((group) => group.label === 'Engagement').items;
  const inbox = engagement.find((item) => item.href === '/admin/inbox');
  assert.equal(inbox.count, 'inbox');
  for (const href of ['/admin/inbox', '/admin/forms', '/admin/forms/blocklists', '/admin/inbox/settings']) {
    assert.ok(engagement.some((item) => item.href === href), href);
    assert.ok(ICONS[href], `${href} has an icon`);
  }
  assert.ok(engagement.some((item) => item.href === '/admin/guestbook') && engagement.some((item) => item.href === '/admin/reports'), 'the guestbook and reports pages stay');
  assert.ok(paletteEntries({ role: 'owner' }).some((entry) => entry.href === '/admin/forms/new'));
});

test('the retention job is the site Worker’s, listed on the System page and not run by the console', async () => {
  const listed = JOBS.find((job) => job.name === 'inbox-retention');
  assert.equal(listed?.site, true);
  // Read from the source: importing site-jobs.js loads every job's modules, some of which need
  // packages installed only in astro/, which the console's CI does not install.
  const source = await fs.readFile(new URL('../../astro/worker/src/site-jobs.js', import.meta.url), 'utf8');
  const every = source.match(/name: 'inbox-retention', everyMinutes: ([\d\s*]+),/);
  assert.ok(every, 'the site clock runs inbox-retention');
  assert.equal(listed.everyMinutes, every[1].split('*').reduce((product, factor) => product * Number(factor.trim()), 1));
});

test('forms are saved, renamed with their submissions, switched and deleted with the site Worker’s code', async () => {
  const db = d1();
  const { value } = checkForm(FORM);
  const id = await saveForm(db, value);
  assert.ok(id);
  const form = await getForm(db, 'contact');
  assert.equal(form.enabled, false, 'a form starts off');
  await storeSubmission(db, form, { message: 'Hello' }, { blocklist: {}, threshold: 5 });
  const renamed = checkForm({ ...FORM, slug: 'say-hi' }, { existing: await listForms(db), id });
  await saveForm(db, renamed.value, id);
  assert.equal((await listSubmissions(db, { form: 'say-hi' })).rows.length, 1, 'submissions follow a rename');
  await setFormEnabled(db, id, true);
  assert.equal((await getForm(db, 'say-hi')).enabled, true);
  assert.match(embedMarkup(await getForm(db, 'say-hi')), /action="\/api\/forms\/say-hi"[^]*Send it/);
  assert.equal(await deleteForm(db, id), 1);
  assert.deepEqual(await listForms(db), []);
});

test('blocklist entries are added once and removed; inbox marks are saved per source', async () => {
  const db = d1();
  assert.equal(BLOCK_KINDS.length, 3);
  const entry = checkBlock({ kind: 'email', value: 'Bot@Bad.Example' }).value;
  assert.equal(await addBlock(db, entry), true);
  assert.equal(await addBlock(db, entry), false, 'a duplicate is not added twice');
  const [row] = await listBlocklist(db);
  assert.equal(row.value, 'bot@bad.example');
  assert.equal((await removeBlock(db, row.id)).value, 'bot@bad.example');
  assert.equal(await removeBlock(db, row.id), null);

  const items = parseItemKeys(['guestbook:11111111-1111-4111-8111-111111111111', 'reports:9999998233000:aaaaaaaa-1111-4111-8111-111111111111', 'reports:bad']);
  assert.equal(items.length, 2);
  assert.equal(await markItems(db, items, 'archived'), 2);
  assert.equal(await markItems(db, items, 'bogus'), 0);
  const states = await readInboxStates(db);
  assert.equal(states.get('guestbook:11111111-1111-4111-8111-111111111111'), 'archived');
  assert.equal(states.size, 2);
});
