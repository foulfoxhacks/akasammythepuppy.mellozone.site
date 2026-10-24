import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveSource, selectFeedItems} from './poll-social-feed.mjs';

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
