import test from 'node:test';
import assert from 'node:assert/strict';
import { assertRedirect } from './check-canonical-delivery.mjs';

test('accept canonical permanent redirects preserving deep paths and encoded queries', () => {
  for (const status of [301, 308]) {
    for (const origin of ['http://akasammythepuppy.me', 'http://www.akasammythepuppy.me', 'https://www.akasammythepuppy.me']) {
      assertRedirect(`${origin}/work/?a=x%2Fy&b=2`, status, 'https://akasammythepuppy.me/work/?a=x%2Fy&b=2');
    }
  }
});

test('reject duplicate pages, temporary redirects, loops, path loss and query loss', () => {
  const source = 'https://www.akasammythepuppy.me/work/?a=x%2Fy&b=2';
  for (const [status, location] of [
    [200, null], [302, 'https://akasammythepuppy.me/work/?a=x%2Fy&b=2'],
    [308, source], [308, 'https://akasammythepuppy.me/'],
    [308, 'https://akasammythepuppy.me/work/'],
    [308, 'https://elsewhere.example/work/?a=x%2Fy&b=2']
  ]) assert.throws(() => assertRedirect(source, status, location));
});
