// Publishing scheduled posts: the rules shared by the site's own clock (site-jobs.js), which
// publishes through the GitHub App, and tools/publish-scheduled.mjs, the GitHub Actions fallback.
//
// A post is scheduled from the admin console's editor: it is committed as a draft with publishAt
// (entries.js). Publishing it removes exactly two frontmatter lines, `draft: true` and
// `publishAt: ...`, and leaves every other byte of the file alone.
//
// Every run that reaches GitHub on a new UTC day also writes polledAt to src/data/scheduled-
// publishing.json, so a schedule that has stopped running is visible in Git within a day
// (AGENTS.md rule 13). tools/feed-freshness.json holds its budget.

import { COLLECTIONS, PUBLISH_AT, describePublishAt, frontmatter } from './entries.js';

export const EVIDENCE = 'src/data/scheduled-publishing.json';
const EVIDENCE_NOTE = 'Written on every day the scheduled publisher runs: by the site\'s own clock (worker/src/site-jobs.js), or by tools/publish-scheduled.mjs in .github/workflows/publish-scheduled-posts.yml as a fallback. polledAt is the UTC day of the last run; tools/feed-freshness.json holds its budget.';
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * A scheduled draft's text with `draft: true` and its `publishAt` line removed, so it builds as a
 * published post. Null when the text has no frontmatter block.
 */
export function publishedText(text) {
  const block = FRONTMATTER.exec(text);
  if (!block) return null;
  const start = /^---\r?\n/.exec(text)[0].length;
  const kept = block[1].split('\n').filter((line) => !/^(?:draft:\s*true|publishAt:.*?)\s*\r?$/.test(line));
  return text.slice(0, start) + kept.join('\n') + text.slice(start + block[1].length);
}

/**
 * One file's place in the schedule, or null when it isn't scheduled. `file` is `blog/...md` or
 * `changelog/...md`. A publishAt that can't be read is reported as a problem, never guessed at.
 */
export function scheduleEntry(file, text, now = Date.now()) {
  const {data} = frontmatter(text);
  if (data.publishAt === undefined) return null;
  const collection = file.split('/')[0];
  const publishAt = String(data.publishAt);
  const title = String(data.title ?? '');
  const at = PUBLISH_AT.test(publishAt) ? Date.parse(publishAt) : Number.NaN;
  if (data.draft !== true) return {file, collection, title, publishAt, problem: 'it isn’t a draft, so publishAt does nothing'};
  if (Number.isNaN(at)) return {file, collection, title, publishAt, problem: 'publishAt isn’t a date and time with its offset'};
  return {file, collection, title, publishAt, due: at <= now, text};
}

/** The published text of a due entry, or a problem when its frontmatter can't be changed safely. */
export function publishEntry(entry) {
  const next = publishedText(entry.text);
  const after = next === null ? null : frontmatter(next).data;
  if (!after || after.draft === true || after.publishAt !== undefined) return {problem: 'its frontmatter couldn’t be changed safely'};
  return {text: next};
}

export const evidenceText = (polledAt) => `${JSON.stringify({version: 1, note: EVIDENCE_NOTE, polledAt}, null, 2)}\n`;

/** The commit message for a run that published `posts` (an evidence-only run has its own). */
export function commitMessage(posts) {
  if (!posts.length) return 'Record the scheduled publisher’s daily run';
  const kind = (post) => COLLECTIONS[post.collection].toLowerCase();
  const subject = posts.length === 1
    ? `Publish scheduled ${kind(posts[0])} “${posts[0].title}”`
    : `Publish ${posts.length} scheduled posts`;
  const lines = posts.map((post) => `- ${post.file}: “${post.title}”, scheduled for ${describePublishAt(post.publishAt)} New York time`);
  return `${subject.replace(/\s+/g, ' ')}\n\n${lines.join('\n')}\n`;
}
