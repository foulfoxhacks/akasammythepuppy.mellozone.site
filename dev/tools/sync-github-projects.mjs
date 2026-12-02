// Refreshes src/data/github-projects.json: for each project record the creator site owns
// (astro/src/data/projects.json), its repository as GitHub publishes it, its public releases with
// their assets and checksums, and its open "good first issue" and "help wanted" issues.
//
// The build never calls GitHub: it reads this file, so a build works offline and a GitHub outage
// cannot change the site. Like github-repos.json it always records polledAt, and
// `npm run check:freshness` holds it to a 10-day budget (AGENTS.md, rules 13 and 18).
//
// Everything here is GitHub's data as published. Nothing is filled in: a release without assets
// has none listed, an asset without a digest has no checksum, and a repository GitHub does not
// answer for is recorded as unavailable rather than dropped.
//
//   npm run sync:github

import { readFile, writeFile } from 'node:fs/promises';
import { toolFetch } from './lib/http.mjs';

export const OUTPUT = new URL('../src/data/github-projects.json', import.meta.url);
const RECORDS = new URL('../../astro/src/data/projects.json', import.meta.url);
const API = 'https://api.github.com';
const MAX_RELEASES = 30;
const MAX_BODY = 20_000;
const SECURITY_PATHS = ['SECURITY.md', '.github/SECURITY.md', 'docs/SECURITY.md'];
const CONTRIBUTION_LABELS = ['good first issue', 'help wanted'];

const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'foulfoxhacks-dev-site' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

/** owner/name from a GitHub repository URL, or null for anything else. */
export const repoPath = (url) => url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;

async function github(path, { allowMissing = false } = {}) {
  const response = await toolFetch(`${API}${path}`, { headers });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
  return response.json();
}

/** A SHA-256 published for an asset: GitHub's own digest of the uploaded file. */
const sha256Of = (asset) => (/^sha256:([0-9a-f]{64})$/.exec(asset.digest ?? '')?.[1] ?? null);

export function release(raw) {
  const body = (raw.body ?? '').replace(/\r\n/g, '\n').trim();
  return {
    tag: raw.tag_name,
    name: (raw.name ?? '').trim() || raw.tag_name,
    url: raw.html_url,
    prerelease: Boolean(raw.prerelease),
    publishedAt: raw.published_at,
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}…` : body,
    assets: (raw.assets ?? [])
      .filter((asset) => asset.state === undefined || asset.state === 'uploaded')
      .filter((asset) => typeof asset.browser_download_url === 'string' && asset.browser_download_url.startsWith('https://github.com/'))
      .map((asset) => {
        const sha256 = sha256Of(asset);
        return {
          name: asset.name,
          size: asset.size,
          url: asset.browser_download_url,
          sha256,
          // The same digest written in the release notes, as SDRNova's are.
          sha256InNotes: Boolean(sha256 && body.toLowerCase().includes(sha256))
        };
      })
  };
}

export const issue = (raw) => ({
  number: raw.number,
  title: raw.title,
  url: raw.html_url,
  createdAt: raw.created_at,
  labels: (raw.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name)).filter(Boolean)
});

async function project(record) {
  const path = repoPath(record.repository);
  const base = { slug: record.slug, repository: record.repository };
  if (!path) return { ...base, available: false };
  const repo = await github(`/repos/${path}`, { allowMissing: true });
  if (!repo || repo.private) return { ...base, available: false };

  const [releases, community, ...labelled] = await Promise.all([
    github(`/repos/${path}/releases?per_page=${MAX_RELEASES}`),
    github(`/repos/${path}/community/profile`, { allowMissing: true }),
    ...CONTRIBUTION_LABELS.map((label) => (repo.has_issues ? github(`/repos/${path}/issues?state=open&per_page=20&labels=${encodeURIComponent(label)}`) : []))
  ]);
  let securityPolicy = null;
  for (const candidate of SECURITY_PATHS) {
    const file = await github(`/repos/${path}/contents/${candidate}`, { allowMissing: true });
    if (file?.html_url) {
      securityPolicy = file.html_url;
      break;
    }
  }
  const openIssues = (list) => list.filter((item) => !item.pull_request).map(issue);
  const files = community?.files ?? {};
  return {
    ...base,
    available: true,
    url: repo.html_url,
    archived: Boolean(repo.archived),
    pushedAt: repo.pushed_at,
    defaultBranch: repo.default_branch,
    hasIssues: Boolean(repo.has_issues),
    issuesUrl: repo.has_issues ? `${repo.html_url}/issues` : null,
    topics: repo.topics ?? [],
    contributing: files.contributing?.html_url ?? null,
    codeOfConduct: files.code_of_conduct_file?.html_url ?? files.code_of_conduct?.html_url ?? null,
    securityPolicy,
    releases: releases.filter((item) => !item.draft).map(release),
    goodFirstIssues: openIssues(labelled[0]),
    helpWanted: openIssues(labelled[1])
  };
}

export async function sync() {
  const records = JSON.parse(await readFile(RECORDS, 'utf8'));
  const projects = [];
  for (const record of records) projects.push(await project(record));
  const polledAt = new Date().toISOString().slice(0, 10);
  let previous = null;
  try {
    previous = JSON.parse(await readFile(OUTPUT, 'utf8'));
  } catch {
    // First run.
  }
  const changed = JSON.stringify(previous?.projects) !== JSON.stringify(projects);
  await writeFile(OUTPUT, `${JSON.stringify({ polledAt, source: API, projects }, null, 2)}\n`);
  const releaseCount = projects.reduce((sum, item) => sum + (item.releases?.length ?? 0), 0);
  console.log(`${projects.length} projects, ${releaseCount} releases, ${changed ? 'updated' : 'unchanged'}; polledAt ${polledAt}.`);
  for (const item of projects.filter((entry) => !entry.available)) console.warn(`GitHub did not answer publicly for ${item.repository} (${item.slug}).`);
}

if (process.argv[1]?.endsWith('sync-github-projects.mjs')) {
  try {
    await sync();
  } catch (error) {
    console.error(`${error.message}; ${OUTPUT.pathname} is unchanged.`);
    process.exit(1);
  }
}
