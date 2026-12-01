// The admin console's Deploys page (admin/README.md, phase 8): what each of the site's Workers is
// running, its recent builds and versions, a build started by hand with a reason, a rollback to a
// listed version, and a cache purge for this site's own pages.
//
// Everything goes through Cloudflare's API with a user-owned API token Sammy enters on the Keys page
// (the "Cloudflare" group, sealed like every other key). That token never leaves this Worker: the
// console sees names, ids, times and outcomes only.
//
// Limits that keep a mistake or a forged request small:
//   - only the four Workers in WORKERS, by name; nothing in a request can name another;
//   - a rollback only to a version this Worker has just listed for that Worker;
//   - a purge only of https://akasammythepuppy.me/ addresses, at most 30 at a time, or everything;
//   - every call to api.cloudflare.com goes through ametherian-http's edge client (public
//     destinations, a deadline, a size cap), with no redirects followed.

import { createFetch } from '@foulfoxhacks/ametherian-http/edge';
import { readKey } from './admin-keys.js';

const API = 'https://api.cloudflare.com/client/v4';
const SITE = 'https://akasammythepuppy.me';
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const MAX_PURGE_URLS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAG = /^[0-9a-f]{32}$/i;

export const WORKERS = [
  {name: 'akasammythepuppy-creator-astro', label: 'Creator site', site: SITE},
  {name: 'akasammythepuppy-admin', label: 'Admin console', site: `${SITE}/admin/`},
  {name: 'foulfoxhacks-dev', label: 'foulfoxhacks.dev', site: 'https://foulfoxhacks.dev'},
  {name: 'akasammythepuppy-retro-static', label: 'The Foxxo Den', site: 'https://retro.akasammythepuppy.me'}
];
const workerNamed = (name) => WORKERS.find((worker) => worker.name === name) ?? null;

/** A reason as it goes into the audit log and the deployment message: one line, at most 200. */
export const cleanReason = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

async function settings(env) {
  const [account, token, zone] = await Promise.all(['CF_ACCOUNT_ID', 'CF_API_TOKEN', 'CF_ZONE_ID'].map((name) => readKey(env, name)));
  return {account, token, zone};
}

export class CloudflareError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

/** One API call. Returns `result`; throws a CloudflareError whose message never holds the token. */
async function cf(env, path, {method = 'GET', body, query} = {}) {
  const {token} = await settings(env);
  if (!token) throw new CloudflareError('The Cloudflare API token isn’t set up on the Keys page.', 409);
  const url = new URL(`${API}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));
  let response;
  try {
    response = await createFetch({timeoutMs: TIMEOUT_MS, maxResponseBytes: MAX_RESPONSE_BYTES})(url, {
      method,
      redirect: 'error',
      headers: {authorization: `Bearer ${token}`, accept: 'application/json', ...(body ? {'content-type': 'application/json'} : {})},
      ...(body ? {body: JSON.stringify(body)} : {})
    });
  } catch {
    throw new CloudflareError('Cloudflare couldn’t be reached. Try again in a minute.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false) {
    const first = data?.errors?.[0];
    // An error message is shown in the console, so the token is taken out of it in case it is echoed.
    const reason = first ? `${first.code ?? ''} ${String(first.message ?? '')}`.split(token).join('[token]').trim().slice(0, 160) : `HTTP ${response.status}`;
    const hint = response.status === 401 || response.status === 403 ? ' Check the token’s permissions on the Keys page.' : '';
    throw new CloudflareError(`Cloudflare answered: ${reason}.${hint}`, response.status === 404 ? 404 : 502);
  }
  return data?.result ?? null;
}

async function accountPath(env) {
  const {account} = await settings(env);
  if (!/^[0-9a-f]{32}$/i.test(account)) throw new CloudflareError('The Cloudflare account ID isn’t set up on the Keys page.', 409);
  return `/accounts/${account}`;
}

/** Each Worker's tag (the Builds API names Workers by it, not by name). */
async function tags(env) {
  const scripts = await cf(env, `${await accountPath(env)}/workers/scripts`);
  return new Map((Array.isArray(scripts) ? scripts : []).filter((script) => TAG.test(script?.tag ?? '')).map((script) => [script.id, script.tag]));
}

const settle = async (work) => {
  try { return {ok: true, value: await work()}; } catch (error) { return {ok: false, error: error instanceof CloudflareError ? error.message : 'That part couldn’t be read.'}; }
};

const shortBuild = (build) => ({
  id: UUID.test(build?.build_uuid ?? '') ? build.build_uuid : null,
  status: String(build?.status ?? ''),
  outcome: build?.build_outcome ? String(build.build_outcome) : null,
  createdOn: build?.created_on ?? null,
  stoppedOn: build?.stopped_on ?? null,
  branch: String(build?.build_trigger_metadata?.branch ?? ''),
  commit: String(build?.build_trigger_metadata?.commit_hash ?? '').slice(0, 40),
  message: String(build?.build_trigger_metadata?.commit_message ?? '').split('\n')[0].slice(0, 160),
  source: String(build?.build_trigger_metadata?.build_trigger_source ?? '')
});

const shortVersion = (version) => ({
  id: UUID.test(version?.id ?? '') ? version.id : null,
  number: Number(version?.number) || null,
  createdOn: version?.metadata?.created_on ?? null,
  source: String(version?.metadata?.source ?? ''),
  message: String(version?.annotations?.['workers/message'] ?? '').slice(0, 160)
});

/** What the Deploys page shows. Each Worker, and each part of it, succeeds or fails on its own. */
export async function deployOverview(env) {
  const {account, token, zone} = await settings(env);
  const configured = {account: Boolean(account), token: Boolean(token), zone: Boolean(zone)};
  if (!account || !token) return {configured, workers: []};
  const base = await accountPath(env).catch(() => null);
  if (!base) return {configured: {...configured, account: false}, workers: []};
  const tagged = await settle(() => tags(env));
  const workers = await Promise.all(WORKERS.map(async (worker) => {
    const tag = tagged.ok ? tagged.value.get(worker.name) ?? null : null;
    const [deployments, versions, builds] = await Promise.all([
      settle(async () => (await cf(env, `${base}/workers/scripts/${worker.name}/deployments`, {query: {per_page: 3}}))?.deployments ?? []),
      settle(async () => ((await cf(env, `${base}/workers/scripts/${worker.name}/versions`, {query: {per_page: 8}}))?.items ?? []).map(shortVersion).filter((version) => version.id)),
      tag ? settle(async () => ((await cf(env, `${base}/builds/workers/${tag}/builds`, {query: {per_page: 6}})) ?? []).map(shortBuild).filter((build) => build.id))
        : Promise.resolve({ok: false, error: tagged.ok ? 'This Worker isn’t in the account.' : tagged.error})
    ]);
    const live = deployments.ok ? deployments.value[0] ?? null : null;
    return {
      name: worker.name,
      label: worker.label,
      site: worker.site,
      live: live ? {
        id: live.id ?? null,
        createdOn: live.created_on ?? null,
        source: String(live.source ?? ''),
        message: String(live.annotations?.['workers/message'] ?? '').slice(0, 160),
        versions: (live.versions ?? []).filter((entry) => UUID.test(entry?.version_id ?? '')).map((entry) => ({id: entry.version_id, percentage: Number(entry.percentage) || 0}))
      } : null,
      deployments: deployments.ok ? {ok: true} : deployments,
      versions,
      builds
    };
  }));
  return {configured, workers};
}

/** One build's log, as plain lines, at most 2,000 of them. */
export async function buildLog(env, buildId) {
  if (!UUID.test(String(buildId ?? ''))) throw new CloudflareError('That isn’t a build id.', 400);
  const result = await cf(env, `${await accountPath(env)}/builds/builds/${buildId}/logs`);
  const lines = (Array.isArray(result?.lines) ? result.lines : [])
    .map((line) => (Array.isArray(line) ? line : [null, line]))
    .map(([at, text]) => ({at: typeof at === 'number' ? new Date(at).toISOString() : at ?? null, text: String(text ?? '').slice(0, 2000)}));
  return {build: buildId, lines: lines.slice(-2000), truncated: Boolean(result?.truncated) || lines.length > 2000};
}

/** Starts a build of main for one Worker, through its Workers Builds trigger. */
export async function startBuild(env, name, reasonText) {
  const worker = workerNamed(name);
  if (!worker) throw new CloudflareError('That isn’t one of the site’s Workers.', 400);
  const reason = cleanReason(reasonText);
  if (!reason) throw new CloudflareError('Say why you’re starting a build. It goes in the activity log.', 400);
  const base = await accountPath(env);
  const tag = (await tags(env)).get(worker.name);
  if (!tag) throw new CloudflareError(`${worker.label} isn’t in the Cloudflare account.`, 404);
  const triggers = (await cf(env, `${base}/builds/workers/${tag}/triggers`)) ?? [];
  const trigger = triggers.find((item) => (item.branch_includes ?? []).includes('main')) ?? triggers[0];
  if (!UUID.test(trigger?.trigger_uuid ?? '')) throw new CloudflareError(`${worker.label} has no Workers Builds trigger.`, 404);
  const build = await cf(env, `${base}/builds/triggers/${trigger.trigger_uuid}/builds`, {method: 'POST', body: {branch: 'main'}});
  return {worker: worker.name, label: worker.label, reason, build: shortBuild(build)};
}

/** Puts one listed version of a Worker back to serve all traffic. */
export async function rollback(env, name, versionId, reasonText) {
  const worker = workerNamed(name);
  if (!worker) throw new CloudflareError('That isn’t one of the site’s Workers.', 400);
  if (!UUID.test(String(versionId ?? ''))) throw new CloudflareError('That isn’t a version id.', 400);
  const reason = cleanReason(reasonText);
  if (!reason) throw new CloudflareError('Say why you’re rolling back. It goes in the activity log and on the deployment.', 400);
  const base = await accountPath(env);
  const versions = (await cf(env, `${base}/workers/scripts/${worker.name}/versions`, {query: {per_page: 50}}))?.items ?? [];
  const version = versions.map(shortVersion).find((item) => item.id === versionId);
  if (!version) throw new CloudflareError('That version isn’t one of this Worker’s recent versions.', 404);
  const deployment = await cf(env, `${base}/workers/scripts/${worker.name}/deployments`, {method: 'POST', body: {
    strategy: 'percentage',
    versions: [{version_id: version.id, percentage: 100}],
    annotations: {'workers/message': `Rollback from the admin console: ${reason}`.slice(0, 1000)}
  }});
  return {worker: worker.name, label: worker.label, version: version.id, number: version.number, reason, deployment: deployment?.id ?? null};
}

/** This site's own addresses from a list, deduplicated: anything else is refused, not dropped. */
export function purgeTargets(input) {
  const raw = (Array.isArray(input) ? input : String(input ?? '').split(/\s+/)).map((value) => String(value).trim()).filter(Boolean);
  const urls = [];
  for (const value of raw) {
    let url;
    try { url = new URL(value, `${SITE}/`); } catch { return {error: `“${value.slice(0, 80)}” isn’t an address.`}; }
    if (url.origin !== SITE) return {error: `Only ${SITE}/ addresses can be purged from here.`};
    url.hash = '';
    if (!urls.includes(url.href)) urls.push(url.href);
  }
  if (!urls.length) return {error: 'Enter at least one address.'};
  if (urls.length > MAX_PURGE_URLS) return {error: `At most ${MAX_PURGE_URLS} addresses at a time.`};
  return {urls};
}

/** Purges the listed addresses, or everything, from Cloudflare's cache for akasammythepuppy.me. */
export async function purgeCache(env, {urls, everything = false} = {}) {
  const {zone} = await settings(env);
  if (!/^[0-9a-f]{32}$/i.test(zone)) throw new CloudflareError('The zone ID for akasammythepuppy.me isn’t set up on the Keys page.', 409);
  if (everything) {
    await cf(env, `/zones/${zone}/purge_cache`, {method: 'POST', body: {purge_everything: true}});
    return {everything: true, count: 0};
  }
  const targets = purgeTargets(urls);
  if (targets.error) throw new CloudflareError(targets.error, 400);
  await cf(env, `/zones/${zone}/purge_cache`, {method: 'POST', body: {files: targets.urls}});
  return {everything: false, count: targets.urls.length, urls: targets.urls};
}
