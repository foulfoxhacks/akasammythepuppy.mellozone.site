// Jobs the site runs on its own clock (site-clock.js), with no GitHub Actions and no cron trigger.
//
// These run in this Worker because they need its secrets; the console's own jobs (retention) run in
// the console's tick. Both record themselves in the same D1 `jobs` table, so the System page lists
// them together, and each claims its run before doing the work, so two overlapping alarms can't
// both run a job.
//
// - publish-scheduled, every 5 minutes: publishes scheduled drafts whose time has passed, in one
//   commit through the GitHub App (github-app.js), with the day's polledAt evidence. That push
//   deploys the site through Workers Builds, like any other.
// - indexnow, every hour: sends pages whose sitemap lastmod changed in the last two days to IndexNow,
//   each page once per lastmod, from every page sitemap robots.txt lists (every language).
// - social-feed, every hour: refreshes the home page's social feed (social-feed.js) and commits it
//   through the GitHub App when posts change, or once a day to keep its polledAt current.
// - social-metrics, every hour: the media kit's account totals (even UTC hours) and the platform
//   content samples (odd hours) into KV, with the media kit committed once a day (social-metrics.js).
// - security-watch, every 6 hours: checks every installed package version against OSV, NVD and
//   CISA's KEV catalog (security-watch.js) and stores the report the console's Security page shows.
// - status-monitors, every minute: runs the status monitors that are due (each on its own interval,
//   two hours unless changed), announces maintenance, sends timed messages and job-failure alerts,
//   and delivers queued notifications (status-clock.js). status-retention, daily, prunes them.
// - seo-history, daily: stores the day's SEO page numbers from the build report (seo-history.js).
// - inbox-retention, daily: removes form submissions, spam, and guestbook messages and reports
//   marked spam or archived, once past the days set on the console's Spam and retention page (forms.js).
// - seo-links, every 10 minutes: reads two built pages and checks a few of their links, within a
//   small budget, for the console's Link checker (seo-links.js).
//
// A job that isn't set up (no GitHub App yet) says so in its result rather than failing, so the
// System page shows what's missing without an alarm retrying it.

import { rebuildAdminSearch } from './admin-search-index.js';
import { enqueueEvent, jobFailure } from './automation-events.js';
import { COLLECTIONS } from './entries.js';
import { appConfigured, graphql, repositoryFullName } from './github-app.js';
import { sendToIndexNow, sitemapPages } from './indexnow.js';
import { EVIDENCE, commitMessage, evidenceText, publishEntry, scheduleEntry } from './scheduled-publishing.js';
import { refreshSocialFeed } from './social-feed.js';
import { refreshSocialMetrics } from './social-metrics.js';
import { socialPollerScheduled } from '../../../social-poller/src/index.ts';
import { purgeHandoffs } from '../../../social-poller/src/tiktok-handoff.ts';
import { runSecurityWatch } from './security-watch.js';
import { googleStatus, refreshGoogle, inspectSitemapBatch } from './google-reporting.js';
import { recordSeoSnapshot } from './seo-history.js';
import { LINK_JOB, runLinkCheck } from './seo-links.js';
import { runAutopost } from './autopost.js';
import { runFeeder } from './feeder.js';
import { sendDailySummary } from './restricted.js';
import { purgeAccess } from './auth-access.js';
import { AUDIT_JOB, refreshRanges, runCrawlerAudit } from './crawlers.js';
import { runStatusClock, statusRetention } from './status-clock.js';
import { recordJobHeartbeat } from './status-monitor.js';
import { runInboxRetention } from './forms.js';

const INDEX_KEY = 'jobs:publish:index';
const SENT_KEY = 'jobs:indexnow:sent';
const PENDING_KEY = 'jobs:indexnow:pending';
const INVENTORY_KEY = 'jobs:indexnow:inventory';
// After IndexNow says 429 (too many requests), wait this long before sending again.
const PAUSE_KEY = 'jobs:indexnow:paused-until';
const RATE_LIMIT_PAUSE_MS = 24 * 3600000;
const SITE = 'https://akasammythepuppy.me';

// ---------------------------------------------------------------------------- publishing

const TREE = 'fragment Folder on Tree { oid entries { name object @include(if: $withText) { ... on Blob { text } } } }';
const READ = `query($owner: String!, $name: String!, $withText: Boolean!) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: "refs/heads/main") { target { oid } }
    ${Object.keys(COLLECTIONS).map((collection) => `${collection}: object(expression: "main:astro/src/content/${collection}") { ...Folder }`).join('\n    ')}
    evidence: object(expression: "main:astro/${EVIDENCE}") { ... on Blob { text } }
  }
}
${TREE}`;
const COMMIT = `mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid url } } }`;

const encode = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

async function readRepository(env, withText) {
  const fullName = await repositoryFullName(env);
  const [owner, name] = fullName.split('/');
  const data = await graphql(env, READ, {owner, name, withText});
  return {fullName, repository: data.repository};
}

/** The schedule as the repository holds it now. Re-reads the files only when a folder changed. */
async function currentSchedule(env, now) {
  let {fullName, repository} = await readRepository(env, false);
  const trees = Object.fromEntries(Object.keys(COLLECTIONS).map((collection) => [collection, repository[collection]?.oid ?? null]));
  let index = null;
  try { index = JSON.parse(await env.FEEDS?.get(INDEX_KEY) ?? 'null'); } catch {}
  const unchanged = index && Object.keys(trees).every((collection) => index.trees?.[collection] === trees[collection]);
  if (unchanged && !index.scheduled.some((entry) => Date.parse(entry.publishAt) <= now)) {
    return {fullName, repository, scheduled: index.scheduled, texts: null};
  }
  ({fullName, repository} = await readRepository(env, true));
  const entries = [];
  for (const collection of Object.keys(COLLECTIONS)) {
    for (const item of repository[collection]?.entries ?? []) {
      if (!item.name.endsWith('.md') || item.name.startsWith('_') || typeof item.object?.text !== 'string') continue;
      const entry = scheduleEntry(`${collection}/${item.name}`, item.object.text, now);
      if (entry) entries.push(entry);
    }
  }
  const scheduled = entries.filter((entry) => !entry.problem).map(({file, publishAt}) => ({file, publishAt}));
  await env.FEEDS?.put(INDEX_KEY, JSON.stringify({trees, scheduled}));
  return {fullName, repository, scheduled, texts: entries};
}

/** One run of the publisher. Returns a short line for the System page. */
export async function publishScheduled(env, now = Date.now()) {
  if (!(await appConfigured(env))) return 'Waiting for the GitHub App on the Keys page.';
  const {fullName, repository, scheduled, texts} = await currentSchedule(env, now);
  const today = dayOf(now);
  let recorded = null;
  try { recorded = JSON.parse(repository.evidence?.text ?? '{}').polledAt ?? null; } catch {}
  const due = (texts ?? []).filter((entry) => entry.due);
  const problems = (texts ?? []).filter((entry) => entry.problem);
  const published = [];
  const additions = [];
  for (const entry of due) {
    const result = publishEntry(entry);
    if (result.problem) { problems.push({...entry, problem: result.problem}); continue; }
    additions.push({path: `astro/src/content/${entry.file}`, contents: encode(result.text)});
    published.push(entry);
  }
  const waiting = scheduled.length - published.length;
  if (!additions.length && recorded === today) {
    return `Nothing due. ${waiting} waiting.${problems.length ? ` ${problems.length} can’t be published: ${problems.map((entry) => entry.file).join(', ')}.` : ''}`;
  }
  additions.push({path: `astro/${EVIDENCE}`, contents: encode(evidenceText(today))});
  const [headline, ...rest] = commitMessage(published).split('\n');
  const result = await graphql(env, COMMIT, {input: {
    branch: {repositoryNameWithOwner: fullName, branchName: 'main'},
    message: {headline, body: rest.join('\n').trim() || undefined},
    fileChanges: {additions},
    expectedHeadOid: repository.ref.target.oid
  }});
  await env.FEEDS?.delete(INDEX_KEY);
  const commit = result.createCommitOnBranch?.commit?.oid?.slice(0, 7) ?? 'a commit';
  if (published.length) {
    await recordAudit(env, 'post.publish-scheduled', published.map((entry) => entry.file).join(', '), {commit, files: published.map((entry) => entry.file)});
    return `Published ${published.map((entry) => entry.file).join(', ')} in ${commit}.`;
  }
  return `Recorded today’s run in ${commit}. ${waiting} waiting.`;
}

// ---------------------------------------------------------------------------- IndexNow

const asset = (env, pathname) => env.ASSETS?.fetch(new Request(`${SITE}${pathname}`)).then((response) => (response.ok ? response.text() : '')).catch(() => '') ?? '';

/**
 * Every page sitemap robots.txt lists on this site (the English one and one per language), read
 * from the deployed files. robots.txt is the crawler-policy authority (AGENTS.md rule 6), so a new
 * language's sitemap is picked up as soon as it's listed there.
 */
async function allSitemaps(env) {
  const robots = await asset(env, '/robots.txt');
  const listed = [...String(robots).matchAll(/^Sitemap:\s*(\S+)\s*$/gim)].map((match) => match[1])
    .filter((href) => href.startsWith(`${SITE}/`) && !/video-sitemap/.test(href))
    .map((href) => new URL(href).pathname);
  const paths = [...new Set(['/sitemap.xml', ...listed])].slice(0, 12);
  const documents = await Promise.all(paths.map((pathname) => asset(env, pathname)));
  // Never infer removals from an unavailable or malformed sitemap, or a missing robots file.
  if (!robots.trim() || documents.some(xml => !/<urlset(?:\s|>)/.test(xml) || !/<\/urlset>/.test(xml)) || !sitemapPages(documents[0]).length) return '';
  return documents.join('\n');
}

/** Queue recently changed pages, retaining unsent work through pauses and failures. */
export async function indexNowChanged(env, now = Date.now()) {
  if (!env.FEEDS) return 'Waiting for FEEDS storage to persist IndexNow submissions.';
  const sitemap = await allSitemaps(env);
  if (!sitemap.trim()) return 'The sitemap couldn’t be read.';
  const read = async (key) => {
    const raw = await env.FEEDS.get(key);
    if (raw === null) return {};
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid IndexNow queue state');
    return data;
  };
  const [sent, previous, inventory] = await Promise.all([read(SENT_KEY), read(PENDING_KEY), read(INVENTORY_KEY)]);
  // Multiple sitemaps may repeat a URL. Keep its newest valid lastmod.
  const listed = new Map();
  const current = {};
  for (const page of sitemapPages(sitemap)) {
    current[page.loc] = true;
    if (!Number.isFinite(page.lastmod) || page.lastmod > now) continue;
    if (!listed.has(page.loc) || listed.get(page.loc) < page.lastmod) listed.set(page.loc, page.lastmod);
  }
  const pending = {...previous};
  // A removed URL needs notification even if it is no longer indexable. A re-added
  // URL cancels its tombstone. First complete read initializes the baseline only.
  for (const loc of Object.keys(inventory)) if (!Object.hasOwn(current, loc)) pending[loc] = null;
  for (const [loc, value] of Object.entries(pending)) {
    if (value === null && Object.hasOwn(current, loc)) { delete pending[loc]; }
    else if (value === null && Object.hasOwn(sent, loc) && sent[loc] === null && !Object.hasOwn(inventory, loc)) delete pending[loc];
  }
  for (const [loc, lastmod] of listed) {
    if (sent[loc] === lastmod) delete pending[loc];
    else if (lastmod >= now - 2 * 86400000 || Object.hasOwn(previous, loc) || (Object.keys(inventory).length > 0 && !Object.hasOwn(inventory, loc)) || (Object.hasOwn(sent, loc) && sent[loc] === null)) pending[loc] = lastmod;
  }
  // Save before network I/O; a 429, timeout or process failure must not lose the batch.
  if (JSON.stringify(pending) !== JSON.stringify(previous)) await env.FEEDS.put(PENDING_KEY, JSON.stringify(pending));
  // Persist the complete inventory after pending events, so a crash cannot lose a removal.
  if (JSON.stringify(inventory) !== JSON.stringify(current)) await env.FEEDS.put(INVENTORY_KEY, JSON.stringify(current));
  const queued = Object.entries(pending).filter(([loc, lastmod]) => lastmod === null
    ? !Object.hasOwn(current, loc) && (!Object.hasOwn(sent, loc) || sent[loc] !== null)
    : listed.get(loc) === lastmod && sent[loc] !== lastmod);
  const fresh = queued.slice(0, 100);
  if (!fresh.length) return 'No new changes to send.';
  const pausedUntil = Number(await env.FEEDS.get(PAUSE_KEY) ?? 0);
  if (pausedUntil > now) return `IndexNow asked for a pause; ${queued.length} waiting until ${new Date(pausedUntil).toISOString().slice(0, 16)}Z.`;
  const status = await sendToIndexNow(fresh.map(([loc]) => loc));
  if (status === 429) {
    await env.FEEDS.put(PAUSE_KEY, String(now + RATE_LIMIT_PAUSE_MS));
    return `IndexNow answered HTTP 429 (too many requests); pausing a day with ${queued.length} waiting.`;
  }
  if (status < 200 || status >= 300) throw new Error(`IndexNow answered HTTP ${status}`);
  // Keep receipts across the lookback boundary. Reconcile accepted pending entries
  // on the next run, avoiding two writes to the same KV key in one invocation.
  for (const [loc, lastmod] of fresh) sent[loc] = lastmod;
  await env.FEEDS.put(SENT_KEY, JSON.stringify(sent));
  return `Sent ${fresh.length} ${fresh.length === 1 ? 'page' : 'pages'}; IndexNow answered HTTP ${status}.${queued.length > fresh.length ? ` ${queued.length - fresh.length} still waiting.` : ''}`;
}

// ---------------------------------------------------------------------------- the runner

export const SITE_JOBS = [
  {name: 'publish-scheduled', everyMinutes: 5, run: publishScheduled, heartbeat: 'creator-publishing'},
  {name: 'indexnow', everyMinutes: 60, run: indexNowChanged},
  {name: 'social-feed', everyMinutes: 60, run: (env, now) => refreshSocialFeed(env, now), heartbeat: 'creator-social-sync'},
  {name: 'social-metrics', everyMinutes: 60, run: (env, now) => refreshSocialMetrics(env, now)},
  {name: 'social-poller-fast', everyMinutes: 5, run: (env) => socialPollerScheduled({cron: '*/5 * * * *'}, env)},
  {name: 'social-poller-history', everyMinutes: 60, run: (env) => socialPollerScheduled({cron: '47 * * * *'}, env)},
  {name: 'stratus-handoff-retention', everyMinutes: 15, run: (env, now) => purgeHandoffs(env.OAUTH_HANDOFFS, now)},
  {name: 'admin-search', everyMinutes: 30, run: rebuildAdminSearch},
  {name: 'security-watch', everyMinutes: 360, run: (env, now) => runSecurityWatch(env, now)},
  {name: 'status-monitors', everyMinutes: 1, run: (env, now) => runStatusClock(env, now), heartbeat: 'status-clock'},
  {name: 'status-retention', everyMinutes: 24 * 60, run: (env, now) => statusRetention(env, now)},
  {name: 'google-reporting', everyMinutes: 1440, run: async (env, now) => {
    if (!(await googleStatus(env)).configured) return 'Waiting for Google reporting keys.';
    const result = await refreshGoogle(env, {now});
    if (result.error && !result.error.startsWith('Reports were requested recently')) throw new Error(result.error);
    const partial = Object.values(result.report?.errors ?? {});
    const message = result.message ?? 'Google report already refreshed.';
    return partial.length ? message + ' Partial provider errors: ' + partial.join('; ') : message;
  }},
  {name: 'google-index-coverage', everyMinutes: 24 * 60, run: async (env, now) => {
    if (!(await googleStatus(env)).configured) return 'Waiting for Google reporting keys.';
    const result = await inspectSitemapBatch(env, {now, limit: 25});
    if (result.error) throw new Error(result.error);
    return result.message;
  }},
  {name: 'seo-history', everyMinutes: 24 * 60, run: (env, now) => recordSeoSnapshot(env, now), heartbeat: 'creator-seo-sync'},
  {name: 'seo-links', everyMinutes: LINK_JOB.everyMinutes, run: (env, now) => runLinkCheck(env, now)},
  {name: 'autopost', everyMinutes: 5, run: (env, now) => runAutopost(env, now), heartbeat: 'creator-autopost'},
  // The Feeder (feeder.js): starts paused; its schedule decides what each destination is due.
  {name: 'feeder', everyMinutes: 5, run: async (env, now) => {
    const result = await runFeeder(env, now);
    if (!result.ok) throw new Error([result.detail, ...(result.problems ?? [])].join(' ').slice(0, 200));
    return result.detail;
  }},
  // The crawler report (crawlers.js): the operators' published address lists daily, and a few pages
  // checked as each crawler every ten minutes.
  {name: 'crawler-ranges', everyMinutes: 1440, run: (env, now) => refreshRanges(env, now)},
  {name: 'crawler-audit', everyMinutes: AUDIT_JOB.everyMinutes, run: (env, now) => runCrawlerAudit(env, now)},
  // Yesterday's restricted-section verifications, posted once to the verification log (restricted.js).
  {name: 'restricted-summary', everyMinutes: 60, run: (env, now) => sendDailySummary(env, now)},
  {name: 'auth-history-retention', everyMinutes: 60, run: (env, now) => purgeAccess(env, now)},
  {name: 'inbox-retention', everyMinutes: 24 * 60, run: (env, now) => runInboxRetention(env, now)}
];

async function recordAudit(env, action, target, detail) {
  try {
    await env.SITE_DB.prepare(`INSERT INTO audit_log (at, actor, via, action, target, detail, request_id, ip_prefix, user_agent)
      VALUES (?, 'site-clock', NULL, ?, ?, ?, NULL, NULL, NULL)`)
      .bind(new Date().toISOString(), action, target.slice(0, 300), JSON.stringify(detail).slice(0, 2000)).run();
  } catch {
    // The work is done; a missing audit row must not undo it.
  }
}

/** Runs every site job that is due. Returns what ran. Never throws for one job's failure. */
export async function runSiteJobs(env, {now = Date.now(), jobs = SITE_JOBS, clock = () => Date.now()} = {}) {
  const db = env.SITE_DB;
  if (!db) return [];
  const at = new Date(now).toISOString();
  const ran = [];
  for (const job of jobs) {
    const next = new Date(now + job.everyMinutes * 60000).toISOString();
    const claim = await db.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at) VALUES (?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET next_run_at = excluded.next_run_at, every_minutes = excluded.every_minutes
      WHERE jobs.next_run_at <= ?`).bind(job.name, job.everyMinutes, next, at).run();
    if ((claim.meta?.changes ?? 0) === 0) continue;
    let status = 'ok';
    let detail = null;
    try {
      detail = String(await job.run(env, now) ?? '').slice(0, 200) || null;
    } catch (error) {
      status = 'failed';
      detail = String(error?.message ?? error).slice(0, 200);
    }
    const update = (line) => db.prepare('UPDATE jobs SET last_run_at = ?, last_status = ?, last_detail = ? WHERE name = ?').bind(at, status, line, job.name);
    if (status === 'failed') {
      try {
        // D1 batches execute atomically: the recorded failure and its event succeed together.
        await db.batch([update(detail), enqueueEvent(db, jobFailure(job.name, at, new Date(clock()).toISOString()))]);
      } catch {
        // Keep the original job-status contract if the optional ledger is unavailable or full.
        // Surface the lost event without putting an exception or job payload into a log.
        detail = `Event ledger unavailable; event not recorded. ${detail ?? ''}`.slice(0, 200);
        await update(detail).run();
      }
    } else {
      await update(detail).run();
    }
    // A job that failed, or found its tables not there yet, tries again in 15 minutes rather than
    // waiting out its whole interval (a day, for the daily jobs).
    if ((status === 'failed' || /^Waiting for migration/.test(detail ?? '')) && job.everyMinutes > 15) {
      await db.prepare('UPDATE jobs SET next_run_at = ? WHERE name = ?').bind(new Date(now + 15 * 60000).toISOString(), job.name).run();
    }
    // A job named for a heartbeat monitor reports each run to it, so the status page shows the
    // site's own jobs as running (or not) from the runs themselves. A failure here never fails the job.
    if (job.heartbeat) {
      try { await recordJobHeartbeat(db, job.heartbeat, {now, failed: status === 'failed'}); } catch {}
    }
    ran.push({name: job.name, status, detail});
  }
  return ran;
}
