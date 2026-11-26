// The console's SEO, GEO and AEO scores (tools/page-scores.mjs), from sample pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, pageFacts, scorePage, scoreSummary } from './page-scores.mjs';

const filler = (count) => Array.from({length: count}, (_, index) => `word${index}`).join(' ');
const schema = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const head = ({title = 'A good page title', description = 'A description long enough to say what the page offers to readers.', route = '/guide/', robots = 'index, follow', extra = ''} = {}) =>
  `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="https://akasammythepuppy.me${route}"><meta name="robots" content="${robots}"><meta property="og:image" content="/x.webp"><link rel="alternate" type="text/markdown" href="/guide.md">${extra}</head>`;

const strong = head({extra: schema({'@graph': [
  {'@type': 'Article', datePublished: '2026-11-26', author: {'@type': 'Person', name: 'Sammy', sameAs: ['https://bsky.app/profile/x']}},
  {'@type': 'FAQPage'}, {'@type': 'BreadcrumbList'}, {'@type': 'Person', name: 'Sammy', sameAs: ['https://bsky.app/profile/x']}
]})}) + `<body><main><h1>Guide</h1><p>${filler(30)}</p>
  <h2>What is it?</h2><p>${filler(20)}</p>
  <h2>How do I start?</h2><ol><li>One</li><li>Two</li></ol><p>${filler(500)}</p>
  <h2>Where next?</h2><ul><li><a href="/a/">a</a></li><li><a href="/b/">b</a></li><li><a href="/c/">c</a></li></ul>
  <p>Source: <a href="https://example.org/">example</a></p><img src="/i.webp" alt="A fox"><time datetime="2026-11-26">today</time></main></body></html>`;

test('a page that follows the guidance scores 100 on all three', () => {
  const scores = scorePage(strong, '/guide/');
  for (const kind of ['seo', 'geo', 'aeo']) assert.deepEqual(scores[kind], {score: 100, failed: []}, kind);
});

test('each missing signal costs its weight and names its fix', () => {
  const weak = head({title: 'x'.repeat(70), robots: 'noindex'}) + '<body><main><h1>A</h1><h1>B</h1><h3>skipped</h3><img src="/i.webp"><p>short</p></main></body></html>';
  const scores = scorePage(weak, '/guide/');
  assert.ok(scores.seo.failed.includes('title') && scores.seo.failed.includes('indexable') && scores.seo.failed.includes('one-h1'));
  assert.ok(scores.seo.failed.includes('alt-text') && scores.seo.failed.includes('headings'));
  assert.ok(scores.aeo.failed.includes('questions') && scores.aeo.failed.includes('short-answers'));
  assert.ok(scores.geo.failed.includes('identity'));
  const lost = scores.seo.failed.reduce((sum, id) => sum + CHECKS.seo.find(([check]) => check === id)[1], 0);
  const total = CHECKS.seo.reduce((sum, [, weight]) => sum + weight, 0);
  assert.equal(scores.seo.score, Math.round(((total - lost) / total) * 100));
  assert.ok(CHECKS.seo.concat(CHECKS.geo, CHECKS.aeo).every(([, , , tip]) => tip.length > 20), 'every check has a tip');
});

test('a short answer is 15 to 60 words after a question heading, and only content inside main counts', () => {
  const page = (answer) => head() + `<body><nav><h2>Menu?</h2><p>${filler(20)}</p></nav><main><h1>T</h1><h2>Why?</h2><p>${answer}</p></main></body></html>`;
  assert.equal(pageFacts(page(filler(20)), '/guide/').answered, 1);
  assert.equal(pageFacts(page(filler(80)), '/guide/').answered, 0, 'too long to read out');
  assert.equal(pageFacts(page(filler(5)), '/guide/').answered, 0, 'too short to answer');
  assert.equal(pageFacts(page(filler(20)), '/guide/').questions, 1, 'the nav heading is not counted');
});

test('broken structured data is caught, and the summary averages and buckets the pages', () => {
  const broken = head({extra: '<script type="application/ld+json">{not json</script>'}) + '<body><main><h1>x</h1></main></body></html>';
  assert.ok(scorePage(broken, '/guide/').seo.failed.includes('structured-data'));
  const pages = [{scores: scorePage(strong, '/guide/')}, {scores: scorePage(broken, '/guide/')}, {scores: null}];
  const summary = scoreSummary(pages);
  assert.equal(summary.seo.buckets.reduce((sum, bucket) => sum + bucket.count, 0), 2, 'unscored pages are left out');
  assert.equal(summary.aeo.buckets[0].count, 1);
  assert.ok(summary.geo.common.every((item) => item.pages === 1 && item.tip));
  assert.equal(summary.seo.tips.title, CHECKS.seo[0][3]);
});
