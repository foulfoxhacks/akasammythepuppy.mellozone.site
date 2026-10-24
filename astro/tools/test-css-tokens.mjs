// Custom properties must all resolve, and none may sit unused.
//
// `color: var(--muted-2)` lived in site-v18.css with --muted-2 defined nowhere. The declaration
// was invalid at computed-value time and dropped silently; no build step, test or Lighthouse audit
// noticed. Eleven further tokens were defined and never referenced.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenReport } from './css-tokens.mjs';

const report = await tokenReport();

test('the scan found the stylesheets', () => {
  assert.ok(report.defined > 20, `only ${report.defined} custom properties found; the scan is probably broken`);
});

test('every var() resolves to a definition or carries a fallback', () => {
  const listed = report.undefinedTokens
    .map((entry) => `${entry.name} (${entry.withoutFallback.length} use(s), first at ${entry.withoutFallback[0].sheet}:${entry.withoutFallback[0].line})`)
    .join('\n  ');
  assert.deepEqual(
    report.undefinedTokens.map((entry) => entry.name),
    [],
    `custom properties used with no definition and no fallback:\n  ${listed}\n` +
    'Such a declaration is invalid at computed-value time and is dropped without any error.'
  );
});

test('no custom property is defined and never referenced', () => {
  const listed = report.unreferenced
    .map((entry) => `${entry.name} at ${entry.definitions.map((d) => `${d.sheet}:${d.line}`).join(', ')}`)
    .join('\n  ');
  assert.deepEqual(
    report.unreferenced.map((entry) => entry.name),
    [],
    `custom properties defined but never referenced:\n  ${listed}\n` +
    'Remove them, or add a documented exception to KEEP_UNREFERENCED in tools/css-tokens.mjs.'
  );
});
