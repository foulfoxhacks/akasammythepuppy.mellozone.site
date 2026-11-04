// The build number in the footer, as built.
//
// It is written after translation, so a page that skips that step would quietly ship saying "dev".

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildNumber, stamp } from './stamp-build.mjs';

const NUMBER = /^\d{4}\.\d{2}\.\d{2}-[0-9a-z]{5,7}$/;
const when = new Date('2026-11-04T20:00:00Z');

test('Cloudflare\'s commit comes first, then GitHub\'s', () => {
  assert.equal(buildNumber({ WORKERS_CI_COMMIT_SHA: 'abcdef1234', GITHUB_SHA: '9999999999' }, when), '2026.11.04-abcdef1');
  assert.equal(buildNumber({ GITHUB_SHA: '9999999999' }, when), '2026.11.04-9999999');
});

test('a local build still gets a number', () => {
  assert.match(buildNumber({}, when), NUMBER);
});

test('stamping replaces only the placeholder', () => {
  const html = '<span>dev</span><span data-build translate="no">dev</span>';
  assert.equal(stamp(html, '2026.11.04-abc1234'), '<span>dev</span><span data-build translate="no">2026.11.04-abc1234</span>');
});

test('every built page with a footer shows a real build number', async () => {
  const pages = [];
  const walk = async (directory) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.name.endsWith('.html')) pages.push(file);
    }
  };
  await walk('dist');
  let stamped = 0;
  for (const page of pages) {
    const html = await fs.readFile(page, 'utf8');
    const found = html.match(/data-build[^>]*>([^<]*)</);
    if (!found) continue;
    assert.match(found[1], NUMBER, page);
    stamped += 1;
  }
  assert.ok(stamped > 100, `only ${stamped} pages have a build number`);
});
