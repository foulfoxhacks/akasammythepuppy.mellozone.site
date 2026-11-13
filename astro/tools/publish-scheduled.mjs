#!/usr/bin/env node
// Publishes scheduled posts. Run every 15 minutes by .github/workflows/publish-scheduled-posts.yml.
//
// A post is scheduled from the admin console's editor: it is committed as a draft with publishAt,
// the time it goes live (worker/src/entries.js). The console can't publish it at that time itself:
// its Worker holds a GitHub key only inside a signed-in session, and the account's five Cloudflare
// cron triggers are all in use. So GitHub's own scheduler runs this, and the workflow commits what
// it changes with its own token. That push deploys the site through Workers Builds, like any other.
//
// Publishing a post removes exactly two frontmatter lines, `draft: true` and `publishAt: ...`, and
// leaves every other byte of the file alone.
//
// Every run records polledAt, the UTC day it ran, in src/data/scheduled-publishing.json, so a
// schedule that has stopped running is visible in Git within a day (AGENTS.md rule 13). Its budget
// is in tools/feed-freshness.json and `npm run check:freshness -- scheduledPublishing` checks it.
//
//   node tools/publish-scheduled.mjs            # publish what is due, record the run
//   node tools/publish-scheduled.mjs --dry-run  # say what is due, change nothing
//
// In GitHub Actions it also writes `published` and `changed` to $GITHUB_OUTPUT, the commit message
// to .astro/scheduled-publish/commit-message.txt, and a summary to $GITHUB_STEP_SUMMARY.

import fs from 'node:fs/promises';
import path from 'node:path';
import { COLLECTIONS, PUBLISH_AT, describePublishAt, frontmatter } from '../worker/src/entries.js';

const ROOT = path.resolve(import.meta.dirname, '..');
export const EVIDENCE = 'src/data/scheduled-publishing.json';
const EVIDENCE_NOTE = 'Written by tools/publish-scheduled.mjs on every run of .github/workflows/publish-scheduled-posts.yml. polledAt is the UTC day of the last run; tools/feed-freshness.json holds its budget.';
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
 * Every scheduled draft in the blog and changelog, with whether it is due at `now`. A publishAt
 * that can't be read is reported, never guessed at.
 */
export async function scheduledPosts(root = ROOT, now = Date.now()) {
  const posts = [];
  for (const collection of Object.keys(COLLECTIONS)) {
    const directory = path.join(root, 'src', 'content', collection);
    const names = (await fs.readdir(directory)).filter((name) => name.endsWith('.md') && !name.startsWith('_')).sort();
    for (const name of names) {
      const text = await fs.readFile(path.join(directory, name), 'utf8');
      const {data} = frontmatter(text);
      if (data.publishAt === undefined) continue;
      const file = `${collection}/${name}`;
      const publishAt = String(data.publishAt);
      const at = PUBLISH_AT.test(publishAt) ? Date.parse(publishAt) : Number.NaN;
      if (data.draft !== true) posts.push({file, collection, title: String(data.title ?? ''), publishAt, problem: 'it isn’t a draft, so publishAt does nothing'});
      else if (Number.isNaN(at)) posts.push({file, collection, title: String(data.title ?? ''), publishAt, problem: 'publishAt isn’t a date and time with its offset'});
      else posts.push({file, collection, title: String(data.title ?? ''), publishAt, due: at <= now, text});
    }
  }
  return posts;
}

const evidence = (polledAt) => `${JSON.stringify({version: 1, note: EVIDENCE_NOTE, polledAt}, null, 2)}\n`;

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

/**
 * Publishes every scheduled draft whose time has passed and records the run. With `write: false`
 * nothing is changed. Returns what was published, what is still waiting, what couldn't be read and
 * whether any file changed.
 */
export async function publishDue({root = ROOT, now = Date.now(), write = true} = {}) {
  const posts = await scheduledPosts(root, now);
  const due = posts.filter((post) => post.due);
  const published = [];
  const problems = posts.filter((post) => post.problem);
  for (const post of due) {
    const next = publishedText(post.text);
    const after = next === null ? null : frontmatter(next).data;
    if (!after || after.draft === true || after.publishAt !== undefined) {
      problems.push({...post, problem: 'its frontmatter couldn’t be changed safely'});
      continue;
    }
    if (write) await fs.writeFile(path.join(root, 'src', 'content', post.file), next);
    published.push({file: post.file, collection: post.collection, title: post.title, publishAt: post.publishAt});
  }
  const polledAt = new Date(now).toISOString().slice(0, 10);
  const evidencePath = path.join(root, EVIDENCE);
  const before = await fs.readFile(evidencePath, 'utf8').catch(() => '');
  const recorded = (() => { try { return JSON.parse(before).polledAt ?? null; } catch { return null; } })();
  const evidenceChanged = recorded !== polledAt;
  if (write && evidenceChanged) {
    await fs.mkdir(path.dirname(evidencePath), {recursive: true});
    await fs.writeFile(evidencePath, evidence(polledAt));
  }
  return {
    published,
    waiting: posts.filter((post) => post.due === false).map(({file, title, publishAt}) => ({file, title, publishAt})),
    problems: problems.map(({file, title, publishAt, problem}) => ({file, title, publishAt, problem})),
    polledAt,
    changed: published.length > 0 || evidenceChanged
  };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const dryRun = process.argv.includes('--dry-run');
  const result = await publishDue({write: !dryRun});
  const prefix = dryRun ? '[scheduled] (dry run) ' : '[scheduled] ';
  for (const post of result.published) console.log(`${prefix}published ${post.file}, scheduled for ${post.publishAt}`);
  for (const post of result.waiting) console.log(`${prefix}waiting: ${post.file} goes live ${post.publishAt}`);
  for (const post of result.problems) console.log(`::warning file=astro/src/content/${post.file}::Not published: ${post.problem}.`);
  if (!result.published.length && !result.waiting.length) console.log(`${prefix}nothing is scheduled`);
  console.log(`${prefix}${dryRun ? 'would record' : 'recorded'} the run for ${result.polledAt}${result.changed ? '' : ' (already recorded today, nothing to commit)'}`);
  if (!dryRun) {
    const directory = path.join(ROOT, '.astro', 'scheduled-publish');
    await fs.mkdir(directory, {recursive: true});
    await fs.writeFile(path.join(directory, 'commit-message.txt'), commitMessage(result.published));
  }
  if (process.env.GITHUB_OUTPUT && !dryRun) {
    await fs.appendFile(process.env.GITHUB_OUTPUT, `published=${result.published.length}\nchanged=${result.changed}\n`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const row = (post) => `| ${post.file} | ${post.publishAt} |`;
    const summary = [
      '### Scheduled posts',
      '',
      result.published.length ? `**Published ${result.published.length}**` : 'Nothing was due.',
      ...(result.published.length ? ['', '| File | Scheduled for |', '| --- | --- |', ...result.published.map(row)] : []),
      ...(result.waiting.length ? ['', `Waiting: ${result.waiting.length}`, '', '| File | Goes live |', '| --- | --- |', ...result.waiting.map(row)] : []),
      ...(result.problems.length ? ['', `**${result.problems.length} not published:**`, '', ...result.problems.map((post) => `- ${post.file}: ${post.problem}`)] : [])
    ].join('\n');
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }
}
