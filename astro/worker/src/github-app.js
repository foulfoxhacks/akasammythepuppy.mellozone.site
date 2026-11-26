// Unattended access to the site's repository, for the site's own clock (site-jobs.js).
//
// The editor commits with the token from Sammy's sign-in (github-content.js), which exists only
// inside a session. Scheduled work runs with nobody signed in, so it uses the same mello-zone-cms
// GitHub App as itself: a JSON Web Token signed with the App's private key buys an installation
// token that
//   - works on this one repository only (repository_ids), with contents: write and nothing else,
//   - expires within an hour, and is kept only in this isolate's memory, never stored or logged.
//
// The App ID and private key are entered on the console's Keys page (admin-keys.js), sealed with
// ADMIN_GRANT_KEY. GitHub hands out keys as PKCS#1 ("BEGIN RSA PRIVATE KEY"); WebCrypto reads only
// PKCS#8, so a PKCS#1 key is wrapped first. Nothing here ever returns or prints the key or a token.

import { readKey } from './admin-keys.js';
import { REPOSITORY_ID } from './github-content.js';

const API = 'https://api.github.com';
const TIMEOUT_MS = 15000;
const headers = (token) => ({
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'akasammythepuppy-site-clock'
});

// ---------------------------------------------------------------------------- the key

const derLength = (length) => {
  if (length < 0x80) return [length];
  const bytes = [];
  for (let rest = length; rest > 0; rest >>= 8) bytes.unshift(rest & 0xff);
  return [0x80 | bytes.length, ...bytes];
};
const der = (tag, body) => Uint8Array.from([tag, ...derLength(body.length), ...body]);
// AlgorithmIdentifier for rsaEncryption (1.2.840.113549.1.1.1) with NULL parameters.
const RSA_ALGORITHM = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];

/** A PEM private key as PKCS#8 bytes. A PKCS#1 key is wrapped; anything else is refused. */
export function privateKeyBytes(pem) {
  const match = /-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END \1?PRIVATE KEY-----/.exec(String(pem ?? ''));
  if (!match) throw new Error('The GitHub App private key isn’t a PEM private key.');
  const body = Uint8Array.from(atob(match[2].replace(/\s+/g, '')), (char) => char.charCodeAt(0));
  if (!match[1]) return body;
  const version = [0x02, 0x01, 0x00];
  return der(0x30, [...version, ...RSA_ALGORITHM, ...der(0x04, [...body])]);
}


const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const text64 = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** The App's JSON Web Token: RS256, valid for nine minutes, backdated a minute for clock drift. */
export async function appJwt(appId, pem, now = Date.now()) {
  const key = await crypto.subtle.importKey('pkcs8', privateKeyBytes(pem), {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
  const seconds = Math.floor(now / 1000);
  const unsigned = `${text64({alg: 'RS256', typ: 'JWT'})}.${text64({iat: seconds - 60, exp: seconds + 540, iss: String(appId)})}`;
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  return `${unsigned}.${base64url(signature)}`;
}

// ---------------------------------------------------------------------------- the token

let cached = null;

/** Whether the App's ID and key are set, without reading either beyond that. */
export async function appConfigured(env) {
  const [id, key] = await Promise.all([readKey(env, 'GITHUB_APP_ID'), readKey(env, 'GITHUB_APP_PRIVATE_KEY')]);
  return Boolean(id && key);
}

async function call(url, init) {
  const response = await fetch(url, {...init, signal: AbortSignal.timeout(TIMEOUT_MS)});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`GitHub answered ${response.status}${body?.message ? `: ${String(body.message).slice(0, 120)}` : ''}`);
  return body;
}

/**
 * An installation token for this repository with contents: write, reused until five minutes before
 * it expires. Throws a plain message (never containing a credential) when it can't get one.
 */
export async function installationToken(env, now = Date.now()) {
  if (cached && cached.expires - 300000 > now) return cached.token;
  const [appId, pem] = await Promise.all([readKey(env, 'GITHUB_APP_ID'), readKey(env, 'GITHUB_APP_PRIVATE_KEY')]);
  if (!appId || !pem) throw new Error('The GitHub App isn’t set up on the Keys page.');
  const jwt = await appJwt(appId, pem, now);
  const installation = await call(`${API}/repositories/${REPOSITORY_ID}/installation`, {headers: headers(jwt)});
  const granted = await call(`${API}/app/installations/${Number(installation.id)}/access_tokens`, {
    method: 'POST',
    headers: {...headers(jwt), 'content-type': 'application/json'},
    body: JSON.stringify({repository_ids: [REPOSITORY_ID], permissions: {contents: 'write'}})
  });
  if (typeof granted.token !== 'string') throw new Error('GitHub gave no installation token.');
  cached = {token: granted.token, expires: Date.parse(granted.expires_at) || now + 3000000};
  return cached.token;
}

export const forgetTokenForTests = () => { cached = null; };

/**
 * For the Keys page's Test button: a fresh installation token (never the cached one, so a key just
 * saved is the one tried) and the repository it reaches. Returns {message} or {error}; neither
 * ever contains the key or a token.
 */
export async function testApp(env) {
  if (!(await appConfigured(env))) return {error: 'Scheduled publishing isn’t set up yet: save the App ID and private key first.'};
  cached = null;
  try {
    await installationToken(env);
    const name = await repositoryFullName(env);
    return {message: `Scheduled publishing works: the App signed in and can write to ${name}.`};
  } catch (failure) {
    const reason = String(failure?.message ?? failure).slice(0, 200);
    const hint = /404/.test(reason)
      ? ' GitHub doesn’t know that App on this repository: check the App ID, and that the App is installed on the repository.'
      : /401/.test(reason) ? ' GitHub refused the signature: the private key doesn’t belong to that App ID, or it was deleted on GitHub.' : '';
    return {error: `The test failed. ${reason}.${hint}`};
  }
}

/** A GraphQL call with the installation token. Throws on any error GitHub reports. */
export async function graphql(env, query, variables = {}) {
  const token = await installationToken(env);
  const body = await call(`${API}/graphql`, {method: 'POST', headers: {...headers(token), 'content-type': 'application/json'}, body: JSON.stringify({query, variables})});
  if (body.errors?.length) throw new Error(`GitHub: ${String(body.errors[0].message).slice(0, 160)}`);
  return body.data;
}

let repositoryName = null;

/** owner/name, read from the repository's numeric ID (the name itself is kept out of astro/). */
export async function repositoryFullName(env) {
  if (repositoryName) return repositoryName;
  const token = await installationToken(env);
  const repository = await call(`${API}/repositories/${REPOSITORY_ID}`, {headers: headers(token)});
  if (typeof repository.full_name !== 'string') throw new Error('GitHub didn’t name the repository.');
  repositoryName = repository.full_name;
  return repositoryName;
}
