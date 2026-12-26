#!/usr/bin/env node
// Autopost's weekly files (src/data/autopost/YYYY-MM-DD.json) into the Worker.
//
// Checks every week against worker/src/autopost-rules.js and writes
// worker/src/generated/autopost-queue.js, which the Worker imports (worker/src/autopost.js). Runs
// in prebuild; `--check` (npm run check:autopost, in test:delivery) fails when a week breaks a rule
// or the committed copy no longer matches the files, so a week that was never checked can't ship.
//
//   node tools/autopost-queue.mjs           check and write the bundle
//   node tools/autopost-queue.mjs --check   check only; exit 1 on a problem or a stale bundle

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkWeek, renderQueue, sendableWeeks } from '../worker/src/autopost-rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEEKS_DIR = path.join(ROOT, 'src', 'data', 'autopost');
const OUTPUT = path.join(ROOT, 'worker', 'src', 'generated', 'autopost-queue.js');

export async function readWeeks(directory = WEEKS_DIR) {
  const names = (await fs.readdir(directory).catch(() => [])).filter((name) => name.endsWith('.json')).sort();
  const weeks = [];
  const problems = [];
  for (const name of names) {
    let week;
    try { week = JSON.parse(await fs.readFile(path.join(directory, name), 'utf8')); } catch (error) {
      problems.push(`${name}: not valid JSON (${error.message})`);
      continue;
    }
    for (const problem of checkWeek(week, name)) problems.push(`${name}: ${problem}`);
    weeks.push(week);
  }
  return {weeks, problems};
}


export { renderQueue as render, sendableWeeks as sendable };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {weeks, problems} = await readWeeks();
  if (problems.length) {
    for (const problem of problems) console.error(`[autopost] ${problem}`);
    process.exit(1);
  }
  // The bundle keeps every committed week; the clock skips what is past. Pruning by date here would
  // make --check fail a day after a commit with nothing changed.
  const text = renderQueue(weeks);
  const posts = weeks.reduce((sum, week) => sum + week.posts.length, 0);
  if (process.argv.includes('--check')) {
    const committed = await fs.readFile(OUTPUT, 'utf8').catch(() => '');
    if (committed !== text) {
      console.error('[autopost] worker/src/generated/autopost-queue.js is out of date; run node tools/autopost-queue.mjs');
      process.exit(1);
    }
    console.log(`[autopost] ${weeks.length} week${weeks.length === 1 ? '' : 's'}, ${posts} posts, all checked; bundle up to date`);
  } else {
    const before = await fs.readFile(OUTPUT, 'utf8').catch(() => '');
    if (before !== text) await fs.writeFile(OUTPUT, text);
    console.log(`[autopost] ${weeks.length} week${weeks.length === 1 ? '' : 's'}, ${posts} posts${before === text ? ', unchanged' : ', written'}`);
  }
}
