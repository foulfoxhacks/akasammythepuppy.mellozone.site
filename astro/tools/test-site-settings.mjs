// Site controls from the admin panel, and IndexNow: the parts that don't need a browser or a build.
// The pages they change are tested in Miniflare by tools/test-feed-pages.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AD_PLACES, DEFAULTS, adHtml, announcementHtml, readAds, readAnnouncement, readSettings, readVerification, safeLink, saveSetting, settingsPagePlan, verificationHtml
} from '../worker/src/site-settings.js';
import { mergePlans, serveStaticPage } from '../worker/src/feed-pages.js';
import { guestbookRequest } from '../worker/src/guestbook.js';
import { INDEXNOW_KEY, changedSince, submitChanged } from '../worker/src/indexnow.js';

const SITE = 'https://akasammythepuppy.me';

// The two statements site-settings.js runs, against a Map.
function settingsDb(rows = {}) {
  const store = new Map(Object.entries(rows).map(([key, value]) => [key, JSON.stringify(value)]));
  let reads = 0;
  return {
    store,
    get reads() { return reads; },
    prepare(sql) {
      let bound = [];
      const statement = {
        bind: (...values) => { bound = values; return statement; },
        all: async () => {
          if (!/FROM settings/.test(sql)) throw new Error(`unexpected query: ${sql}`);
          reads += 1;
          return {results: [...store].map(([key, value]) => ({key, value}))};
        },
        run: async () => {
          if (!/INSERT INTO settings/.test(sql)) throw new Error(`unexpected statement: ${sql}`);
          store.set(bound[0], bound[1]);
          return {success: true};
        }
      };
      return statement;
    }
  };
}

const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

test('with no database or no saved rows, the site runs on its defaults', async () => {
  assert.deepEqual(await readSettings({}), DEFAULTS);
  assert.deepEqual(await readSettings({SITE_DB: settingsDb()}), DEFAULTS);
  const broken = {SITE_DB: {prepare: () => { throw new Error('no such table: settings'); }}};
  assert.deepEqual(await readSettings(broken), DEFAULTS);
});

test('saved settings sit on top of the defaults, and a save is seen straight away', async () => {
  const db = settingsDb({guestbook: {open: false}, unknown: {x: 1}});
  const env = {SITE_DB: db};
  const first = await readSettings(env);
  assert.equal(first.guestbook.open, false);
  assert.equal('unknown' in first, false, 'a row the code doesn’t know is ignored');
  await readSettings(env);
  assert.equal(db.reads, 1, 'a second read within the cache window doesn’t touch the database');
  await saveSetting(env, 'guestbook', {open: true});
  assert.equal((await readSettings(env)).guestbook.open, true, 'saving clears this isolate’s cache');
});

test('links are a path on this site or an https address, nothing else', () => {
  assert.equal(safeLink(''), '');
  assert.equal(safeLink('/live/'), '/live/');
  assert.equal(safeLink('https://www.twitch.tv/akasammythepuppy'), 'https://www.twitch.tv/akasammythepuppy');
  for (const bad of ['javascript:alert(1)', '//evil.example/', 'http://example.com/', 'data:text/html,hi', '/a" onmouseover="x', 'live']) {
    assert.equal(safeLink(bad), null, bad);
  }
});

test('an announcement is checked before it is saved', () => {
  const ok = readAnnouncement(form({on: '1', message: '  Live   tonight at 8!  ', link: '/live/', linkText: 'Watch'}));
  assert.deepEqual(ok, {value: {on: true, message: 'Live tonight at 8!', link: '/live/', linkText: 'Watch'}});
  const cases = [
    [{on: '1', message: ''}, /Write a message/],
    [{message: 'x'.repeat(201)}, /200 characters/],
    [{message: 'Hi', link: 'javascript:alert(1)', linkText: 'Go'}, /path on this site/],
    [{message: 'Hi', link: '/live/'}, /Give the link some text/],
    [{message: 'Hi', linkText: 'Go'}, /Add the address/]
  ];
  for (const [fields, message] of cases) assert.match(readAnnouncement(form(fields)).error, message, JSON.stringify(fields));
  assert.deepEqual(readAnnouncement(form({message: 'Saved for later'})).value.on, false, 'a message can be kept while hidden');
});

test('the banner shows only when it is on, and everything in it is escaped', () => {
  assert.equal(announcementHtml(DEFAULTS.announcement), '');
  assert.equal(announcementHtml({on: true, message: ''}), '');
  const html = announcementHtml({on: true, message: '<img src=x onerror=alert(1)> & friends', link: '/live/', linkText: '<b>Watch</b>'});
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; friends/);
  assert.match(html, /role="region" aria-label="Announcement" lang="en"/);
  assert.match(html, /<a href="\/live\/"/);
  const tampered = announcementHtml({on: true, message: 'Hi', link: 'javascript:alert(1)', linkText: 'Go'});
  assert.doesNotMatch(tampered, /<a /, 'a bad link stored by any route is dropped when shown');
});

test('a page is left exactly as built unless a setting changes it', async () => {
  assert.equal(await settingsPagePlan(DEFAULTS, '/about/'), null);
  const closed = {...DEFAULTS, guestbook: {open: false}};
  assert.equal(await settingsPagePlan(closed, '/about/'), null, 'closing the guestbook changes only the guestbook page');
  const guestbook = await settingsPagePlan(closed, '/guestbook/');
  assert.deepEqual(guestbook.rewrites.map(([selector, content]) => [selector, Object.keys(content)[0]]), [['[data-guestbook-form]', 'replace']]);

  const on = {...DEFAULTS, announcement: {on: true, message: 'Live tonight', link: '', linkText: ''}};
  const plan = await settingsPagePlan(on, '/about/');
  assert.equal(plan.rewrites[0][0], '#main-content');
  assert.match(plan.rewrites[0][1].prepend, /Live tonight/);
  assert.match(plan.tag, /^s[0-9a-f]{12}$/);
  assert.equal((await settingsPagePlan(on, '/work/')).tag, plan.tag, 'the same settings give the same tag');
  const changed = await settingsPagePlan({...on, announcement: {...on.announcement, message: 'Live now'}}, '/about/');
  assert.notEqual(changed.tag, plan.tag, 'a new message gives a new tag, so browsers fetch the new page');
});

test('feed and settings plans combine into one set of rewrites and one ETag tag', () => {
  assert.equal(mergePlans(null, null), null);
  assert.deepEqual(mergePlans({rewrites: [['a', {}]], tag: 'f1'}, null), {rewrites: [['a', {}]], tag: 'f1'});
  assert.deepEqual(mergePlans({rewrites: [['a', {}]], tag: 'f1'}, {rewrites: [['b', {}]], tag: 's2'}), {rewrites: [['a', {}], ['b', {}]], tag: 'f1.s2'});
});

test('a closed guestbook turns new messages away before the bot check', async () => {
  const env = {SITE_ORIGIN: SITE, TURNSTILE_SECRET_KEY: 'secret', SITE_DB: settingsDb({guestbook: {open: false}})};
  const response = await guestbookRequest(new Request(`${SITE}/api/guestbook`, {
    method: 'POST',
    headers: {origin: SITE, 'content-type': 'application/json'},
    body: JSON.stringify({name: 'Rusty', message: 'Hi!', ageConfirmed: true, token: 'x'})
  }), env);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {error: 'guestbook_closed'});
  const client = await fs.readFile(new URL('../public/assets/js/guestbook.js', import.meta.url), 'utf8');
  assert.match(client, /guestbook_closed: '/, 'the page says why, not just that it failed');
});

test('IndexNow uses the key whose file the site serves, in both the Worker and the script', async () => {
  const file = await fs.readFile(new URL(`../public/${INDEXNOW_KEY}.txt`, import.meta.url), 'utf8');
  assert.equal(file.trim(), INDEXNOW_KEY, 'the key file holds the key');
  const script = await fs.readFile(new URL('./submit-indexnow.mjs', import.meta.url), 'utf8');
  assert.equal(script.match(/const KEY='([0-9a-f]+)'/)?.[1], INDEXNOW_KEY, 'tools/submit-indexnow.mjs submits with the same key');
});

test('IndexNow sends only sitemap pages changed within the chosen days', async () => {
  const now = Date.parse('2026-11-10T12:00:00Z');
  const sitemap = `<urlset>
<url><loc>${SITE}/</loc><lastmod>2026-11-10</lastmod></url>
<url><loc>${SITE}/about/</loc><lastmod>2026-11-05</lastmod></url>
<url><loc>${SITE}/work/</loc><lastmod>2026-09-01</lastmod></url>
<url><loc>https://elsewhere.example/</loc><lastmod>2026-11-10</lastmod></url>
</urlset>`;
  assert.deepEqual(changedSince(sitemap, 1, now), [`${SITE}/`]);
  assert.deepEqual(changedSince(sitemap, 7, now), [`${SITE}/`, `${SITE}/about/`]);

  const env = {ASSETS: {fetch: async () => new Response(sitemap)}};
  const previous = globalThis.fetch;
  const sent = [];
  try {
    globalThis.fetch = async (url, init) => { sent.push({url: String(url), body: JSON.parse(init.body)}); return new Response(null, {status: 202}); };
    const result = await submitChanged(env, 7, now);
    assert.equal(result.ok, true);
    assert.match(result.text, /Sent 2 pages .* HTTP 202/);
    assert.equal(sent[0].url, 'https://api.indexnow.org/indexnow');
    assert.deepEqual(sent[0].body, {host: 'akasammythepuppy.me', key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: [`${SITE}/`, `${SITE}/about/`]});

    globalThis.fetch = async () => new Response('forbidden', {status: 403});
    assert.deepEqual(await submitChanged(env, 7, now), {ok: false, text: 'IndexNow answered HTTP 403, so the pages weren’t accepted.'});
    assert.match((await submitChanged(env, 1, Date.parse('2027-01-01'))).text, /No pages changed in the last day/);
  } finally {
    globalThis.fetch = previous;
  }
});

test('verification codes can be pasted bare or as the whole meta tag, and nothing else gets through', () => {
  assert.deepEqual(readVerification(form({google: '<meta name="google-site-verification" content="abc_DEF-123" />', bing: ' 0123456789ABCDEF ', yandex: ''})).value, {google: 'abc_DEF-123', bing: '0123456789ABCDEF'});
  assert.match(readVerification(form({yandex: 'x" onload="alert(1)'})).error, /Yandex Webmaster: a verification code is letters/);
  assert.match(readVerification(form({bing: '<meta name="google-site-verification" content="x">'})).error, /that tag is for google-site-verification, not msvalidate\.01/);
  assert.match(readVerification(form({pinterest: '<meta name="p:domain_verify">'})).error, /no content=/);
  assert.equal(verificationHtml({google: 'abc', bing: 'x" onload="y'}), '<meta name="google-site-verification" content="abc">', 'a bad code stored by any route is dropped when shown');
});

test('verification tags go on the home page only', async () => {
  const settings = {...DEFAULTS, verification: {google: 'abc', pinterest: 'def'}};
  const home = await settingsPagePlan(settings, '/');
  assert.deepEqual(home.rewrites, [['head', {append: '<meta name="google-site-verification" content="abc"><meta name="p:domain_verify" content="def">'}]]);
  assert.equal(await settingsPagePlan(settings, '/about/'), null);
  assert.notEqual((await settingsPagePlan({...settings, verification: {google: 'abd'}}, '/')).tag, home.tag, 'a new code, a new ETag');
});

test('ad settings take a unit number or the whole ad code, and refuse anything else', () => {
  const form = (entries) => { const data = new FormData(); for (const [key, value] of Object.entries(entries)) data.set(key, value); return data; };
  const code = '<ins class="adsbygoogle" style="display:block" data-ad-client="ca-pub-4474538763713855" data-ad-slot="9876543210" data-ad-format="auto"></ins>';
  assert.deepEqual(readAds(form({ on: '1', client: 'ca-pub-4474538763713855', article: code, list: '' })).value,
    { on: true, client: 'ca-pub-4474538763713855', article: '9876543210', list: '' });
  assert.equal(readAds(form({ client: '<script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4474538763713855">' })).value.client, 'ca-pub-4474538763713855');
  assert.match(readAds(form({ client: 'pub-123' })).error, /ca-pub-/);
  assert.match(readAds(form({ client: 'ca-pub-4474538763713855', article: '12ab"><script>' })).error, /ad unit/);
  assert.match(readAds(form({ on: '1', client: 'ca-pub-4474538763713855' })).error, /at least one ad unit/);
  assert.equal(DEFAULTS.ads.on, false, 'ads start off');
  assert.deepEqual(AD_PLACES.map(({ key }) => key), ['article', 'list']);
});

test('an ad space is hidden, labelled, and empty when ads are off or the place has no unit', () => {
  const ads = { on: true, client: 'ca-pub-4474538763713855', article: '1234567890', list: '' };
  assert.match(adHtml(ads, 'article'), /^<aside class="ad-slot" aria-label="Advertisement" data-ad-box hidden/);
  assert.equal(adHtml(ads, 'list'), '');
  assert.equal(adHtml({ ...ads, on: false }, 'article'), '');
  assert.equal(adHtml({ ...ads, client: 'ca-pub-1"><b>' }, 'article'), '');
});

test('ads are planned for blog and changelog pages only', async () => {
  const settings = { ...DEFAULTS, ads: { on: true, client: 'ca-pub-4474538763713855', article: '1234567890', list: '2345678901' } };
  for (const pathname of ['/blog/', '/blog/back-to-streaming/', '/changelog/', '/changelog/admin-suite/']) {
    assert.ok((await settingsPagePlan(settings, pathname))?.rewrites.some(([selector]) => selector.startsWith('[data-ad-place=')), pathname);
  }
  for (const pathname of ['/', '/about/', '/live/', '/es/about/']) assert.equal(await settingsPagePlan(settings, pathname), null, pathname);
});

test('manual IndexNow submissions honor and set the existing scheduled-job cooldown', async () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const store = new Map();
  const env = {ASSETS:{fetch:async () => new Response('<urlset><url><loc>'+SITE+'/</loc><lastmod>2026-12-07</lastmod></url></urlset>')},
    FEEDS:{get:async key=>store.get(key)??null,put:async (key,value)=>store.set(key,value)}};
  const previous = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {calls++; return new Response(null,{status:429});};
    assert.match((await submitChanged(env,7,now)).text,/Pause submissions for 24 hours/);
    assert.equal(store.get('jobs:indexnow:paused-until'),String(now+86400000));
    assert.match((await submitChanged(env,7,now+1000)).text,/Wait until/);
    assert.equal(calls,1);
  } finally {globalThis.fetch=previous;}
});


test('deployment IndexNow dry run permits more than ten changed URLs without network submission', () => {
  // Twelve real pages: an entry with no file is no longer announced (tools/test-indexnow-addresses.mjs).
  const changed = ['about','work','community','schedule','connect','live','privacy','terms','trust','conduct','avatars','guestbook'].map((name)=>`astro/src/page-source/${name}.html`).join(',');
  const output = execFileSync(process.execPath,[fileURLToPath(new URL('./submit-indexnow.mjs',import.meta.url))],{
    encoding:'utf8',env:{...process.env,INDEXNOW_CHANGED_FILES:changed,INDEXNOW_DRY_RUN:'1',INDEXNOW_FORCE_BASELINE:'0',INDEXNOW_BYPASS_PAUSE:'1'}
  });
  assert.match(output,/dry run 12 URL\(s\)/);
  assert.match(output,/\/guestbook\//);
});
test('static HTML fallback ETag hashes bytes and honors conditional GET and HEAD', async () => {
  let html = '<html>first</html>';
  const env={ASSETS:{fetch:async request=>new URL(request.url).pathname.endsWith('build-validators.json') ? Response.json({lastModified:'Sun, 27 Dec 2026 12:00:00 GMT'}) : new Response(html,{headers:{'content-type':'text/html'}})}};
  const first=await serveStaticPage(new Request(SITE+'/about/'),env);
  const etag=first.headers.get('etag');
  assert.match(etag,/^"[a-f0-9]{64}"$/);
  assert.equal(first.headers.get('last-modified'),'Sun, 27 Dec 2026 12:00:00 GMT');
  await first.text();
  for(const method of ['GET','HEAD']){
    const res=await serveStaticPage(new Request(SITE+'/about/',{method,headers:{'if-none-match':etag}}),env);
    assert.equal(res.status,304);
    assert.equal(res.headers.get('etag'),etag);
    assert.equal(await res.text(),'');
  }
  html='<html>changed</html>';
  const next=await serveStaticPage(new Request(SITE+'/about/',{headers:{'if-none-match':etag}}),env);
  assert.equal(next.status,200);
  assert.notEqual(next.headers.get('etag'),etag);
  await next.text();
});
