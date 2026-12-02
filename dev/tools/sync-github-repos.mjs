// Refreshes src/data/github-repos.json from Sammy's public GitHub repositories.
//
// The build never calls GitHub: it reads this file, so a build works offline and a GitHub outage
// cannot change the site. Run it by hand (or from a scheduled workflow) to pick up new repositories
// and descriptions. Like the creator site's pollers, it records polledAt, so a stale list is visible.
//
//   npm run sync:github

import { readFile, writeFile } from 'node:fs/promises';
import { toolFetch } from './lib/http.mjs';

const USER = 'foulfoxhacks';
const OUTPUT = new URL('../src/data/github-repos.json', import.meta.url);

const headers = { Accept: 'application/vnd.github+json', 'User-Agent': `${USER}-dev-site` };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const response = await toolFetch(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed&type=owner`, { headers });
if (!response.ok) {
  console.error(`GitHub answered ${response.status}; ${OUTPUT.pathname} is unchanged.`);
  process.exit(1);
}

const repos = (await response.json())
  .filter((repo) => !repo.private && repo.name.toLowerCase() !== USER)
  .map((repo) => ({
    name: repo.name,
    url: repo.html_url,
    description: repo.description ?? '',
    language: repo.language ?? '',
    homepage: repo.homepage ? (/^https?:\/\//.test(repo.homepage) ? repo.homepage : `https://${repo.homepage}`) : '',
    fork: repo.fork,
    archived: repo.archived,
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at
  }));

const polledAt = new Date().toISOString().slice(0, 10);
let previous = null;
try {
  previous = JSON.parse(await readFile(OUTPUT, 'utf8'));
} catch {
  // First run.
}
// Always written, so polledAt moves forward on every run and a stopped refresh is visible in Git
// (and fails npm run check:freshness); `changed` reports whether the list itself changed.
const changed = JSON.stringify(previous?.repos) !== JSON.stringify(repos);
await writeFile(OUTPUT, `${JSON.stringify({ polledAt, source: `https://github.com/${USER}`, repos }, null, 2)}\n`);
console.log(`${repos.length} repositories, ${changed ? 'updated' : 'unchanged'}; polledAt ${polledAt}.`);
