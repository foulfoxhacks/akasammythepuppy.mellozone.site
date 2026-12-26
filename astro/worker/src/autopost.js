// Autopost: Sammy's text posts, sent on the site's own clock (site-jobs.js, every 5 minutes).
//
// A week of posts is one JSON file in src/data/autopost/, named for the Monday it starts
// (2026-12-28.json). Committing the file is the approval: tools/autopost-queue.mjs bundles every
// week into worker/src/generated/autopost-queue.js (prebuild, and checked by
// `npm run check:autopost`), so the Worker that deploys from that commit is the one that sends it.
// Nothing is read from the network or rewritten at send time: the text that was reviewed in Git is
// the text that goes out.
//
// Each post names a time in Sammy's zone (America/New_York) and the platforms it goes to. Every
// (post, platform) pair is sent at most once: the job claims a row in the D1 table autopost_log
// before it sends, so two overlapping alarms can't both post it. A post that is more than
// LATE_LIMIT_MS overdue (the clock was down, or a week was committed late) is skipped and logged
// as skipped rather than dumped all at once. At most MAX_PER_RUN posts go out per run, so a
// backlog drains slowly instead of flooding a timeline.
//
// Platforms:
// - bluesky: an app password (Settings, Privacy and security, App passwords), saved on the
//   console's Keys page under "Autopost". Hashtags and links become rich-text facets, so they are
//   clickable and feed-indexed.
// - x: OAuth 1.0a user keys for an X developer app with write access, saved the same way. Posting
//   through the X API needs a plan that allows it; until all four keys are saved, X is skipped.
// - tiktok: a one-photo post (TikTok has no text posts): the card tools/autopost-cards.mjs drew,
//   pulled from akasammythepuppy.me/autopost/, with the text and hashtags as its caption. It uses
//   the console connection "tiktokpost" (scope video.publish), a TikTok app of its own so the
//   working read connection is never touched. Until TikTok audits that app, TikTok makes every
//   post it sends private ("only me"); the job asks TikTok which privacy levels it may use and
//   picks public only when TikTok offers it.
//
// - discord: a webhook for one channel (DISCORD_AUTOPOST_WEBHOOK on the Keys page). Mentions are
//   switched off, so a post never pings anyone.
// - telegram: a bot (TELEGRAM_BOT_TOKEN) that is an administrator of the channel TELEGRAM_CHANNEL.
//
// A platform without its keys is left out and the run says so; the post's row is not written, so
// it goes out once the keys are saved, if that is still within LATE_LIMIT_MS of its time.
// AUTOPOST_PAUSED=true on the Worker, or the console key autopost:paused in FEEDS, stops sending.

import { readKey } from './admin-keys.js';
import { DEFAULT_OPTIONS, DEFAULT_SLOTS, PLATFORMS, TEST_POST, URL_PATTERN, cardUrl, checkOptions, checkSlots, composeText, forPlatform, localInstant, weekdayOf } from './autopost-rules.js';
import { usableGrant } from './admin-connections.js';
import { queueRedditPost, redditAppCheck } from './reddit-push.js';
import { AUTOPOST_WEEKS } from './generated/autopost-queue.js';

// The defaults for the console's posting rules (DEFAULT_OPTIONS in autopost-rules.js), which can change them.
export const LATE_LIMIT_MS = 3 * 3600000;
export const MAX_PER_RUN = 2;
export const MAX_ATTEMPTS = 3;
export const RETRY_AFTER_MS = 20 * 60000;
export const PAUSE_KEY = 'autopost:paused';
// Set from the console's Autopost page, in FEEDS, so they take effect on the next run, with no build.
export const PLATFORMS_OFF_KEY = 'autopost:platforms-off';
export const SLOTS_KEY = 'autopost:slots';
export const OPTIONS_KEY = 'autopost:options';
const BSKY = 'https://bsky.social/xrpc';
const encoder = new TextEncoder();

/** Every post of every week, with its instant and platforms, in time order. */
export function queuedPosts(weeks = AUTOPOST_WEEKS) {
  return weeks.flatMap((week) => week.posts.map((post) => ({
    ...post,
    week: week.week,
    instant: localInstant(post.at),
    platforms: post.platforms ?? week.platforms ?? ['bluesky'],
    lang: post.lang ?? week.lang ?? 'en'
  }))).sort((a, b) => a.instant - b.instant);
}

// ------------------------------------------------------------------------------------ Bluesky

const byteIndex = (text, index) => encoder.encode(text.slice(0, index)).length;

/** Rich-text facets for the links and hashtags in a Bluesky post, as byte ranges. */
export function blueskyFacets(text) {
  const facets = [];
  for (const match of text.matchAll(URL_PATTERN)) {
    facets.push({index: {byteStart: byteIndex(text, match.index), byteEnd: byteIndex(text, match.index + match[0].length)}, features: [{$type: 'app.bsky.richtext.facet#link', uri: match[0]}]});
  }
  for (const match of text.matchAll(/(^|\s)#([A-Za-z][A-Za-z0-9_]{1,63})/g)) {
    const start = match.index + match[1].length;
    facets.push({index: {byteStart: byteIndex(text, start), byteEnd: byteIndex(text, start + 1 + match[2].length)}, features: [{$type: 'app.bsky.richtext.facet#tag', tag: match[2]}]});
  }
  return facets.sort((a, b) => a.index.byteStart - b.index.byteStart);
}

async function blueskyCredentials(env) {
  const identifier = await readKey(env, 'BLUESKY_IDENTIFIER');
  const password = await readKey(env, 'BLUESKY_APP_PASSWORD');
  return identifier && password ? {identifier, password} : null;
}

async function sendBluesky(env, post, {fetchImpl, now, session}) {
  if (!session.bluesky) {
    const credentials = await blueskyCredentials(env);
    const response = await fetchImpl(`${BSKY}/com.atproto.server.createSession`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(credentials)});
    if (!response.ok) throw new Error(`Bluesky sign-in answered HTTP ${response.status}`);
    const body = await response.json();
    session.bluesky = {did: body.did, token: body.accessJwt};
  }
  const text = composeText(post);
  const record = {$type: 'app.bsky.feed.post', text, createdAt: new Date(now).toISOString(), langs: [post.lang ?? 'en']};
  const facets = blueskyFacets(text);
  if (facets.length) record.facets = facets;
  // A link card, from the Feeder (feeder.js sendItem). Autopost posts carry none.
  if (post.external?.uri) record.embed = {$type: 'app.bsky.embed.external', external: {uri: post.external.uri, title: post.external.title ?? '', description: post.external.description ?? ''}};
  const response = await fetchImpl(`${BSKY}/com.atproto.repo.createRecord`, {
    method: 'POST',
    headers: {'content-type': 'application/json', authorization: `Bearer ${session.bluesky.token}`},
    body: JSON.stringify({repo: session.bluesky.did, collection: 'app.bsky.feed.post', record})
  });
  if (!response.ok) throw new Error(`Bluesky answered HTTP ${response.status}`);
  const {uri} = await response.json();
  const rkey = String(uri ?? '').split('/').pop();
  return rkey ? `https://bsky.app/profile/${session.bluesky.did}/post/${rkey}` : String(uri ?? '');
}

// ------------------------------------------------------------------------------------ X

const X_KEYS = ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'];
const percent = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

async function xCredentials(env) {
  const values = await Promise.all(X_KEYS.map((name) => readKey(env, name)));
  return values.every(Boolean) ? Object.fromEntries(X_KEYS.map((name, index) => [name, values[index]])) : null;
}

/** The OAuth 1.0a Authorization header for a JSON POST (the body is not part of the signature). */
export async function xAuthorization(method, url, keys, {nonce, timestamp}) {
  const oauth = {
    oauth_consumer_key: keys.X_API_KEY,
    oauth_nonce: nonce,
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(timestamp),
    oauth_token: keys.X_ACCESS_TOKEN,
    oauth_version: '1.0'
  };
  const parameters = Object.entries(oauth).map(([key, value]) => [percent(key), percent(value)]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const base = [method.toUpperCase(), percent(url), percent(parameters.map(([key, value]) => `${key}=${value}`).join('&'))].join('&');
  const signingKey = `${percent(keys.X_API_SECRET)}&${percent(keys.X_ACCESS_SECRET)}`;
  const key = await crypto.subtle.importKey('raw', encoder.encode(signingKey), {name: 'HMAC', hash: 'SHA-1'}, false, ['sign']);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(base)))));
  const header = {...oauth, oauth_signature: signature};
  return `OAuth ${Object.entries(header).map(([k, v]) => `${percent(k)}="${percent(v)}"`).join(', ')}`;
}

async function sendX(env, post, {fetchImpl, now}) {
  const keys = await xCredentials(env);
  const url = 'https://api.x.com/2/tweets';
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const authorization = await xAuthorization('POST', url, keys, {nonce, timestamp: Math.floor(now / 1000)});
  const response = await fetchImpl(url, {method: 'POST', headers: {'content-type': 'application/json', authorization}, body: JSON.stringify({text: composeText(post)})});
  if (!response.ok) throw new Error(`X answered HTTP ${response.status}`);
  const id = (await response.json())?.data?.id;
  return id ? `https://x.com/i/web/status/${id}` : '';
}

// ------------------------------------------------------------------------------------ TikTok

const TIKTOK = 'https://open.tiktokapis.com/v2';

// What to do about the creator_info errors TikTok documents, so the log names the next step.
export const TIKTOK_HINTS = {
  access_token_invalid: 'the TikTok posting token is expired or revoked; reconnect TikTok posting',
  scope_not_authorized: 'the grant lacks video.publish; add the Content Posting API to the app and reconnect',
  scope_permission_missed: 'the grant lacks video.publish; add the Content Posting API to the app and reconnect',
  unaudited_client_can_only_post_to_private_accounts: 'set the TikTok account to private until the app passes TikTok’s audit',
  spam_risk_too_many_posts: 'TikTok’s daily post limit was reached; it retries later',
  reached_active_user_cap: 'the unaudited app has reached TikTok’s daily user cap'
};

async function tiktokGrant(env) {
  const {grant} = await usableGrant(env, 'tiktokpost').catch(() => ({}));
  return grant?.scopes?.includes('video.publish') ? grant : null;
}

/** The first line of a post, as TikTok's photo title (at most 90 characters, no hashtags). */
export const tiktokTitle = (text) => {
  const line = text.trim().split('\n')[0].replace(URL_PATTERN, '').trim();
  return [...line].length > 90 ? `${[...line].slice(0, 89).join('')}…` : line;
};

async function sendTikTok(env, post, {fetchImpl}) {
  const grant = await tiktokGrant(env);
  const headers = {authorization: `Bearer ${grant.accessToken}`, 'content-type': 'application/json; charset=UTF-8'};
  const info = await fetchImpl(`${TIKTOK}/post/publish/creator_info/query/`, {method: 'POST', headers});
  const answer = await info.json().catch(() => ({}));
  const creator = answer?.data;
  if (!info.ok || !creator || (answer?.error?.code && answer.error.code !== 'ok')) {
    // TikTok's error code is what tells an expired token from a missing scope or an account the
    // sandbox app does not list, so keep it (never the token, never TikTok's free-text message).
    const code = String(answer?.error?.code ?? '').replace(/[^a-z0-9_]/gi, '').slice(0, 60);
    throw new Error(`TikTok creator info answered HTTP ${info.status}${code ? ` (${code})` : ''}${TIKTOK_HINTS[code] ? `: ${TIKTOK_HINTS[code]}` : ''}`);
  }
  const options = creator.privacy_level_options ?? [];
  const privacy = options.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : options.includes('SELF_ONLY') ? 'SELF_ONLY' : options[0];
  if (!privacy) throw new Error('TikTok offered no privacy level for this account');
  const response = await fetchImpl(`${TIKTOK}/post/publish/content/init/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      post_info: {title: tiktokTitle(post.text), description: composeText(post), privacy_level: privacy, disable_comment: Boolean(creator.comment_disabled), auto_add_music: true},
      source_info: {source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [cardUrl(post)]},
      post_mode: 'DIRECT_POST',
      media_type: 'PHOTO'
    })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || (body?.error?.code && body.error.code !== 'ok')) throw new Error(`TikTok answered HTTP ${response.status}${body?.error?.code ? ` (${String(body.error.code).slice(0, 60)})` : ''}`);
  // TikTok publishes asynchronously and gives no post URL here; keep its publish id and privacy.
  return `tiktok:${String(body?.data?.publish_id ?? '').slice(0, 80)}${privacy === 'PUBLIC_TO_EVERYONE' ? '' : ' (private until the app is audited)'}`;
}

// ------------------------------------------------------------------------------------ Discord

/**
 * A message in Sammy's announcement channel through its webhook. allowed_mentions is empty, so a
 * post can never ping @everyone or a role, whatever its text says. ?wait=true makes Discord answer
 * with the message, so the log keeps its id.
 */
async function sendDiscord(env, post, {fetchImpl}) {
  const webhook = await readKey(env, 'DISCORD_AUTOPOST_WEBHOOK');
  const response = await fetchImpl(`${webhook}?wait=true`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({content: composeText(post), allowed_mentions: {parse: []}})
  });
  if (!response.ok) throw new Error(`Discord answered HTTP ${response.status}`);
  const message = await response.json().catch(() => ({}));
  const id = String(message?.id ?? '').replace(/\D/g, '');
  const channel = String(message?.channel_id ?? '').replace(/\D/g, '');
  const guild = String(message?.guild_id ?? '').replace(/\D/g, '');
  return guild && channel && id ? `https://discord.com/channels/${guild}/${channel}/${id}` : (id ? `discord:${id}` : '');
}

// ------------------------------------------------------------------------------------ Telegram

async function telegramCredentials(env) {
  const token = await readKey(env, 'TELEGRAM_BOT_TOKEN');
  const channel = await readKey(env, 'TELEGRAM_CHANNEL');
  return token && channel ? {token, channel} : null;
}

/** A message in Sammy's Telegram channel from the bot, with the link preview shown. */
async function sendTelegram(env, post, {fetchImpl}) {
  const {token, channel} = await telegramCredentials(env);
  const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({chat_id: channel, text: composeText(post), link_preview_options: {is_disabled: false}})
  });
  const body = await response.json().catch(() => ({}));
  // Telegram's description never holds the token, but the URL does: keep only the status and code.
  if (!response.ok || !body?.ok) throw new Error(`Telegram answered HTTP ${response.status}${body?.error_code ? ` (${Number(body.error_code)})` : ''}`);
  const id = Number(body?.result?.message_id);
  return channel.startsWith('@') && Number.isSafeInteger(id) ? `https://t.me/${channel.slice(1)}/${id}` : (Number.isSafeInteger(id) ? `telegram:${id}` : '');
}

// ------------------------------------------------------------------------------------ checks
// Each asks the platform whether the saved keys would let a post through, without posting. Returns a
// short sentence; throws one naming the HTTP status (never a key, never the platform's own text).

async function checkBluesky(env, {fetchImpl}) {
  const response = await fetchImpl(`${BSKY}/com.atproto.server.createSession`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(await blueskyCredentials(env))});
  if (!response.ok) throw new Error(`Bluesky sign-in answered HTTP ${response.status}`);
  const handle = String((await response.json().catch(() => ({})))?.handle ?? '').replace(/[^a-z0-9.-]/gi, '');
  return `Signed in${handle ? ` as @${handle}` : ''}.`;
}

async function checkX(env, {fetchImpl, now}) {
  const url = 'https://api.x.com/2/users/me';
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const authorization = await xAuthorization('GET', url, await xCredentials(env), {nonce, timestamp: Math.floor(now / 1000)});
  const response = await fetchImpl(url, {headers: {authorization}});
  if (!response.ok) throw new Error(`X answered HTTP ${response.status}`);
  const username = String((await response.json().catch(() => ({})))?.data?.username ?? '').replace(/\W/g, '');
  return `Keys accepted${username ? ` for @${username}` : ''}. Posting also needs an X API plan that allows it.`;
}

async function checkTikTok(env, {fetchImpl}) {
  const grant = await tiktokGrant(env);
  const info = await fetchImpl(`${TIKTOK}/post/publish/creator_info/query/`, {method: 'POST', headers: {authorization: `Bearer ${grant.accessToken}`, 'content-type': 'application/json; charset=UTF-8'}});
  const answer = await info.json().catch(() => ({}));
  const code = String(answer?.error?.code ?? '').replace(/[^a-z0-9_]/gi, '').slice(0, 60);
  if (!info.ok || !answer?.data || (code && code !== 'ok')) throw new Error(`TikTok creator info answered HTTP ${info.status}${code ? ` (${code})` : ''}${TIKTOK_HINTS[code] ? `: ${TIKTOK_HINTS[code]}` : ''}`);
  const name = String(answer.data.creator_username ?? '').replace(/[^\w.]/g, '');
  const options = answer.data.privacy_level_options ?? [];
  return `Ready to post${name ? ` as @${name}` : ''}${options.includes('PUBLIC_TO_EVERYONE') ? ', publicly' : ', privately only until TikTok audits the app'}.`;
}

async function checkDiscord(env, {fetchImpl}) {
  // A GET on a webhook describes it and posts nothing.
  const response = await fetchImpl(await readKey(env, 'DISCORD_AUTOPOST_WEBHOOK'));
  if (!response.ok) throw new Error(`Discord answered HTTP ${response.status}${response.status === 404 ? ': the webhook was deleted' : ''}`);
  const name = String((await response.json().catch(() => ({})))?.name ?? '').replace(/[<>]/g, '').slice(0, 80);
  return `Webhook${name ? ` “${name}”` : ''} is live.`;
}

async function checkTelegram(env, {fetchImpl}) {
  const {token, channel} = await telegramCredentials(env);
  const call = async (method, query = '') => {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}${query}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body?.ok) throw new Error(`Telegram ${method} answered HTTP ${response.status}${body?.error_code ? ` (${Number(body.error_code)})` : ''}`);
    return body.result;
  };
  const bot = await call('getMe');
  const member = await call('getChatMember', `?chat_id=${encodeURIComponent(channel)}&user_id=${Number(bot?.id)}`);
  if (!['administrator', 'creator'].includes(member?.status) || member?.can_post_messages === false) throw new Error('The bot is in the channel but can’t post there: make it an administrator with “Post messages”.');
  return `@${String(bot?.username ?? '').replace(/\W/g, '')} can post in ${channel}.`;
}

export const SENDERS = {
  bluesky: {ready: async (env) => Boolean(await blueskyCredentials(env)), send: sendBluesky, check: checkBluesky},
  x: {ready: async (env) => Boolean(await xCredentials(env)), send: sendX, check: checkX},
  tiktok: {ready: async (env) => Boolean(await tiktokGrant(env)), send: sendTikTok, check: checkTikTok},
  discord: {ready: async (env) => Boolean(await readKey(env, 'DISCORD_AUTOPOST_WEBHOOK')), send: sendDiscord, check: checkDiscord},
  telegram: {ready: async (env) => Boolean(await telegramCredentials(env)), send: sendTelegram, check: checkTelegram},
  // Queued for the Reddit app, which posts it as Sammy within five minutes (reddit-push.js).
  reddit: {ready: async (env) => Boolean(await readKey(env, 'REDDIT_PUSH_SECRET')), send: async (env, post) => queueRedditPost(env, post, composeText(post)), check: async (env, {now}) => redditAppCheck(env, now)}
};

/**
 * The console's per-platform test: `check` asks without posting; `post` sends TEST_POST for real.
 * Returns {ok, text, url?}. A failure's text names the HTTP status only, never a key.
 */
export async function testPlatform(env, platform, kind, {fetchImpl = fetch, now = Date.now(), senders = SENDERS} = {}) {
  const sender = senders[platform];
  if (!sender || !PLATFORMS.includes(platform) || !['check', 'post'].includes(kind)) return {ok: false, text: 'Unknown platform or test.'};
  if (!(await sender.ready(env).catch(() => false))) return {ok: false, text: 'Its keys or connection aren’t saved yet.'};
  try {
    if (kind === 'check') return {ok: true, text: await sender.check(env, {fetchImpl, now})};
    const url = await sender.send(env, TEST_POST, {fetchImpl, now, session: {}});
    return {ok: true, text: 'The test post went out.', url: /^https:\/\//.test(url) ? url : undefined};
  } catch (failure) {
    return {ok: false, text: String(failure?.message ?? failure).slice(0, 240)};
  }
}

// ------------------------------------------------------------------------------------ the job

/** The console's switches: paused, the platforms switched off, and the daily posting times. */
export async function autopostSettings(env) {
  const read = async (key) => { try { return await env.FEEDS?.get(key); } catch { return null; } };
  const parse = (text, fallback) => { try { return JSON.parse(text) ?? fallback; } catch { return fallback; } };
  const off = parse(await read(PLATFORMS_OFF_KEY), []);
  const slots = parse(await read(SLOTS_KEY), null);
  const saved = parse(await read(OPTIONS_KEY), null);
  const options = saved && typeof saved === 'object' ? {...DEFAULT_OPTIONS, ...saved} : {...DEFAULT_OPTIONS};
  return {
    options: checkOptions(options).length ? {...DEFAULT_OPTIONS} : options,
    paused: await paused(env),
    pausedByWorker: String(env.AUTOPOST_PAUSED ?? '').toLowerCase() === 'true',
    platformsOff: Array.isArray(off) ? off.filter((name) => PLATFORMS.includes(name)) : [],
    slots: Array.isArray(slots) && !checkSlots(slots).length ? slots : DEFAULT_SLOTS
  };
}

/** Saves the console's switches. Returns {settings} or {error}. */
export async function saveAutopostSettings(env, {paused: pause, platformsOff, slots, options} = {}) {
  if (!env.FEEDS) return {error: 'The FEEDS store isn’t bound, so settings can’t be saved.'};
  if (options !== undefined) {
    const merged = {...(await autopostSettings(env)).options, ...options};
    const problems = checkOptions(merged);
    if (problems.length) return {error: problems[0]};
    await env.FEEDS.put(OPTIONS_KEY, JSON.stringify(merged));
  }
  if (slots !== undefined) {
    const problems = checkSlots(slots);
    if (problems.length) return {error: problems[0]};
    await env.FEEDS.put(SLOTS_KEY, JSON.stringify(slots));
  }
  if (platformsOff !== undefined) {
    if (!Array.isArray(platformsOff) || platformsOff.some((name) => !PLATFORMS.includes(name))) return {error: 'Unknown platform.'};
    await env.FEEDS.put(PLATFORMS_OFF_KEY, JSON.stringify([...new Set(platformsOff)]));
  }
  if (pause !== undefined) {
    if (pause) await env.FEEDS.put(PAUSE_KEY, 'true');
    else await env.FEEDS.delete(PAUSE_KEY);
  }
  return {settings: await autopostSettings(env)};
}

/** Whether each platform has what it needs to post (keys or connection), never the keys. */
export async function platformReadiness(env, senders = SENDERS) {
  const ready = {};
  for (const platform of PLATFORMS) {
    try { ready[platform] = await senders[platform].ready(env); } catch { ready[platform] = false; }
  }
  return ready;
}

async function paused(env) {
  if (String(env.AUTOPOST_PAUSED ?? '').toLowerCase() === 'true') return true;
  try { return (await env.FEEDS?.get(PAUSE_KEY)) === 'true'; } catch { return false; }
}

const sentence = (parts) => parts.filter(Boolean).join(' ').slice(0, 200);

export const SIGNIN_CHECK_KEY = 'autopost:bluesky-signin';
export const SIGNIN_CHECK_MS = 24 * 3600000;

/**
 * While nothing is due, signs in to Bluesky once a day and posts nothing, so a wrong or revoked app
 * password shows on the System page before the first post fails. The result (never the password)
 * is kept in FEEDS. Returns a short phrase, or '' when there is nothing to report.
 */
export async function blueskySignInCheck(env, now, fetchImpl = fetch) {
  if (!env.FEEDS) return '';
  const credentials = await blueskyCredentials(env);
  if (!credentials) return '';
  let last = null;
  try { last = JSON.parse(await env.FEEDS.get(SIGNIN_CHECK_KEY) ?? 'null'); } catch {}
  if (!last || now - Date.parse(last.at) >= SIGNIN_CHECK_MS) {
    let ok = false;
    let detail = '';
    try {
      const response = await fetchImpl(`${BSKY}/com.atproto.server.createSession`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(credentials)});
      ok = response.ok;
      if (!ok) detail = `HTTP ${response.status}`;
    } catch (error) {
      detail = String(error?.message ?? error).slice(0, 80);
    }
    last = {at: new Date(now).toISOString(), ok, detail};
    try { await env.FEEDS.put(SIGNIN_CHECK_KEY, JSON.stringify(last)); } catch {}
  }
  const day = last.at.slice(0, 10);
  return last.ok ? `Bluesky sign-in ok (${day}).` : `Bluesky sign-in failed (${last.detail}, ${day}): check the app password on the Keys page.`;
}

/** The next queued post's New York time, for the System page. */
function nextPostNote(weeks, now) {
  const next = queuedPosts(weeks).find((post) => post.instant > now);
  return next ? `Next post ${next.at.replace('T', ' ')} New York time.` : 'No posts queued.';
}

/**
 * Sends what is due. Returns one line for the System page. Never throws for one post: a failed
 * send is logged against that post and retried after RETRY_AFTER_MS, up to MAX_ATTEMPTS.
 */
export async function runAutopost(env, now = Date.now(), {weeks = AUTOPOST_WEEKS, fetchImpl = fetch, senders = SENDERS} = {}) {
  const db = env.SITE_DB;
  if (await paused(env)) return 'Paused.';
  const posts = queuedPosts(weeks).filter((post) => post.instant <= now);
  if (!posts.length) return sentence(['Nothing due.', await blueskySignInCheck(env, now, fetchImpl), env.FEEDS ? nextPostNote(weeks, now) : '']);
  let rows;
  try {
    rows = (await db.prepare('SELECT post_id, platform, status, attempts, updated_at FROM autopost_log').all()).results ?? [];
  } catch (error) {
    if (/no such table/i.test(String(error?.message))) return 'Waiting for migration 0010 (autopost_log).';
    throw error;
  }
  const logged = new Map(rows.map((row) => [`${row.post_id}|${row.platform}`, row]));
  const {platformsOff, options} = await autopostSettings(env);
  const off = new Set(platformsOff);
  const daysOff = new Set(options.daysOff);
  const lateLimit = options.lateLimitHours * 3600000;
  const ready = await platformReadiness(env, senders);
  const session = {};
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const waiting = new Set();
  const iso = new Date(now).toISOString();
  for (const post of posts) {
    for (const platform of post.platforms) {
      const row = logged.get(`${post.id}|${platform}`);
      if (row && (row.status === 'sent' || row.status === 'skipped' || row.status === 'sending')) continue;
      if (row && row.status === 'failed' && (row.attempts >= MAX_ATTEMPTS || now - Date.parse(row.updated_at) < RETRY_AFTER_MS)) continue;
      // A platform switched off in the console writes nothing, so switching it back on within the
      // late limit still sends the post.
      if (off.has(platform)) continue;
      if (now - post.instant > lateLimit) {
        await db.prepare(`INSERT INTO autopost_log (post_id, platform, status, attempts, updated_at, detail) VALUES (?, ?, 'skipped', 0, ?, ?)
          ON CONFLICT(post_id, platform) DO UPDATE SET status = 'skipped', updated_at = excluded.updated_at, detail = excluded.detail`)
          .bind(post.id, platform, iso, `More than ${options.lateLimitHours} hours late; not sent.`).run();
        skipped += 1;
        continue;
      }
      // A day off writes nothing either: its posts wait and are skipped as late once the limit passes.
      if (daysOff.has(weekdayOf(post.at))) continue;
      if (!ready[platform]) { waiting.add(platform); continue; }
      if (sent + failed >= options.maxPerRun) continue;
      // Claim the pair before sending, so an overlapping run can't send it too.
      const claim = await db.prepare(`INSERT INTO autopost_log (post_id, platform, status, attempts, updated_at, detail) VALUES (?, ?, 'sending', 1, ?, NULL)
        ON CONFLICT(post_id, platform) DO UPDATE SET status = 'sending', attempts = autopost_log.attempts + 1, updated_at = excluded.updated_at
        WHERE autopost_log.status = 'failed'`).bind(post.id, platform, iso).run();
      if ((claim.meta?.changes ?? 0) === 0) continue;
      try {
        // Each platform gets its own version of the post when the week gives one (variants).
        const url = await senders[platform].send(env, forPlatform(post, platform), {fetchImpl, now, session});
        await db.prepare(`UPDATE autopost_log SET status = 'sent', updated_at = ?, url = ?, detail = NULL WHERE post_id = ? AND platform = ?`).bind(new Date(now).toISOString(), url || null, post.id, platform).run();
        sent += 1;
      } catch (error) {
        await db.prepare(`UPDATE autopost_log SET status = 'failed', updated_at = ?, detail = ? WHERE post_id = ? AND platform = ?`).bind(iso, String(error?.message ?? error).slice(0, 200), post.id, platform).run();
        failed += 1;
      }
    }
  }
  const line = sentence([
    sent ? `Sent ${sent}.` : '',
    failed ? `${failed} failed; retrying in ${RETRY_AFTER_MS / 60000} minutes.` : '',
    skipped ? `Skipped ${skipped} that were too late.` : '',
    waiting.size ? `Waiting for ${[...waiting].join(' and ')} keys on the Keys page${waiting.has('tiktok') ? ' (TikTok: the TikTok posting connection)' : ''}.` : ''
  ]);
  if (failed && !sent) throw new Error(line);
  return line || sentence(['Nothing due.', await blueskySignInCheck(env, now, fetchImpl), env.FEEDS ? nextPostNote(weeks, now) : '']);
}
