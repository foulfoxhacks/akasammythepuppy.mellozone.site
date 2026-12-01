// Reading RSS, Atom and JSON feeds, and turning a post's HTML into Markdown for the editor.

import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, fetchFeed, htmlToMarkdown, parseFeed, importedEntry } from '../worker/src/feed-import.js';

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>Sammy &amp; Co</title>
<item>
  <title><![CDATA[My <b>first</b> post]]></title>
  <link>https://blog.example/first</link>
  <pubDate>Mon, 03 Nov 2026 18:30:00 GMT</pubDate>
  <category>streaming</category><category>VRChat</category><category>streaming</category>
  <description>Short &amp; sweet.</description>
  <content:encoded><![CDATA[<h1>Hello</h1><p>Some <strong>bold</strong> and a <a href="/about">link</a>.</p><script>alert(1)</script><ul><li>One</li><li>Two</li></ul><pre><code>const x = 1 &lt; 2;</code></pre><img src="/pic.png" alt="A pic"><a href="javascript:alert(1)">bad</a>]]></content:encoded>
</item>
</channel></rss>`;

test('RSS items come out with their title, link, date, summary and de-duplicated topics', () => {
  const feed = parseFeed(RSS);
  assert.equal(feed.format, 'RSS');
  assert.equal(feed.title, 'Sammy & Co');
  const [item] = feed.items;
  assert.equal(item.title, 'My first post', 'markup in a title is dropped');
  assert.equal(item.link, 'https://blog.example/first');
  assert.equal(item.date, '2026-11-03T18:30:00.000Z');
  assert.equal(item.summary, 'Short & sweet.');
  assert.deepEqual(item.categories, ['streaming', 'VRChat']);
});

test('Atom and JSON Feed work too, and anything else says it isn’t a feed', () => {
  const atom = parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom blog</title><entry><title>Atom post</title><link rel="edit" href="https://a.example/edit"/><link rel="alternate" href="https://a.example/p"/><published>2026-10-01T10:00:00Z</published><category term="furry"/><content type="html">&lt;p&gt;Hi there&lt;/p&gt;</content></entry></feed>');
  assert.equal(atom.format, 'Atom');
  assert.deepEqual([atom.title, atom.items[0].title, atom.items[0].link, atom.items[0].categories], ['Atom blog', 'Atom post', 'https://a.example/p', ['furry']]);
  assert.equal(htmlToMarkdown(atom.items[0].html), 'Hi there\n');

  const json = parseFeed(JSON.stringify({version: 'https://jsonfeed.org/version/1.1', title: 'JSON blog', items: [{url: 'https://j.example/1', title: 'JSON post', content_text: 'Line one <b>\n\nLine two', tags: ['a', 'b', 'c']}]}));
  assert.equal(json.format, 'JSON Feed');
  assert.equal(htmlToMarkdown(json.items[0].html), 'Line one <b>\n\nLine two\n', 'plain text stays plain text');

  assert.match(parseFeed('<html><body>Not a feed</body></html>').error, /didn’t return an RSS, Atom or JSON feed/);
  assert.match(parseFeed('{"name": "not a feed"}').error, /isn’t a JSON Feed/);
});

test('a post becomes Markdown the site can publish: no second H1, no scripts, only web links', () => {
  const markdown = htmlToMarkdown(parseFeed(RSS).items[0].html, 'https://blog.example/first');
  assert.equal(markdown, [
    '## Hello', '',
    'Some **bold** and a [link](https://blog.example/about).', '',
    '- One', '- Two', '',
    '```', 'const x = 1 < 2;', '```', '',
    '![A pic](https://blog.example/pic.png)bad', ''
  ].join('\n'));
  assert.doesNotMatch(markdown, /^# /m);
  assert.doesNotMatch(markdown, /alert|script|javascript:/);
});

test('entities decode, including numeric ones, and unknown ones are left alone', () => {
  assert.equal(decodeEntities('&amp; &lt;b&gt; &#8217; &#x1F98A; &rsquo; &bogus;'), '& <b> ’ 🦊 ’ &bogus;');
});

test('an imported post starts with its date, topics and a line saying where it came from', () => {
  const [item] = parseFeed(RSS).items;
  const entry = importedEntry(item, {today: '2026-11-10', markdown: 'Body.\n'});
  assert.equal(entry.date, '2026-11-03');
  assert.equal(entry.keywords, 'streaming\nVRChat');
  assert.equal(entry.source, 'https://blog.example/first');
  assert.equal(entry.body, 'Body.\n\n---\n\n*Originally published at [blog.example](https://blog.example/first) on November 3, 2026.*\n');
  assert.equal(importedEntry({...item, date: null, summary: 'x '.repeat(400)}, {today: '2026-11-10', markdown: ''}).summary.length <= 300, true);
});

test('only https feeds are fetched, and a failure is said plainly', async () => {
  assert.match((await fetchFeed('http://blog.example/feed')).error, /Only https/);
  assert.match((await fetchFeed('not an address')).error, /full address/);
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('gone', {status: 410});
    assert.match((await fetchFeed('https://blog.example/feed')).error, /HTTP 410/);
    globalThis.fetch = async () => { throw new TypeError('down'); };
    assert.match((await fetchFeed('https://blog.example/feed')).error, /couldn’t be reached/);
    globalThis.fetch = async () => new Response(RSS, {headers: {'content-type': 'application/rss+xml'}});
    const feed = await fetchFeed('https://blog.example/feed');
    assert.equal(feed.items.length, 1);
    assert.equal(feed.url, 'https://blog.example/feed');
  } finally {
    globalThis.fetch = previous;
  }
});

test('a feed address goes through the guarded client: private targets, redirects to them and oversized bodies are refused', async () => {
  const previous = globalThis.fetch;
  const asked = [];
  try {
    globalThis.fetch = async (input) => { asked.push(String(input instanceof Request ? input.url : input)); return new Response(RSS); };
    for (const address of ['https://127.0.0.1/feed', 'https://10.1.2.3/feed', 'https://169.254.169.254/latest/meta-data/', 'https://[::1]/feed']) {
      assert.match((await fetchFeed(address)).error, /can’t be imported from/, address);
    }
    assert.deepEqual(asked, [], 'a blocked address is never requested');

    globalThis.fetch = async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      asked.push(url);
      return url.includes('blog.example') ? new Response(null, {status: 302, headers: {location: 'https://169.254.169.254/latest/meta-data/'}}) : new Response('secret');
    };
    assert.match((await fetchFeed('https://blog.example/feed')).error, /can’t be imported from|couldn’t be reached/);
    assert.ok(!asked.some((url) => url.includes('169.254')), 'the redirect target is checked before it is requested');

    // A body with no content-length that keeps going: reading stops at the limit instead of buffering it all.
    let sent = 0;
    globalThis.fetch = async () => new Response(new ReadableStream({
      pull(controller) {
        if (sent > 5_000_000) { controller.close(); return; }
        sent += 65536;
        controller.enqueue(new Uint8Array(65536).fill(65));
      }
    }));
    assert.match((await fetchFeed('https://blog.example/huge')).error, /too large/);
    assert.ok(sent < 3_000_000, `stopped reading after ${sent} bytes`);
  } finally {
    globalThis.fetch = previous;
  }
});

test('imported headings start at ## and keep their depth, whatever level the source used', () => {
  const levels = (html) => htmlToMarkdown(html).split('\n').filter((line) => line.startsWith('#')).map((line) => line.split(' ')[0]);
  assert.deepEqual(levels('<h3>A</h3><p>x</p><h4>B</h4><h3>C</h3>'), ['##', '###', '##'], 'h3 sections under the title become ##');
  assert.deepEqual(levels('<h1>A</h1><h2>B</h2>'), ['##', '###']);
  assert.deepEqual(levels('<p>No headings</p>'), []);
});
