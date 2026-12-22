// The GitHub sync keeps release data as published: no file is listed without its download
// address, a checksum is GitHub's own digest or nothing, drafts and pull requests are left out,
// and a repository GitHub does not answer for is recorded as unavailable.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issue, release, repoPath } from './sync-github-projects.mjs';

const digest = 'a'.repeat(64);

test('repository URLs become owner/name, anything else is refused', () => {
  assert.equal(repoPath('https://github.com/foulfoxhacks/SDRNova-T25'), 'foulfoxhacks/SDRNova-T25');
  assert.equal(repoPath('https://github.com/foulfoxhacks/x.git'), 'foulfoxhacks/x');
  assert.equal(repoPath('https://example.com/foulfoxhacks/x'), null);
});

test('a release keeps its channel, assets and checksums as published', () => {
  const result = release({
    tag_name: 'v1.0.0',
    name: '  ',
    html_url: 'https://github.com/o/r/releases/tag/v1.0.0',
    prerelease: true,
    published_at: '2026-11-03T14:25:02Z',
    body: `Notes\r\nSHA-256: ${digest}`,
    assets: [
      { name: 'app.apk', size: 10, state: 'uploaded', browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/app.apk', digest: `sha256:${digest}` },
      { name: 'other.zip', size: 5, browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/other.zip', digest: null },
      { name: 'pending.zip', size: 5, state: 'starter', browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/pending.zip' },
      { name: 'elsewhere.zip', size: 5, browser_download_url: 'https://example.com/elsewhere.zip' },
      { name: 'nourl.zip', size: 5 }
    ]
  });
  assert.equal(result.name, 'v1.0.0', 'an empty name falls back to the tag');
  assert.equal(result.prerelease, true);
  assert.equal(result.body, `Notes\nSHA-256: ${digest}`);
  assert.deepEqual(result.assets.map((asset) => asset.name), ['app.apk', 'other.zip']);
  assert.equal(result.assets[0].sha256, digest);
  assert.equal(result.assets[0].sha256InNotes, true);
  assert.equal(result.assets[1].sha256, null, 'no digest, no checksum');
  assert.equal(result.assets[1].sha256InNotes, false);
});

test('a release without assets lists none', () => {
  const result = release({ tag_name: 'release', name: 'v1.0.0', html_url: 'https://github.com/o/r/releases/tag/release', prerelease: false, published_at: '2026-05-02T07:55:17Z', body: null });
  assert.deepEqual(result.assets, []);
  assert.equal(result.body, '');
  assert.equal(result.prerelease, false);
});

test('issues keep their number, title, address and label names', () => {
  assert.deepEqual(issue({ number: 3, title: 'Fix', html_url: 'https://github.com/o/r/issues/3', created_at: '2026-01-01T00:00:00Z', labels: [{ name: 'good first issue' }, 'help wanted'] }), {
    number: 3,
    title: 'Fix',
    url: 'https://github.com/o/r/issues/3',
    createdAt: '2026-01-01T00:00:00Z',
    labels: ['good first issue', 'help wanted']
  });
});

// The reading list keeps titles, https addresses and dates from untrusted feeds, and nothing else.
import { ItemsFile, SourcesFile, bannerOf, pageItem, parseFeed, parseSitemap, selectItems, shareImageOf, text } from './lib/feeds.mjs';
import { readFile } from 'node:fs/promises';

const articles = { id: 'blog', name: 'Example blog', site: 'https://example.com/blog/', feed: 'https://example.com/rss.xml', topic: 'web', kind: 'articles', projects: [] };
const releases = { ...articles, id: 'tool', name: 'Tool', kind: 'releases' };

test('an RSS item keeps its title, address and day; markup and entities become plain text', () => {
  const xml = `<rss><channel><title>Feed</title><item>
    <title><![CDATA[Hello &amp; <b>welcome</b>]]></title>
    <link>https://example.com/blog/hello</link>
    <pubDate>Mon, 21 Dec 2026 16:01:34 +0000</pubDate>
    <description><![CDATA[<script>alert(1)</script> Full article text]]></description>
  </item></channel></rss>`;
  assert.deepEqual(parseFeed(xml, articles), [{ source: 'blog', title: 'Hello & welcome', url: 'https://example.com/blog/hello', date: '2026-12-21' }]);
});

test('an Atom entry uses its alternate link, resolved against the site', () => {
  const xml = `<feed><entry><title>Post</title><link rel="self" href="https://example.com/self"/><link rel="alternate" href="/blog/post"/><updated>2026-12-20T10:00:00Z</updated></entry></feed>`;
  assert.equal(parseFeed(xml, articles)[0].url, 'https://example.com/blog/post');
});

test('an entry without an https address or a date is dropped, never guessed', () => {
  const xml = `<rss><item><title>No date</title><link>https://example.com/a</link></item><item><title>Not https</title><link>http://example.com/b</link><pubDate>2026-12-20</pubDate></item><item><title>Script</title><link>javascript:alert(1)</link><pubDate>2026-12-20</pubDate></item></rss>`;
  assert.deepEqual(parseFeed(xml, articles), []);
});

test('release feeds keep stable releases and name a bare version', () => {
  const xml = `<feed>
    <entry><title>v1.2.0</title><link href="https://github.com/o/tool/releases/tag/v1.2.0"/><updated>2026-12-20T00:00:00Z</updated></entry>
    <entry><title>v1.3.0-beta.1</title><link href="https://github.com/o/tool/releases/tag/v1.3.0-beta.1"/><updated>2026-12-21T00:00:00Z</updated></entry>
    <entry><title>Tool 1.1 with a name</title><link href="https://github.com/o/tool/releases/tag/v1.1"/><updated>2026-12-19T00:00:00Z</updated></entry>
  </feed>`;
  assert.deepEqual(parseFeed(xml, releases).map((item) => item.title), ['Tool v1.2.0', 'Tool 1.1 with a name']);
  assert.equal(parseFeed(xml, { ...releases, prereleases: true }).length, 3, 'a source that ships betas keeps them');
});

test('a broad feed can be narrowed to the entries whose title matches', () => {
  const xml = `<rss><item><title>Engineering: how it scales</title><link>https://example.com/1</link><pubDate>2026-12-20</pubDate></item><item><title>Holiday sale</title><link>https://example.com/2</link><pubDate>2026-12-20</pubDate></item></rss>`;
  assert.deepEqual(parseFeed(xml, { ...articles, include: 'engineering' }).map((item) => item.title), ['Engineering: how it scales']);
});

test('the reading list keeps recent entries, a few per source, one per address', () => {
  const item = (source, day, n) => ({ source, title: `${source} ${n}`, url: `https://example.com/${source}/${n}`, date: day });
  const bySource = new Map([
    ['a', [item('a', '2026-12-21', 1), item('a', '2026-12-20', 2), item('a', '2026-12-19', 3), item('a', '2026-01-01', 4)]],
    ['r', [item('r', '2026-12-21', 1), item('r', '2026-12-21', 2), item('r', '2026-12-21', 3)]],
    ['dup', [{ ...item('a', '2026-12-21', 1), source: 'dup' }]],
    ['future', [item('future', '2027-02-01', 1)]]
  ]);
  const chosen = selectItems(bySource, { today: '2026-12-22', perSource: 3, kinds: new Map([['r', 'releases']]) });
  assert.deepEqual(chosen.filter((entry) => entry.source === 'a').length, 3, 'an old entry is left out');
  assert.equal(chosen.filter((entry) => entry.source === 'r').length, 2, 'a release feed keeps two');
  assert.equal(chosen.filter((entry) => entry.source === 'dup').length, 0, 'an address already listed is not listed twice');
  assert.equal(chosen.filter((entry) => entry.source === 'future').length, 0, 'a future date is refused');
});

test('text() never lets markup through, even escaped markup', () => {
  assert.equal(text('&lt;img src=x onerror=alert(1)&gt;Title'), 'Title');
  assert.equal(text('I &lt;3 VRChat'), 'I <3 VRChat');
});

test('the committed source list and reading list pass their schemas, and every source has a known topic', async () => {
  const sources = SourcesFile.parse(JSON.parse(await readFile(new URL('../src/data/feed-sources.json', import.meta.url), 'utf8')));
  const topics = new Set(sources.topics.map((topic) => topic.id));
  for (const source of sources.sources) assert.ok(topics.has(source.topic), `${source.id} has a known topic`);
  const items = ItemsFile.parse(JSON.parse(await readFile(new URL('../src/data/feed-items.json', import.meta.url), 'utf8')));
  const ids = new Set(sources.sources.map((source) => source.id));
  for (const item of items.items) assert.ok(ids.has(item.source), `${item.url} comes from a listed source`);
});

test('a feed entry names its banner by Media RSS, an image enclosure or its first image; a page by its share image', () => {
  const base = 'https://example.com/blog/post';
  assert.equal(bannerOf('<item><media:content url="https://cdn.example.com/a.jpg" medium="image"/></item>', base), 'https://cdn.example.com/a.jpg');
  assert.equal(bannerOf('<item><media:content url="https://cdn.example.com/v.mp4" type="video/mp4"/><enclosure url="/b.png" type="image/png"/></item>', base), 'https://example.com/b.png');
  assert.equal(bannerOf('<item><description>&lt;p&gt;&lt;img src="/c.webp"&gt;</description></item>', base), 'https://example.com/c.webp');
  assert.equal(bannerOf('<item><description>&lt;img src="http://insecure.example.com/d.jpg"&gt;</description></item>', base), null, 'only https');
  assert.equal(bannerOf('<item><title>No picture</title></item>', base), null);
  assert.equal(shareImageOf('<html><head><meta content="https://example.com/og.png" property="og:image"></head><body><img src="/x.png"></body></html>', base), 'https://example.com/og.png');
  assert.equal(shareImageOf('<head><meta name="twitter:image" content="/tw.png"></head>', base), 'https://example.com/tw.png');
  assert.equal(shareImageOf('<head></head><body><meta property="og:image" content="https://example.com/late.png"></body>', base), null, 'only the head counts');
});

test('a written reading list keeps a banner only as a file on this site', () => {
  const item = { source: 'blog', title: 'T', url: 'https://example.com/p', date: '2026-12-22' };
  assert.ok(ItemsFile.safeParse({ polledAt: '2026-12-22', about: 'x', sources: [], items: [{ ...item, image: '/reading/0123456789abcdef.webp', imageWidth: 960, imageHeight: 504 }] }).ok);
  assert.ok(!ItemsFile.safeParse({ polledAt: '2026-12-22', about: 'x', sources: [], items: [{ ...item, image: 'https://cdn.example.com/a.jpg' }] }).ok, 'a remote image address is refused');
});

test('a blog without a feed is read from its sitemap: its own posts, newest first, each from its share tags', () => {
  const source = { id: 'community', name: 'Community', site: 'https://blog.example.com/blog', feed: 'https://blog.example.com/sitemap.xml', topic: 't', kind: 'articles', format: 'sitemap', pathPrefix: '/blog', projects: [] };
  const xml = `<urlset>
    <url><loc>https://blog.example.com/blog</loc></url>
    <url><loc>https://blog.example.com/blog/older</loc><lastmod>2026-08-01T00:00:00Z</lastmod></url>
    <url><loc>https://blog.example.com/blog/newer</loc><lastmod>2026-08-05T00:00:00Z</lastmod></url>
    <url><loc>https://elsewhere.example.com/blog/not-ours</loc><lastmod>2026-09-01</lastmod></url>
    <url><loc>https://blog.example.com/about</loc><lastmod>2026-09-01</lastmod></url>
  </urlset>`;
  const pages = parseSitemap(xml, source);
  assert.deepEqual(pages.map((page) => page.url), ['https://blog.example.com/blog/newer', 'https://blog.example.com/blog/older']);
  const html = '<head><title>Fallback</title><meta property="og:title" content="Safety &amp; you"/><meta property="article:published_time" content="2026-08-04T00:00:00.000Z"/><meta property="og:image" content="https://cdn.example.com/b.jpg"/></head><body>Article text that is never kept.</body>';
  assert.deepEqual(pageItem(html, pages[0], source), { source: 'community', title: 'Safety & you', url: 'https://blog.example.com/blog/newer', date: '2026-08-04', banner: 'https://cdn.example.com/b.jpg' });
  assert.equal(pageItem('<head><title>Only a title</title></head>', { url: 'https://blog.example.com/blog/x', lastmod: '2026-08-02' }, source).date, '2026-08-02', 'the sitemap date stands in');
  assert.equal(pageItem('<head></head>', { url: 'https://blog.example.com/blog/x', lastmod: null }, source), null, 'no title or date: dropped');
});

test('an evergreen source keeps entries past the age limit', () => {
  const old = { source: 'e', title: 'Guide', url: 'https://example.com/g', date: '2026-01-01' };
  assert.equal(selectItems(new Map([['e', [old]]]), { today: '2026-12-22' }).length, 0);
  assert.equal(selectItems(new Map([['e', [old]]]), { today: '2026-12-22', evergreen: new Set(['e']) }).length, 1);
});

import { articleBody } from './lib/article.mjs';
import { ArticlesFile } from './lib/feeds.mjs';

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

test('a full article keeps its text structure and nothing that could run or load', () => {
  const page = `<html><body><nav>Menu</nav><article class="prose" data-x="1">
    <h1>Title</h1>
    <h2 id="safety" style="color:red">Safety <span class="x">first</span></h2>
    <p onclick="alert(1)">${words(90)} <a href="/blog/other" class="link">another guide</a> <a href="javascript:alert(1)">bad</a> <a href="#safety">jump</a></p>
    <script>alert(1)</script><style>p{}</style>
    <img src="https://tracker.example/x.gif" onerror="alert(1)">
    <iframe src="https://evil.example"></iframe>
    <div><ul><li>One <strong>two</strong></li></ul></div>
    <table><tr><td>cell</td></tr></table>
    <h5>Deep</h5>
  </article><footer>Foot</footer></body></html>`;
  const body = articleBody(page, 'https://blog.mellozone.site/blog/guide');
  assert.ok(body && body.words >= 90);
  assert.doesNotMatch(body.html, /script|style|onclick|onerror|iframe|img|class=|id=|javascript:|<h1|Menu|Foot|alert/);
  assert.match(body.html, /<h2>Safety first<\/h2>/);
  assert.match(body.html, /<a href="https:\/\/blog\.mellozone\.site\/blog\/other" rel="noopener">another guide<\/a>/);
  assert.match(body.html, /<a>bad<\/a>/);
  assert.match(body.html, /<a>jump<\/a>/, 'a jump within the source page keeps its text only');
  assert.match(body.html, /<ul><li>One <strong>two<\/strong><\/li><\/ul>/);
  assert.match(body.html, /<table><tr><td>cell<\/td><\/tr><\/table>/);
  assert.match(body.html, /<h4>Deep<\/h4>/);
});

test('a full article drops its own contents list, and a page without an article gives none', () => {
  const page = `<article><h2>Table of Contents</h2><ol><li><a href="#a">A</a><ol><li>B</li></ol></li></ol><h2>A</h2><p>${words(100)}</p></article>`;
  const body = articleBody(page, 'https://mellozone.site/blog/x');
  assert.doesNotMatch(body.html, /Table of Contents|<ol>/);
  assert.match(body.html, /^<h2>A<\/h2>/);
  assert.equal(articleBody(`<main><p>${words(200)}</p></main>`, 'https://mellozone.site/'), null);
  assert.equal(articleBody('<article><p>Too short.</p></article>', 'https://mellozone.site/'), null);
});

test('unclosed and stray tags are balanced', () => {
  const body = articleBody(`<article><p><strong>${words(90)}</p></em><ul><li>x</article>`, 'https://mellozone.site/blog/x');
  assert.equal(body.html, `<p><strong>${words(90)}</strong></p><ul><li>x</li></ul>`);
});

test('only the Mello Zone blogs are copied in full, and the copied articles are in the schema', async () => {
  const { readFile } = await import('node:fs/promises');
  const sources = SourcesFile.parse(JSON.parse(await readFile(new URL('../src/data/feed-sources.json', import.meta.url), 'utf8')));
  const full = sources.sources.filter((source) => source.fullText).map((source) => source.id);
  assert.deepEqual(full.sort(), ['mellozone-blog', 'mellozone-community-blog']);
  const file = ArticlesFile.parse(JSON.parse(await readFile(new URL('../src/data/feed-articles.json', import.meta.url), 'utf8')));
  for (const article of file.articles) assert.match(article.url, /^https:\/\/(blog\.)?mellozone\.site\//);
});
