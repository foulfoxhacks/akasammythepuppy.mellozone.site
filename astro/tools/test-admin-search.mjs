import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { isConsolePath } from '../worker/src/admin-console.js';
import { rebuildAdminSearch } from '../worker/src/admin-search-index.js';
import { searchAdmin, searchState } from '../worker/src/admin-search-store.js';

const base = await readFile(new URL('../migrations/0001_creator_site_baseline.sql', import.meta.url), 'utf8');
const migration = await readFile(new URL('../migrations/0003_admin_search.sql', import.meta.url), 'utf8');
const blog = {file: 'astro/src/content/blog/2026-12-03-search-test.md', title: 'Café tour', summary: 'A hidden gem', draft: true, body: 'never-index-this'};
const note = {file: 'astro/src/content/changelog/2026-12-03-search-test.md', title: 'Tour update', summary: 'Release'};

test('the search job upgrades a populated database and replaces a snapshot only after a successful refresh', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(base);
    sql.exec("UPDATE counters SET value=123 WHERE name='boops'");
    sql.exec(migration);
    sql.exec(migration);
    assert.equal(sql.prepare("SELECT value FROM counters WHERE name='boops'").get().value, 123);
    let batches = 0;
    let rejectWrite = false;
    const db = {
      prepare(query) {
        const statement = sql.prepare(query);
        const args = [];
        return {bind(...values) { args.push(...values); return this; },
          first: async () => statement.get(...args), all: async () => ({results: statement.all(...args)}),
          run: () => statement.run(...args)};
      },
      async batch(statements) {
        batches++;
        sql.exec('BEGIN');
        try {
          statements.forEach((statement) => {
            statement.run();
            if (rejectWrite) throw new Error('fixture database failure');
          });
          sql.exec('COMMIT');
        } catch (error) {
          sql.exec('ROLLBACK');
          throw error;
        }
      }
    };
    let content = {blog: [blog], changelog: [note]};
    const env = {SITE_DB: db, ASSETS: {fetch: async (request) => {
      assert.equal(new URL(request.url).pathname, '/admin/report.json');
      return Response.json({content});
    }}};
    assert.equal(await searchState(db), undefined);
    await rebuildAdminSearch(env, Date.UTC(2026, 11, 3));
    const original = await searchState(db);
    assert.equal(original.indexed_at, '2026-12-03T00:00:00.000Z');
    assert.deepEqual((await searchAdmin(db, 'cafe tou', ['blog', 'changelog'])).map((row) => row.href),
      ['/admin/content/edit?file=blog%2F2026-12-03-search-test.md']);
    assert.equal((await searchAdmin(db, 'tour', ['changelog'])).length, 1);
    assert.equal((await searchAdmin(db, 'never-index-this', ['blog'])).length, 0);
    assert.equal((await searchAdmin(db, '" OR * :', ['blog'])).length, 0);
    assert.equal((await searchAdmin(db, 'Twitch', ['integration']))[0].href, '/admin/connections/instances#provider-twitch');
    assert.ok((await searchAdmin(db, 'TikCord', ['projects', 'releases'])).some((row) => row.kind === 'projects'));
    await rebuildAdminSearch(env, Date.UTC(2026, 11, 4));
    assert.equal(batches, 1);
    content = {blog: [], changelog: [note]};
    rejectWrite = true;
    await assert.rejects(rebuildAdminSearch(env), /fixture database failure/);
    assert.deepEqual(await searchState(db), original);
    assert.equal((await searchAdmin(db, 'cafe', ['blog'])).length, 1);
    content = {changelog: []};
    await assert.rejects(rebuildAdminSearch(env), /inventory is unavailable/);
    content = {blog: [], changelog: [note]};
    rejectWrite = false;
    await rebuildAdminSearch(env);
    assert.equal((await searchAdmin(db, 'cafe', ['blog'])).length, 0);
    assert.equal(isConsolePath('/admin/search/'), true);
  } finally { sql.close(); }
});
