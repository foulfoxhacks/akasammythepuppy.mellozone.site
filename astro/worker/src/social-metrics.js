// The media kit's numbers and the platform content panels, collected by this Worker on the site's
// own clock (site-jobs.js) and served at /api/social-poller/media-kit and
// /api/social-poller/content/:platform. The paths keep their old names because pages link to them.
//
// This replaces the social-poller Worker, which the site used to read over the SOCIAL_POLLER
// binding, and the GitHub Actions steps that collected the numbers and pushed them to it (they
// stopped on 2026-11-17 when Actions billing was blocked). Sammy chose this on 2026-11-24.
//
// - One job, every hour, alternating by UTC hour: account totals on even hours, the recent-post
//   samples on odd ones. Each half stays well inside the 50 outbound requests a Workers Free
//   invocation may make, alongside the other jobs that can share the same clock tick.
// - The collectors are the ones the workflow always ran (tools/media-kit-collectors.mjs,
//   tools/content-collectors.mjs), given ametherian-http's edge client as their fetch: fixed public
//   destinations, no redirects, capped responses. Instagram, TikTok, Twitch and Kick use the
//   connections saved in the console (usableGrant); YouTube uses the key on the Keys page.
// - The full snapshot lives in KV (FEEDS). Once a day the durable part (no YouTube statistics, no
//   third-party X counts: durableSnapshot()) is committed to public/assets/data/media-kit.json
//   through the GitHub App, so check:freshness can hold the job to its budget (AGENTS.md rule 13)
//   and the page builds with recent numbers. Each committed snapshot records polledAt.
// - Twitch and X public counters change by the minute, so they are added when the endpoint is read
//   (public-counters.js), not stored.
// - Content samples keep the latest and one earlier sample, for the "change since" columns, and
//   expire after a day, as they did in the poller.

import { createFetch } from '@foulfoxhacks/ametherian-http/edge';
import { collect, durableSnapshot } from '../../src/data/media-kit-collect.mjs';
import { KIT_PLATFORMS } from '../../src/data/media-kit.mjs';
import { CONTENT_METRICS, validateContent } from '../../src/data/platform-content.mjs';
import { collectors } from '../../tools/media-kit-collectors.mjs';
import { CONTENT_OWNERS, CONTENT_URLS, contentCollectors } from '../../tools/content-collectors.mjs';
import { usableGrant } from './admin-connections.js';
import { readKey } from './admin-keys.js';
import { appConfigured, graphql, installationToken, repositoryFullName } from './github-app.js';
import { countersEnabled, twitchCounters, xCounters } from './public-counters.js';
import { readSettings } from './site-settings.js';
import { xSourceSettings } from './x-source.js';
import { readPushedPosts } from './reddit-push.js';
import { recordSocialDay } from './social-history.js';

export const MEDIA_KIT_KEY = 'social:media-kit';
export const CONTENT_KEY = 'social:content';
export const MEDIA_KIT_PATH = 'astro/public/assets/data/media-kit.json';
const PACKAGED = '/assets/data/media-kit.json';
// The committed copy is renewed when it is this old, so a daily commit lands inside the 30-hour
// budget in tools/feed-freshness.json even if a run or two fails.
export const COMMIT_AFTER_MS = 20 * 3600000;
const DAY_MS = 86400000;
const SNAPSHOT_IDS = ['instagram', 'tiktok', 'youtube', 'twitch', 'bluesky', 'x', 'github'];

// ---------------------------------------------------------------------------- outbound requests

/** fetch() for the collectors, through ametherian-http's edge client. */
export function platformFetch() {
  const guarded = createFetch({timeoutMs: 15000, maxResponseBytes: 2 * 1024 * 1024});
  return (url, init = {}) => {
    let {body, headers} = init;
    if (body instanceof URLSearchParams) {
      headers = {...headers, 'content-type': 'application/x-www-form-urlencoded'};
      body = body.toString();
    }
    return guarded(url, {...init, headers, body});
  };
}

const failureCode = (error) => typeof error?.code === 'string' && /^[a-z_]{1,40}$/.test(error.code) ? error.code : 'upstream_unavailable';

/** The access tokens the collectors expect, from the console's connections. */
export async function platformTokens(env) {
  const grants = Object.fromEntries(await Promise.all(['tiktok', 'instagram', 'twitch', 'kick'].map(async (platform) => {
    try { return [platform, (await usableGrant(env, platform)).grant ?? null]; } catch { return [platform, null]; }
  })));
  return {
    tiktok: grants.tiktok?.accessToken ?? null,
    instagram: grants.instagram?.accessToken ?? null,
    instagramUserId: grants.instagram?.accountId ?? null,
    instagramAuthMode: 'facebook',
    twitch: grants.twitch?.accessToken ?? null,
    kick: grants.kick?.accessToken ?? null,
    // Posts the Devvit app pushed (reddit-push.js), already checked when they arrived.
    reddit: await readPushedPosts(env)
  };
}

/** The settings the collectors read from process.env in the workflow, from this Worker. */
export async function collectorSettings(env, tokens) {
  let githubToken = '';
  try { if (await appConfigured(env)) githubToken = await installationToken(env); } catch {}
  return {
    TWITCH_CLIENT_ID: env.TWITCH_CLIENT_ID ?? '',
    TWITCH_CLIENT_SECRET: env.TWITCH_CLIENT_SECRET ?? '',
    // Follower totals need a user token; the Twitch connection is one (media-kit-collectors.mjs).
    TWITCH_ACCESS_TOKEN: tokens.twitch ?? '',
    KICK_CLIENT_ID: env.KICK_CLIENT_ID ?? '',
    KICK_CLIENT_SECRET: env.KICK_CLIENT_SECRET ?? '',
    YOUTUBE_API_KEY: await readKey(env, 'YOUTUBE_API_KEY'),
    // A read-only token raises GitHub's limit for the public profile and repository lists.
    GITHUB_TOKEN: githubToken,
    INSTAGRAM_API_VERSION: env.INSTAGRAM_API_VERSION ?? 'v26.0',
    // The X source chosen on the console's Settings page (x-source.js).
    ...xSourceSettings((await readSettings(env)).xSource),
    MEDIA_KIT_PUBLISH_DEMOGRAPHICS: 'true'
  };
}

// ---------------------------------------------------------------------------- media kit snapshot

/** A media kit snapshot that is safe to serve, or throws. Strips what the page must not publish. */
export function validSnapshot(data, now = Date.now()) {
  const time = Date.parse(data?.generatedAt);
  if (data?.version !== 1 || !Number.isFinite(time) || time > now + 60000 || SNAPSHOT_IDS.some((id) => !data.platforms?.[id]?.metrics)) throw new Error('snapshot_invalid');
  for (const id of SNAPSHOT_IDS) for (const metric of Object.values(data.platforms[id].metrics)) {
    if (metric.value !== null && (typeof metric.value !== 'number' || !Number.isFinite(metric.value) || metric.value < 0 || metric.value > Number.MAX_SAFE_INTEGER)) throw new Error('snapshot_invalid');
    if (metric.sampledAt !== null && (!Number.isFinite(Date.parse(metric.sampledAt)) || Date.parse(metric.sampledAt) > now + 60000)) throw new Error('snapshot_invalid');
  }
  delete data.platforms.linkedin;
  if (data.platforms.facebook?.metrics) delete data.platforms.facebook.metrics.likes;
  return data;
}

async function readStored(env, key) {
  try {
    const text = await env.FEEDS?.get(key);
    return text ? JSON.parse(text) : null;
  } catch { return null; }
}

async function packagedSnapshot(env) {
  const response = await env.ASSETS.fetch(new Request(`https://akasammythepuppy.me${PACKAGED}`));
  if (!response.ok) throw new Error('snapshot_unavailable');
  return response.json();
}

/** Adds the live public counters (Twitch, X) where they are newer than the stored numbers. */
export function withCounters(data, platform, counters) {
  const target = data.platforms[platform] ??= {checkedAt: null, metrics: {}};
  for (const [key, metric] of Object.entries(counters?.metrics ?? {})) {
    const before = target.metrics[key];
    if (before?.sampledAt && Date.parse(before.sampledAt) >= Date.parse(metric.observedAt) && before.current) continue;
    target.metrics[key] = {value: metric.value, sampledAt: metric.observedAt, current: true, precision: 'exact', source: metric.source};
  }
  if (Object.keys(counters?.metrics ?? {}).length) target.checkedAt = counters.checkedAt;
  return data;
}

const jsonHeaders = {'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60, must-revalidate', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, follow'};
const refused = (status, extra = {}) => new Response(null, {status, headers: {'cache-control': 'no-store', 'x-robots-tag': 'noindex, follow', ...extra}});

/** GET /api/social-poller/media-kit: the newest snapshot the site has. */
export async function mediaKit(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) return refused(405, {allow: 'GET, HEAD'});
  let data;
  let source = 'site';
  try {
    data = validSnapshot(await readStored(env, MEDIA_KIT_KEY));
  } catch {
    source = 'saved-snapshot';
    try { data = validSnapshot(await packagedSnapshot(env)); } catch { return refused(503); }
  }
  if (countersEnabled(env)) {
    const [twitch, x] = await Promise.allSettled([twitchCounters(env), xCounters(env)]);
    if (twitch.status === 'fulfilled') withCounters(data, 'twitch', twitch.value);
    if (x.status === 'fulfilled') withCounters(data, 'x', x.value);
  }
  return new Response(request.method === 'HEAD' ? null : JSON.stringify(data), {headers: {...jsonHeaders, 'x-metrics-source': source}});
}

// ---------------------------------------------------------------------------- content samples

const HOSTS = {tiktok: ['www.tiktok.com'], instagram: ['www.instagram.com'], youtube: ['www.youtube.com'], twitch: ['www.twitch.tv', 'clips.twitch.tv'], bluesky: ['bsky.app'], x: ['x.com'], github: ['github.com'], facebook: ['www.facebook.com'], reddit: ['www.reddit.com'], kick: ['kick.com']};
const INTERACTIONS = {tiktok: ['likes', 'comments', 'shares'], instagram: ['likes', 'comments'], bluesky: ['likes', 'comments', 'reposts', 'quotes'], x: ['likes', 'comments', 'reposts', 'quotes'], facebook: ['reactions', 'comments', 'shares']};
const KEEP_FOR_MS = 86280000;
const stamp = (value, now) => typeof value === 'string' && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now + 60000 ? new Date(value).toISOString() : null;
const countOf = (platform, key, value) => typeof value === 'number' && Number.isSafeInteger(value) && (value >= 0 || (platform === 'reddit' && key === 'score')) ? value : null;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function ownerBound(platform, username, url) {
  const path = decodeURIComponent(url.pathname).replace(/\/$/, '').toLowerCase();
  const user = username.toLowerCase();
  if (platform === 'tiktok') return new RegExp(`^/@${escape(user)}/video/\\d+$`).test(path);
  if (platform === 'bluesky') return path.startsWith(`/profile/${user}/post/`);
  if (platform === 'x') return path.startsWith(`/${user}/status/`);
  if (platform === 'github') return path === `/${user}` || path.startsWith(`/${user}/`);
  return true;
}

/** One platform's sample, checked the way social-poller's import checked it. Throws on anything off. */
export function normalizeContent(platform, posts, source, now = Date.now()) {
  const username = CONTENT_OWNERS[platform];
  if (!username || !CONTENT_METRICS[platform] || !Array.isArray(posts)) throw new Error('invalid_content');
  const observedAt = new Date(now).toISOString();
  const ids = new Set();
  const clean = posts.slice(0, 20).map((post) => {
    const id = String(post?.id ?? '');
    let url;
    try { url = new URL(String(post?.url)); } catch { throw new Error('invalid_content'); }
    if (!/^[\w.:-]{1,160}$/.test(id) || ids.has(id) || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !HOSTS[platform].includes(url.hostname) || url.href.length > 512 || !ownerBound(platform, username, url)) throw new Error('invalid_content');
    if (url.search && (platform !== 'youtube' || url.pathname !== '/watch' || [...url.searchParams.keys()].some((key) => key !== 'v'))) throw new Error('invalid_content');
    ids.add(id);
    const title = typeof post.title === 'string' ? post.title.replace(/[\x00-\x1f]/g, ' ').trim() : '';
    const publishedAt = post.publishedAt == null ? null : stamp(post.publishedAt, now);
    if (!title || title.length > 200 || (post.publishedAt != null && !publishedAt)) throw new Error('invalid_content');
    return {id, url: url.href, title, publishedAt, metrics: Object.fromEntries(CONTENT_METRICS[platform].map((key) => [key, countOf(platform, key, post.metrics?.[key])]))};
  }).sort((a, b) => ((b.publishedAt ? Date.parse(b.publishedAt) : -Infinity) - (a.publishedAt ? Date.parse(a.publishedAt) : -Infinity)) || a.id.localeCompare(b.id) || a.url.localeCompare(b.url));
  return {version: 1, platform, username, observedAt, source, coverage: 'recent_sample', posts: clean};
}

/** The record to keep: the new sample, and the last one when it can be compared with it. */
export function nextRecord(saved, latest, now = Date.now()) {
  const old = saved?.latest;
  const comparable = old && old.source.kind === latest.source.kind && old.source.url === latest.source.url
    && Date.parse(old.observedAt) < Date.parse(latest.observedAt) && now - Date.parse(old.observedAt) < KEEP_FOR_MS;
  return {latest, previous: comparable ? {...old, posts: old.posts.filter((post) => latest.posts.some((next) => next.id === post.id && next.url === post.url))} : null};
}

function interactions(platform, post) {
  const keys = INTERACTIONS[platform];
  if (!keys || keys.some((key) => post.metrics[key] === null || post.metrics[key] === undefined)) return null;
  const total = keys.reduce((sum, key) => sum + (post.metrics[key] || 0), 0);
  return Number.isSafeInteger(total) ? total : null;
}

/** What the content endpoint answers for one platform, from its stored record. */
export function contentView(platform, username, record, now = Date.now()) {
  if (CONTENT_OWNERS[platform] !== username || !record || now - Date.parse(record.latest?.observedAt) > DAY_MS) return {version: 1, platform, username, status: 'connection_required', posts: []};
  const {latest, previous} = record;
  const current = now - Date.parse(latest.observedAt) <= 6 * 3600000;
  const posts = latest.posts.map((post) => {
    const before = previous?.posts.find((old) => old.id === post.id && old.url === post.url);
    const total = interactions(platform, post);
    const old = before ? interactions(platform, before) : null;
    const compare = current && platform !== 'youtube' && before && previous && Date.parse(latest.observedAt) > Date.parse(previous.observedAt);
    const views = post.metrics.views != null && before?.metrics.views != null ? post.metrics.views - before.metrics.views : null;
    return {...post, interactions: platform === 'youtube' ? null : total, change: compare ? {since: previous.observedAt, views, interactions: total !== null && old !== null ? total - old : null} : null};
  });
  return {...latest, status: current ? 'current' : 'stale', sampleSize: posts.length, interactionFields: INTERACTIONS[platform] ?? [], posts};
}

/** GET /api/social-poller/content/:platform */
export async function platformContent(request, env, platform) {
  if (!['GET', 'HEAD'].includes(request.method)) return refused(405, {allow: 'GET, HEAD'});
  const profile = KIT_PLATFORMS.find((item) => item.id === platform);
  if (!profile) return refused(404);
  try {
    const username = profile.handle.slice(1).toLowerCase();
    const stored = await readStored(env, CONTENT_KEY);
    const data = validateContent(contentView(platform, username, stored?.[platform] ?? null), platform, username);
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(data), {headers: jsonHeaders});
  } catch {
    return refused(503);
  }
}

// ---------------------------------------------------------------------------- the job

const SOURCE_KIND = (platform) => platform === 'x' ? 'third_party_api' : ['github', 'bluesky', 'youtube'].includes(platform) ? 'public_api' : 'authorized_api';
// A collector that fails for one of these reasons has lost its access; its sample goes at once.
const WITHDRAW = ['authorization_required', 'permission_denied', 'scope_required', 'identity_mismatch'];

/** Collects the account totals into KV. Returns a short line for the System page. */
export async function refreshMediaKit(env, now, {fetcher = platformFetch(), tokens, settings} = {}) {
  tokens ??= await platformTokens(env);
  settings ??= await collectorSettings(env, tokens);
  let previous = await readStored(env, MEDIA_KIT_KEY);
  if (!previous) { try { previous = await packagedSnapshot(env); } catch { previous = {}; } }
  const problems = [];
  const report = (platform, stage, code) => { if (code !== 'not_configured') problems.push(`${platform} ${code}`); };
  const snapshot = await collect(previous, collectors(settings, tokens, fetcher, report), new Date(now).toISOString(), report);
  snapshot.polledAt = snapshot.generatedAt.slice(0, 10);
  await env.FEEDS.put(MEDIA_KIT_KEY, JSON.stringify(snapshot));
  const current = Object.values(snapshot.platforms).filter((platform) => Object.values(platform.metrics).some((metric) => metric.current)).length;
  // The day's readings for the console's Audience charts (social-history.js); never fails the run.
  const recorded = await recordSocialDay(env.SITE_DB, durableSnapshot(snapshot), now);
  const committed = await commitDaily(env, snapshot, now);
  return `Totals: ${current}/${Object.keys(snapshot.platforms).length} platforms current${problems.length ? ` (${[...new Set(problems)].join(', ')})` : ''}. ${recorded} ${committed}`;
}

/** Collects the recent-post samples into KV. Returns a short line for the System page. */
export async function refreshContent(env, now, {fetcher = platformFetch(), tokens, settings} = {}) {
  tokens ??= await platformTokens(env);
  settings ??= await collectorSettings(env, tokens);
  const stored = await readStored(env, CONTENT_KEY) ?? {};
  const next = {};
  const notes = [];
  for (const [platform, run] of Object.entries(contentCollectors(settings, tokens, fetcher))) {
    if (!run) continue;
    try {
      const latest = normalizeContent(platform, await run(), {kind: SOURCE_KIND(platform), url: CONTENT_URLS[platform]}, now);
      next[platform] = nextRecord(stored[platform], latest, now);
      notes.push(`${platform} ${latest.posts.length}`);
    } catch (error) {
      const reason = failureCode(error);
      const saved = stored[platform];
      if (!WITHDRAW.includes(reason) && saved && now - Date.parse(saved.latest?.observedAt) < DAY_MS) next[platform] = saved;
      notes.push(`${platform} ${reason}`);
    }
  }
  await env.FEEDS.put(CONTENT_KEY, JSON.stringify(next));
  return `Content: ${notes.join(', ') || 'no sources'}.`;
}

const READ = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: "refs/heads/main") { target { oid } }
    file: object(expression: "main:${MEDIA_KIT_PATH}") { ... on Blob { text } }
  }
}`;
const COMMIT = 'mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }';
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};

/** Commits the durable snapshot when the committed one is COMMIT_AFTER_MS old. */
export async function commitDaily(env, snapshot, now) {
  if (!(await appConfigured(env))) return 'Not committed: the GitHub App isn’t set up on the Keys page.';
  const [owner, name] = (await repositoryFullName(env)).split('/');
  const {repository} = await graphql(env, READ, {owner, name});
  let committedAt = NaN;
  try { committedAt = Date.parse(JSON.parse(repository.file?.text ?? '{}').generatedAt); } catch {}
  if (now - committedAt < COMMIT_AFTER_MS) return 'Committed copy is recent.';
  const durable = durableSnapshot(snapshot);
  durable.polledAt = snapshot.polledAt;
  const result = await graphql(env, COMMIT, {input: {
    branch: {repositoryNameWithOwner: `${owner}/${name}`, branchName: 'main'},
    message: {headline: 'Record the media kit collection', body: 'From the site clock (worker/src/social-metrics.js).'},
    fileChanges: {additions: [{path: MEDIA_KIT_PATH, contents: toBase64(`${JSON.stringify(durable, null, 2)}\n`)}]},
    expectedHeadOid: repository.ref.target.oid
  }});
  return `Committed ${result.createCommitOnBranch?.commit?.oid?.slice(0, 7) ?? 'the snapshot'}.`;
}

/** The site-clock job: totals on even UTC hours, content samples on odd ones. */
export async function refreshSocialMetrics(env, now = Date.now(), options = {}) {
  if (!env.FEEDS) return 'No FEEDS storage on this Worker.';
  return new Date(now).getUTCHours() % 2 === 0 ? refreshMediaKit(env, now, options) : refreshContent(env, now, options);
}

