import test from 'node:test';
import assert from 'node:assert/strict';
import { prune } from './optimize-delivery.mjs';

test('remove only impossible simple selectors, retaining media and runtime states', () => {
  const output = prune(`
    :root { --accent: gold }
    .other-page { color: red }
    .card, .unused { color: gold }
    @media (max-width: 600px) { .card.open { display: grid } }
    @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
  `, '/assets/css/site.css', new Set(['card', 'open']));
  assert.ok(!output.includes('.other-page'));
  assert.ok(!output.includes('.unused'));
  for (const value of [':root', '.card', '.card.open', '@media', '@keyframes']) assert.ok(output.includes(value), value);
});

test('never prune complex pseudo, escaped, or attribute selectors speculatively', () => {
  const css = '.card:not(.hidden), :is(.unknown, .card), [data-state="open"] .other, .escaped\\:name { color: gold }';
  assert.equal(prune(css, '/assets/css/site.css', new Set()), css);
});

test('resolve relative asset URLs from the original stylesheet, not its hashed location', () => {
  const output = prune('.card{background:url(../images/hero.webp?v=2);mask:url("/assets/icon.svg");border-image:url(data:image/png;base64,AAAA)}', '/assets/css/site.css?v=1', new Set(['card']));
  assert.ok(output.includes('url("/assets/images/hero.webp?v=2")'));
  assert.ok(output.includes('url("/assets/icon.svg")'));
  assert.ok(output.includes('url(data:image/png;base64,AAAA)'));
});
