// The Feeder: posts a mix of Sammy's own content and content from outside sources (e621, RSS and Atom
// news feeds such as VRChat and Discord, and posts Sammy writes in the console) to any number of
// destinations Sammy sets up: Discord webhooks, Telegram chats, subreddits (through the Reddit app),
// generic webhooks, and Sammy's main Bluesky and X accounts.
//
// Everything is configured from /admin/autopost/feeder and kept in FEEDS:
//   feeder:config  sources, destinations, routes and run settings (validated by checkFeederConfig)
//   feeder:posts   posts Sammy composed, to send now or at a set time
//   feeder:state   per destination: what it has posted (for dedupe), today's count, used time slots
//   feeder:log     the last runs, real and dry
// Run by the site clock every five minutes (site-jobs.js, job "feeder"); it starts paused.
//
// Rules no setting can change:
//   - anything tagged as a minor (BLOCKED_TAGS, on every source) is never taken;
//   - an NSFW item only goes to a destination marked adult, and never to Bluesky or X;
//   - an e621 item is posted as a link to its e621 page with the artist credited, never re-uploaded.

import { readKey } from './admin-keys.js';
import { WEEKDAYS, localInstant, weekdayOf } from './autopost-rules.js';
import { SENDERS } from './autopost.js';
import { queueRedditPost } from './reddit-push.js';
import { addToFeed } from './restricted.js';
import { readSettings } from './site-settings.js';
import { X_HANDLE, activeSource, statusesUrl } from './x-source.js';

export const CONFIG_KEY = 'feeder:config';
export const POSTS_KEY = 'feeder:posts';
export const STATE_KEY = 'feeder:state';
export const LOG_KEY = 'feeder:log';
export const LOG_LIMIT = 150;
export const MAX_SOURCES = 40;
export const MAX_DESTINATIONS = 40;
export const MAX_ROUTES = 60;
export const MAX_POSTS = 100;
/** Posts kept in all, sent ones included: what /social/posts/ can show. */
export const MAX_STORED_POSTS = 300;
export const SLOT_WINDOW_MS = 60 * 60000;
const TIMEOUT_MS = 12000;
const USER_AGENT = 'AkaSammyFeeder/1.0 (by akasammythepuppy on e621; +https://akasammythepuppy.me/)';
const MASK = '••••';

/** Tags that mark a character as a minor. Never taken, from any source, whatever the filters say. */
export const BLOCKED_TAGS = Object.freeze(['young', 'cub', 'loli', 'shota', 'lolicon', 'shotacon', 'child', 'children', 'toddler', 'baby', 'infant', 'underage', 'minor', 'teen', 'teenager', 'preteen', 'adolescent', 'kid']);

export const SOURCE_TYPES = {own: 'Sammy’s own posts (the social feed)', x: 'Sammy’s X posts (the X source chosen in Settings)', bluesky: 'A Bluesky account (public posts)', e621: 'e621', rss: 'RSS or Atom feed'};
export const DESTINATION_TYPES = {discord: 'Discord webhook', telegram: 'Telegram chat', reddit: 'Subreddit (Reddit app)', webhook: 'Webhook (JSON)', restricted: 'Restricted section (my site, 18+)', bluesky: 'Bluesky (main account)', x: 'X (main account)'};
const SFW_ONLY = new Set(['bluesky', 'x']);
const SECRET_TARGETS = new Set(['discord', 'webhook']);
const RATINGS = ['s', 'q', 'e'];
const RSS_NSFW = ['never', 'always'];

export const PRESETS = Object.freeze([
  {label: 'VRChat news (Steam)', type: 'rss', url: 'https://store.steampowered.com/feeds/news/app/438100/'},
  {label: 'VRChat blog', type: 'rss', url: 'https://hello.vrchat.com/blog/rss.xml'},
  {label: 'VRChat status', type: 'rss', url: 'https://status.vrchat.com/history.rss'},
  {label: 'Discord blog', type: 'rss', url: 'https://discord.com/blog/rss.xml'},
  {label: 'Discord status', type: 'rss', url: 'https://discordstatus.com/history.rss'},
  {label: 'e621 popular (safe)', type: 'e621', tags: 'order:score', ratings: ['s'], minScore: 100},
  {label: 'e621 popular (explicit)', type: 'e621', tags: 'order:score', ratings: ['e'], minScore: 200},
  {label: 'My posts', type: 'own'},
  {label: 'My X posts (@akasammythepup)', type: 'x'},
  {label: 'After dark Bluesky (@pupsammyafterdark)', type: 'bluesky', handle: 'pupsammyafterdark.bsky.social', nsfw: 'always'}
]);

export const DEFAULT_TEMPLATES = {
  discord: '{nsfwmark}**{title}**\n{credit}\n{url}',
  telegram: '{nsfwmark}{title}\n{credit}\n{url}',
  reddit: '{text}\n\n{credit}\n\n{url}',
  webhook: '{title}',
  restricted: '{title}',
  bluesky: '{title}\n{url}',
  x: '{title}\n{url}'
};

export const DEFAULT_CONFIG = Object.freeze({version: 1, run: {paused: true, maxPerRun: 3, maxAgeHours: 72, dedupeDays: 30}, sources: [], destinations: [], routes: []});

// ---------------------------------------------------------------------------- helpers

const text = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** A list from an array or a comma, space or line separated string, lower-cased, de-duplicated. */
export const list = (value, max = 40) => [...new Set((Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/)).map((item) => String(item).trim().toLowerCase()).filter(Boolean))].slice(0, max);
const words = (value, max = 40) => [...new Set((Array.isArray(value) ? value : String(value ?? '').split(/[,\n]+/)).map((item) => String(item).trim().toLowerCase()).filter(Boolean))].slice(0, max);
const int = (value, fallback, min, max) => { const number = Number(value); return Number.isInteger(number) && number >= min && number <= max ? number : fallback; };
const idOf = (value, fallback) => (/^[a-z0-9][a-z0-9-]{0,39}$/.test(String(value ?? '')) ? String(value) : fallback);
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** An https address on a public host: no IP literal, localhost, internal name, port or credentials. */
export function publicHttps(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || host === 'localhost' || /\.(localhost|internal|local|lan|home|test)$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}

/** Today's date and the minutes past midnight in New York, for the instant `now`. */
export function newYorkClock(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(now)).map((part) => [part.type, part.value]));
  return {day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute)};
}
const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// ---------------------------------------------------------------------------- config

function cleanFilters(raw = {}) {
  return {requireAll: list(raw.requireAll), requireAny: list(raw.requireAny), exclude: list(raw.exclude), wordsIn: words(raw.wordsIn), wordsOut: words(raw.wordsOut)};
}

function cleanSource(raw, errors, index) {
  const type = Object.hasOwn(SOURCE_TYPES, raw?.type) ? raw.type : null;
  const where = `Source ${index + 1}${raw?.label ? ` (${text(raw.label, 60)})` : ''}`;
  if (!type) { errors.push(`${where}: choose a type.`); return null; }
  const source = {id: idOf(raw.id, newId('src')), label: text(raw.label, 60) || SOURCE_TYPES[type], type, enabled: raw.enabled !== false && raw.enabled !== 'false', filters: cleanFilters(raw.filters)};
  if (type === 'rss') {
    source.url = publicHttps(raw.url);
    if (!source.url) errors.push(`${where}: the feed needs a public https address.`);
    source.nsfw = RSS_NSFW.includes(raw.nsfw) ? raw.nsfw : 'never';
  }
  if (type === 'bluesky') {
    source.handle = String(raw.handle ?? '').trim().replace(/^@/, '').replace(/^https:\/\/bsky\.app\/profile\//, '').replace(/\/.*$/, '').toLowerCase();
    if (!BLUESKY_ACTOR.test(source.handle)) errors.push(`${where}: the Bluesky account is its handle, like name.bsky.social.`);
    // Posts Bluesky labels adult are always NSFW; "always" marks every post NSFW (an after-dark account).
    source.nsfw = raw.nsfw === 'always' ? 'always' : 'labels';
    source.reposts = raw.reposts === true || raw.reposts === 'true' || raw.reposts === '1';
  }
  if (type === 'e621') {
    source.tags = list(raw.tags, 20).filter((tag) => /^[^\s]{1,60}$/.test(tag)).join(' ');
    source.ratings = list(raw.ratings).filter((rating) => RATINGS.includes(rating));
    if (!source.ratings.length) source.ratings = ['s'];
    source.minScore = int(raw.minScore, 0, -1000, 100000);
  }
  return source;
}

function cleanSchedule(raw = {}, errors, where) {
  const times = list(raw.times, 24).filter((time) => TIME.test(time)).sort();
  const bad = list(raw.times, 24).filter((time) => !TIME.test(time));
  if (bad.length) errors.push(`${where}: times are 24-hour HH:MM, like 09:00 or 21:30 (not ${bad[0]}).`);
  const quietStart = TIME.test(String(raw.quietStart ?? '')) ? raw.quietStart : '';
  const quietEnd = TIME.test(String(raw.quietEnd ?? '')) ? raw.quietEnd : '';
  return {
    times,
    everyMinutes: times.length ? 0 : int(raw.everyMinutes, 0, 0, 10080),
    maxPerDay: int(raw.maxPerDay, 5, 0, 200),
    days: list(raw.days).filter((day) => WEEKDAYS.includes(day)),
    quietStart: quietStart && quietEnd ? quietStart : '',
    quietEnd: quietStart && quietEnd ? quietEnd : '',
    ownShare: int(raw.ownShare, 30, 0, 100),
    perSlot: int(raw.perSlot, 1, 1, 10)
  };
}

function cleanDestination(raw, previous, errors, index) {
  const type = Object.hasOwn(DESTINATION_TYPES, raw?.type) ? raw.type : null;
  const where = `Destination ${index + 1}${raw?.label ? ` (${text(raw.label, 60)})` : ''}`;
  if (!type) { errors.push(`${where}: choose a type.`); return null; }
  const id = idOf(raw.id, newId('dst'));
  const kept = previous.find((item) => item.id === id && item.type === type);
  let target = String(raw.target ?? '').trim();
  // The console only ever sees a secret target masked; sending the mask back keeps the saved one.
  if (SECRET_TARGETS.has(type) && (target === '' || target.startsWith(MASK)) && kept?.target) target = kept.target;
  if (type === 'discord') {
    if (!/^https:\/\/(discord\.com|discordapp\.com|canary\.discord\.com|ptb\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(target)) errors.push(`${where}: paste the Discord channel’s webhook address (https://discord.com/api/webhooks/…).`);
  } else if (type === 'telegram') {
    if (!/^(@[A-Za-z][\w]{4,31}|-?\d{5,20})$/.test(target)) errors.push(`${where}: the Telegram chat is its @username or its numeric ID (channels start -100).`);
  } else if (type === 'reddit') {
    target = target.replace(/^\/?r\//i, '');
    if (!/^[A-Za-z0-9_]{2,21}$/.test(target)) errors.push(`${where}: the subreddit is its name, like AkaSammy, without r/.`);
  } else if (type === 'webhook') {
    if (!publicHttps(target)) errors.push(`${where}: the webhook needs a public https address.`);
  } else {
    target = '';
  }
  // The restricted section is only reached with a verified 18+ pass, so it is always adult.
  const audience = type === 'restricted' || raw.audience === 'adult' ? 'adult' : 'sfw';
  if (audience === 'adult' && SFW_ONLY.has(type)) errors.push(`${where}: ${DESTINATION_TYPES[type]} can only be SFW.`);
  const template = String(raw.template ?? '').slice(0, 1000).trim() || DEFAULT_TEMPLATES[type];
  return {id, label: text(raw.label, 60) || DESTINATION_TYPES[type], type, target, audience, enabled: raw.enabled !== false && raw.enabled !== 'false', embeds: raw.embeds !== false && raw.embeds !== 'false', template, filters: cleanFilters(raw.filters), schedule: cleanSchedule(raw.schedule, errors, where)};
}

/**
 * The config as it may be saved, and every problem with it as a sentence. `previous` is the saved
 * config, whose secret targets are kept when the console sends them back masked.
 */
export function checkFeederConfig(raw, previous = DEFAULT_CONFIG) {
  const errors = [];
  const input = raw && typeof raw === 'object' ? raw : {};
  const run = input.run ?? {};
  const config = {
    version: 1,
    run: {paused: run.paused === true || run.paused === 'true', maxPerRun: int(run.maxPerRun, 3, 1, 20), maxAgeHours: int(run.maxAgeHours, 72, 1, 2160), dedupeDays: int(run.dedupeDays, 30, 1, 365)},
    sources: [],
    destinations: [],
    routes: []
  };
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const destinations = Array.isArray(input.destinations) ? input.destinations : [];
  const routes = Array.isArray(input.routes) ? input.routes : [];
  if (sources.length > MAX_SOURCES) errors.push(`At most ${MAX_SOURCES} sources.`);
  if (destinations.length > MAX_DESTINATIONS) errors.push(`At most ${MAX_DESTINATIONS} destinations.`);
  if (routes.length > MAX_ROUTES) errors.push(`At most ${MAX_ROUTES} routes.`);
  sources.slice(0, MAX_SOURCES).forEach((item, index) => { const source = cleanSource(item, errors, index); if (source) config.sources.push(source); });
  destinations.slice(0, MAX_DESTINATIONS).forEach((item, index) => { const destination = cleanDestination(item, previous.destinations ?? [], errors, index); if (destination) config.destinations.push(destination); });
  for (const group of ['sources', 'destinations']) {
    const seen = new Set();
    for (const item of config[group]) { if (seen.has(item.id)) errors.push(`Two ${group} share the ID ${item.id}.`); seen.add(item.id); }
  }
  const sourceIds = new Set(config.sources.map((item) => item.id));
  const destinationIds = new Set(config.destinations.map((item) => item.id));
  routes.slice(0, MAX_ROUTES).forEach((item, index) => {
    const route = {id: idOf(item?.id, newId('rte')), label: text(item?.label, 60) || `Route ${index + 1}`, enabled: item?.enabled !== false && item?.enabled !== 'false', sources: list(item?.sources).filter((id) => sourceIds.has(id)), destinations: list(item?.destinations).filter((id) => destinationIds.has(id))};
    const unknown = [...list(item?.sources).filter((id) => !sourceIds.has(id)), ...list(item?.destinations).filter((id) => !destinationIds.has(id))];
    if (unknown.length) errors.push(`${route.label}: ${unknown[0]} isn’t a source or destination.`);
    if (!route.sources.length || !route.destinations.length) errors.push(`${route.label}: choose at least one source and one destination.`);
    config.routes.push(route);
  });
  return {config, errors};
}

/** The config for the console: secret targets masked to their last four characters. */
export function maskConfig(config) {
  return {...config, destinations: config.destinations.map((item) => (SECRET_TARGETS.has(item.type) && item.target ? {...item, target: `${MASK}${item.target.slice(-4)}`} : item))};
}

async function readJson(env, key, fallback) {
  try { const value = JSON.parse(await env.FEEDS?.get(key) ?? 'null'); return value ?? fallback; } catch { return fallback; }
}
export const readConfig = async (env) => { const saved = await readJson(env, CONFIG_KEY, null); return saved ? checkFeederConfig(saved, saved).config : structuredClone(DEFAULT_CONFIG); };
const readPosts = async (env) => { const posts = await readJson(env, POSTS_KEY, []); return Array.isArray(posts) ? posts : []; };

// ---------------------------------------------------------------------------- sources

const decode = (value = '') => String(value)
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const stripTags = (value) => decode(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tagText = (block, tag) => decode(block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] ?? '').trim();

/** Items from an RSS or Atom document. */
export function feedItems(xml, source) {
  const blocks = [...String(xml).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((match) => match[0]).slice(0, 50);
  return blocks.map((block) => {
    const link = publicHttps(tagText(block, 'link')) ?? publicHttps(block.match(/<link\b[^>]*href="([^"]+)"/i)?.[1] ?? '');
    const title = stripTags(tagText(block, 'title')).slice(0, 300);
    const published = Date.parse(tagText(block, 'pubDate') || tagText(block, 'published') || tagText(block, 'updated') || tagText(block, 'dc:date'));
    const image = publicHttps(decode(block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*url="([^"]+)"/i)?.[1] ?? ''));
    const tags = [...block.matchAll(/<category\b[^>]*?(?:term="([^"]+)"[^>]*\/?>|>([\s\S]*?)<\/category>)/gi)].map((match) => stripTags(match[1] ?? match[2] ?? '').toLowerCase().replace(/\s+/g, '_')).filter(Boolean);
    if (!link || !title) return null;
    return {key: `${source.id}:${link}`, sourceId: source.id, own: false, title, text: stripTags(tagText(block, 'description') || tagText(block, 'summary') || tagText(block, 'content')).slice(0, 500), url: link, image, tags, rating: source.nsfw === 'always' ? 'e' : 's', nsfw: source.nsfw === 'always', published: Number.isFinite(published) ? new Date(published).toISOString() : null, credit: source.label, score: 0};
  }).filter(Boolean);
}

/** Items from an e621 posts.json answer. */
export function e621Items(answer, source) {
  const posts = Array.isArray(answer?.posts) ? answer.posts : [];
  return posts.map((post) => {
    if (!Number.isSafeInteger(post?.id) || post.flags?.deleted) return null;
    const groups = post.tags && typeof post.tags === 'object' ? post.tags : {};
    const tags = Object.values(groups).flat().map((tag) => String(tag).toLowerCase());
    const artists = (groups.artist ?? []).filter((name) => !['conditional_dnp', 'sound_warning', 'unknown_artist', 'anonymous_artist'].includes(name));
    const rating = RATINGS.includes(post.rating) ? post.rating : 'e';
    const credit = artists.length ? `Art by ${artists.slice(0, 3).join(', ')}` : 'Artist unknown';
    return {key: `e621:${post.id}`, sourceId: source.id, own: false, title: `${credit} on e621`, text: (groups.species ?? []).slice(0, 4).join(', '), url: `https://e621.net/posts/${post.id}`, image: publicHttps(post.sample?.url ?? post.preview?.url ?? ''), tags, rating, nsfw: rating !== 's', published: Number.isFinite(Date.parse(post.created_at)) ? new Date(post.created_at).toISOString() : null, credit, score: Number(post.score?.total) || 0};
  }).filter(Boolean);
}

/** Items from the published social feed: Sammy's own posts on every platform. */
export function ownItems(feed, source) {
  const items = Array.isArray(feed?.items) ? feed.items : [];
  return items.map((item) => {
    const url = publicHttps(item?.url);
    if (!url || !item.title) return null;
    const image = typeof item.image === 'string' && item.image.startsWith('/') ? `https://akasammythepuppy.me${item.image}` : publicHttps(item.image ?? item.imageRemote ?? '');
    return {key: `own:${item.platform}:${item.id ?? url}`, sourceId: source.id, own: true, title: text(item.title, 300), text: text(item.text, 500), url, image, tags: [String(item.platform ?? '')], rating: 's', nsfw: false, published: item.published ?? null, credit: 'Sammy The Femboy Puppy', score: 0};
  }).filter(Boolean);
}

const BLUESKY_ACTOR = /^(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}|did:plc:[a-z2-7]{24})$/;
export const BLUESKY_ADULT = ['porn', 'sexual', 'nudity', 'graphic-media'];

/** A Bluesky account's posts from app.bsky.feed.getAuthorFeed (public, no login). */
export function blueskyItems(body, source) {
  const feed = Array.isArray(body?.feed) ? body.feed : [];
  return feed.map((entry) => {
    const post = entry?.post;
    if (!post?.uri || (entry.reason && !source.reposts)) return null;
    const rkey = String(post.uri).split('/').pop();
    const handle = String(post.author?.handle ?? source.handle);
    const labels = [...(post.labels ?? []), ...(post.record?.labels?.values ?? []), ...(post.author?.labels ?? [])].map((label) => String(label?.val ?? ''));
    const adult = labels.some((label) => BLUESKY_ADULT.includes(label));
    const embed = post.embed?.media ?? post.embed ?? {};
    const photo = embed.images?.[0];
    const image = publicHttps(photo?.fullsize ?? photo?.thumb ?? embed.thumbnail ?? embed.external?.thumb ?? '');
    const words = text(post.record?.text, 500);
    const tags = [...new Set([...words.matchAll(/#(\w{1,60})/g)].map((match) => match[1].toLowerCase()))];
    const stamp = Date.parse(post.record?.createdAt ?? post.indexedAt);
    return {key: `bsky:${post.uri}`, sourceId: source.id, own: !entry.reason, title: text(words.split('\n')[0], 300) || `New post from @${handle}`, text: words, url: `https://bsky.app/profile/${handle}/post/${rkey}`, image, imageAlt: text(photo?.alt ?? '', 400), tags: ['bluesky', ...tags], rating: adult || source.nsfw === 'always' ? 'e' : 's', nsfw: adult || source.nsfw === 'always', published: Number.isFinite(stamp) ? new Date(stamp).toISOString() : null, credit: `@${handle}`, score: Number(post.likeCount) || 0};
  }).filter(Boolean);
}

/**
 * Sammy's own X posts from an FxEmbed answer (/2/profile/<handle>/statuses). Always SFW: a post X
 * marks possibly sensitive, a repost or a post by anyone else is left out, never relabelled.
 */
export function xItems(body, source) {
  const results = Array.isArray(body?.results) ? body.results : [];
  return results.map((status) => {
    if (String(status?.author?.screen_name ?? '').toLowerCase() !== X_HANDLE) return null;
    if (status.possibly_sensitive || status.sensitive || status.reposted_by || status.retweeted) return null;
    const id = String(status.id ?? '');
    if (!/^\d{1,25}$/.test(id)) return null;
    const words = text(status.text ?? status.raw_text?.text, 500);
    const photo = status.media?.photos?.[0];
    const video = status.media?.videos?.[0];
    const stamp = Number(status.created_timestamp) * 1000 || Date.parse(status.created_at);
    const tags = [...new Set([...words.matchAll(/#(\w{1,60})/g)].map((match) => match[1].toLowerCase()))];
    return {key: `x:${id}`, sourceId: source.id, own: true, sourceType: 'x', title: text(words.split('\n')[0], 300) || 'New post on X', text: words, url: `https://x.com/${X_HANDLE}/status/${id}`, image: publicHttps(photo?.url ?? video?.thumbnail_url ?? ''), imageAlt: text(photo?.altText ?? '', 400), tags: ['x', ...tags], rating: 's', nsfw: false, published: Number.isFinite(stamp) ? new Date(stamp).toISOString() : null, credit: 'Sammy The Femboy Puppy', score: 0};
  }).filter(Boolean);
}

async function getText(url, init = {}) {
  const response = await fetch(url, {...init, headers: {'user-agent': USER_AGENT, ...init.headers}, signal: AbortSignal.timeout(TIMEOUT_MS)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** A source's items, before any filter. Throws a sentence that never holds a key. */
export async function fetchSource(env, source, {fetchJson, fetchFeed, readOwn} = {}) {
  if (source.type === 'rss') return feedItems(await (fetchFeed ?? ((url) => getText(url, {headers: {accept: 'application/rss+xml, application/atom+xml, application/xml'}})))(source.url), source);
  if (source.type === 'e621') {
    // The minor tags are left out in the query as well as checked on every answer.
    const query = [...source.tags.split(' ').filter(Boolean), '-young', '-cub', source.ratings.length < 3 ? (source.ratings.length === 1 ? `rating:${source.ratings[0]}` : `-rating:${RATINGS.find((rating) => !source.ratings.includes(rating))}`) : ''].filter(Boolean).join(' ');
    const url = `https://e621.net/posts.json?limit=50&tags=${encodeURIComponent(query)}`;
    const user = await readKey(env, 'E621_USERNAME');
    const key = await readKey(env, 'E621_API_KEY');
    const headers = user && key ? {authorization: `Basic ${btoa(`${user}:${key}`)}`} : {};
    try {
      return e621Items(fetchJson ? await fetchJson(url, headers) : JSON.parse(await getText(url, {headers: {accept: 'application/json', ...headers}})), source);
    } catch (failure) {
      throw new Error(`e621: ${String(failure?.message ?? failure).replaceAll(key || '\u0000', '[key]').slice(0, 120)}`);
    }
  }
  if (source.type === 'bluesky') {
    const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(source.handle)}&filter=posts_no_replies&limit=50`;
    try {
      return blueskyItems(fetchJson ? await fetchJson(url, {}) : JSON.parse(await getText(url, {headers: {accept: 'application/json'}})), source);
    } catch (failure) {
      throw new Error(`Bluesky (@${source.handle}): ${String(failure?.message ?? failure).slice(0, 120)}`);
    }
  }
  if (source.type === 'x') {
    // The X source chosen on the console's Settings page (x-source.js); no X login is ever used.
    const chosen = activeSource((await readSettings(env)).xSource);
    const url = statusesUrl(chosen);
    if (!url) throw new Error(`X: ${chosen.label} has no list of posts. Choose another X source in Settings.`);
    let body;
    try {
      body = fetchJson ? await fetchJson(url, {}) : JSON.parse(await getText(url, {headers: {accept: 'application/json'}}));
    } catch (failure) {
      throw new Error(`X (${chosen.label}): ${String(failure?.message ?? failure).slice(0, 120)}`);
    }
    if (body?.code !== undefined && body.code !== 200) throw new Error(`X (${chosen.label}): answered ${body.code}.`);
    return xItems(body, source);
  }
  if (source.type === 'own') {
    if (readOwn) return ownItems(await readOwn(), source);
    const stored = await readJson(env, 'feed:social', null);
    if (stored) return ownItems(stored, source);
    const response = await env.ASSETS?.fetch(new Request('https://akasammythepuppy.me/assets/data/social-feed.json'));
    return ownItems(response?.ok ? await response.json() : {items: []}, source);
  }
  return [];
}

// ---------------------------------------------------------------------------- filters

/** Why an item is refused, or null if it may be posted. `blocked` is the rule no setting changes. */
export function refusal(item, filters = {}, {ratings, minScore, maxAgeMs, now} = {}) {
  const tags = new Set(item.tags ?? []);
  const haystack = `${item.title} ${item.text}`.toLowerCase();
  const tokens = new Set(haystack.split(/[^a-z0-9_]+/).filter(Boolean));
  if (BLOCKED_TAGS.some((tag) => tags.has(tag) || (item.sourceId && tokens.has(tag) && item.nsfw))) return 'blocked';
  if (ratings && !ratings.includes(item.rating)) return 'rating';
  if (Number.isFinite(minScore) && item.score < minScore) return 'score';
  if (maxAgeMs && item.published && now - Date.parse(item.published) > maxAgeMs) return 'too old';
  if ((filters.requireAll ?? []).some((tag) => !tags.has(tag))) return 'missing a required tag';
  if ((filters.requireAny ?? []).length && !filters.requireAny.some((tag) => tags.has(tag))) return 'none of the wanted tags';
  if ((filters.exclude ?? []).some((tag) => tags.has(tag))) return 'excluded tag';
  if ((filters.wordsIn ?? []).length && !filters.wordsIn.some((word) => haystack.includes(word))) return 'none of the wanted words';
  if ((filters.wordsOut ?? []).some((word) => haystack.includes(word))) return 'excluded word';
  return null;
}

/** A source's items after its own filters, with a count of what was refused and why. */
export function filterSource(items, source, {now, maxAgeHours}) {
  const refused = {};
  const kept = [];
  for (const item of items) {
    const reason = refusal(item, source.filters, {ratings: source.type === 'e621' ? source.ratings : null, minScore: source.type === 'e621' ? source.minScore : NaN, maxAgeMs: maxAgeHours * 3600000, now});
    if (reason) refused[reason] = (refused[reason] ?? 0) + 1;
    else kept.push(item);
  }
  return {kept, refused};
}

/** Whether a destination may take an item at all: audience first, then its own filters. */
export function destinationRefusal(item, destination) {
  if (item.nsfw && (destination.audience !== 'adult' || SFW_ONLY.has(destination.type))) return 'NSFW to a SFW destination';
  // A post read from Sammy's X is already on X.
  if (item.sourceType === 'x' && destination.type === 'x') return 'already on X';
  return refusal(item, destination.filters);
}

// ---------------------------------------------------------------------------- scheduling

function inQuiet(schedule, minutes) {
  if (!schedule.quietStart) return false;
  const start = minutesOf(schedule.quietStart);
  const end = minutesOf(schedule.quietEnd);
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/** How many posts a destination is due now, and the time slots that makes used. */
export function dueNow(destination, state, now) {
  const {schedule} = destination;
  const {day, minutes} = newYorkClock(now);
  const today = state.day === day ? state : {day, count: 0, own: 0, slots: []};
  if (schedule.days.length && !schedule.days.includes(weekdayOf(day))) return {count: 0, slots: [], today, why: 'not one of its days'};
  if (inQuiet(schedule, minutes)) return {count: 0, slots: [], today, why: 'quiet hours'};
  const left = Math.max(0, schedule.maxPerDay - today.count);
  if (!left) return {count: 0, slots: [], today, why: 'reached its posts a day'};
  if (schedule.times.length) {
    const slots = schedule.times.filter((time) => {
      const at = localInstant(`${day}T${time}`);
      return at <= now && now - at < SLOT_WINDOW_MS && !today.slots.includes(time);
    });
    return {count: Math.min(left, slots.length * schedule.perSlot), slots, today, why: slots.length ? '' : 'no time slot now'};
  }
  if (schedule.everyMinutes) {
    const due = !state.lastAt || now - Date.parse(state.lastAt) >= schedule.everyMinutes * 60000;
    return {count: due ? Math.min(left, schedule.perSlot) : 0, slots: [], today, why: due ? '' : 'not yet time'};
  }
  return {count: 0, slots: [], today, why: 'no schedule (composed posts only)'};
}

/** The items to post, newest first, keeping Sammy's own share of today's posts near `ownShare`. */
export function pickItems(candidates, count, today, ownShare) {
  const own = candidates.filter((item) => item.own).sort(newest);
  const other = candidates.filter((item) => !item.own).sort(newest);
  const picked = [];
  let ownCount = today.own;
  let total = today.count;
  while (picked.length < count && (own.length || other.length)) {
    // Take whichever keeps today's share of own posts closest to ownShare; a tie goes to own at 50% or more.
    const target = ownShare / 100;
    const withOwn = Math.abs((ownCount + 1) / (total + 1) - target);
    const withOther = Math.abs(ownCount / (total + 1) - target);
    const wantOwn = own.length && (!other.length || withOwn < withOther || (withOwn === withOther && target >= 0.5));
    const item = wantOwn ? own.shift() : other.shift();
    picked.push(item);
    total += 1;
    if (item.own) ownCount += 1;
  }
  return picked;
}
const newest = (a, b) => (Date.parse(b.published ?? 0) || 0) - (Date.parse(a.published ?? 0) || 0) || b.score - a.score;

// ---------------------------------------------------------------------------- sending

/** A destination's message for an item, from its template. */
export function render(template, item) {
  const values = {title: item.title, text: item.text || item.title, url: item.url ?? '', credit: item.credit ?? '', tags: (item.tags ?? []).slice(0, 8).map((tag) => `#${tag.replace(/[^\w]/g, '')}`).join(' '), source: item.sourceLabel ?? '', nsfw: item.nsfw ? 'NSFW' : '', nsfwmark: item.nsfw ? '🔞 ' : '', image: item.image ?? ''};
  return template.replace(/\{(title|text|url|credit|tags|source|nsfw|nsfwmark|image)\}/g, (_, name) => values[name]).replace(/\n{3,}/g, '\n\n').trim();
}

async function readJsonAnswer(response) { return response.json().catch(() => ({})); }

/** Hashtags from a list or a "#furry vrchat, #art" string: letters, digits and _ only, no #. */
export const hashtags = (value, max = 10) => list(String(Array.isArray(value) ? value.join(' ') : value ?? '').replace(/#/g, ' '), max).filter((tag) => /^[\p{L}\p{N}_]{1,40}$/u.test(tag));
const tagLine = (item) => (item.hashtags ?? []).map((tag) => `#${tag}`).join(' ');

/** A composed post's message: its own text, then its hashtags and link. Templates are for fed items. */
export function composedMessage(item) {
  return [`${item.nsfw ? '🔞 ' : ''}${item.text}`, tagLine(item), item.url ?? ''].filter(Boolean).join('\n\n');
}

const htmlEscape = (value) => String(value ?? '').replace(/[&<>]/g, (char) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[char]);
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const EMBED_COLOR = 0xe86fa8;

/** The Discord embed for an item: title linking to it, text, image, source and credit. */
export function discordEmbed(item) {
  const embed = {color: EMBED_COLOR};
  if (item.composed) {
    if (item.title && item.title !== item.text) embed.title = item.title.slice(0, 256);
    else if (item.url) embed.title = hostOf(item.url).slice(0, 256);
  } else {
    embed.title = item.title.slice(0, 256);
    if (item.text && item.text !== item.title) embed.description = item.text.slice(0, 4096);
    embed.author = {name: String(item.sourceLabel || '').slice(0, 256)};
    if (item.credit) embed.footer = {text: item.credit.slice(0, 2048)};
  }
  if (item.url) embed.url = item.url;
  if (item.image) embed.image = {url: item.image};
  if (item.published) embed.timestamp = item.published;
  return embed;
}

/** Telegram HTML: a bold linked title, the text, the credit and hashtags. */
export function telegramHtml(item, limit) {
  const parts = item.composed
    ? [`${item.nsfw ? '🔞 ' : ''}${htmlEscape(item.text)}`, htmlEscape(tagLine(item)), item.url ? htmlEscape(item.url) : '']
    : [`${item.nsfw ? '🔞 ' : ''}<b>${item.url ? `<a href="${htmlEscape(item.url)}">${htmlEscape(item.title)}</a>` : htmlEscape(item.title)}</b>`, item.text && item.text !== item.title ? htmlEscape(item.text.slice(0, 600)) : '', htmlEscape(item.credit), htmlEscape(tagLine(item))];
  const joined = parts.filter(Boolean).join('\n\n');
  return joined.length <= limit ? joined : `${joined.slice(0, limit - 1).replace(/<[^>]*$/, '').replace(/&[a-z]*$/, '')}…`;
}

/**
 * Sends one item. Returns the post's address when the platform gives one. With the destination's
 * embeds on (the default), Discord gets an embed, Telegram a photo with a caption (spoilered when
 * NSFW) or a message with a link preview, and Bluesky a link card; off, the template's plain text.
 */
export async function sendItem(env, destination, item, {fetchImpl = fetch, now = Date.now()} = {}) {
  const message = item.composed ? composedMessage(item) : render(destination.template, item);
  const rich = destination.embeds !== false;
  if (destination.type === 'discord') {
    const payload = {allowed_mentions: {parse: []}};
    if (rich) {
      const embed = discordEmbed(item);
      payload.content = (item.composed ? [`${item.nsfw ? '🔞 ' : ''}${item.text}`, tagLine(item)].filter(Boolean).join('\n\n') : `${item.nsfw ? '🔞 NSFW' : ''}`).slice(0, 2000);
      if (embed.title || embed.image || embed.description) payload.embeds = [embed];
      if (!payload.content && !payload.embeds) payload.content = message.slice(0, 2000);
    } else {
      payload.content = message.slice(0, 2000);
    }
    const response = await fetchImpl(`${destination.target}?wait=true`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(payload)});
    if (!response.ok) throw new Error(`Discord answered HTTP ${response.status}${response.status === 404 ? ': the webhook was deleted' : ''}`);
    const answer = await readJsonAnswer(response);
    const [guild, channel, id] = [answer?.guild_id, answer?.channel_id, answer?.id].map((value) => String(value ?? '').replace(/\D/g, ''));
    return guild && channel && id ? `https://discord.com/channels/${guild}/${channel}/${id}` : '';
  }
  if (destination.type === 'telegram') {
    const token = await readKey(env, 'TELEGRAM_BOT_TOKEN');
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN isn’t saved on the Keys page.');
    const photo = rich && item.image;
    const method = photo ? 'sendPhoto' : 'sendMessage';
    const body = photo
      ? {chat_id: destination.target, photo: item.image, caption: telegramHtml(item, 1024), parse_mode: 'HTML', has_spoiler: Boolean(item.nsfw)}
      : rich
        ? {chat_id: destination.target, text: telegramHtml(item, 4096), parse_mode: 'HTML', link_preview_options: item.url ? {url: item.url, prefer_large_media: true} : {is_disabled: true}}
        : {chat_id: destination.target, text: message.slice(0, 4096), link_preview_options: {is_disabled: !item.url, url: item.url || undefined}};
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
    const answer = await readJsonAnswer(response);
    if (!response.ok || !answer?.ok) throw new Error(`Telegram answered HTTP ${response.status}${answer?.error_code ? ` (${Number(answer.error_code)})` : ''}`);
    const id = Number(answer?.result?.message_id);
    return destination.target.startsWith('@') && Number.isSafeInteger(id) ? `https://t.me/${destination.target.slice(1)}/${id}` : '';
  }
  if (destination.type === 'reddit') {
    // A link post to the item, or to the image when there is only an image; otherwise a text post.
    await queueRedditPost(env, {id: `feeder-${destination.id}-${item.key}`.slice(0, 120), text: item.title}, message, {subreddit: destination.target, url: item.url || item.image || '', nsfw: item.nsfw});
    return '';
  }
  if (destination.type === 'restricted') {
    await addToFeed(env, item, now);
    return 'https://akasammythepuppy.me/restricted/';
  }
  if (destination.type === 'webhook') {
    const response = await fetchImpl(destination.target, {method: 'POST', headers: {'content-type': 'application/json', 'user-agent': USER_AGENT}, body: JSON.stringify({message, title: item.title, text: item.text, url: item.url, image: item.image, imageAlt: item.imageAlt ?? '', credit: item.credit, tags: item.tags, hashtags: item.hashtags ?? [], nsfw: item.nsfw, rating: item.rating, own: item.own, composed: Boolean(item.composed), published: item.published, embed: discordEmbed(item)})});
    if (!response.ok) throw new Error(`The webhook answered HTTP ${response.status}`);
    return '';
  }
  if (SFW_ONLY.has(destination.type)) {
    if (item.nsfw) throw new Error('NSFW never goes to Bluesky or X.');
    const sender = SENDERS[destination.type];
    if (!(await sender.ready(env))) throw new Error(`${DESTINATION_TYPES[destination.type]} has no keys saved.`);
    // X makes its own card from the link in the text; Bluesky needs the card in the post.
    const external = rich && destination.type === 'bluesky' && item.url ? {uri: item.url, title: (item.composed ? hostOf(item.url) : item.title).slice(0, 300), description: (item.composed ? '' : item.text || item.credit || '').slice(0, 1000)} : null;
    return sender.send(env, {id: item.key, text: message, tags: [], ...(external ? {external} : {})}, {fetchImpl, now, session: {}});
  }
  throw new Error('Unknown destination type.');
}

// ---------------------------------------------------------------------------- the run

async function appendLog(env, entries) {
  if (!entries.length) return;
  const log = await readJson(env, LOG_KEY, []);
  await env.FEEDS.put(LOG_KEY, JSON.stringify([...entries, ...(Array.isArray(log) ? log : [])].slice(0, LOG_LIMIT)));
}

/** Every enabled source's items after its filters, keyed by source ID, with what failed. */
async function gather(env, config, now, options) {
  const bySource = new Map();
  const problems = [];
  const counts = {};
  for (const source of config.sources.filter((item) => item.enabled)) {
    try {
      const {kept, refused} = filterSource(await fetchSource(env, source, options), source, {now, maxAgeHours: config.run.maxAgeHours});
      bySource.set(source.id, kept.map((item) => ({...item, sourceLabel: source.label})));
      counts[source.id] = {kept: kept.length, refused};
    } catch (failure) {
      problems.push(`${source.label}: ${String(failure?.message ?? failure).slice(0, 160)}`);
    }
  }
  return {bySource, problems, counts};
}

/**
 * One run of the Feeder. A dry run sends and records nothing, and with `ignoreSchedule` treats every
 * enabled destination as due (one item each), to show what would go where. Returns the plan.
 */
export async function runFeeder(env, now = Date.now(), {dryRun = false, ignoreSchedule = false, onlyDestination = null, composedOnly = false, fetchImpl = fetch, ...options} = {}) {
  if (!env.FEEDS) return {ok: false, detail: 'FEEDS isn’t bound.'};
  const config = await readConfig(env);
  // Paused stops scheduled runs; a composed post Sammy sends now (composedOnly) still goes out.
  if (config.run.paused && !dryRun && !composedOnly) return {ok: true, detail: 'Paused.', plan: []};
  const state = await readJson(env, STATE_KEY, {});
  const plan = [];
  const log = [];
  const stamp = new Date(now).toISOString();
  let budget = config.run.maxPerRun;

  // Posts Sammy composed come first and ignore the schedule (but never the audience rule).
  const posts = await readPosts(env);
  let postsChanged = false;
  for (const post of posts.filter((item) => item.status === 'scheduled' && (!item.at || localInstant(item.at) <= now))) {
    if (onlyDestination && !post.destinations.includes(onlyDestination)) continue;
    const item = {key: `post:${post.id}`, sourceId: null, own: true, composed: true, title: post.title || text(post.text.split('\n')[0], 300), text: post.text, url: post.url ?? '', image: post.image ?? '', imageAlt: post.imageAlt ?? '', tags: post.hashtags ?? post.tags ?? [], hashtags: post.hashtags ?? [], rating: post.nsfw ? 'e' : 's', nsfw: Boolean(post.nsfw), published: stamp, credit: '', score: 0, sourceLabel: 'Composed'};
    const results = {...(post.results ?? {})};
    for (const destination of config.destinations.filter((entry) => post.destinations.includes(entry.id) && entry.enabled)) {
      if (results[destination.id]?.ok) continue;
      const reason = destinationRefusal(item, destination);
      if (reason) { results[destination.id] = {ok: false, detail: reason}; continue; }
      plan.push({destination: destination.label, title: item.title, url: item.url, source: 'Composed', nsfw: item.nsfw});
      if (dryRun) continue;
      try { results[destination.id] = {ok: true, url: await sendItem(env, destination, item, {fetchImpl, now})}; }
      catch (failure) { results[destination.id] = {ok: false, detail: String(failure?.message ?? failure).slice(0, 200)}; }
      log.push({at: stamp, destination: destination.label, title: item.title, url: results[destination.id].url ?? '', ok: results[destination.id].ok, detail: results[destination.id].detail ?? 'Composed post'});
    }
    if (!dryRun) {
      post.results = results;
      post.status = Object.values(results).every((result) => result.ok) ? 'sent' : 'failed';
      post.sentAt = stamp;
      postsChanged = true;
    }
  }
  if (postsChanged) await env.FEEDS.put(POSTS_KEY, JSON.stringify(posts.slice(0, MAX_STORED_POSTS)));

  const due = composedOnly ? [] : config.destinations.filter((destination) => destination.enabled && (!onlyDestination || destination.id === onlyDestination))
    .map((destination) => {
      const own = state[destination.id] ?? {};
      const when = ignoreSchedule ? {count: destination.schedule.perSlot || 1, slots: [], today: newYorkClock(now).day === own.day ? own : {day: newYorkClock(now).day, count: 0, own: 0, slots: []}, why: ''} : dueNow(destination, own, now);
      return {destination, when, own};
    });
  const skipped = due.filter((entry) => !entry.when.count).map((entry) => ({destination: entry.destination.label, why: entry.when.why}));
  const active = due.filter((entry) => entry.when.count);
  const {bySource, problems, counts} = active.length ? await gather(env, config, now, options) : {bySource: new Map(), problems: [], counts: {}};
  const dedupeMs = config.run.dedupeDays * 86400000;

  for (const {destination, when, own} of active) {
    if (budget <= 0 && !dryRun) { skipped.push({destination: destination.label, why: 'this run’s limit was reached'}); continue; }
    const seen = own.seen ?? {};
    const routes = config.routes.filter((route) => route.enabled && route.destinations.includes(destination.id));
    const candidates = [...new Map(routes.flatMap((route) => route.sources.flatMap((id) => bySource.get(id) ?? [])).map((item) => [item.key, item])).values()]
      .filter((item) => !seen[item.key] && !destinationRefusal(item, destination));
    const picked = pickItems(candidates, dryRun ? when.count : Math.min(when.count, budget), when.today, destination.schedule.ownShare);
    if (!picked.length) { skipped.push({destination: destination.label, why: routes.length ? 'nothing new passed its filters' : 'no route sends to it'}); continue; }
    const today = {...when.today, slots: [...when.today.slots, ...when.slots]};
    for (const item of picked) {
      plan.push({destination: destination.label, title: item.title, url: item.url, source: item.sourceLabel, nsfw: item.nsfw, own: item.own});
      if (dryRun) continue;
      budget -= 1;
      let entry;
      try { entry = {ok: true, url: await sendItem(env, destination, item, {fetchImpl, now})}; }
      catch (failure) { entry = {ok: false, detail: String(failure?.message ?? failure).slice(0, 200)}; }
      seen[item.key] = stamp;
      today.count += 1;
      if (item.own) today.own += 1;
      log.push({at: stamp, destination: destination.label, title: item.title, url: entry.url || item.url, ok: entry.ok, detail: entry.detail ?? item.sourceLabel});
    }
    if (!dryRun) {
      for (const [key, at] of Object.entries(seen)) if (now - Date.parse(at) > dedupeMs) delete seen[key];
      state[destination.id] = {...today, seen, lastAt: stamp};
    }
  }
  if (!dryRun) {
    await env.FEEDS.put(STATE_KEY, JSON.stringify(state));
    await appendLog(env, [...log, ...problems.map((problem) => ({at: stamp, destination: '', title: '', url: '', ok: false, detail: problem}))]);
  }
  const sent = log.filter((entry) => entry.ok).length;
  return {ok: !log.some((entry) => !entry.ok) && !problems.length, detail: dryRun ? `Would post ${plan.length}.` : `Posted ${sent} of ${log.length}.`, plan, skipped, problems, counts};
}

// ---------------------------------------------------------------------------- console backend

/** GET /feeder: the config (secrets masked), composed posts, the log and readiness. */
export async function openFeeder(env) {
  return [{
    config: maskConfig(await readConfig(env)),
    posts: (await readPosts(env)).slice(0, MAX_POSTS),
    log: (await readJson(env, LOG_KEY, [])).slice(0, 60),
    presets: PRESETS,
    types: {sources: SOURCE_TYPES, destinations: DESTINATION_TYPES},
    templates: DEFAULT_TEMPLATES,
    blocked: BLOCKED_TAGS,
    ready: {telegram: Boolean(await readKey(env, 'TELEGRAM_BOT_TOKEN')), reddit: Boolean(await readKey(env, 'REDDIT_PUSH_SECRET')), bluesky: await SENDERS.bluesky.ready(env).catch(() => false), x: await SENDERS.x.ready(env).catch(() => false), e621Login: Boolean(await readKey(env, 'E621_API_KEY'))}
  }, 200];
}

async function saveConfig(env, next, previous) {
  const {config, errors} = checkFeederConfig(next, previous);
  if (errors.length) return [{error: 'invalid', text: errors[0], errors}, 400];
  await env.FEEDS.put(CONFIG_KEY, JSON.stringify(config));
  return [{ok: true, config: maskConfig(config)}, 200];
}

function upsert(listed, item) {
  const index = listed.findIndex((entry) => entry.id === item.id);
  return index === -1 ? [...listed, item] : listed.map((entry, at) => (at === index ? item : entry));
}

/**
 * POST /feeder/change. Actions: save (the whole config, from the JSON editor), run (settings),
 * source / destination / route (intent save or delete), preview (a source's items), dry (a dry run),
 * now (a real run), message (a test message to one destination), post (intent add, delete, send).
 */
export async function changeFeeder(env, body, {now = Date.now(), fetchImpl = fetch, ...options} = {}) {
  if (!env.FEEDS) return [{error: 'unbound', text: 'FEEDS isn’t bound, so nothing can be saved.'}, 503];
  const action = String(body?.action ?? '');
  const previous = await readConfig(env);
  if (action === 'save') return saveConfig(env, body.config, previous);
  if (action === 'run') return saveConfig(env, {...previous, run: {...previous.run, ...(body.run ?? {})}}, previous);
  if (['source', 'destination', 'route'].includes(action)) {
    const group = `${action}s`;
    const id = String(body?.item?.id ?? body?.id ?? '');
    if (body.intent === 'delete') {
      const next = {...previous, [group]: previous[group].filter((item) => item.id !== id)};
      if (action !== 'route') next.routes = next.routes.map((route) => ({...route, [group]: route[group].filter((entry) => entry !== id)})).filter((route) => route.sources.length && route.destinations.length);
      return saveConfig(env, next, previous);
    }
    const item = {...(body.item ?? {}), id: id || newId(action.slice(0, 3))};
    return saveConfig(env, {...previous, [group]: upsert(previous[group], item)}, previous);
  }
  if (action === 'preview') {
    const source = previous.sources.find((item) => item.id === body.id);
    if (!source) return [{error: 'gone', text: 'That source isn’t saved.'}, 404];
    try {
      const all = await fetchSource(env, source, options);
      const {kept, refused} = filterSource(all, source, {now, maxAgeHours: previous.run.maxAgeHours});
      return [{ok: true, fetched: all.length, kept: kept.length, refused, items: kept.sort(newest).slice(0, 12).map(({title, url, nsfw, rating, published, credit, own}) => ({title, url, nsfw, rating, published, credit, own}))}, 200];
    } catch (failure) {
      return [{ok: false, text: String(failure?.message ?? failure).slice(0, 200)}, 200];
    }
  }
  if (action === 'dry') return [await runFeeder(env, now, {dryRun: true, ignoreSchedule: body.ignoreSchedule !== false, onlyDestination: body.id || null, fetchImpl, ...options}), 200];
  if (action === 'now') {
    if (previous.run.paused) return [{ok: false, text: 'The Feeder is paused. Resume it first, or use a dry run.'}, 409];
    return [await runFeeder(env, now, {fetchImpl, ...options}), 200];
  }
  if (action === 'message') {
    const destination = previous.destinations.find((item) => item.id === body.id);
    if (!destination) return [{error: 'gone', text: 'That destination isn’t saved.'}, 404];
    const item = {key: `test-${now}`, own: true, title: 'Feeder test 🐾 if you can see this, this destination works!', text: 'Feeder test 🐾 if you can see this, this destination works!', url: 'https://akasammythepuppy.me/', image: '', tags: [], rating: 's', nsfw: false, credit: 'Sammy The Femboy Puppy', sourceLabel: 'Test'};
    try { return [{ok: true, text: 'The test message went out.', url: await sendItem(env, destination, item, {fetchImpl, now}) || undefined}, 200]; }
    catch (failure) { return [{ok: false, text: String(failure?.message ?? failure).slice(0, 200)}, 200]; }
  }
  if (action === 'post') {
    const posts = await readPosts(env);
    if (body.intent === 'delete') { await env.FEEDS.put(POSTS_KEY, JSON.stringify(posts.filter((post) => post.id !== body.id))); return [{ok: true, text: 'Deleted it.'}, 200]; }
    const raw = body.post ?? {};
    const destinations = list(raw.destinations).filter((id) => previous.destinations.some((item) => item.id === id));
    const postText = String(raw.text ?? '').trim().slice(0, 4000);
    const at = String(raw.at ?? '').trim();
    const errors = [];
    if (!postText) errors.push('Write the post.');
    const site = raw.site === true || raw.site === 'true' || raw.site === '1';
    if (!destinations.length && !site) errors.push('Choose at least one destination, or show it on your site.');
    if (at && !Number.isFinite(localInstant(at))) errors.push('The time is a date and time, like 2027-01-04T21:00.');
    const url = String(raw.url ?? '').trim() ? publicHttps(raw.url) : '';
    const image = String(raw.image ?? '').trim() ? publicHttps(raw.image) : '';
    if (url === null) errors.push('The link needs a public https address.');
    if (image === null) errors.push('The image needs a public https address.');
    const imageAlt = text(raw.imageAlt, 300);
    if (image && !imageAlt) errors.push('Describe the image for people who can’t see it (its alt text).');
    const nsfw = raw.nsfw === true || raw.nsfw === 'true' || raw.nsfw === '1';
    if (nsfw && destinations.some((id) => { const destination = previous.destinations.find((item) => item.id === id); return destination.audience !== 'adult' || SFW_ONLY.has(destination.type); })) errors.push('An NSFW post can only go to destinations marked adult.');
    // The media library's addresses are public and ungated, so an NSFW image never comes from it.
    if (nsfw && image && /^https:\/\/akasammythepuppy\.me\/media\//.test(image)) errors.push('An NSFW image can’t come from your media library: its address on your site is public. Use an image hosted elsewhere, or post without one.');
    if (nsfw && site) errors.push('An NSFW post can’t show on your site: the public site carries no NSFW.');
    if (posts.filter((post) => post.status === 'scheduled').length >= MAX_POSTS) errors.push(`At most ${MAX_POSTS} posts can wait.`);
    if (errors.length) return [{error: 'invalid', text: errors[0], errors}, 400];
    const post = {id: newId('post'), title: text(raw.title, 300), text: postText, url, image, imageAlt: image ? imageAlt : '', hashtags: hashtags(raw.hashtags ?? raw.tags), destinations, site, at, nsfw, status: destinations.length ? 'scheduled' : 'sent', results: {}, createdAt: new Date(now).toISOString()};
    await env.FEEDS.put(POSTS_KEY, JSON.stringify([post, ...posts].slice(0, MAX_STORED_POSTS)));
    if (!destinations.length) return [{ok: true, text: at ? `It shows on your site from ${at.replace('T', ' ')} New York time.` : 'It’s on your site now, at /social/posts/.'}, 200];
    if (!at && body.intent === 'send') {
      const result = await runFeeder(env, now, {dryRun: false, onlyDestination: null, fetchImpl, ...options, composedOnly: true});
      return [{ok: result.ok, text: result.ok ? 'Sent.' : 'Sent, with problems: see the log.', result}, 200];
    }
    return [{ok: true, text: at ? `Scheduled for ${at.replace('T', ' ')} New York time.` : 'Queued: it goes out on the next run, within five minutes.'}, 200];
  }
  return [{error: 'bad_action', text: 'That change wasn’t recognised.'}, 400];
}
