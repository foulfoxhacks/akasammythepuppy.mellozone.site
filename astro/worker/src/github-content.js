// Reading and committing the site's posts on GitHub, for the admin panel's editor.
//
// Every call uses the token from Sammy's own sign-in, through the mello-zone-cms GitHub App, so
// each commit is Sammy's. The repository is addressed by its numeric ID: its name happens to match
// the site's old hostname, which the release checks forbid anywhere in astro/.

export const REPOSITORY_ID = 1269481614;
export const BRANCH = 'main';
const API = `https://api.github.com/repositories/${REPOSITORY_ID}/contents`;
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

async function call(url, init) {
  try {
    return await fetch(url, {...init, signal: AbortSignal.timeout(15000)});
  } catch {
    return null;
  }
}

/** A file's text and its blob sha, or {missing: true}, or an error. */
export async function readEntry(token, file) {
  if (!ENTRY_FILE.test(file)) return {error: 'bad_file', text: 'That isn’t a post or changelog file.'};
  const response = await call(`${API}/${contentPath(file)}?ref=${BRANCH}`, {headers: headers(token)});
  if (!response) return {error: 'unreachable', text: 'GitHub couldn’t be reached. Try again in a minute.'};
  if (response.status === 404) {
    // A 404 is either a new file or no access at all; the folder tells them apart.
    const folder = await call(`${API}/${contentPath(file.split('/')[0])}?ref=${BRANCH}`, {headers: headers(token)});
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
