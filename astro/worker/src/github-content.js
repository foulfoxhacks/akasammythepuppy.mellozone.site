// Reading and committing the site's posts on GitHub, for the admin panel's editor.
//
// Every call uses the token from Sammy's own sign-in, through the mello-zone-cms GitHub App, so
// each commit is Sammy's. The repository is addressed by its numeric ID: its name happens to match
// the site's old hostname, which the release checks forbid anywhere in astro/.

import { THEME_FILE } from './theme-studio.js';
import { isPagePath } from './page-blocks.js';
import { createFetch } from '@foulfoxhacks/ametherian-http/edge';
import { RECORD_FILES } from './records.js';
import { MENU_FILE } from './site-menu.js';

export const REPOSITORY_ID = 1269481614;
export const BRANCH = 'main';
const REPOSITORY_API = `https://api.github.com/repositories/${REPOSITORY_ID}`;
const API = `${REPOSITORY_API}/contents`;
// A full commit id. Versions are named only this way, never by a branch or a shortened id.
export const COMMIT_SHA = /^[0-9a-f]{40}$/;
// How many of a file's commits the history lists.
export const HISTORY_LIMIT = 50;
export const INSTALL_URL = 'https://github.com/apps/mello-zone-cms/installations/new';

// Only these files can be read or written: a dated Markdown file in the blog or changelog.
export const ENTRY_FILE = /^(blog|changelog)\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
export const contentPath = (file) => `astro/src/content/${file}`;

const headers = (token) => ({
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'akasammythepuppy-admin'
});

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};
const fromBase64 = (value) => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s/g, '')), (char) => char.charCodeAt(0)));

/** What went wrong, in words for the page. */
function problem(status) {
  if (status === 401) return {error: 'signed_out', text: 'GitHub no longer accepts this sign-in. Sign out and sign in again.'};
  if (status === 403 || status === 404) return {error: 'no_access', text: 'The mello-zone-cms app can’t reach the repository. Install it on the repository, then sign in again.'};
  if (status === 409 || status === 422) return {error: 'conflict', text: 'The file changed on GitHub since you opened it. Reload the editor to get the latest version, then make your change again.'};
  return {error: 'github', text: `GitHub answered HTTP ${status}. Try again in a minute.`};
}

// Every call carries Sammy's GitHub token. ametherian-http's edge client removes the Authorization
// header if GitHub ever redirects to another origin, keeps to public destinations, and caps each
// response (a post, its history or a commit is far smaller than this). It is made per call, so it
// uses whichever fetch the runtime has at that moment.
const GITHUB_TIMEOUT_MS = 15_000;
const GITHUB_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

async function call(url, init) {
  try {
    return await createFetch({timeoutMs: GITHUB_TIMEOUT_MS, maxResponseBytes: GITHUB_MAX_RESPONSE_BYTES})(url, init);
  } catch {
    return null;
  }
}

/**
 * A file's text and its blob sha, or {missing: true}, or an error. `ref` reads it as it was at a
 * commit, for the history's comparisons; by default it is read from main.
 */
export async function readEntry(token, file, {ref = BRANCH} = {}) {
  if (!ENTRY_FILE.test(file)) return {error: 'bad_file', text: 'That isn’t a post or changelog file.'};
  if (ref !== BRANCH && !COMMIT_SHA.test(ref)) return {error: 'bad_version', text: 'That isn’t a version of this file.'};
  const response = await call(`${API}/${contentPath(file)}?ref=${ref}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (response.status === 404) {
    // A 404 is either a new file or no access at all; the folder tells them apart.
    const folder = await call(`${API}/${contentPath(file.split('/')[0])}?ref=${ref}`, {headers: headers(token)});
    return folder?.ok ? {missing: true} : problem(folder?.status ?? 404);
  }
  if (!response.ok) return problem(response.status);
  const data = await response.json();
  return {sha: data.sha, text: fromBase64(data.content ?? '')};
}

/** Commits `text` to `file`. Pass the sha it was read at, or none for a new file. */
export async function writeEntry(token, file, text, {sha, message}) {
  if (!ENTRY_FILE.test(file)) return {error: 'bad_file', text: 'That isn’t a post or changelog file.'};
  const response = await call(`${API}/${contentPath(file)}`, {
    method: 'PUT',
    headers: {...headers(token), 'content-type': 'application/json'},
    body: JSON.stringify({message, content: toBase64(text), branch: BRANCH, ...(sha ? {sha} : {})})
  });
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was published. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const data = await response.json();
  return {commit: data.commit?.sha ?? null, url: data.commit?.html_url ?? null};
}

// A commit as the history shows it: when it reached GitHub, the first line of its message, and who
// made it. Only these fields leave this module.
const firstLine = (message) => String(message ?? '').split('\n')[0].trim().slice(0, 300);
const commitSummary = (sha, commit, login = null) => ({
  sha,
  date: commit?.committer?.date ?? commit?.author?.date ?? null,
  message: firstLine(commit?.message),
  author: String(commit?.author?.name ?? '').slice(0, 100) || null,
  login: typeof login === 'string' && /^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(login) ? login : null
});

/**
 * The commits on main that changed `file`, newest first: up to HISTORY_LIMIT, and whether there are
 * more. A file that never existed has none.
 */
export async function entryHistory(token, file) {
  if (!ENTRY_FILE.test(file)) return {error: 'bad_file', text: 'That isn’t a post or changelog file.'};
  const query = new URLSearchParams({path: contentPath(file), sha: BRANCH, per_page: String(HISTORY_LIMIT)});
  const response = await call(`${REPOSITORY_API}/commits?${query}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const list = await response.json().catch(() => null);
  if (!Array.isArray(list)) return problem(502);
  const commits = list.filter((item) => COMMIT_SHA.test(item?.sha ?? '')).map((item) => commitSummary(item.sha, item.commit, item.author?.login));
  return {commits, more: list.length >= HISTORY_LIMIT};
}

// ---------------------------------------------------------------------------- record files
//
// The core records (records.js) are JSON files at fixed paths. Only those paths can be read or
// written here, by the same calls and with the same refusals as posts.

// The menu builder's file (site-menu.js) is read and written the same way.
const isRecordPath = (repoPath) => Object.values(RECORD_FILES).includes(repoPath) || repoPath === MENU_FILE || repoPath === THEME_FILE || isPagePath(repoPath);

/** A record file's text and blob sha, or an error. A record file always exists. */
export async function readRecordFile(token, repoPath, {ref = BRANCH} = {}) {
  if (!isRecordPath(repoPath)) return {error: 'bad_file', text: 'That isn’t a record file.'};
  if (ref !== BRANCH && !COMMIT_SHA.test(ref)) return {error: 'bad_version', text: 'That isn’t a version of this file.'};
  const response = await call(`${API}/${repoPath}?ref=${ref}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const data = await response.json();
  return {sha: data.sha, text: fromBase64(data.content ?? '')};
}

/** Commits a record file's new text over the version read at `sha`. */
export async function writeRecordFile(token, repoPath, text, {sha, message}) {
  if (!isRecordPath(repoPath)) return {error: 'bad_file', text: 'That isn’t a record file.'};
  const response = await call(`${API}/${repoPath}`, {
    method: 'PUT',
    headers: {...headers(token), 'content-type': 'application/json'},
    body: JSON.stringify({message, content: toBase64(text), branch: BRANCH, sha})
  });
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was saved. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const data = await response.json();
  return {commit: data.commit?.sha ?? null, url: data.commit?.html_url ?? null};
}

// ---------------------------------------------------------------------------- autopost weeks
//
// Autopost's weekly files (src/data/autopost/YYYY-MM-DD.json, autopost.js): listed, read and
// committed for the console's Autopost page. Only files of that exact shape can be touched.

export const AUTOPOST_DIR = 'astro/src/data/autopost';
const WEEK_NAME = /^\d{4}-\d{2}-\d{2}$/;
/** The bundle the Worker sends from (tools/autopost-queue.mjs), committed with every week change. */
export const AUTOPOST_BUNDLE = 'astro/worker/src/generated/autopost-queue.js';
export const autopostWeekPath = (week) => `${AUTOPOST_DIR}/${week}.json`;
const isAutopostPath = (path) => path === AUTOPOST_BUNDLE || new RegExp(`^${AUTOPOST_DIR}/\\d{4}-\\d{2}-\\d{2}\\.json$`).test(path);

/** The week files on main, oldest first, as their Monday dates. */
export async function listAutopostWeeks(token, {ref = BRANCH} = {}) {
  const response = await call(`${API}/${AUTOPOST_DIR}?ref=${ref}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (response.status === 404) return {weeks: []};
  if (!response.ok) return problem(response.status);
  const list = await response.json();
  return {weeks: (Array.isArray(list) ? list : []).map((item) => String(item.name ?? '').replace(/\.json$/, '')).filter((name) => WEEK_NAME.test(name)).sort()};
}

/** A week file's text and blob sha; {missing: true} when it doesn't exist yet. */
export async function readAutopostWeek(token, week, {ref = BRANCH} = {}) {
  if (!WEEK_NAME.test(String(week))) return {error: 'bad_file', text: 'That isn’t a week.'};
  const response = await call(`${API}/${AUTOPOST_DIR}/${week}.json?ref=${ref}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (response.status === 404) return {missing: true};
  if (!response.ok) return problem(response.status);
  const data = await response.json();
  return {sha: data.sha, text: fromBase64(data.content ?? '')};
}

/** The commits on main that changed a record file, newest first, as entryHistory gives them. */
export async function recordHistory(token, repoPath) {
  if (!isRecordPath(repoPath)) return {error: 'bad_file', text: 'That isn’t a record file.'};
  const query = new URLSearchParams({path: repoPath, sha: BRANCH, per_page: '10'});
  const response = await call(`${REPOSITORY_API}/commits?${query}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const list = await response.json().catch(() => null);
  if (!Array.isArray(list)) return problem(502);
  return {commits: list.filter((item) => COMMIT_SHA.test(item?.sha ?? '')).map((item) => commitSummary(item.sha, item.commit, item.author?.login))};
}

/** One commit's date, message and author, from the git commit alone (not the files it changed). */
export async function commitDetails(token, sha) {
  if (!COMMIT_SHA.test(sha)) return {error: 'bad_version', text: 'That isn’t a version of this file.'};
  const response = await call(`${REPOSITORY_API}/git/commits/${sha}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (response.status === 404 || response.status === 422) return {missing: true};
  if (!response.ok) return problem(response.status);
  const data = await response.json().catch(() => null);
  if (!data || data.sha !== sha) return problem(502);
  return commitSummary(sha, data);
}

// ---------------------------------------------------------------------------- one commit, many files
//
// Bulk actions and category merges change several files at once. They are made as one commit with
// GitHub's Git data API: the commit main points at, a tree on top of it holding the new texts (or
// no file, to delete one), a commit of that tree, and main moved to it without force. If main moved
// in between, GitHub refuses the move and nothing changes, so a change made since is never lost.

const isCommitPath = (repoPath) => isRecordPath(repoPath) || isAutopostPath(repoPath) || (repoPath.startsWith('astro/src/content/') && ENTRY_FILE.test(repoPath.slice('astro/src/content/'.length)));

/** The commit main points at now, for reading files at it before a commitFiles. */
export async function headCommit(token) {
  const response = await call(`${REPOSITORY_API}/git/ref/heads/${BRANCH}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (!response.ok) return problem(response.status);
  const data = await response.json().catch(() => null);
  const sha = data?.object?.sha;
  return COMMIT_SHA.test(sha ?? '') ? {sha} : problem(502);
}

/**
 * Commits several changes on top of `parent` (from headCommit): each {path, text} writes a file
 * and each {path, remove: true} deletes one. Only post, changelog, record and menu files. At most 30.
 */
export async function commitFiles(token, parent, changes, {message}) {
  if (!COMMIT_SHA.test(parent ?? '')) return {error: 'bad_version', text: 'That isn’t a version of the repository.'};
  if (!changes.length || changes.length > 30) return {error: 'bad_file', text: 'Between 1 and 30 files can change in one commit.'};
  if (changes.some((change) => !isCommitPath(change.path))) return {error: 'bad_file', text: 'Only posts, changelog entries, records, the menu and autopost weeks can be changed here.'};
  const json = (body) => ({method: 'POST', headers: {...headers(token), 'content-type': 'application/json'}, body: JSON.stringify(body)});
  const parentResponse = await call(`${REPOSITORY_API}/git/commits/${parent}`, {headers: headers(token)});
  if (!parentResponse) return {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was changed. Try again in a minute.'};
  if (!parentResponse.ok) return problem(parentResponse.status);
  const baseTree = (await parentResponse.json().catch(() => null))?.tree?.sha;
  if (!baseTree) return problem(502);
  const tree = changes.map((change) => change.remove
    ? {path: change.path, mode: '100644', type: 'blob', sha: null}
    : {path: change.path, mode: '100644', type: 'blob', content: change.text});
  const treeResponse = await call(`${REPOSITORY_API}/git/trees`, json({base_tree: baseTree, tree}));
  if (!treeResponse?.ok) return treeResponse ? problem(treeResponse.status) : {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was changed.'};
  const treeSha = (await treeResponse.json().catch(() => null))?.sha;
  const commitResponse = await call(`${REPOSITORY_API}/git/commits`, json({message, tree: treeSha, parents: [parent]}));
  if (!commitResponse?.ok) return commitResponse ? problem(commitResponse.status) : {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was changed.'};
  const commit = (await commitResponse.json().catch(() => null))?.sha;
  if (!COMMIT_SHA.test(commit ?? '')) return problem(502);
  const refResponse = await call(`${REPOSITORY_API}/git/refs/heads/${BRANCH}`, {
    method: 'PATCH', headers: {...headers(token), 'content-type': 'application/json'}, body: JSON.stringify({sha: commit, force: false})
  });
  if (!refResponse) return {error: 'unreachable', text: 'GitHub couldn’t be reached, so nothing was changed. Try again in a minute.'};
  if (!refResponse.ok) return problem(refResponse.status === 422 ? 409 : refResponse.status);
  return {commit};
}
