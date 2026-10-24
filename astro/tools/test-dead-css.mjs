// Keeps superseded redesign layers out of the stylesheets.
//
// Unreachable CSS never reaches a visitor — tools/optimize-delivery.mjs purges it per page —
// so it cannot be caught by Lighthouse or by looking at delivered bytes. It is a maintenance
// defect: 348 unreachable rules had accumulated in site-v18.css by the time this test was
// added, and each one made the next change harder to reason about.
//
// Requires a current build in dist/, which npm run test:delivery already assumes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deadCss } from './report-dead-css.mjs';

const result = await deadCss();

test('the build produced pages to check against', () => {
  assert.ok(result.pages > 0, 'dist/ should contain built HTML; run npm run build first');
});

for (const sheet of result.sheets) {
  test(`${sheet.sheet} has no rules that no built or authored document can match`, () => {
    const listed = sheet.dead.map((rule) => `line ${rule.line}: ${rule.selector}`).join('\n  ');
    assert.equal(
      sheet.dead.length,
      0,
      `${sheet.dead.length} unreachable rule(s) (${sheet.deadBytes} bytes) in ${sheet.sheet}:\n  ${listed}\n` +
      'Remove them, or add a documented exception to KEEP_UNUSED in tools/report-dead-css.mjs.'
    );
  });
}
