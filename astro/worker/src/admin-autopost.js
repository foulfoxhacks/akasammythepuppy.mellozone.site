// The console's Autopost page (admin/src/pages/admin/autopost*): the weeks of posts, the switches,
// and how each sent post is doing. Reached through the backend (admin-connections.js) with the
// session's GitHub key, like the records.
//
// The week files in Git stay the only source of what is sent (autopost.js). Every change here is a
// commit of the week file together with the regenerated bundle the Worker sends from, so the check
// `npm run check:autopost` keeps passing and nothing is sent that wasn't committed. A week saved
// as a draft is never sent; "Approve" commits it as approved.
//
// The switches (paused, platforms off, posting times) live in FEEDS and apply on the next run.
//
// Figures per post come from each platform's public counters: Bluesky's AppView gives likes,
// reposts, replies and quotes for any public post without a key. X's counters need a paid API plan,
// and TikTok's photo posts stay private until TikTok audits the posting app, so neither is read.

import { DEFAULT_SLOTS, PLATFORMS, WEEKDAYS, checkDailyCount, checkWeek, isDraft, localInstant, renderQueue } from './autopost-rules.js';
import { autopostSettings, platformReadiness, saveAutopostSettings, testPlatform } from './autopost.js';
import { AUTOPOST_BUNDLE, autopostWeekPath, commitFiles, headCommit, listAutopostWeeks, readAutopostWeek } from './github-content.js';

export const STATS_KEY = 'autopost:stats';
export const STATS_TTL_MS = 30 * 60000;
const SHOWN_WEEKS = 8;
const BSKY_APPVIEW = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts';
const WEEK = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** The Monday (New York date) of the week that holds `now`. */
export function mondayOf(now = Date.now()) {
  const date = new Date(`${new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date(now))}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

const addDays = (day, count) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

/** The seven dates of a week, Monday first. */
export const daysOf = (week) => Array.from({length: 7}, (_, index) => addDays(week, index));

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const formatWeek = (week) => `${JSON.stringify(week, null, 2)}\n`;
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** A Bluesky post's web address as its AT URI, or null. */
export function blueskyUri(url) {
  const match = /^https:\/\/bsky\.app\/profile\/(did:[a-z0-9:._-]+)\/post\/([a-z0-9]+)$/i.exec(String(url ?? ''));
  return match ? `at://${match[1]}/app.bsky.feed.post/${match[2]}` : null;
}

/**
 * Likes, reposts, replies and quotes for each sent Bluesky post, keyed by `${post_id}|bluesky`.
 * Kept in FEEDS for STATS_TTL_MS, so opening the page twice doesn't ask Bluesky twice.
 */
export async function blueskyStats(env, rows, {now = Date.now(), fetchImpl = fetch, refresh = false} = {}) {
  let cached = null;
  try { cached = JSON.parse(await env.FEEDS?.get(STATS_KEY) ?? 'null'); } catch {}
  const wanted = rows.filter((row) => row.platform === 'bluesky' && row.status === 'sent' && blueskyUri(row.url));
  const fresh = cached && now - Date.parse(cached.at) < STATS_TTL_MS && wanted.every((row) => cached.posts?.[`${row.post_id}|bluesky`]);
  if (fresh && !refresh) return cached;
  const posts = {};
  let error = null;
  for (let start = 0; start < wanted.length; start += 25) {
    const batch = wanted.slice(start, start + 25);
    const query = batch.map((row) => `uris=${encodeURIComponent(blueskyUri(row.url))}`).join('&');
    try {
      const response = await fetchImpl(`${BSKY_APPVIEW}?${query}`, {headers: {accept: 'application/json'}});
      if (!response.ok) { error = `Bluesky answered HTTP ${response.status}.`; continue; }
      const byUri = new Map(((await response.json())?.posts ?? []).map((post) => [post.uri, post]));
      for (const row of batch) {
        const post = byUri.get(blueskyUri(row.url));
        posts[`${row.post_id}|bluesky`] = post
          ? {likes: post.likeCount ?? 0, reposts: post.repostCount ?? 0, replies: post.replyCount ?? 0, quotes: post.quoteCount ?? 0}
          : {gone: true};
      }
    } catch (failure) {
      error = `Bluesky couldn’t be reached (${String(failure?.message ?? failure).slice(0, 60)}).`;
    }
  }
  const result = {at: new Date(now).toISOString(), posts: {...(cached?.posts ?? {}), ...posts}, error};
  try { if (!error) await env.FEEDS?.put(STATS_KEY, JSON.stringify(result)); } catch {}
  return result;
}

/** Reads every week at one commit. Returns {head, weeks: [{week, sha, data}]} or {error, text}. */
async function readWeeksAt(token) {
  const head = await headCommit(token);
  if (head.error) return head;
  const listed = await listAutopostWeeks(token, {ref: head.sha});
  if (listed.error) return listed;
  const weeks = [];
  for (const week of listed.weeks) {
    const file = await readAutopostWeek(token, week, {ref: head.sha});
    if (file.error) return file;
    const data = parse(file.text);
    if (!data) return {error: 'bad_json', text: `${autopostWeekPath(week)} isn’t valid JSON. Fix it in the repository first.`};
    weeks.push({week, sha: file.sha, data});
  }
  return {head: head.sha, weeks};
}

/** Everything the Autopost page shows. */
export async function openAutopost(env, token, {now = Date.now(), refresh = false, fetchImpl = fetch} = {}) {
  const settings = await autopostSettings(env);
  const ready = await platformReadiness(env);
  if (!token) return [{error: 'no_token', text: 'This session can’t read the autopost weeks yet. Sign out and sign in again with GitHub.', settings, ready}, 403];
  const read = await readWeeksAt(token);
  if (read.error) return [{error: read.error, text: read.text, settings, ready}, 502];
  const current = mondayOf(now);
  const shown = read.weeks.filter((item) => item.week >= addDays(current, -14)).slice(-SHOWN_WEEKS);
  const ids = shown.flatMap((item) => (item.data.posts ?? []).map((post) => post.id));
  let rows = [];
  if (ids.length && env.SITE_DB) {
    try {
      const marks = ids.map(() => '?').join(',');
      rows = (await env.SITE_DB.prepare(`SELECT post_id, platform, status, attempts, updated_at, url, detail FROM autopost_log WHERE post_id IN (${marks})`).bind(...ids).all()).results ?? [];
    } catch {}
  }
  const stats = await blueskyStats(env, rows, {now, refresh, fetchImpl});
  const log = {};
  for (const row of rows) (log[row.post_id] ??= {})[row.platform] = {status: row.status, attempts: row.attempts, at: row.updated_at, url: row.url, detail: row.detail, stats: stats.posts?.[`${row.post_id}|${row.platform}`] ?? null};
  const weeks = shown.map(({week, sha, data}) => ({
    week, sha, status: isDraft(data) ? 'draft' : 'approved', problems: checkWeek(data, `${week}.json`),
    posts: [...(data.posts ?? [])].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((post) => ({
      ...post, platforms: post.platforms ?? data.platforms ?? ['bluesky'], log: log[post.id] ?? {}, past: localInstant(post.at) <= now
    }))
  }));
  return [{settings, ready, weeks, current, nextWeek: addDays(current, 7), statsAt: stats.at, statsError: stats.error, platforms: PLATFORMS}, 200];
}

/** One post from the console's form, or {errors}. */
export function readPostForm(fields, week, {slots = DEFAULT_SLOTS} = {}) {
  const errors = {};
  const get = (name) => String(fields?.[name] ?? '').trim();
  const day = get('day');
  const time = get('time');
  if (!daysOf(week).includes(day)) errors.day = 'Choose a day in this week.';
  if (!TIME.test(time)) errors.time = `A time like ${slots[0]}.`;
  const text = String(fields?.text ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) errors.text = 'Write the post.';
  const tags = get('tags').split(/[\s,]+/).map((tag) => tag.replace(/^#/, '')).filter(Boolean);
  const platforms = (Array.isArray(fields?.platforms) ? fields.platforms : [fields?.platforms]).map(String).filter((name) => PLATFORMS.includes(name));
  if (!platforms.length) errors.platforms = 'Choose at least one platform.';
  if (Object.keys(errors).length) return {errors};
  return {value: {at: `${day}T${time}`, text, tags, platforms, off: fields?.off === true || fields?.off === 'on' || fields?.off === 'true'}};
}

/** A week's posts moved onto the daily posting times, in order, day by day. */
export function retimeWeek(data, slots) {
  const byDay = new Map();
  for (const post of data.posts) {
    const day = String(post.at).slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(post);
  }
  const crowded = [];
  const posts = [];
  for (const [day, list] of byDay) {
    list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    if (list.length > slots.length) { crowded.push(day); posts.push(...list); continue; }
    list.forEach((post, index) => posts.push({...post, at: `${day}T${slots[index]}`}));
  }
  return {data: {...data, posts}, crowded};
}

/**
 * Applies one change to the weeks and commits it with the bundle. `body`: {week, sha, action, id,
 * fields}. Actions: save (add or edit a post), delete, toggle (switch a post off or on), approve,
 * draft, retime, create (an empty draft week, filled from the posting times), import (a whole week
 * from JSON, checked to have the posts-a-day the rules ask for, saved as a draft unless approve is
 * set; replace overwrites an existing week) and copy (a past week's posts moved to this one, as a
 * draft).
 */
export async function changeAutopost(env, token, body, {now = Date.now()} = {}) {
  if (!token) return [{error: 'no_token', text: 'This session can’t save autopost weeks yet. Sign out and sign in again with GitHub.'}, 403];
  const week = String(body?.week ?? '');
  const action = String(body?.action ?? '');
  const id = String(body?.id ?? '');
  if (!WEEK.test(week) || new Date(`${week}T12:00:00Z`).getUTCDay() !== 1) return [{error: 'bad_week', text: 'Choose a week by its Monday.'}, 400];
  if (!['save', 'delete', 'toggle', 'approve', 'draft', 'retime', 'create', 'import', 'copy'].includes(action)) return [{error: 'bad_action', text: 'That action wasn’t recognised.'}, 400];
  let imported = null;
  if (action === 'import') {
    const read = readImport(body?.json, week, {now});
    if (read.error) return [{error: 'invalid', text: read.error}, 400];
    imported = read.data;
  }
  const read = await readWeeksAt(token);
  if (read.error) return [{error: read.error, text: read.text}, 502];
  const index = read.weeks.findIndex((item) => item.week === week);
  const existing = index === -1 ? null : read.weeks[index];
  if (action === 'create' || action === 'copy' || (action === 'import' && !body?.replace)) {
    if (existing) return [{error: 'exists', text: `The week of ${week} already exists.${action === 'import' ? ' Tick “Replace it” to overwrite it.' : ''}`}, 409];
  } else if (action === 'import') {
    if (!existing) return [{error: 'gone', text: `There is no week of ${week} to replace.`}, 404];
    if (existing.sha !== String(body?.sha ?? '')) return [{error: 'conflict', text: 'That week changed on GitHub since you opened it, so nothing was saved. Reload the page and import again.'}, 409];
    if (existing.data.posts.some((post) => localInstant(post.at) <= now) && !isDraft(existing.data)) return [{error: 'started', text: `The week of ${week} is approved and has already started, so it can’t be replaced: some of its posts may have been sent. Return it to draft first, or edit its posts.`}, 409];
  } else {
    if (!existing) return [{error: 'gone', text: `There is no week of ${week}.`}, 404];
    if (existing.sha !== String(body?.sha ?? '')) return [{error: 'conflict', text: 'That week changed on GitHub since you opened it, so nothing was saved. Reload the page and make your change again.'}, 409];
  }
  const {slots, options} = await autopostSettings(env);
  let data = existing ? structuredClone(existing.data) : {version: 1, week, timezone: 'America/New_York', lang: 'en', status: 'draft', posts: []};
  let title = '';
  let note = '';
  const find = () => data.posts.findIndex((post) => post.id === id);

  if (action === 'save') {
    const read = readPostForm(body?.fields ?? {}, week, {slots});
    if (read.errors) return [{errors: read.errors}, 400];
    const at = find();
    if (id && at === -1) return [{error: 'gone', text: 'That post isn’t in the week any more.'}, 409];
    const post = at === -1
      ? {id: uniqueId(data, read.value), ...read.value}
      : {...data.posts[at], ...read.value};
    if (!post.tags.length) delete post.tags;
    if (!post.off) delete post.off;
    if (at === -1) data.posts.push(post);
    else data.posts[at] = post;
    data.posts.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    title = `${at === -1 ? 'Add' : 'Edit'} post ${post.id}`;
  } else if (action === 'delete' || action === 'toggle') {
    const at = find();
    if (at === -1) return [{error: 'gone', text: 'That post isn’t in the week any more.'}, 409];
    if (action === 'delete') {
      if (data.posts.length === 1) return [{error: 'last', text: 'A week needs at least one post. Delete the week’s file in the repository instead.'}, 400];
      data.posts.splice(at, 1);
      title = `Remove post ${id}`;
    } else {
      const off = !data.posts[at].off;
      if (off) data.posts[at].off = true;
      else delete data.posts[at].off;
      title = `${off ? 'Switch off' : 'Switch on'} post ${id}`;
    }
  } else if (action === 'approve' || action === 'draft') {
    if (action === 'approve') data.status = 'approved';
    else data.status = 'draft';
    title = action === 'approve' ? 'Approve' : 'Return to draft';
  } else if (action === 'retime') {
    const moved = retimeWeek(data, slots);
    data = moved.data;
    title = `Move posts to ${slots.join(', ')}`;
    if (moved.crowded.length) note = ` Days with more posts than times were left as they were: ${moved.crowded.join(', ')}.`;
  } else if (action === 'import') {
    const counted = checkDailyCount(imported, options.postsPerDay);
    if (counted.length) return [{error: 'invalid', text: `Nothing was imported, because ${counted[0]} The posting rules ask for ${options.postsPerDay} a day.`}, 400];
    data = {...imported, status: body?.approve === true || body?.approve === 'true' ? 'approved' : 'draft'};
    title = existing ? 'Replace' : 'Import';
  } else if (action === 'copy') {
    const from = read.weeks.find((item) => item.week === String(body?.from ?? ''));
    if (!from) return [{error: 'gone', text: 'Choose a week to copy from.'}, 404];
    const shift = Math.round((Date.parse(`${week}T12:00:00Z`) - Date.parse(`${from.week}T12:00:00Z`)) / 86400000);
    for (const post of from.data.posts) {
      const day = addDays(String(post.at).slice(0, 10), shift);
      const copy = {...post, at: `${day}T${String(post.at).slice(11, 16)}`};
      delete copy.off;
      copy.id = uniqueId(data, copy);
      data.posts.push(copy);
    }
    if (from.data.platforms) data.platforms = from.data.platforms;
    title = `Copy the week of ${from.week} into`;
    note = ' Every post is the same text as before: edit them so the week isn’t a repeat.';
  } else if (action === 'create') {
    // A week needs one post to pass the checks: the first slot of Monday, switched off, to be edited.
    data.posts.push({id: `${week}-start`, at: `${week}T${slots[0]}`, text: 'Write this post, or delete it once the week has others.', platforms: ['bluesky'], off: true});
    title = 'Start';
  }

  const problems = checkWeek(data, `${week}.json`);
  if (problems.length) return [{error: 'invalid', text: `Nothing was saved, because the week would not pass the checks: ${problems[0]}`}, 400];
  const weeks = read.weeks.map((item) => item.data);
  if (index === -1) weeks.push(data);
  else weeks[index] = data;
  weeks.sort((a, b) => a.week.localeCompare(b.week));
  const message = `Autopost: ${title} in the week of ${week} from the admin panel`;
  const committed = await commitFiles(token, read.head, [
    {path: autopostWeekPath(week), text: formatWeek(data)},
    {path: AUTOPOST_BUNDLE, text: renderQueue(weeks)}
  ], {message});
  if (committed.error) return [{error: committed.error, text: committed.text}, committed.error === 'conflict' ? 409 : 502];
  const live = isDraft(data) ? ' It is a draft, so nothing in it is sent until it is approved.' : ' The Worker sends from it once the site rebuilds, in about two minutes.';
  return [{ok: true, week, action, title, message: `${title}: saved.${note}${live}`}, 200];
}

/** A week from pasted or uploaded JSON, or {error}. Its posts must all still be ahead. */
export function readImport(json, week, {now = Date.now()} = {}) {
  const text = String(json ?? '').trim();
  if (!text) return {error: 'Paste the week’s JSON or choose its file.'};
  if (text.length > 200000) return {error: 'That file is too large for one week.'};
  const data = parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {error: 'That isn’t valid JSON. Check it in a JSON validator and try again.'};
  const value = {version: 1, timezone: 'America/New_York', lang: 'en', ...data, week: data.week ?? week};
  if (value.week !== week) return {error: `The file is for the week of ${value.week}, not ${week}.`};
  const problems = checkWeek(value, `${week}.json`);
  if (problems.length) return {error: `Nothing was imported, because the week would not pass the checks: ${problems[0]}`};
  const late = (value.posts ?? []).find((post) => localInstant(post.at) <= now);
  if (late) return {error: `Nothing was imported, because ${late.id} at ${late.at} is already in the past.`};
  return {data: value};
}

function uniqueId(data, value) {
  const day = new Date(`${value.at.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {weekday: 'short', timeZone: 'UTC'}).toLowerCase();
  const base = `${day}-${value.at.slice(5, 10).replace('-', '')}-${slug(value.text.split(/\s+/).slice(0, 3).join(' ')) || 'post'}`.slice(0, 60).replace(/-+$/, '');
  let candidate = base.length >= 3 ? base : `post-${base}`;
  for (let n = 2; data.posts.some((post) => post.id === candidate); n += 1) candidate = `${base}-${n}`;
  return candidate;
}

/** The switches, from the console's form. */
/** The console's Check and Send a test post buttons: {ok, text, url?}, always HTTP 200. */
export async function testAutopostPlatform(env, body, options = {}) {
  return [await testPlatform(env, String(body?.platform ?? ''), String(body?.kind ?? ''), options), 200];
}

export async function changeAutopostSettings(env, body) {
  const update = {};
  if (body?.paused !== undefined) update.paused = body.paused === true || body.paused === 'true';
  if (body?.platformsOff !== undefined) update.platformsOff = (Array.isArray(body.platformsOff) ? body.platformsOff : [body.platformsOff]).map(String).filter(Boolean);
  if (body?.options !== undefined) {
    const raw = body.options ?? {};
    const number = (value) => (value === undefined || value === '' ? undefined : Number(value));
    const list = (value) => (value === undefined ? undefined : (Array.isArray(value) ? value : [value]).map(String).filter(Boolean));
    update.options = Object.fromEntries(Object.entries({
      postsPerDay: number(raw.postsPerDay), lateLimitHours: number(raw.lateLimitHours), maxPerRun: number(raw.maxPerRun),
      daysOff: list(raw.daysOff)?.filter((day) => WEEKDAYS.includes(day)), defaultPlatforms: list(raw.defaultPlatforms)
    }).filter(([, value]) => value !== undefined));
  }
  if (body?.slots !== undefined) update.slots = (Array.isArray(body.slots) ? body.slots : String(body.slots).split(/[\s,]+/)).map((slot) => String(slot).trim()).filter(Boolean);
  const result = await saveAutopostSettings(env, update);
  return result.error ? [{error: 'invalid', text: result.error}, 400] : [{ok: true, ...result}, 200];
}
