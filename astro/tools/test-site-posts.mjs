// /social/posts/ (worker/src/site-posts.js and src/pages/social/posts.astro): only Sammy's site posts
// whose time has come, never NSFW, everything escaped, rendered into that page alone; and the
// birthday wall flag (site-settings.js age-gate) is on by default and written into every page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POSTS_PATH, renderPost, shownPosts, sitePostsPlan } from '../worker/src/site-posts.js';
import { POSTS_KEY } from '../worker/src/feeder.js';
import { localInstant } from '../worker/src/autopost-rules.js';
import { FLAGS, exposedFlags, settingsPagePlan } from '../worker/src/site-settings.js';
import { isIndexablePath } from '../worker/src/site-paths.js';

const NOW = Date.parse('2027-01-05T02:05:00Z');
const kv = (posts) => ({get: async (key) => (key === POSTS_KEY ? JSON.stringify(posts) : null)});
const post = (id, extra = {}) => ({id, text: `post ${id}`, site: true, nsfw: false, status: 'sent', createdAt: '2027-01-04T12:00:00.000Z', hashtags: [], ...extra});

test('only site posts whose time has come are shown, newest first, never NSFW or deleted', () => {
  const posts = [post('a'), post('b', {at: '2027-01-04T20:00'}), post('later', {at: '2027-01-06T09:00'}), post('lewd', {nsfw: true}), post('gone', {status: 'deleted'}), post('elsewhere', {site: false})];
  assert.deepEqual(shownPosts(posts, NOW, localInstant).map((item) => item.id), ['b', 'a']);
});

test('a post is escaped, its links and image are https only, and its hashtags are clean', () => {
  const html = renderPost({...post('x'), shownAt: NOW, title: '<script>', text: 'hi <img src=x onerror=alert(1)>\nsee https://example.com/a.', image: 'javascript:alert(1)', url: 'https://www.example.com/page', hashtags: ['furry', '<b>']});
  assert.ok(!html.includes('<script>') && !html.includes('<img src=x'), html);
  assert.match(html, /<a href="https:\/\/example\.com\/a" rel="noopener nofollow ugc">example\.com\/a<\/a>\./);
  assert.match(html, /<br>/);
  assert.ok(!html.includes('javascript:'));
  assert.match(html, /example\.com ↗/);
  assert.match(html, /#furry/);
  assert.ok(!html.includes('#&lt;b'));
  const pictured = renderPost({...post('y'), shownAt: NOW, image: 'https://akasammythepuppy.me/media/abc', imageAlt: 'A "pink" puppy'});
  assert.match(pictured, /<img src="https:\/\/akasammythepuppy\.me\/media\/abc" alt="A &quot;pink&quot; puppy" loading="lazy"/);
});

test('the posts are rendered into /social/posts/ only, which is built with the container and excluded from search', async () => {
  const env = {FEEDS: kv([post('a')])};
  const plan = await sitePostsPlan(env, POSTS_PATH, NOW, localInstant);
  assert.equal(plan.rewrites[0][0], '[data-site-posts]');
  assert.match(plan.rewrites[0][1].html, /post a/);
  assert.equal(plan.rewrites[1][1].text, '1 post, newest first.');
  assert.equal(await sitePostsPlan(env, '/social/', NOW, localInstant), null);
  assert.equal(await sitePostsPlan({FEEDS: kv([post('lewd', {nsfw: true})])}, POSTS_PATH, NOW, localInstant), null, 'nothing to show leaves the built page');
  const page = await readFile(new URL('../src/pages/social/posts.astro', import.meta.url), 'utf8');
  assert.match(page, /data-site-posts>/);
  assert.match(page, /data-site-posts-count>/);
  assert.equal(isIndexablePath(POSTS_PATH), false);
});

test('the birthday wall is on unless the console turns it off, and pages stay as built until then', async () => {
  const flag = FLAGS.find((entry) => entry.key === 'age-gate-off');
  assert.deepEqual([flag?.default, flag?.exposed], [false, true]);
  assert.ok(!exposedFlags({}).includes('age-gate-off'));
  assert.equal(await settingsPagePlan({flags: {}}, '/about/'), null, 'nothing saved: the built page, untouched');
  const plan = await settingsPagePlan({flags: {'age-gate-off': true}}, '/about/');
  assert.ok(plan.rewrites.some(([selector, content]) => selector === 'html' && content.attrs['data-flags'].split(' ').includes('age-gate-off')));
  const script = await readFile(new URL('../public/assets/js/site-v18.js', import.meta.url), 'utf8');
  assert.match(script, /includes\('age-gate-off'\)/);
  assert.match(script, /sessionStorage/);
  assert.ok(!/localStorage|document\.cookie|fetch\(/.test(script.slice(script.indexOf('The birthday wall'))), 'the date never leaves the browser and nothing outlives the session');
  const minified = await readFile(new URL('../public/assets/js/site-v18.min.js', import.meta.url), 'utf8');
  assert.match(minified, /age-gate-off/, 'the minified script is regenerated');
});
