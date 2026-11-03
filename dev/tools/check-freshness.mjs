// Fails when dev/src/data/github-repos.json has not been refreshed within its budget, so a stopped
// weekly refresh shows up as a red run rather than a quietly ageing list (AGENTS.md, rule 13).

import { readFile } from 'node:fs/promises';

const BUDGET_DAYS = 10;
const { polledAt } = JSON.parse(await readFile(new URL('../src/data/github-repos.json', import.meta.url), 'utf8'));
const age = Math.floor((Date.now() - Date.parse(`${polledAt}T00:00:00Z`)) / 86400000);

console.log(`github-repos.json polled ${polledAt}, ${age} day(s) ago; budget ${BUDGET_DAYS} days.`);
if (!polledAt || Number.isNaN(age) || age > BUDGET_DAYS) {
  console.error(`::error::The repository list is outside its ${BUDGET_DAYS}-day budget. Is the "Update foulfoxhacks.dev repository list" workflow running?`);
  process.exit(1);
}
