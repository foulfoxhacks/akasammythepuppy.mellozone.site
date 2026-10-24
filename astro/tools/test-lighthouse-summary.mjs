// The weekly site-health report must be able to fail.
//
// tools/summarize-lighthouse.mjs used to read a missing category as `Number(undefined||0)` — a
// score of 0 — and exit 0 regardless of what it found. A page Lighthouse could not load therefore
// appeared as a row of zeros, which reads like a catastrophic site problem, and a genuine
// regression produced a tidy table and a green run. These checks cover both paths.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const script = path.resolve(import.meta.dirname, 'summarize-lighthouse.mjs');

const report = (categories, extra = {}) => ({
  requestedUrl: 'https://example.invalid/',
  finalDisplayedUrl: 'https://example.invalid/',
  categories: Object.fromEntries(Object.entries(categories).map(([key, score]) => [key, { score }])),
  audits: {},
  ...extra
});

const PASSING = {
  performance: 0.98,
  accessibility: 1,
  'best-practices': 1,
  seo: 1
};

async function summarize(reports) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lh-summary-'));
  await fs.mkdir(path.join(dir, 'raw'), { recursive: true });
  for (const [name, body] of Object.entries(reports)) {
    await fs.writeFile(path.join(dir, 'raw', `${name}.json`), JSON.stringify(body));
  }
  try {
    const { stdout, stderr } = await run(process.execPath, [script], { env: { ...process.env, LIGHTHOUSE_REPORT_DIR: dir } });
    return { code: 0, stdout, stderr, markdown: await fs.readFile(path.join(dir, 'report.md'), 'utf8') };
  } catch (error) {
    return {
      code: error.code ?? 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
      markdown: await fs.readFile(path.join(dir, 'report.md'), 'utf8').catch(() => '')
    };
  }
}

test('a healthy set of reports succeeds', async () => {
  const result = await summarize({ home: report(PASSING) });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.markdown, /at or above 90 in every category/);
});

test('a score below the threshold fails the run', async () => {
  const result = await summarize({ home: report({ ...PASSING, performance: 0.42 }) });
  assert.equal(result.code, 1, 'a 42 performance score must not report success');
  assert.match(result.stderr, /Performance 42 is below the 90 threshold/);
  assert.match(result.markdown, /1 problem\(s\) found/);
});

test('a page Lighthouse could not measure is reported as unmeasured, not as zero', async () => {
  const result = await summarize({
    home: report({}, { runtimeError: { code: 'ERRORED_DOCUMENT_REQUEST', message: 'could not load' } })
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Lighthouse runtime error ERRORED_DOCUMENT_REQUEST/);
  assert.match(result.stderr, /Performance was not measured/);
  assert.match(result.markdown, /not measured/);
  assert.doesNotMatch(result.markdown, /\| 0 \| 0 \| 0 \| 0 \|/, 'an unmeasured page must not be tabled as four zeros');
});

test('the threshold is configurable', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lh-summary-'));
  await fs.mkdir(path.join(dir, 'raw'), { recursive: true });
  await fs.writeFile(path.join(dir, 'raw', 'home.json'), JSON.stringify(report({ ...PASSING, performance: 0.95 })));
  await run(process.execPath, [script], { env: { ...process.env, LIGHTHOUSE_REPORT_DIR: dir, LIGHTHOUSE_MIN_SCORE: '90' } });
  await assert.rejects(
    run(process.execPath, [script], { env: { ...process.env, LIGHTHOUSE_REPORT_DIR: dir, LIGHTHOUSE_MIN_SCORE: '99' } }),
    /Performance 95 is below the 99 threshold/
  );
});

test('no reports at all is an error, not an empty success', async () => {
  const result = await summarize({});
  assert.equal(result.code, 1);
  assert.match(result.stderr, /No Lighthouse JSON reports found/);
});
