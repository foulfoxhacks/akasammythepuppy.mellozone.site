// The Feeder (worker/src/feeder.js): its config is checked and secrets stay masked; sources are read
// and filtered; the minor-tag block, the NSFW-to-18+ rule and the e621 link-and-credit rule hold
// whatever the config says; schedules, mix, dedupe, dry runs and composed posts work.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCKED_TAGS, CONFIG_KEY, LOG_KEY, POSTS_KEY, STATE_KEY, changeFeeder, checkFeederConfig, destinationRefusal, dueNow,
  e621Items, feedItems, filterSource, hashtags, maskConfig, newYorkClock, openFeeder, pickItems, publicHttps, render, runFeeder, sendItem
} from '../worker/src/feeder.js';
import { REDDIT_OUTBOX_KEY } from '../worker/src/reddit-push.js';
import { SITE_JOBS } from '../worker/src/site-jobs.js';

const kv = () => { const store = new Map(); return {store, get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }}; };
const HOOK = 'https://discord.com/api/webhooks/123456789012/synthetic-webhook-token_abc';
// 2027-01-04 21:05 New York (a Monday) = 2027-01-05 02:05 UTC.
const NOW = Date.parse('2027-01-05T02:05:00Z');

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>VRChat 2027.1.1 &amp; avatars</title><link>https://hello.vrchat.com/blog/one</link><pubDate>Mon, 04 Jan 2027 15:00:00 GMT</pubDate><description><![CDATA[<p>New <b>features</b></p>]]></description><category>Updates</category></item>
<item><title>Old news</title><link>https://hello.vrchat.com/blog/old</link><pubDate>Mon, 01 Jun 2026 15:00:00 GMT</pubDate></item>
<item><title>No link</title></item>
</channel></rss>`;
const ATOM = '<feed><entry><title>Discord update</title><link href="https://discord.com/blog/x"/><updated>2027-01-04T20:00:00Z</updated><summary>Hi</summary></entry></feed>';
const e621 = (id, extra = {}) => ({id, rating: 'e', score: {total: 500}, created_at: '2027-01-04T18:00:00Z', tags: {artist: ['someartist', 'conditional_dnp'], species: ['canine'], general: ['solo']}, sample: {url: `https://static1.e621.net/data/sample/${id}.jpg`}, ...extra});

function config() {
  return {
    run: {paused: false, maxPerRun: 5, maxAgeHours: 72, dedupeDays: 30},
    sources: [
      {id: 'vrc', label: 'VRChat blog', type: 'rss', url: 'https://hello.vrchat.com/blog/rss.xml'},
      {id: 'art', label: 'e621 popular', type: 'e621', tags: 'order:score', ratings: ['e', 'q'], minScore: 100}
    ],
    destinations: [
      {id: 'fu', label: 'Furry Underground', type: 'discord', target: HOOK, audience: 'adult', schedule: {times: ['21:00'], maxPerDay: 5, perSlot: 2, ownShare: 0}},
      {id: 'sfw', label: 'SFW chat', type: 'telegram', target: '@sammysfw', audience: 'sfw', schedule: {times: ['21:00'], maxPerDay: 5, perSlot: 2}}
    ],
    routes: [{id: 'all', label: 'Everything', sources: ['vrc', 'art'], destinations: ['fu', 'sfw']}]
  };
}

function fakes() {
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    sent.push({url: String(url), body: JSON.parse(init.body ?? '{}')});
    if (String(url).startsWith('https://discord.com/')) return Response.json({id: '9001', channel_id: '22', guild_id: '33'});
    return Response.json({ok: true, result: {message_id: 7}});
  };
  const options = {
    fetchImpl,
    fetchFeed: async () => RSS,
    fetchJson: async (url) => { assert.match(decodeURIComponent(url), /-young -cub rating:|-young -cub -rating:s/); return {posts: [e621(1), e621(2, {tags: {artist: ['a'], general: ['cub']}}), e621(3, {score: {total: 5}}), e621(4, {rating: 's'})]}; }
  };
  return {sent, options};
}

test('the config is checked: bad entries are named, secret webhooks stay masked and survive a masked save', () => {
  const {config: clean, errors} = checkFeederConfig(config());
  assert.deepEqual(errors, []);
  assert.equal(clean.destinations[0].template.includes('{url}'), true, 'a default template');
  const masked = maskConfig(clean);
  assert.equal(masked.destinations[0].target, '••••_abc');
  assert.ok(!JSON.stringify(masked).includes('synthetic-webhook-token'));
  const again = checkFeederConfig(masked, clean);
  assert.equal(again.config.destinations[0].target, HOOK, 'the masked value keeps the saved webhook');

  const bad = checkFeederConfig({sources: [{type: 'rss', url: 'http://localhost/feed'}, {type: 'nope'}], destinations: [{type: 'x', audience: 'adult'}, {type: 'discord', target: 'https://evil.example/hook'}, {type: 'telegram', target: 'not a chat'}, {type: 'reddit', target: 'r/has space'}, {type: 'webhook', target: 'https://10.0.0.1/x'}], routes: [{label: 'Empty'}]});
  assert.equal(bad.errors.length, 8, bad.errors.join('\n'));
  assert.ok(bad.errors.some((line) => /can only be SFW/.test(line)));
  for (const address of ['https://127.0.0.1/', 'https://localhost/', 'https://a.internal/', 'https://user:pw@a.com/', 'https://a.com:8443/', 'http://a.com/']) assert.equal(publicHttps(address), null, address);
});

test('feeds, e621 and filters: links and credit only, the minor block always on, NSFW only to 18+', () => {
  const rss = feedItems(RSS, {id: 'vrc', label: 'VRChat blog', nsfw: 'never'});
  assert.deepEqual(rss.map((item) => item.title), ['VRChat 2027.1.1 & avatars', 'Old news']);
  assert.equal(rss[0].text, 'New features');
  assert.deepEqual(rss[0].tags, ['updates']);
  assert.equal(feedItems(ATOM, {id: 'd', label: 'Discord'})[0].url, 'https://discord.com/blog/x');

  const art = e621Items({posts: [e621(1)]}, {id: 'art'})[0];
  assert.equal(art.url, 'https://e621.net/posts/1', 'a link to the e621 page, never the file');
  assert.equal(art.credit, 'Art by someartist', 'the artist credited, the dnp marker left out');
  assert.equal(art.nsfw, true);

  const source = {id: 'art', type: 'e621', ratings: ['e', 'q'], minScore: 100, filters: {}};
  const {kept, refused} = filterSource(e621Items({posts: [e621(1), e621(2, {tags: {general: ['cub']}}), e621(3, {score: {total: 5}}), e621(4, {rating: 's'})]}, source), source, {now: NOW, maxAgeHours: 72});
  assert.deepEqual(kept.map((item) => item.url), ['https://e621.net/posts/1']);
  assert.deepEqual(refused, {blocked: 1, score: 1, rating: 1});
  // The block can't be filtered back in: a source that requires the tag still gets nothing.
  for (const tag of BLOCKED_TAGS) assert.equal(filterSource(e621Items({posts: [e621(5, {tags: {general: [tag]}})]}, source), {...source, filters: {requireAny: [tag]}}, {now: NOW, maxAgeHours: 72}).kept.length, 0, tag);
  assert.equal(filterSource(rss, {id: 'vrc', type: 'rss', filters: {}}, {now: NOW, maxAgeHours: 72}).kept.length, 1, 'too old is dropped');
  assert.equal(filterSource(rss, {id: 'vrc', type: 'rss', filters: {wordsOut: ['avatars']}}, {now: NOW, maxAgeHours: 9000}).kept.length, 1);

  assert.equal(destinationRefusal(art, {type: 'telegram', audience: 'sfw', filters: {}}), 'NSFW to a SFW destination');
  assert.equal(destinationRefusal(art, {type: 'bluesky', audience: 'adult', filters: {}}), 'NSFW to a SFW destination');
  assert.equal(destinationRefusal(art, {type: 'discord', audience: 'adult', filters: {exclude: ['solo']}}), 'excluded tag');
  assert.equal(destinationRefusal(art, {type: 'discord', audience: 'adult', filters: {}}), null);
  assert.equal(render('{nsfwmark}{title}\n{credit}\n{url}', art), '🔞 Art by someartist on e621\nArt by someartist\nhttps://e621.net/posts/1');
});

test('schedules: time slots, days, quiet hours, daily caps, intervals and the own-content share', () => {
  assert.deepEqual(newYorkClock(NOW), {day: '2027-01-04', minutes: 21 * 60 + 5});
  const destination = (schedule) => checkFeederConfig({destinations: [{type: 'telegram', target: '@abcde', schedule}]}).config.destinations[0];
  assert.equal(dueNow(destination({times: ['21:00'], perSlot: 2}), {}, NOW).count, 2);
  assert.equal(dueNow(destination({times: ['21:00']}), {day: '2027-01-04', count: 1, own: 0, slots: ['21:00']}, NOW).why, 'no time slot now', 'a slot is used once');
  assert.equal(dueNow(destination({times: ['09:00']}), {}, NOW).why, 'no time slot now');
  assert.equal(dueNow(destination({times: ['21:00'], days: ['tue']}), {}, NOW).why, 'not one of its days');
  assert.equal(dueNow(destination({times: ['21:00'], quietStart: '20:00', quietEnd: '07:00'}), {}, NOW).why, 'quiet hours');
  assert.equal(dueNow(destination({times: ['21:00'], maxPerDay: 3}), {day: '2027-01-04', count: 3, own: 0, slots: []}, NOW).why, 'reached its posts a day');
  assert.equal(dueNow(destination({everyMinutes: 60}), {lastAt: new Date(NOW - 30 * 60000).toISOString()}, NOW).count, 0);
  assert.equal(dueNow(destination({everyMinutes: 60}), {lastAt: new Date(NOW - 61 * 60000).toISOString()}, NOW).count, 1);
  assert.equal(dueNow(destination({}), {}, NOW).why, 'no schedule (composed posts only)');

  const items = [1, 2, 3, 4].map((n) => ({key: `o${n}`, own: true, published: `2027-01-0${n}T00:00:00Z`, score: 0})).concat([1, 2, 3, 4].map((n) => ({key: `c${n}`, own: false, published: `2027-01-0${n}T00:00:00Z`, score: 0})));
  assert.deepEqual(pickItems(items, 4, {count: 0, own: 0}, 50).map((item) => item.key), ['o4', 'c4', 'o3', 'c3']);
  assert.deepEqual(pickItems(items, 3, {count: 0, own: 0}, 0).map((item) => item.key), ['c4', 'c3', 'c2']);
  assert.deepEqual(pickItems(items, 2, {count: 0, own: 0}, 100).map((item) => item.key), ['o4', 'o3']);
});

test('a dry run shows what would go where and sends and saves nothing', async () => {
  const env = {FEEDS: kv(), TELEGRAM_BOT_TOKEN: 'synthetic-bot'};
  await env.FEEDS.put(CONFIG_KEY, JSON.stringify(checkFeederConfig(config()).config));
  const {sent, options} = fakes();
  const result = await runFeeder(env, NOW, {dryRun: true, ...options});
  assert.equal(sent.length, 0);
  assert.equal(env.FEEDS.store.has(STATE_KEY), false);
  assert.equal(env.FEEDS.store.has(LOG_KEY), false);
  assert.deepEqual(result.plan.map((row) => `${row.destination}: ${row.url}`).sort(), [
    'Furry Underground: https://e621.net/posts/1', 'Furry Underground: https://hello.vrchat.com/blog/one', 'SFW chat: https://hello.vrchat.com/blog/one'
  ], 'the e621 post never reaches the SFW chat');
});

test('a real run posts on schedule, logs it, and never posts the same item twice; paused does nothing', async () => {
  const env = {FEEDS: kv(), TELEGRAM_BOT_TOKEN: 'synthetic-bot'};
  await env.FEEDS.put(CONFIG_KEY, JSON.stringify(checkFeederConfig(config()).config));
  const {sent, options} = fakes();
  const first = await runFeeder(env, NOW, options);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(sent.length, 3);
  const discord = sent.find((request) => request.url.startsWith(HOOK));
  assert.equal(discord.url, `${HOOK}?wait=true`);
  assert.deepEqual(discord.body.allowed_mentions, {parse: []}, 'no pings');
  const telegram = sent.find((request) => request.url.includes('api.telegram.org'));
  assert.equal(telegram.body.chat_id, '@sammysfw');
  const log = JSON.parse(env.FEEDS.store.get(LOG_KEY));
  assert.equal(log.length, 3);
  assert.ok(log.some((row) => row.url === 'https://discord.com/channels/33/22/9001'));
  assert.ok(log.some((row) => row.url === 'https://t.me/sammysfw/7'));
  assert.ok(!env.FEEDS.store.get(LOG_KEY).includes('synthetic'), 'no webhook token or bot token in the log');

  const second = await runFeeder(env, NOW + 10 * 60000, options);
  assert.equal(sent.length, 3, 'the slot was used and every item is remembered');
  assert.ok(second.plan.length === 0);

  const paused = {FEEDS: kv()};
  await paused.FEEDS.put(CONFIG_KEY, JSON.stringify({...checkFeederConfig(config()).config, run: {paused: true}}));
  assert.equal((await runFeeder(paused, NOW, options)).detail, 'Paused.');
});

test('composed posts: checked, sent to the chosen destinations, NSFW only to 18+, and Reddit gets its subreddit', async () => {
  const env = {FEEDS: kv(), TELEGRAM_BOT_TOKEN: 'synthetic-bot', REDDIT_PUSH_SECRET: 'x'};
  const base = config();
  base.run.paused = true;
  base.destinations.push({id: 'sub', label: 'r/FurryUnderground', type: 'reddit', target: 'r/FurryUnderground', audience: 'adult', schedule: {}});
  await env.FEEDS.put(CONFIG_KEY, JSON.stringify(checkFeederConfig(base).config));
  const {sent, options} = fakes();

  const refused = await changeFeeder(env, {action: 'post', intent: 'send', post: {text: 'lewd', nsfw: true, destinations: ['sfw', 'fu']}}, {now: NOW, ...options});
  assert.equal(refused[1], 400);
  assert.match(refused[0].text, /only go to destinations marked adult/);
  assert.equal((await changeFeeder(env, {action: 'post', post: {text: '', destinations: []}}, {now: NOW}))[1], 400);

  const [answer, status] = await changeFeeder(env, {action: 'post', intent: 'send', post: {text: 'new art is up 🐾', url: 'https://akasammythepuppy.me/', destinations: ['fu', 'sub']}}, {now: NOW, ...options});
  assert.equal(status, 200, JSON.stringify(answer));
  assert.equal(answer.ok, true, 'sends even while the Feeder is paused');
  assert.equal(sent.length, 1, 'Discord directly');
  const outbox = JSON.parse(env.FEEDS.store.get(REDDIT_OUTBOX_KEY));
  assert.equal(outbox[0].subreddit, 'FurryUnderground');
  assert.equal(outbox[0].url, 'https://akasammythepuppy.me/');
  const [post] = JSON.parse(env.FEEDS.store.get(POSTS_KEY));
  assert.equal(post.status, 'sent');

  const [later] = await changeFeeder(env, {action: 'post', post: {text: 'later', at: '2027-01-06T09:00', destinations: ['sfw']}}, {now: NOW});
  assert.match(later.text, /Scheduled for 2027-01-06 09:00/);
});

test('the console backend: open masks secrets, item saves and deletes, previews, test messages and JSON saves', async () => {
  const env = {FEEDS: kv(), TELEGRAM_BOT_TOKEN: 'synthetic-bot'};
  const {sent, options} = fakes();
  let [answer, status] = await changeFeeder(env, {action: 'destination', item: {label: 'FU', type: 'discord', target: HOOK, audience: 'adult'}}, {now: NOW});
  assert.equal(status, 200);
  const id = answer.config.destinations[0].id;
  [answer] = await openFeeder(env);
  assert.ok(!JSON.stringify(answer).includes('synthetic-webhook-token'));
  assert.equal(answer.config.run.paused, true, 'a new Feeder starts paused');
  assert.ok(answer.presets.some((preset) => preset.url === 'https://store.steampowered.com/feeds/news/app/438100/'));

  [answer, status] = await changeFeeder(env, {action: 'save', config: {...answer.config, sources: [{id: 'vrc', type: 'rss', url: 'https://hello.vrchat.com/blog/rss.xml'}], routes: [{id: 'r1', sources: ['vrc'], destinations: [id]}]}}, {now: NOW});
  assert.equal(status, 200, JSON.stringify(answer));
  assert.equal(JSON.parse(env.FEEDS.store.get(CONFIG_KEY)).destinations[0].target, HOOK, 'the JSON editor’s masked webhook is kept');
  [answer, status] = await changeFeeder(env, {action: 'save', config: {destinations: [{type: 'x', audience: 'adult'}]}}, {now: NOW});
  assert.equal(status, 400);
  assert.equal(JSON.parse(env.FEEDS.store.get(CONFIG_KEY)).sources.length, 1, 'a refused save changes nothing');

  [answer] = await changeFeeder(env, {action: 'preview', id: 'vrc'}, {now: NOW, ...options});
  assert.deepEqual([answer.fetched, answer.kept], [2, 1]);
  [answer] = await changeFeeder(env, {action: 'message', id}, {now: NOW, ...options});
  assert.equal(answer.ok, true);
  assert.equal(sent.length, 1);
  assert.equal((await changeFeeder(env, {action: 'now'}, {now: NOW}))[1], 409, 'paused');

  [answer] = await changeFeeder(env, {action: 'destination', intent: 'delete', id}, {now: NOW});
  assert.deepEqual([answer.config.destinations.length, answer.config.routes.length], [0, 0], 'a route left with no destination goes too');
});

test('the site clock runs the Feeder every five minutes', () => {
  const job = SITE_JOBS.find((entry) => entry.name === 'feeder');
  assert.equal(job?.everyMinutes, 5);
});

test('rich embeds: a Discord embed, a Telegram photo (spoilered when NSFW) or link preview, a Bluesky link card; off sends plain text', async () => {
  const art = {...e621Items({posts: [e621(1)]}, {id: 'art'})[0], sourceLabel: 'e621 popular'};
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    sent.push({url: String(url), body: JSON.parse(init.body ?? '{}')});
    if (String(url).includes('createSession')) return Response.json({did: 'did:plc:x', accessJwt: 'jwt'});
    if (String(url).includes('createRecord')) return Response.json({uri: 'at://did:plc:x/app.bsky.feed.post/abc'});
    return Response.json({ok: true, id: '1', channel_id: '2', guild_id: '3', result: {message_id: 4}});
  };
  const env = {TELEGRAM_BOT_TOKEN: 'synthetic-bot', BLUESKY_IDENTIFIER: 'me', BLUESKY_APP_PASSWORD: 'pw'};
  const discord = {type: 'discord', target: HOOK, audience: 'adult', template: '{title}', filters: {}};
  await sendItem(env, discord, art, {fetchImpl});
  const embed = sent[0].body.embeds[0];
  assert.equal(embed.url, 'https://e621.net/posts/1');
  assert.equal(embed.image.url, 'https://static1.e621.net/data/sample/1.jpg', 'linked from e621, never re-uploaded');
  assert.equal(embed.footer.text, 'Art by someartist');
  assert.equal(sent[0].body.content, '🔞 NSFW');

  await sendItem(env, {type: 'telegram', target: '@adultchat', audience: 'adult', template: '{title}', filters: {}}, art, {fetchImpl});
  assert.match(sent[1].url, /\/sendPhoto$/);
  assert.equal(sent[1].body.has_spoiler, true);
  assert.equal(sent[1].body.parse_mode, 'HTML');
  assert.match(sent[1].body.caption, /<b><a href="https:\/\/e621\.net\/posts\/1">Art by someartist on e621<\/a><\/b>/);

  const news = {key: 'n', title: 'A <b> & news', text: 'Body', url: 'https://hello.vrchat.com/blog/one', image: '', tags: [], nsfw: false, credit: 'VRChat blog', sourceLabel: 'VRChat blog', published: '2027-01-04T15:00:00.000Z'};
  await sendItem(env, {type: 'telegram', target: '@sfw', audience: 'sfw', template: '{title}', filters: {}}, news, {fetchImpl});
  assert.match(sent[2].url, /\/sendMessage$/);
  assert.match(sent[2].body.text, /A &lt;b&gt; &amp; news/, 'escaped for Telegram HTML');
  assert.deepEqual(sent[2].body.link_preview_options, {url: news.url, prefer_large_media: true});

  await sendItem(env, {type: 'bluesky', target: '', audience: 'sfw', template: '{title}\n{url}', filters: {}}, news, {fetchImpl});
  const record = sent.find((request) => request.url.includes('createRecord')).body.record;
  assert.deepEqual(record.embed, {$type: 'app.bsky.embed.external', external: {uri: news.url, title: news.title, description: 'Body'}});

  sent.length = 0;
  await sendItem(env, {...discord, embeds: false, template: '{title} {url}'}, art, {fetchImpl});
  assert.equal(sent[0].body.embeds, undefined);
  assert.equal(sent[0].body.content, 'Art by someartist on e621 https://e621.net/posts/1');
});

test('composed posts: own text with hashtags, alt text required with an image, site-only posts, NSFW never on the site', async () => {
  assert.deepEqual(hashtags('#furry vrchat, #art #art bad-tag! #ok_2'), ['furry', 'vrchat', 'art', 'ok_2']);
  const env = {FEEDS: kv(), TELEGRAM_BOT_TOKEN: 'synthetic-bot'};
  await env.FEEDS.put(CONFIG_KEY, JSON.stringify(checkFeederConfig(config()).config));
  const {sent, options} = fakes();
  const call = (post, intent = 'send') => changeFeeder(env, {action: 'post', intent, post}, {now: NOW, ...options});
  assert.match((await call({text: 'hi', image: 'https://akasammythepuppy.me/media/abc', destinations: ['fu']}))[0].text, /alt text/);
  assert.match((await call({text: 'hi', site: '1', nsfw: '1', destinations: ['fu']}))[0].text, /can’t show on your site/);
  assert.match((await call({text: 'lewd', nsfw: '1', image: 'https://akasammythepuppy.me/media/abc', imageAlt: 'x', destinations: ['fu']}))[0].text, /can’t come from your media library/, 'library images are public');
  assert.match((await call({text: 'hi'}))[0].text, /or show it on your site/);

  const [siteOnly] = await call({text: 'just for the site', site: '1', hashtags: '#furry'});
  assert.match(siteOnly.text, /on your site now/);
  assert.equal(sent.length, 0);
  const [both, status] = await call({text: 'new art is up 🐾', title: 'New art', hashtags: '#furry #art', image: 'https://akasammythepuppy.me/media/abc', imageAlt: 'A pink puppy', url: 'https://akasammythepuppy.me/', site: '1', destinations: ['fu', 'sfw']});
  assert.equal(status, 200, JSON.stringify(both));
  const discord = sent.find((request) => request.url.startsWith(HOOK)).body;
  assert.equal(discord.content, 'new art is up 🐾\n\n#furry #art');
  assert.deepEqual([discord.embeds[0].title, discord.embeds[0].url, discord.embeds[0].image.url], ['New art', 'https://akasammythepuppy.me/', 'https://akasammythepuppy.me/media/abc']);
  const telegram = sent.find((request) => request.url.includes('/sendPhoto')).body;
  assert.equal(telegram.has_spoiler, false);
  assert.match(telegram.caption, /new art is up 🐾\n\n#furry #art\n\nhttps:\/\/akasammythepuppy\.me\//);
  const posts = JSON.parse(env.FEEDS.store.get(POSTS_KEY));
  assert.deepEqual(posts.map((post) => [post.site, post.status, post.hashtags]), [[true, 'sent', ['furry', 'art']], [true, 'sent', ['furry']]]);
  assert.equal(posts[0].imageAlt, 'A pink puppy');
});

test('the X source reads Sammy’s posts from the chosen X source, SFW only, and never back to X', async () => {
  const { xItems, fetchSource, destinationRefusal, SOURCE_TYPES: types, PRESETS: presets } = await import('../worker/src/feeder.js');
  assert.ok(types.x && presets.some((preset) => preset.type === 'x'));
  const source = {id: 'src-x', type: 'x', label: 'My X'};
  const status = (id, extra = {}) => ({id, text: `hello #VRChat ${id}`, created_timestamp: 1767000000, author: {screen_name: 'akasammythepup'}, media: {photos: [{url: 'https://pbs.twimg.com/media/a.jpg', altText: 'a pup'}]}, ...extra});
  const body = {code: 200, results: [status('1'), status('2', {possibly_sensitive: true}), status('3', {author: {screen_name: 'someoneelse'}}), status('<4>')]};
  const items = xItems(body, source);
  assert.deepEqual(items.map((item) => item.key), ['x:1'], 'sensitive posts, other accounts and odd IDs are left out');
  assert.equal(items[0].url, 'https://x.com/akasammythepup/status/1');
  assert.equal(items[0].nsfw, false);
  assert.equal(items[0].own, true);
  assert.deepEqual(items[0].tags, ['x', 'vrchat']);
  assert.equal(items[0].imageAlt, 'a pup');
  // The saved X source setting picks where posts are read from (here: Sammy’s own FxEmbed).
  const db = {prepare: () => ({all: async () => ({results: [{key: 'xSource', value: JSON.stringify({selected: 'self', custom: []})}]})})};
  const asked = [];
  const got = await fetchSource({SITE_DB: db, ASSETS: null, FEEDS: null}, source, {fetchJson: async (url) => { asked.push(url); return body; }});
  assert.equal(asked[0], 'https://embed-api.foulfoxhacks.dev/2/profile/akasammythepup/statuses?count=20');
  assert.equal(got.length, 1);
  const vxDb = {prepare: () => ({all: async () => ({results: [{key: 'xSource', value: JSON.stringify({selected: 'vxtwitter', custom: []})}]})})};
  await assert.rejects(fetchSource({SITE_DB: vxDb}, source, {fetchJson: async () => body}), /has no list of posts/);
  await assert.rejects(fetchSource({SITE_DB: db, cacheTag: 'x2'}, source, {fetchJson: async () => ({code: 404, results: []})}), /answered 404/);
  assert.equal(destinationRefusal(items[0], {type: 'x', audience: 'sfw', filters: {}}), 'already on X');
  assert.equal(destinationRefusal(items[0], {type: 'discord', audience: 'sfw', filters: {}}), null);
});
