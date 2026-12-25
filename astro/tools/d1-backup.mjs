#!/usr/bin/env node
// Writes a restorable SQL copy of the live creator-site database.
//
//   node tools/d1-backup.mjs [output.sql]      (from astro/, signed in to Wrangler)
//
// A plain `wrangler d1 export` of this database fails: Cloudflare cannot export a database with a
// virtual table, and admin_search is an FTS5 index. That index, its shadow tables and its
// admin_search_state row are rebuilt from the site's content by the admin-search job on the site
// clock, so they are left out; every other table is exported, schema and rows.
//
// The file holds sessions, the audit log, form submissions and reports: keep it off Git and out of
// shared folders, and delete it when it is no longer needed. Restoring is described in DEPLOY.md
// ("Recovering the database").

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const DATABASE = 'creator-site';
const output = process.argv[2] ?? `creator-site-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.sql`;
// Wrangler's own script, run by this Node with no shell, so the SQL below reaches it intact on
// Windows as well.
const WRANGLER = path.join(path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');
const wrangler = (args) => execFileSync(process.execPath, [WRANGLER, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 });

const listing = JSON.parse(wrangler(['d1', 'execute', DATABASE, '--remote', '--json', '--command',
  "SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name"]));
const rows = listing.flatMap((statement) => statement.results ?? []);
// The search index and its shadow tables, Cloudflare's own tables and SQLite's are not data.
const skipped = (table) => /^admin_search/.test(table.name) || /^(_cf_|sqlite_)/.test(table.name) || /\bVIRTUAL\b/i.test(table.sql ?? '');
const tables = rows.filter((table) => !skipped(table)).map((table) => table.name);
if (!tables.length) throw new Error('No tables were listed; is Wrangler signed in to the right account?');

wrangler(['d1', 'export', DATABASE, '--remote', '--output', output, ...tables.flatMap((table) => ['--table', table])]);
console.log(`Exported ${tables.length} tables to ${output}. Left out: ${rows.filter(skipped).map((table) => table.name).join(', ')}.`);
