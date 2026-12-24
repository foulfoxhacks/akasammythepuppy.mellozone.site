// The rules for Autopost's weekly files (src/data/autopost/*.json), shared by the Worker
// (autopost.js), the queue bundler and checker (tools/autopost-queue.mjs) and the tests. No
// network, no bindings: only what a post may look like and how long it is on each platform.

import { zonedInstant } from './notify-schedules.js';

export const PLATFORMS = ['bluesky', 'x', 'tiktok'];
// TikTok's photo-post caption allows 4,000 characters; a short one reads better under the card.
export const LIMITS = {bluesky: 300, x: 280, tiktok: 2200};
/** Where TikTok pulls a post's photo card from (tools/autopost-cards.mjs draws it). */
export const cardUrl = (id) => `https://akasammythepuppy.me/autopost/${id}.jpg`;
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
      const text = composeText({text: post.text, tags: Array.isArray(tags) ? tags : []});
      for (const platform of platforms) {
        const length = lengthOn(platform, text);
        if (length > LIMITS[platform]) problems.push(`${at}: ${length} characters with its tags, over ${platform}'s ${LIMITS[platform]}`);
      }
    }
    if (post?.lang !== undefined && !/^[a-z]{2}(-[A-Z]{2})?$/.test(String(post.lang))) problems.push(`${at}: lang must look like en or en-US`);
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

