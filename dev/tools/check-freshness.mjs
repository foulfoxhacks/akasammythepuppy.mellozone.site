// Fails when the GitHub data foulfoxhacks.dev is built from has not been refreshed within its
// budget, so a stopped weekly refresh shows up as a red run rather than a quietly ageing list
// (AGENTS.md, rules 13 and 18): the repository list (github-repos.json) and the project releases,
// issues and repository facts (github-projects.json), both written by `npm run sync:github`, and
// the reading list on /blog/ (feed-items.json) with the Mello Zone articles shown in full
// (feed-articles.json), both written by `npm run sync:feeds`.

import { readFile } from 'node:fs/promises';

const BUDGET_DAYS = 10;
const FILES = ['github-repos.json', 'github-projects.json', 'feed-items.json', 'feed-articles.json'];
let failed = false;

for (const name of FILES) {
  const { polledAt } = JSON.parse(await readFile(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
  const age = Math.floor((Date.now() - Date.parse(`${polledAt}T00:00:00Z`)) / 86400000);
  console.log(`${name} polled ${polledAt}, ${age} day(s) ago; budget ${BUDGET_DAYS} days.`);
  if (!polledAt || Number.isNaN(age) || age > BUDGET_DAYS) {
    console.error(`::error::${name} is outside its ${BUDGET_DAYS}-day budget. Is the "Update foulfoxhacks.dev repository list" workflow running?`);
    failed = true;
  }
}
if (failed) process.exit(1);
