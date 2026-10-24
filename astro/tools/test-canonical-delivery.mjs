import test from 'node:test';
import assert from 'node:assert/strict';
import { assertRedirect, assertIndexable } from './check-canonical-delivery.mjs';

const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const meta = ['robots','googlebot','bingbot'].map(name => `<meta content="${INDEX}" name="${name}">`).join('');
const response = () => new Response(meta, { headers: { 'content-type':'text/html', 'x-robots-tag':INDEX } });

test('all crawler meta directives and HTTP robots must agree', () => {
  assertIndexable('https://akasammythepuppy.me/', response(), meta);
  for (const broken of [meta.replace('index, follow', 'noindex, follow'), meta + '<meta name="robots" content="noindex">', meta.replace('name="bingbot"', 'name="missingbot"')]) {
    assert.throws(() => assertIndexable('https://akasammythepuppy.me/', response(), broken));
  }
  const conflict = response();
  conflict.headers.append('x-robots-tag', 'noindex');
  assert.throws(() => assertIndexable('https://akasammythepuppy.me/', conflict, meta));
});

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
