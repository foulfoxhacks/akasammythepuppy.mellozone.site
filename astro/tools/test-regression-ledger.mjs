// The regression ledger has to be true, or it is decoration.
//
// A written log of "we fixed this and added a check" is worth nothing if the check was deleted, was
// never wired into a suite, or never existed. This test makes every ledger row falsifiable:
//
//   - the file named in enforcedBy exists
//   - that file is actually listed in the npm script the row claims, so it runs
//   - every suite named is a real npm script
//   - every guard test in tools/ appears in some row, so no check is orphaned
//   - every test wired into test:delivery or test:built appears in some row
//   - REGRESSION-LEDGER.md matches what the JSON renders, so the document cannot drift
//   - checks that read built output are in test:built, not test:delivery, which runs before the build

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readLedger, suiteScripts, render } from './regression-ledger.mjs';

const root = path.resolve(import.meta.dirname, '..');
const ledger = await readLedger();
const scripts = await suiteScripts();

// Suites whose members are named in the npm script itself. "audit" is python, not an npm test list.
const SCRIPT_SUITES = new Set(['test:delivery', 'test:built', 'test:browser', 'test:a11y', 'test:interactions', 'test:worker', 'test:feeds']);

test('the ledger has entries and they are well formed', () => {
  assert.ok(ledger.invariants.length > 10, `only ${ledger.invariants.length} invariants recorded`);
  const ids = new Set();
  for (const entry of ledger.invariants) {
    for (const field of ['id', 'invariant', 'regression', 'firstSeen', 'suite']) {
      assert.ok(entry[field], `entry ${entry.id ?? '(no id)'} is missing ${field}`);
    }
    assert.ok(Array.isArray(entry.enforcedBy) && entry.enforcedBy.length, `${entry.id} names no enforcing check`);
    assert.match(entry.firstSeen, /^\d{4}-\d{2}-\d{2}$/, `${entry.id}: firstSeen "${entry.firstSeen}" is not a date`);
    assert.ok(!ids.has(entry.id), `duplicate ledger id ${entry.id}`);
    ids.add(entry.id);
  }
});

for (const entry of ledger.invariants) {
  test(`${entry.id}: every enforcing check exists on disk`, async () => {
    for (const file of entry.enforcedBy) {
      await assert.doesNotReject(fs.access(path.join(root, file)), `${entry.id} names ${file}, which does not exist`);
    }
  });

  test(`${entry.id}: the suite it claims is a real npm script`, () => {
    if (entry.suite === 'audit') return; // python release audit, run directly
    assert.ok(scripts[entry.suite], `${entry.id} claims suite ${entry.suite}, which is not an npm script`);
  });

  test(`${entry.id}: its checks actually run in that suite`, () => {
    if (!SCRIPT_SUITES.has(entry.suite)) return;
    const command = scripts[entry.suite];
    for (const file of entry.enforcedBy) {
      if (!file.endsWith('.mjs')) continue;
      assert.ok(
        command.includes(file),
        `${entry.id} says ${file} enforces it, but ${entry.suite} does not run that file:\n  ${command}`
      );
    }
  });
}

test('no guard test in tools/ is missing from the ledger', async () => {
  // Guards added by this audit. The repository's older feature tests (projects, press, media kit,
  // social poller, platform content, tiktok grant, worker, feeds, delivery mechanics) predate the
  // ledger and are covered by the suites rather than enumerated here.
  const LEDGER_SCOPE = [
    'test-preview-config.mjs', 'test-generated-assets.mjs', 'test-dead-css.mjs', 'test-site-chrome.mjs',
    'test-route-lastmod.mjs', 'test-link-names.mjs', 'test-responsive-a11y.mjs', 'test-lighthouse-summary.mjs',
    'test-css-tokens.mjs', 'test-indexing-surface.mjs', 'test-regression-ledger.mjs',
    'test-font-stack.mjs', 'test-feed-freshness.mjs', 'test-social-poll-sources.mjs',
    'test-css-duplicates.mjs'
  ];
  const present = (await fs.readdir(path.join(root, 'tools'))).filter((name) => LEDGER_SCOPE.includes(name));
  assert.deepEqual(present.sort(), [...LEDGER_SCOPE].sort(), 'a guard listed in LEDGER_SCOPE is missing from tools/');

  const named = new Set(ledger.invariants.flatMap((entry) => entry.enforcedBy.map((file) => path.basename(file))));
  const orphans = present.filter((name) => !named.has(name));
  assert.deepEqual(orphans, [], `guard test(s) with no ledger entry: ${orphans.join(', ')}. Add a row to tools/regression-ledger.json.`);
});

test('every check wired into test:delivery and test:built appears in the ledger', () => {
  const named = new Set(ledger.invariants.flatMap((entry) => entry.enforcedBy.map((file) => path.basename(file))));
  // Pre-existing delivery mechanics tests are covered by their suites, not enumerated individually.
  const PRE_EXISTING = new Set([
    'test-delivery.mjs', 'test-responsive-media.mjs', 'test-navigation.mjs', 'test-canonical-delivery.mjs',
    'test-csp.mjs', 'test-script-fingerprints.mjs', 'test-startup.mjs'
  ]);
  const missing = [];
  for (const suite of ['test:delivery', 'test:built']) {
    for (const match of scripts[suite].matchAll(/tools\/(test-[a-z0-9-]+\.mjs)/g)) {
      if (!named.has(match[1]) && !PRE_EXISTING.has(match[1])) missing.push(`${suite}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, [], `check(s) running with no ledger entry:\n  ${missing.join('\n  ')}`);
});

test('a check that reads built output is in test:built, not test:delivery', async () => {
  // test:delivery runs before npm run build in CI, so a check that reads dist/ there fails on a
  // fresh checkout. That exact mistake shipped once.
  const offenders = [];
  for (const match of scripts['test:delivery'].matchAll(/tools\/(test-[a-z0-9-]+\.mjs)/g)) {
    const source = await fs.readFile(path.join(root, 'tools', match[1]), 'utf8');
    const readsBuild = /htmlFiles\(\s*dist|['"`]dist\/|path\.join\([^)]*['"`]dist['"`]/.test(source);
    if (readsBuild) offenders.push(match[1]);
  }
  assert.deepEqual(offenders, [], `test:delivery runs before the build, so these must move to test:built: ${offenders.join(', ')}`);
});

test('REGRESSION-LEDGER.md matches the ledger data', async () => {
  const onDisk = await fs.readFile(path.join(root, 'REGRESSION-LEDGER.md'), 'utf8');
  assert.equal(onDisk, render(ledger), 'REGRESSION-LEDGER.md is stale; run node tools/regression-ledger.mjs --write');
});
