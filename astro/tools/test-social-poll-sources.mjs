import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchYouTube, resolveSource, selectFeedItems} from './poll-social-feed.mjs';
import {useFetchForTests} from './lib/http.mjs';

// The poller's per-source decisions are the difference between "a platform is quiet" and "a
// platform silently vanished from the site". Each branch is asserted here rather than inferred
// from a successful run against live credentials.

const item = (platform, published, extra = {}) => ({
  platform,
  id: `${platform}-${published}`,
  url: `https://example.com/${platform}/${published}`,
  published: `${published}T00:00:00.000Z`,
  ...extra
});

test('a successful fetch replaces the cache', () => {
  const fresh = [item('tiktok', '2026-10-02')];
  const state = resolveSource({configured: true, items: fresh}, [item('tiktok', '2026-09-01')]);
  assert.deepEqual(state, {ok: true, configured: true, count: 1, items: fresh});
});

test('an unconfigured source keeps its cached items without being called a failure', () => {
  const cached = [item('instagram', '2026-09-01')];
  const state = resolveSource({configured: false, items: []}, cached);
  assert.deepEqual(state, {ok: true, configured: false, count: 1, items: cached});
});

test('a thrown fetch keeps the cache and reports the reason', () => {
  const cached = [item('tiktok', '2026-09-01')];
  const state = resolveSource({failure: 'access_token_invalid'}, cached);
  assert.equal(state.ok, false);
  assert.equal(state.configured, true);
  assert.deepEqual(state.items, cached);
  assert.match(state.error, /access_token_invalid/);
});

test('an authorized source that returns nothing does not delete the platform', () => {
  // The regression: ok was reported true and the empty list was published, so a scope change or
  // an upstream hiccup removed every card for that platform from the home and Work pages while
  // every check passed.
  const cached = [item('youtube', '2026-09-11'), item('youtube', '2026-09-04')];
  const state = resolveSource({configured: true, items: []}, cached);
  assert.equal(state.ok, false, 'an empty authorized response must be reported as degraded');
  assert.deepEqual(state.items, cached, 'the cached items must survive');
  assert.equal(state.count, 2);
});

test('an account with genuinely nothing in it is not treated as a failure', () => {
  const state = resolveSource({configured: true, items: []}, []);
  assert.deepEqual(state, {ok: true, configured: true, count: 0, items: []});
});

test('every source keeps four slots regardless of who posted most recently', () => {
  const results = {
    bluesky: {items: Array.from({length: 9}, (_, index) => item('bluesky', `2026-10-${String(index + 10)}`))},
    tiktok: {items: [item('tiktok', '2026-08-01'), item('tiktok', '2026-07-01')]},
    youtube: {items: [item('youtube', '2026-06-01')]}
  };
  const selected = selectFeedItems(results, 16);
  const perPlatform = (platform) => selected.filter((entry) => entry.platform === platform).length;
  assert.equal(perPlatform('tiktok'), 2, 'a quiet platform keeps everything it has');
  assert.equal(perPlatform('youtube'), 1);
  assert.ok(perPlatform('bluesky') >= 4, 'a busy platform still fills the remaining capacity');
});

test('full-length uploads reach the feed instead of being discarded', () => {
  // The regression: fetchYouTube required /shorts/ in the link, so an ordinary upload was
  // dropped before it ever reached the feed. A run of full-length videos therefore emptied the
  // YouTube panel while the source reported a successful fetch of zero items. Items are kept
  // newest-first whatever their format, and the Work page section is titled accordingly.
  const results = {
    youtube: {
      items: [
        item('youtube', '2026-10-01', {format: 'upload'}),
        item('youtube', '2026-09-30', {format: 'upload'}),
        item('youtube', '2026-09-20', {format: 'short'}),
        item('youtube', '2026-09-19', {format: 'short'})
      ]
    }
  };
  const kept = selectFeedItems(results, 16).filter((entry) => entry.platform === 'youtube');
  assert.equal(kept.length, 4);
  assert.equal(kept[0].format, 'upload', 'the newest item wins the first card whatever its format');
  assert.deepEqual(kept.map((entry) => entry.published.slice(0, 10)), ['2026-10-01', '2026-09-30', '2026-09-20', '2026-09-19']);
});

test('a YouTube channel that posts no Shorts at all still appears on the site', () => {
  const results = {youtube: {items: [item('youtube', '2026-10-01', {format: 'upload'})]}};
  assert.equal(selectFeedItems(results, 16).length, 1);
});

test('items without a url or a date are dropped, and duplicates are not published twice', () => {
  const duplicate = item('bluesky', '2026-10-01');
  const results = {
    bluesky: {items: [duplicate, {...duplicate}, {platform: 'bluesky', url: 'https://example.com/x'}, {platform: 'bluesky', published: '2026-10-01T00:00:00.000Z'}]}
  };
  assert.equal(selectFeedItems(results, 16).length, 1);
});

test('the feed limit is respected', () => {
  const results = {
    bluesky: {items: Array.from({length: 12}, (_, index) => item('bluesky', `2026-09-${String(index + 10)}`))},
    tiktok: {items: Array.from({length: 12}, (_, index) => item('tiktok', `2026-08-${String(index + 10)}`))}
  };
  assert.equal(selectFeedItems(results, 16).length, 16);
});

// YouTube's Data API is the primary source and its public feed the fallback. The feed answered 404
// or 500 to most polls from late October 2026, so each path is asserted against a stand-in fetch.
const CHANNEL = 'UCug0-yBZw7F7CXfIymeBrYQ';
const KEY = 'test-youtube-key';
const json = (body, status = 200) => new Response(JSON.stringify(body), {status});
const video = (id, snippet = {}) => ({id, snippet: {
  channelId: CHANNEL,
  title: `Title of ${id}`,
  description: `About ${id}`,
  publishedAt: '2026-11-01T12:00:00Z',
  thumbnails: {high: {url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`}},
  ...snippet
}});
const playlist = (...ids) => ({items: ids.map((videoId) => ({contentDetails: {videoId}}))});
const SHORT = 'shortvideo1', UPLOAD = 'uploadvide1';
const feedXml = `<feed><entry><yt:videoId>feedvideo01</yt:videoId><title>From the feed</title>
<link rel="alternate" href="https://www.youtube.com/shorts/feedvideo01"/><published>2026-10-01T00:00:00+00:00</published>
<media:thumbnail url="https://i1.ytimg.com/vi/feedvideo01/hqdefault.jpg"/><media:description>Feed text</media:description></entry></feed>`;
const api = {
  uploads: () => json(playlist(UPLOAD, SHORT)),
  shorts: () => json(playlist(SHORT)),
  videos: () => json({items: [video(UPLOAD), video(SHORT)]}),
  feed: () => new Response(feedXml)
};

async function withYouTube(routes, run, key = KEY) {
  const real = {key: process.env.YOUTUBE_API_KEY, warn: console.warn};
  const requests = [];
  const restore = useFetchForTests(async (input) => {
    const url = String(input);
    requests.push(url);
    const route = url.includes('feeds/videos.xml') ? routes.feed
      : url.includes('/videos?') ? routes.videos
      : url.includes('playlistId=UUSH') ? routes.shorts
      : routes.uploads;
    return route ? route() : new Response('', {status: 404, statusText: 'Not Found'});
  });
  if (key) process.env.YOUTUBE_API_KEY = key;
  else delete process.env.YOUTUBE_API_KEY;
  console.warn = () => {};
  try {
    return await run(requests);
  } finally {
    restore();
    console.warn = real.warn;
    if (real.key === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = real.key;
  }
}

test('YouTube comes from the Data API, and the public feed is not asked', async () => {
  await withYouTube(api, async (requests) => {
    const {items, configured} = await fetchYouTube();
    assert.equal(configured, true);
    const [upload, short] = items;
    assert.deepEqual([upload.format, upload.url], ['upload', `https://www.youtube.com/watch?v=${UPLOAD}`]);
    assert.deepEqual([short.format, short.url], ['short', `https://www.youtube.com/shorts/${SHORT}`]);
    assert.equal(upload.platform, 'youtube');
    assert.equal(upload.title, `Title of ${UPLOAD}`);
    assert.equal(upload.text, `About ${UPLOAD}`);
    assert.equal(upload.imageRemote, `https://i.ytimg.com/vi/${UPLOAD}/hqdefault.jpg`);
    assert.equal(upload.published, '2026-11-01T12:00:00Z');
    assert.equal(requests.filter((url) => url.includes('feeds/videos.xml')).length, 0);
    assert.ok(requests[0].includes(`playlistId=UU${CHANNEL.slice(2)}`), 'the uploads playlist follows from the channel ID');
  });
});

test('losing the undocumented Shorts playlist costs only the /shorts/ address', async () => {
  await withYouTube({...api, shorts: undefined}, async () => {
    const {items} = await fetchYouTube();
    assert.equal(items.length, 2);
    assert.ok(items.every((entry) => entry.format === 'upload' && entry.url.includes('/watch?v=')), 'every video still opens at /watch');
  });
});

test('the public feed takes over when the API fails, in the same item shape', async () => {
  await withYouTube({feed: api.feed}, async () => {
    const [entry] = (await fetchYouTube()).items;
    assert.deepEqual([entry.id, entry.format, entry.title, entry.text], ['feedvideo01', 'short', 'From the feed', 'Feed text']);
    assert.equal(entry.url, 'https://www.youtube.com/shorts/feedvideo01');
  });
});

test('a video from another channel is refused rather than published', async () => {
  const routes = {...api, videos: () => json({items: [video(UPLOAD, {channelId: 'UCsomeoneelse'})]})};
  await withYouTube(routes, async () => {
    assert.deepEqual((await fetchYouTube()).items.map((entry) => entry.id), ['feedvideo01']);
  });
});

test('an API with no uploads is a failure, not an empty channel', async () => {
  await withYouTube({...api, uploads: () => json({items: []})}, async () => {
    assert.deepEqual((await fetchYouTube()).items.map((entry) => entry.id), ['feedvideo01']);
  });
});

test('when both sources fail, both reasons are reported and the key is not', async () => {
  const uploads = () => json({error: {message: `Bad request for key ${KEY}`}}, 403);
  await withYouTube({uploads}, async () => {
    await assert.rejects(fetchYouTube(), (error) => {
      assert.match(error.message, /^API: 403 Bad request for key \[key\]; feed: 404 Not Found$/);
      assert.ok(!error.message.includes(KEY), 'this message is published in social-feed.json');
      return true;
    });
  });
});

test('without a key the public feed is the only source', async () => {
  await withYouTube({feed: api.feed}, async (requests) => {
    assert.equal((await fetchYouTube()).items.length, 1);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].includes('feeds/videos.xml'));
  }, null);
});
