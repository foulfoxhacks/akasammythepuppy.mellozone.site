import test from 'node:test';
import assert from 'node:assert/strict';
import { prune, splitThemes } from './optimize-delivery.mjs';
import { normalizeTrackingPixel } from './tracking-pixel.mjs';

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

test('tracking pixels stay functional but do not masquerade as page images', () => {
  const source = '<img class="tracking-noscript-pixel" height="1" width="1" src="https://www.facebook.com/tr?id=123&amp;ev=PageView&amp;noscript=1" alt="Meta Pixel tracking request" aria-hidden="true">';
  const output = normalizeTrackingPixel(source);
  assert.match(output, /src="https:\/\/www\.facebook\.com\/tr\?id=123&amp;ev=PageView&amp;noscript=1"/);
  assert.match(output, /alt=""/);
  assert.match(output, /aria-hidden="true"/);
  assert.match(output, /role="presentation"/);
  assert.doesNotMatch(output, /Meta Pixel tracking request/);
  const ordinary = '<img class="creator-photo" src="/sammy.webp" alt="Sammy">';
  assert.equal(normalizeTrackingPixel(ordinary), ordinary);
});

test('theme rules leave the page bundle for one sheet per theme, keeping their @media and order', () => {
  const css = '.a{color:red}:root[data-theme=light] .a{color:blue}@media (min-width:40rem){.b{margin:0}:root[data-theme=contrast] .b,.c{color:#fff}}:root[data-theme] .d{color:inherit}:root[data-theme=light] .e{color:green}';
  const { base, themes } = splitThemes(css);
  assert.doesNotMatch(base, /data-theme=(light|contrast)/);
  assert.match(base, /@media \(min-width:40rem\)\{\.b\{margin:0\}\.c\{color:#fff\}\}/);
  assert.match(base, /:root\[data-theme\] \.d/, 'a rule for every theme stays in the bundle');
  assert.equal(themes.light, ':root[data-theme=light] .a{color:blue}:root[data-theme=light] .e{color:green}');
  assert.equal(themes.contrast, '@media (min-width:40rem){:root[data-theme=contrast] .b{color:#fff}}');
});
