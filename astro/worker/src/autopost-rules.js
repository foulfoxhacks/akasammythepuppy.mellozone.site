// The rules for Autopost's weekly files (src/data/autopost/*.json), shared by the Worker
// (autopost.js), the queue bundler and checker (tools/autopost-queue.mjs) and the tests. No
// network, no bindings: only what a post may look like and how long it is on each platform.

import { zonedInstant } from './notify-schedules.js';

export const PLATFORMS = ['bluesky', 'x', 'tiktok', 'discord', 'telegram', 'reddit'];
/** The daily posting times the console starts from (New York time); Sammy can change them there. */
export const DEFAULT_SLOTS = ['09:00', '12:00', '15:00', '18:00'];
const SLOT = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Problems with a list of daily posting times, as sentences. */
export function checkSlots(slots) {
  if (!Array.isArray(slots) || !slots.length || slots.length > 8) return ['Choose between one and eight posting times.'];
  const problems = [];
  const minutes = [];
  for (const slot of slots) {
    const match = SLOT.exec(String(slot));
    if (!match) { problems.push(`${slot} isn’t a time like 09:00.`); continue; }
    if (Number(match[1]) < 8) problems.push(`${slot} is before 8 AM, when posts reach far fewer people.`);
    minutes.push(Number(match[1]) * 60 + Number(match[2]));
  }
  for (let index = 1; index < minutes.length; index += 1) {
    if (minutes[index] - minutes[index - 1] < 45) { problems.push('List the times in order, at least 45 minutes apart.'); break; }
  }
  return problems;
}

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * The console's posting rules, kept with the switches in the Worker's FEEDS store:
 * - postsPerDay: how many posts an imported week must have on each of its seven days;
 * - daysOff: weekdays (New York) when nothing is sent; their posts wait, untouched, and are
 *   skipped as late once the late limit passes;
 * - lateLimitHours: how late a missed post may still go out;
 * - maxPerRun: how many sends one run of the site clock (every five minutes) may make;
 * - defaultPlatforms: the platforms a new post starts with in the console.
 */
export const DEFAULT_OPTIONS = Object.freeze({postsPerDay: 4, daysOff: [], lateLimitHours: 3, maxPerRun: 2, defaultPlatforms: ['bluesky']});

/** Problems with the posting rules, as sentences. */
export function checkOptions(options) {
  const problems = [];
  const whole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
  if (!whole(options?.postsPerDay, 1, 8)) problems.push('Posts a day must be a whole number from 1 to 8.');
  if (!Array.isArray(options?.daysOff) || options.daysOff.some((day) => !WEEKDAYS.includes(day))) problems.push('Days off must be weekdays.');
  else if (new Set(options.daysOff).size === 7) problems.push('Leave at least one day on, or pause everything instead.');
  if (!whole(options?.lateLimitHours, 1, 12)) problems.push('The late limit must be from 1 to 12 hours.');
  if (!whole(options?.maxPerRun, 1, 6)) problems.push('Sends per run must be from 1 to 6.');
  if (!Array.isArray(options?.defaultPlatforms) || !options.defaultPlatforms.length || options.defaultPlatforms.some((name) => !PLATFORMS.includes(name))) problems.push('Choose at least one default platform.');
  return problems;
}

/** The weekday of a New York date like 2027-01-04, as mon…sun. */
export const weekdayOf = (day) => WEEKDAYS[(new Date(`${String(day).slice(0, 10)}T12:00:00Z`).getUTCDay() + 6) % 7];

/** Days of a week (by its Monday) that don't have exactly `count` posts, as sentences. */
export function checkDailyCount(week, count) {
  const perDay = new Map();
  for (const post of week?.posts ?? []) perDay.set(String(post?.at).slice(0, 10), (perDay.get(String(post?.at).slice(0, 10)) ?? 0) + 1);
  const problems = [];
  const monday = new Date(`${week?.week}T12:00:00Z`);
  for (let index = 0; index < 7; index += 1) {
    const day = new Date(monday.getTime() + index * 86400000).toISOString().slice(0, 10);
    const have = perDay.get(day) ?? 0;
    if (have !== count) problems.push(`${day} has ${have} post${have === 1 ? '' : 's'}; each day needs ${count}.`);
  }
  return problems;
}

/** A week that is still a draft is never sent; committing status "approved" (or no status) sends it. */
export const isDraft = (week) => week?.status === 'draft';
// TikTok's photo-post caption allows 4,000 characters; a short one reads better under the card.
export const LIMITS = {bluesky: 300, x: 280, tiktok: 2200, discord: 2000, telegram: 4096};
/** A short fingerprint of a post's words (FNV-1a, 32 bits), so a card is named for what it shows. */
export function textHash(text) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(String(text))) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
/**
 * A post's photo card file. Named for the post and its words, so a post edited in the console gets
 * a new card instead of going out under the old picture (tools/autopost-cards.mjs draws it; the
 * build draws any that are missing before the site deploys).
 */
export const cardName = (post) => `${post.id}-${textHash(post.text)}.jpg`;
/** The post a console "Send a test post" sends. Its card is drawn like a week's (tools/autopost-cards.mjs). */
export const TEST_POST = Object.freeze({id: 'autopost-test', text: 'testing my autopost connection 🐾 if you can see this, it works!', tags: Object.freeze([])});
/** Where TikTok pulls a post's photo card from. */
export const cardUrl = (post) => `https://akasammythepuppy.me/autopost/${cardName(post)}`;
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const TAG = /^[A-Za-z][A-Za-z0-9_]{1,39}$/;
export const URL_PATTERN = /https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g;

const segmenter = new Intl.Segmenter('en', {granularity: 'grapheme'});
export const graphemes = (text) => [...segmenter.segment(text)].length;

/** The local time "2026-12-28T13:30" in America/New_York, as a UTC instant, or NaN. */
export function localInstant(value) {
  const match = LOCAL_TIME.exec(String(value ?? ''));
  return match ? zonedInstant(+match[1], +match[2], +match[3], +match[4], +match[5]) : Number.NaN;
}

/** The text a platform receives: the body, then a blank line and the hashtags, if any. */
/**
 * The post as one platform gets it. A post may carry `variants`: per platform, its own `text` and/or
 * `tags` (for example a shorter X version, or a TikTok caption with more hashtags). Anything a variant
 * leaves out comes from the post itself.
 */
export function forPlatform(post, platform) {
  const variant = post?.variants?.[platform];
  if (!variant || typeof variant !== 'object') return post;
  return {...post, text: typeof variant.text === 'string' && variant.text.trim() ? variant.text : post.text, tags: Array.isArray(variant.tags) ? variant.tags : post.tags};
}

export function composeText(post) {
  const tags = (post.tags ?? []).map((tag) => `#${tag}`).join(' ');
  return tags ? `${post.text.trim()}\n\n${tags}` : post.text.trim();
}

/**
 * Length as X counts it: every link is 23 characters, emoji and other wide characters count 2.
 * Close enough to refuse a post X would refuse; X's own counter is the final word.
 */
export function xLength(text) {
  let length = 0;
  const withoutLinks = text.replace(URL_PATTERN, () => { length += 23; return ''; });
  for (const {segment} of segmenter.segment(withoutLinks)) {
    const code = segment.codePointAt(0);
    length += (code <= 0x10ff || (code >= 0x2000 && code <= 0x200d) || (code >= 0x2010 && code <= 0x201f) || (code >= 0x2032 && code <= 0x2037)) ? 1 : 2;
  }
  return length;
}

export const lengthOn = (platform, text) => (platform === 'x' ? xLength(text) : graphemes(text));

/**
 * Problems with one week's file, as plain sentences; an empty list means it can be sent. The
 * checker and the tests use this; the job only ever sees weeks that passed it.
 */
export function checkWeek(week, fileName = '') {
  const problems = [];
  const where = (index, id) => `post ${index + 1}${id ? ` (${id})` : ''}`;
  if (week?.version !== 1) problems.push('version must be 1');
  if (week?.status !== undefined && week.status !== 'draft' && week.status !== 'approved') problems.push('status must be draft or approved');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week?.week ?? ''))) problems.push('week must be the Monday it starts, as YYYY-MM-DD');
  if (fileName && week?.week && fileName !== `${week.week}.json`) problems.push(`the file must be named ${week.week}.json`);
  const monday = new Date(`${week?.week}T12:00:00Z`);
  if (week?.week && monday.getUTCDay() !== 1) problems.push(`${week.week} is not a Monday`);
  if (!Array.isArray(week?.posts) || !week.posts.length) {
    problems.push('posts must be a non-empty list');
    return problems;
  }
  const start = localInstant(`${week.week}T00:00`);
  const end = start + 7 * 86400000 + 3600000;
  const ids = new Set();
  const texts = new Set();
  const perDay = new Map();
  const times = [];
  week.posts.forEach((post, index) => {
    const at = where(index, post?.id);
    if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(String(post?.id ?? ''))) problems.push(`${at}: id must be 3–64 lowercase letters, digits or dashes`);
    else if (ids.has(post.id)) problems.push(`${at}: id is used twice`);
    else ids.add(post.id);
    const instant = localInstant(post?.at);
    if (Number.isNaN(instant)) problems.push(`${at}: at must be a New York time like 2026-12-28T13:30`);
    else if (instant < start || instant >= end) problems.push(`${at}: ${post.at} is outside the week of ${week.week}`);
    else {
      times.push(instant);
      const day = post.at.slice(0, 10);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
      const hour = Number(post.at.slice(11, 13));
      if (hour < 8) problems.push(`${at}: ${post.at} is before 8 AM; the data shows posts between midnight and 8 AM reach far fewer people`);
    }
    if (typeof post?.text !== 'string' || !post.text.trim()) problems.push(`${at}: text is empty`);
    else if (texts.has(post.text.trim().toLowerCase())) problems.push(`${at}: the same text is already in this week`);
    else texts.add(post.text.trim().toLowerCase());
    if (/#\w/.test(post?.text ?? '')) problems.push(`${at}: put hashtags in tags, not in text, so every platform gets them in the same place`);
    const tags = post?.tags ?? [];
    if (!Array.isArray(tags) || tags.length > 4) problems.push(`${at}: tags must be a list of at most 4`);
    else for (const tag of tags) if (!TAG.test(String(tag))) problems.push(`${at}: tag "${tag}" must be letters, digits or _ and start with a letter, without #`);
    const platforms = post?.platforms ?? week.platforms ?? ['bluesky'];
    if (!Array.isArray(platforms) || !platforms.length || platforms.some((name) => !PLATFORMS.includes(name))) problems.push(`${at}: platforms must be from ${PLATFORMS.join(', ')}`);
    else if (typeof post?.text === 'string') {
      const variants = post.variants;
      if (variants !== undefined) {
        if (!variants || typeof variants !== 'object' || Array.isArray(variants)) problems.push(`${at}: variants must be an object keyed by platform`);
        else for (const [name, variant] of Object.entries(variants)) {
          if (!platforms.includes(name)) problems.push(`${at}: variants.${name} is for a platform this post doesn't go to`);
          else if (!variant || typeof variant !== 'object' || Array.isArray(variant)) problems.push(`${at}: variants.${name} must be an object with text and/or tags`);
          else {
            if (variant.text !== undefined && (typeof variant.text !== 'string' || !variant.text.trim())) problems.push(`${at}: variants.${name}.text is empty`);
            if (/#\w/.test(variant.text ?? '')) problems.push(`${at}: variants.${name}: put hashtags in tags, not in text`);
            if (variant.tags !== undefined && (!Array.isArray(variant.tags) || variant.tags.length > 4 || variant.tags.some((tag) => !TAG.test(String(tag))))) problems.push(`${at}: variants.${name}.tags must be at most 4 tags, letters, digits or _ without #`);
          }
        }
      }
      for (const platform of platforms) {
        const shaped = forPlatform({text: post.text, tags: Array.isArray(tags) ? tags : [], variants: variants && typeof variants === 'object' ? variants : undefined}, platform);
        const length = lengthOn(platform, composeText({text: shaped.text, tags: Array.isArray(shaped.tags) ? shaped.tags : []}));
        if (length > LIMITS[platform]) problems.push(`${at}: ${length} characters with its tags, over ${platform}'s ${LIMITS[platform]}`);
      }
    }
    if (post?.lang !== undefined && !/^[a-z]{2}(-[A-Z]{2})?$/.test(String(post.lang))) problems.push(`${at}: lang must look like en or en-US`);
    if (post?.off !== undefined && typeof post.off !== 'boolean') problems.push(`${at}: off must be true or false`);
  });
  for (const [day, count] of perDay) if (count > 8) problems.push(`${day} has ${count} posts; keep it to 8 or fewer a day`);
  times.sort((a, b) => a - b);
  for (let index = 1; index < times.length; index += 1) {
    if (times[index] - times[index - 1] < 45 * 60000) {
      problems.push(`two posts are less than 45 minutes apart (around ${new Date(times[index]).toISOString()}); spread them out`);
      break;
    }
  }
  return problems;
}


// The bundle tools/autopost-queue.mjs writes and the console commits with every week change
// (worker/src/generated/autopost-queue.js). Both use this, so they always agree.
// Draft weeks and posts switched off stay in their files but never reach the Worker.
export const sendableWeeks = (weeks) => weeks.filter((week) => !isDraft(week)).map((week) => ({...week, posts: week.posts.filter((post) => post.off !== true)})).filter((week) => week.posts.length);

export const renderQueue = (weeks) => `// Generated by astro/tools/autopost-queue.mjs from src/data/autopost/*.json. Do not edit: change
// the week's file and run \`node tools/autopost-queue.mjs\` from astro/.
export const AUTOPOST_WEEKS = ${JSON.stringify(sendableWeeks(weeks).map(({week, platforms, lang, posts}) => ({week, ...(platforms ? {platforms} : {}), ...(lang ? {lang} : {}), posts: posts.map(({id, at, text, tags, platforms: p, lang: l}) => ({id, at, text, ...(tags?.length ? {tags} : {}), ...(p ? {platforms: p} : {}), ...(l ? {lang: l} : {})}))})), null, 1)};
`;

