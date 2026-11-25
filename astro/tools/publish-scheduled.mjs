#!/usr/bin/env node
// Publishes scheduled posts. Run every 15 minutes by .github/workflows/publish-scheduled-posts.yml.
//
// This is the fallback. The site publishes scheduled posts itself, every five minutes, through its
// own clock and the GitHub App (worker/src/site-jobs.js). When GitHub Actions runs, this does the
// same from a checkout, with the rules both share in worker/src/scheduled-publishing.js; whichever
// gets there first publishes, and the other finds nothing due.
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
import { COLLECTIONS } from '../worker/src/entries.js';
import { EVIDENCE, commitMessage, evidenceText, publishEntry, publishedText, scheduleEntry } from '../worker/src/scheduled-publishing.js';

export { EVIDENCE, commitMessage, publishedText };

const ROOT = path.resolve(import.meta.dirname, '..');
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
      const entry = scheduleEntry(`${collection}/${name}`, text, now);
      if (entry) posts.push(entry);
    }
  }
  return posts;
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
    const result = publishEntry(post);
    if (result.problem) {
      problems.push({...post, problem: result.problem});
      continue;
    }
    if (write) await fs.writeFile(path.join(root, 'src', 'content', post.file), result.text);
    published.push({file: post.file, collection: post.collection, title: post.title, publishAt: post.publishAt});
  }
  const polledAt = new Date(now).toISOString().slice(0, 10);
  const evidencePath = path.join(root, EVIDENCE);
  const before = await fs.readFile(evidencePath, 'utf8').catch(() => '');
  const recorded = (() => { try { return JSON.parse(before).polledAt ?? null; } catch { return null; } })();
  const evidenceChanged = recorded !== polledAt;
  if (write && evidenceChanged) {
    await fs.mkdir(path.dirname(evidencePath), {recursive: true});
    await fs.writeFile(evidencePath, evidenceText(polledAt));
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
