// GitHub webhooks into the site's notification channels: POST /api/hooks/github.
//
// Add the webhook on a repository or the whole organisation with this address, content type
// application/json and the secret made on the console's GitHub webhook page. Every delivery is
// checked against X-Hub-Signature-256 with that secret (sealed in ADMIN_GRANTS, compared in
// constant time), recognised by X-GitHub-Delivery so a redelivery is queued only once, turned into
// one short event (github.push, github.pull_request, …) and queued for every channel subscribed to
// it. The payload itself is not kept: only the line the console lists.

import { seal, unseal } from './sealed.js';
import { SITE, channelWants, parseJson, queueEvent } from './notify-events.js';

export const HOOK_PATH = '/api/hooks/github';
const SECRET_KEY = 'github-hook:secret';
const MAX_BODY = 2 * 1024 * 1024;
const iso = (value) => new Date(value).toISOString();
const line = (text, length = 200) => String(text ?? '').split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, length);
const excerpt = (text, length = 400) => String(text ?? '').replace(/\r/g, '').trim().slice(0, length);
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex'}});

/** A new webhook secret. Sealed; returned this once for pasting into GitHub. */
export async function createHookSecret(env) {
  const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  await env.ADMIN_GRANTS.put(SECRET_KEY, await seal(env, {secret, createdAt: iso(Date.now())}));
  return secret;
}

export async function hookInfo(env) {
  let saved = null;
  try { saved = await unseal(env, await env.ADMIN_GRANTS?.get(SECRET_KEY)); } catch {}
  return {configured: Boolean(saved?.secret), createdAt: saved?.createdAt ?? null, suffix: saved?.secret ? saved.secret.slice(-4) : null, url: `${SITE}${HOOK_PATH}`};
}

export const clearHookSecret = (env) => env.ADMIN_GRANTS?.delete(SECRET_KEY);

async function hmac(secret, bytes) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
}

const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Constant-time comparison of two strings of the same length. */
export function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

export async function validSignature(secret, bytes, header) {
  if (!secret || !/^sha256=[0-9a-f]{64}$/.test(header ?? '')) return false;
  return sameText(header, `sha256=${hex(await hmac(secret, bytes))}`);
}

const branchOf = (ref) => String(ref ?? '').replace(/^refs\/(heads|tags)\//, '');
const short = (sha) => String(sha ?? '').slice(0, 7);

/**
 * One GitHub delivery as an event, or null when it isn't worth a message (a label change, a
 * workflow that hasn't finished, a push that deleted a branch).
 */
export function summarize(name, payload) {
  const repo = payload.repository?.full_name ?? payload.organization?.login ?? '';
  const actor = payload.sender?.login ?? payload.pusher?.name ?? '';
  const action = payload.action ?? '';
  const base = {repo, actor, action};
  const event = (type, severity, title, text, url, extra = {}) => ({type, severity, title: line(title, 240), text: excerpt(text, 1500), url: url ?? payload.repository?.html_url ?? null, fields: {...base, ...extra}});
  switch (name) {
    case 'ping':
      return event('github.other', 'info', `GitHub webhook connected${repo ? ` for ${repo}` : ''}`, line(payload.zen), payload.repository?.html_url ?? null);
    case 'push': {
      if (payload.deleted || !(payload.commits?.length)) return null;
      const branch = branchOf(payload.ref);
      const commits = payload.commits.slice(-5).map((commit) => `\`${short(commit.id)}\` ${line(commit.message, 90)} — ${commit.author?.username ?? commit.author?.name ?? ''}`.trim());
      const count = payload.commits.length;
      return event('github.push', 'info', `${actor} pushed ${count} ${count === 1 ? 'commit' : 'commits'} to ${repo}:${branch}${payload.forced ? ' (force)' : ''}`,
        `${commits.join('\n')}${count > 5 ? `\n…and ${count - 5} more` : ''}`, payload.compare, {branch, count});
    }
    case 'pull_request': {
      const pr = payload.pull_request ?? {};
      const merged = action === 'closed' && pr.merged;
      if (!['opened', 'closed', 'reopened', 'ready_for_review'].includes(action)) return null;
      const verb = merged ? 'merged' : action === 'ready_for_review' ? 'marked ready for review' : action;
      return event('github.pull_request', merged ? 'ok' : 'info', `PR #${pr.number} ${verb}: ${pr.title}`, `${pr.draft ? '(draft) ' : ''}${excerpt(pr.body, 300)}`, pr.html_url,
        {branch: pr.head?.ref, action: merged ? 'merged' : action});
    }
    case 'pull_request_review': {
      if (action !== 'submitted') return null;
      const review = payload.review ?? {};
      const state = String(review.state ?? '').toLowerCase().replace('_', ' ');
      return event('github.pull_request_review', review.state === 'changes_requested' ? 'warn' : review.state === 'approved' ? 'ok' : 'info',
        `${actor} ${state === 'approved' ? 'approved' : state === 'changes requested' ? 'requested changes on' : 'reviewed'} PR #${payload.pull_request?.number}: ${payload.pull_request?.title}`, excerpt(review.body, 300), review.html_url);
    }
    case 'issues': {
      if (!['opened', 'closed', 'reopened'].includes(action)) return null;
      const issue = payload.issue ?? {};
      return event('github.issues', action === 'opened' ? 'warn' : 'info', `Issue #${issue.number} ${action}: ${issue.title}`, excerpt(issue.body, 300), issue.html_url);
    }
    case 'issue_comment': {
      if (action !== 'created') return null;
      const issue = payload.issue ?? {};
      return event('github.issue_comment', 'info', `${actor} commented on ${issue.pull_request ? 'PR' : 'issue'} #${issue.number}: ${issue.title}`, excerpt(payload.comment?.body, 400), payload.comment?.html_url);
    }
    case 'release': {
      if (action !== 'published') return null;
      const release = payload.release ?? {};
      return event('github.release', 'ok', `${repo} ${release.prerelease ? 'pre-release' : 'release'} ${release.tag_name}${release.name && release.name !== release.tag_name ? `: ${release.name}` : ''}`, excerpt(release.body, 600), release.html_url, {ref: release.tag_name});
    }
    case 'workflow_run': {
      const run = payload.workflow_run ?? {};
      if (action !== 'completed' || ['skipped', 'neutral'].includes(run.conclusion)) return null;
      const severity = run.conclusion === 'success' ? 'ok' : run.conclusion === 'cancelled' ? 'warn' : 'bad';
      return event('github.workflow_run', severity, `${run.name} ${run.conclusion === 'success' ? 'passed' : run.conclusion} on ${repo}:${run.head_branch}`, line(run.head_commit?.message, 120), run.html_url,
        {branch: run.head_branch, action: run.conclusion});
    }
    case 'create':
    case 'delete':
      return event(`github.${name}`, 'info', `${actor} ${name === 'create' ? 'created' : 'deleted'} ${payload.ref_type} ${payload.ref} in ${repo}`, '', payload.repository?.html_url, {ref: payload.ref});
    case 'star':
      if (action !== 'created') return null;
      return event('github.star', 'ok', `⭐ ${actor} starred ${repo}`, `${payload.repository?.stargazers_count ?? ''} stars now.`, payload.repository?.html_url, {count: payload.repository?.stargazers_count});
    case 'fork':
      return event('github.fork', 'info', `${actor} forked ${repo}`, payload.forkee?.full_name ?? '', payload.forkee?.html_url);
    case 'discussion':
      if (action !== 'created') return null;
      return event('github.discussion', 'info', `New discussion in ${repo}: ${payload.discussion?.title}`, excerpt(payload.discussion?.body, 300), payload.discussion?.html_url);
    case 'deployment_status': {
      const status = payload.deployment_status ?? {};
      if (!['success', 'failure', 'error'].includes(status.state)) return null;
      return event('github.deployment_status', status.state === 'success' ? 'ok' : 'bad', `Deployment to ${payload.deployment?.environment} ${status.state === 'success' ? 'succeeded' : 'failed'} (${repo})`, line(status.description), status.target_url ?? status.log_url);
    }
    case 'dependabot_alert':
    case 'code_scanning_alert':
    case 'secret_scanning_alert':
    case 'repository_vulnerability_alert': {
      if (!['created', 'reopened', 'appeared_in_branch', 'create'].includes(action)) return null;
      const alert = payload.alert ?? {};
      const summary = alert.security_advisory?.summary ?? alert.rule?.description ?? alert.secret_type_display_name ?? alert.affected_package_name ?? 'Security alert';
      return event('github.security', 'bad', `Security alert in ${repo}: ${summary}`, `${name.replaceAll('_', ' ')} · ${alert.security_advisory?.severity ?? alert.rule?.severity ?? ''}`.trim(), alert.html_url);
    }
    default:
      return event('github.other', 'info', `GitHub ${name.replaceAll('_', ' ')}${action ? ` (${action})` : ''}${repo ? ` on ${repo}` : ''}`, '', payload.repository?.html_url);
  }
}

async function readBody(request) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) return null;
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > MAX_BODY ? null : bytes;
}

/** The webhook endpoint. GitHub reads only the status; the body is for the delivery log there. */
export async function githubHookRequest(request, env, {now = Date.now()} = {}) {
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);
  if (!env.SITE_DB || !env.ADMIN_GRANTS) return json({error: 'not_configured'}, 503);
  let saved = null;
  try { saved = await unseal(env, await env.ADMIN_GRANTS.get(SECRET_KEY)); } catch {}
  if (!saved?.secret) return json({error: 'not_configured'}, 503);
  const bytes = await readBody(request);
  if (!bytes) return json({error: 'too_large'}, 413);
  if (!(await validSignature(saved.secret, bytes, request.headers.get('x-hub-signature-256')))) return json({error: 'bad_signature'}, 401);
  const delivery = String(request.headers.get('x-github-delivery') ?? '').slice(0, 80);
  const name = String(request.headers.get('x-github-event') ?? '').toLowerCase();
  if (!/^[\w-]{8,80}$/.test(delivery) || !/^[a-z_]{2,60}$/.test(name)) return json({error: 'bad_headers'}, 400);
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(bytes)); } catch { return json({error: 'not_json', hint: 'Set the content type to application/json in GitHub.'}, 415); }
  const summary = summarize(name, payload);
  const isPrivate = payload.repository?.private === true;
  const repo = line(payload.repository?.full_name ?? payload.organization?.login, 140);
  // A redelivery (same X-GitHub-Delivery) is counted, not sent again.
  const recorded = await env.SITE_DB.prepare(`INSERT INTO github_deliveries (id, event, action, repo, sender, summary, received_at, queued, private) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT(id) DO UPDATE SET redeliveries = redeliveries + 1 RETURNING redeliveries`)
    .bind(delivery, name, line(payload.action, 40), repo, line(payload.sender?.login, 60), summary?.title ?? 'Not sent: nothing to report', iso(now), isPrivate ? 1 : 0).first();
  if ((recorded?.redeliveries ?? 0) > 0) return json({ok: true, duplicate: true});
  let queued = 0;
  if (summary) {
    const event = {...summary, id: `github:${delivery}`, at: iso(now)};
    // A private repository's names and commit messages go only to channels that list it by name.
    let only = null;
    if (isPrivate) {
      const {results} = await env.SITE_DB.prepare('SELECT * FROM notify_channels WHERE enabled = 1').all();
      only = (results ?? []).filter((channel) => channelWants(channel, event) && parseJson(channel.repos, []).includes(repo)).map((channel) => channel.id);
      // An alert rule that names this repository sends to its channels too (and one that matches
      // every repository does not: a private repository is never sent anywhere by default).
      try {
        const rules = (await env.SITE_DB.prepare('SELECT * FROM notify_rules WHERE enabled = 1').all()).results ?? [];
        const enabled = new Set((results ?? []).map((channel) => channel.id));
        for (const rule of rules) {
          if (channelWants(rule, event) && parseJson(rule.repos, []).includes(repo)) only.push(...parseJson(rule.channel_ids, []).filter((id) => enabled.has(id)));
        }
        only = [...new Set(only)];
      } catch {
        // Before migration 0007 there are no rules.
      }
    }
    queued = only && only.length === 0 ? 0 : await queueEvent(env.SITE_DB, event, {now, only});
    await env.SITE_DB.prepare('UPDATE github_deliveries SET queued = ? WHERE id = ?').bind(queued, delivery).run();
  }
  return json({ok: true, queued}, 202);
}

export async function listGithubDeliveries(db, limit = 50) {
  const {results} = await db.prepare('SELECT * FROM github_deliveries ORDER BY received_at DESC LIMIT ?').bind(limit).all();
  return results ?? [];
}
