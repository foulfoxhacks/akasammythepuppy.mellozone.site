// The video archive behind /social/videos/<slug>/ and /video-sitemap.xml: how posts merge into one
// entry per video, what the site clock commits, and what the sitemap says about each video.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mergeVideos, cleanCaption, embedUrl, cleanUrl, matchKey } from '../worker/src/video-archive.js';
import { archiveVideos } from '../worker/src/social-feed.js';
import { videoSitemapEntries } from './video-sitemap.mjs';
import inventory from '../src/data/search-inventory.json' with {type:'json'};
import { curatedArchive, curatedVideo, archiveNoindex } from '../src/lib/search-inventory.mjs';

const post = (platform, id, text, published, extra = {}) => ({ platform, id, kind: 'video', title: text, text, url: platform === 'youtube' ? `https://www.youtube.com/shorts/${id}` : `https://www.tiktok.com/@akasammythepuppy/video/${id}?utm_campaign=tt4d_open_api&utm_source=x`, published, ...extra });
const xml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

test('captions lose their hashtags, even ones stuck to a word', () => {
  assert.equal(cleanCaption('my avatar does the trend ✨#shorts #vrchat'), 'my avatar does the trend ✨');
  assert.equal(matchKey('wee-woo literally get out the way#viral'), matchKey('wee-woo literally get out the way #viral #meme'));
});

test('players and addresses', () => {
  assert.equal(embedUrl('youtube', 'wNDe5u1FboU'), 'https://www.youtube-nocookie.com/embed/wNDe5u1FboU');
  assert.equal(embedUrl('tiktok', '7723026892906908942'), 'https://www.tiktok.com/embed/v2/7723026892906908942');
  assert.equal(embedUrl('instagram', 'x', 'https://www.instagram.com/reel/DAbc123xyz/'), 'https://www.instagram.com/reel/DAbc123xyz/embed');
  assert.equal(embedUrl('youtube', '<script>'), null);
  assert.equal(cleanUrl('https://www.tiktok.com/@a/video/1?utm_campaign=x&utm_source=y'), 'https://www.tiktok.com/@a/video/1');
});

test('one video posted on two platforms is one entry; different videos stay apart', () => {
  const { archive, started } = mergeVideos({ videos: [] }, [
    post('tiktok', '7717380696075013390', 'wee-woo literally get out the way #viral', '2026-12-09T21:00:00Z'),
    post('youtube', 'd2c_SAjOZdk', 'wee-woo literally get out the way#viral #firetruck', '2026-12-09T20:34:44Z'),
    post('tiktok', '7719234454115421470', 'I want a hamburger please sir… A HAMBURGER!', '2026-12-14T18:00:00Z'),
    { platform: 'bluesky', id: 'b1', kind: 'post', text: 'not a video', published: '2026-12-10T00:00:00Z', url: 'https://bsky.app/x' }
  ]);
  assert.equal(archive.videos.length, 2);
  assert.equal(started.length, 2);
  const weeWoo = archive.videos.find((video) => video.slug.startsWith('wee-woo'));
  assert.deepEqual(weeWoo.posts.map((p) => p.platform), ['youtube', 'tiktok'], 'YouTube’s player first');
  assert.equal(weeWoo.published, '2026-12-09T20:34:44Z', 'the earliest post dates the video');
  assert.ok(!weeWoo.posts[1].url.includes('utm_'), 'tracking parameters are dropped');
});

test('nothing leaves the archive when it leaves the feed, apart from hidden posts, and slugs never change', () => {
  const first = mergeVideos({ videos: [] }, [post('tiktok', '1111111111', 'A video', '2026-12-01T00:00:00Z')]).archive;
  const again = mergeVideos(first, [post('tiktok', '2222222222', 'A video', '2026-12-20T00:00:00Z')]).archive;
  assert.equal(again.videos.length, 2, 'the same caption a month later is a new video');
  assert.notEqual(again.videos[0].slug, again.videos[1].slug);
  assert.ok(again.videos.some((video) => video.slug === first.videos[0].slug));
  const hidden = mergeVideos(again, [], { hidden: new Set(['tiktok:1111111111']) }).archive;
  assert.equal(hidden.videos.length, 1);
});

test('the site clock commits the archive and a thumbnail for a new video, and nothing when it has none', async () => {
  const chosen = [post('youtube', 'wNDe5u1FboU', 'my vrchat avatar #vrchat', '2026-12-25T13:48:56Z')];
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 90, 0, 160]);
  const result = await archiveVideos('{"videos":[]}', chosen, new Map([['youtube:wNDe5u1FboU', 'https://i.ytimg.com/x.jpg']]), new Set(), '2026-12-25', { fetchImage: async () => ({ bytes: jpeg, type: 'jpg', hash: 'abc' }) });
  assert.ok(result.changed);
  assert.deepEqual(result.additions.map((a) => a.path), ['astro/public/assets/video-thumbs/youtube-wNDe5u1FboU-abc.jpg', 'astro/src/data/video-archive.json']);
  assert.equal(result.archive.videos[0].thumbnail, '/assets/video-thumbs/youtube-wNDe5u1FboU-abc.jpg');
  const text = JSON.stringify(result.archive);
  const same = await archiveVideos(text, chosen, new Map(), new Set(), '2026-12-26');
  assert.equal(same.changed, false);
  assert.deepEqual(same.additions, []);
});

test('an archived YouTube video with no thumbnail gets YouTube’s poster once it has left the feed', async () => {
  const before = { videos: [{ slug: 'old', title: 'Old', caption: 'Old', tags: [], published: '2026-11-23T09:04:05Z', posts: [{ platform: 'youtube', id: 'Jz4d8DDpVYg', url: 'https://www.youtube.com/shorts/Jz4d8DDpVYg', embed: 'https://www.youtube-nocookie.com/embed/Jz4d8DDpVYg' }] }] };
  const asked = [];
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 1, 104, 1, 224]);
  const result = await archiveVideos(JSON.stringify(before), [], new Map(), new Set(), '2026-12-26', { fetchImage: async (url) => { asked.push(url); return { bytes: jpeg, type: 'jpg', hash: 'def' }; } });
  assert.deepEqual(asked, ['https://i.ytimg.com/vi/Jz4d8DDpVYg/hqdefault.jpg']);
  assert.equal(result.archive.videos[0].thumbnail, '/assets/video-thumbs/youtube-Jz4d8DDpVYg-def.jpg');
});

test('the sitemap lists each video with a thumbnail and a player, in the caption’s words', () => {
  const archive = { videos: [
    { slug: 'a', title: 'A & B', caption: 'A & B #tag', tags: ['tag'], published: '2026-12-01T10:00:00Z', posts: [{ platform: 'youtube', id: 'x', embed: 'https://www.youtube-nocookie.com/embed/aaaaaaaaaaa' }], thumbnail: '/assets/video-thumbs/a.webp' },
    { slug: 'b', title: 'No thumb', caption: '', tags: [], published: '2026-12-01T10:00:00Z', posts: [{ platform: 'tiktok', id: '1', embed: 'https://www.tiktok.com/embed/v2/1' }], thumbnail: null }
  ] };
  const [entry, ...rest] = videoSitemapEntries(archive, xml);
  assert.equal(rest.length, 0, 'a video without a thumbnail is left out');
  for (const tag of ['loc', 'video:thumbnail_loc', 'video:title', 'video:description', 'video:player_loc', 'video:publication_date']) assert.match(entry, new RegExp(`<${tag}>`));
  assert.match(entry, /<video:title>A &amp; B<\/video:title>/);
});

test('the committed archive and video sitemap agree', async () => {
  const archive = JSON.parse(await fs.readFile(new URL('../src/data/video-archive.json', import.meta.url), 'utf8'));
  const sitemap = await fs.readFile(new URL('../public/video-sitemap.xml', import.meta.url), 'utf8');
  const slugs = archive.videos.map((video) => video.slug);
  assert.equal(new Set(slugs).size, slugs.length, 'slugs are unique');
  for (const slug of slugs) assert.match(slug, /^[a-z0-9-]+$/);
  for (const video of archive.videos) {
    if (video.thumbnail) await fs.access(new URL(`../public${video.thumbnail}`, import.meta.url));
    for (const p of video.posts) assert.ok(p.embed === null || /^https:\/\/www\.(youtube-nocookie|tiktok|instagram)\.com\//.test(p.embed));
  }
  const listed = [...sitemap.matchAll(/<loc>https:\/\/akasammythepuppy\.me\/social\/videos\/([^/]+)\/<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(listed, videoSitemapEntries(curatedArchive(archive), xml).map((entry) => entry.match(/videos\/([^/]+)\//)[1]), 'run npm run prebuild to regenerate the video sitemap');
});

test('an image the feed just downloaded is reused, and a fetch of its own respects the run’s budget', async () => {
  const chosen = [post('tiktok', '7723026892906908942', 'one #a', '2026-12-25T00:00:00Z'), post('tiktok', '7719234454115421470', 'two #b', '2026-12-14T00:00:00Z')];
  const remotes = new Map(chosen.map((item) => [`tiktok:${item.id}`, `https://img/${item.id}`]));
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 90, 0, 0, 0, 160]);
  let fetched = 0;
  const result = await archiveVideos('{"videos":[]}', chosen, remotes, new Set(), '2026-12-25', {
    downloaded: new Map([['tiktok:7723026892906908942', { bytes: png, type: 'png', hash: 'h1' }]]),
    budget: 0, fetchImage: async () => { fetched += 1; throw new Error('no fetch expected'); }
  });
  assert.equal(fetched, 0);
  assert.equal(result.archive.videos.filter((video) => video.thumbnail).length, 1);
});

test('search inventory includes only curated videos with a local thumbnail and privacy-enhanced player', async () => {
  const archive = JSON.parse(await fs.readFile(new URL('../src/data/video-archive.json', import.meta.url), 'utf8'));
  const selected = curatedArchive(archive).videos;
  assert.deepEqual(selected.map(v=>v.slug).sort(), Object.keys(inventory.videos).sort(), 'every curated video must exist and be eligible');
  assert.ok(selected.length > 0 && selected.length < archive.videos.length);
  for (const video of archive.videos) {
    const editorial = curatedVideo(video.slug);
    assert.equal(archiveNoindex('/social/videos/' + video.slug + '/'), !editorial);
    if (editorial) {
      assert.ok(selected.includes(video), 'curated video must have a thumbnail and eligible player');
      assert.ok(editorial.context && editorial.related && editorial.label);
    }
  }
  assert.equal(archiveNoindex('/social/posts/'), true);
  assert.equal(archiveNoindex('/changelog/'), false);
  assert.equal(archiveNoindex('/changelog/not-reviewed/'), true);
  assert.equal(archiveNoindex('/blog/an-article/'), false);
});


test('a distinctive expanded cross-platform caption within two hours merges, but a similar topic does not', () => {
  const {archive} = mergeVideos({videos:[]}, [
    post('youtube','Jz4d8DDpVYg','Same goals, different methods','2026-11-23T09:04:05Z'),
    post('tiktok','7711286480974384415','Same goals, different methods, but that is what makes it unique.','2026-11-23T08:50:46Z'),
    post('instagram','other','Different goals, different methods','2026-11-23T09:12:00Z')
  ]);
  assert.equal(archive.videos.length,2);
  assert.equal(archive.videos.find(v=>v.posts.length===2).posts.length,2);
});
