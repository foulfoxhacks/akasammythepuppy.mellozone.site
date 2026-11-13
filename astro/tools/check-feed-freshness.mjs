#!/usr/bin/env node
// Fails when an automated content pipeline has stopped delivering, rather than waiting for
// somebody to notice that the site is showing old numbers.
//
// Every poller in this repository writes its output only when the content changed. That keeps
// Git quiet, and it also meant the newest timestamp in the repository was the date of the last
// new post — indistinguishable from a pipeline that had stopped running. The site even printed
// that date as "Feed refreshed", so a stalled poller looked like a quiet fortnight.
//
// The pollers now also record polledAt (the UTC day of the run, so an idle week costs one line
// in Git), and poll-media-kit.mjs has always written a fresh generatedAt on every run. This
// check reads those, plus each source's own reported state, against the budgets declared in
// tools/feed-freshness.json.
//
//   node tools/check-feed-freshness.mjs           # exit 1 when anything is stale
//   node tools/check-feed-freshness.mjs --report  # print the same table, always exit 0
//
// Reads committed public data only: no network access and no credentials.

import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const PUBLIC_ROOT = path.join(root, 'public');
const HOUR = 3600000;
const DAY = 86400000;

const now = () => (process.env.FEED_FRESHNESS_NOW ? Date.parse(process.env.FEED_FRESHNESS_NOW) : Date.now());

export async function readBudgets() {
  return JSON.parse(await fs.readFile(path.join(root, 'tools', 'feed-freshness.json'), 'utf8'));
}

function ageHours(value, at) {
  const parsed = Date.parse(value ?? '');
  return Number.isFinite(parsed) ? (at - parsed) / HOUR : null;
}

function describeAge(hours) {
  if (hours === null) return 'unknown';
  if (hours < 48) return `${hours.toFixed(1)}h old`;
  return `${(hours / 24).toFixed(1)} days old`;
}

// A date-only polledAt is compared from the end of that UTC day, so a run earlier today is never
// reported as hours old because of the timezone the check happens to run in.
function pollAgeDays(polledAt, at) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(polledAt || ''))) return null;
  return (at - (Date.parse(`${polledAt}T00:00:00Z`) + DAY)) / DAY;
}

// `only` limits the report to named pipelines, so a workflow is red for a pipeline it actually
// controls: the hourly job reports on social and the media kit, the six-hourly job on community,
// and the weekly report on everything.
export async function evaluateFreshness({budgets, at = now(), publicRoot = PUBLIC_ROOT, projectRoot = root, only} = {}) {
  const declared = budgets ?? (await readBudgets());
  const selected = only?.length ? new Set(only) : null;
  const wanted = (name) => !selected || selected.has(name);
  const findings = [];
  const waived = [];
  const observations = [];
  // A pipeline names its output by `file` (under public/) or, for evidence that isn't public data,
  // by `path` (under astro/).
  const read = async (relative, base = publicRoot) => {
    try { return JSON.parse(await fs.readFile(path.join(base, relative), 'utf8')); }
    catch (error) { return {__error: error.message}; }
  };

  const social = declared.feeds.social;
  const socialData = wanted('social') ? await read(social.file) : null;
  if (!socialData) { /* pipeline not selected for this run */ }
  else if (socialData.__error) findings.push(`social: ${social.file} is unreadable (${socialData.__error})`);
  else if (!Array.isArray(socialData.items) || typeof socialData.sources !== 'object' || !socialData.sources) {
    findings.push(`social: ${social.file} is not a feed snapshot (expected an items array and a sources object)`);
  } else {
    const days = pollAgeDays(socialData.polledAt, at);
    observations.push({pipeline: 'social', signal: 'polledAt', value: socialData.polledAt ?? '(absent)', age: days === null ? 'unknown' : `${Math.max(0, days).toFixed(1)} days`, budget: `${social.maxPollAgeDays} days`});
    if (days === null) findings.push(`social: no polledAt recorded, so there is no evidence the ${social.schedule} refresh is still running. A snapshot written before this check existed will report this once, and the next successful poll clears it.`);
    else if (days > social.maxPollAgeDays) findings.push(`social: last polled ${socialData.polledAt} (${days.toFixed(1)} days ago) against a schedule of ${social.schedule}. The workflow is failing, disabled, or cannot push.`);

    for (const platform of social.sources) {
      const source = socialData.sources?.[platform];
      const kept = (socialData.items || []).filter((item) => item.platform === platform).length;
      observations.push({pipeline: `social/${platform}`, signal: 'source state', value: !source ? 'absent' : source.ok ? 'ok' : (source.error || 'failed'), age: `${kept} item(s) shown`, budget: `>= ${social.minItemsPerSource}`});
      if (!source) findings.push(`social/${platform}: the feed reports no state for this source at all`);
      else if (!source.configured) findings.push(`social/${platform}: not configured, so the site is serving whatever was last cached`);
      else if (!source.ok) findings.push(`social/${platform}: ${source.error || 'the last fetch failed'}`);
      if (kept < social.minItemsPerSource) findings.push(`social/${platform}: ${kept} item(s) in the published feed`);
    }
  }

  const community = declared.feeds.community;
  const communityData = wanted('community') ? await read(community.file) : null;
  if (!communityData) { /* pipeline not selected for this run */ }
  else if (communityData.__error) findings.push(`community: ${community.file} is unreadable (${communityData.__error})`);
  else if (!Array.isArray(communityData.items)) findings.push(`community: ${community.file} is not a feed snapshot (expected an items array)`);
  else {
    const days = pollAgeDays(communityData.polledAt, at);
    observations.push({pipeline: 'community', signal: 'polledAt', value: communityData.polledAt ?? '(absent)', age: days === null ? 'unknown' : `${Math.max(0, days).toFixed(1)} days`, budget: `${community.maxPollAgeDays} days`});
    if (days === null) findings.push(`community: no polledAt recorded, so there is no evidence the ${community.schedule} refresh is still running. The next successful poll clears it.`);
    else if (days > community.maxPollAgeDays) findings.push(`community: last polled ${communityData.polledAt} (${days.toFixed(1)} days ago) against a schedule of ${community.schedule}`);
    if ((communityData.items || []).length < community.minItems) findings.push(`community: ${(communityData.items || []).length} article(s) published`);
  }

  // The scheduled publisher (tools/publish-scheduled.mjs) records the UTC day of every run, whether
  // or not anything was due, so a quiet week of no scheduled posts still shows it running.
  const scheduled = declared.feeds.scheduledPublishing;
  const scheduledData = scheduled && wanted('scheduledPublishing') ? await read(scheduled.path, projectRoot) : null;
  if (!scheduledData) { /* pipeline not selected for this run */ }
  else if (scheduledData.__error) findings.push(`scheduled publishing: ${scheduled.path} is unreadable (${scheduledData.__error})`);
  else {
    const days = pollAgeDays(scheduledData.polledAt, at);
    observations.push({pipeline: 'scheduled publishing', signal: 'polledAt', value: scheduledData.polledAt ?? '(absent)', age: days === null ? 'unknown' : `${Math.max(0, days).toFixed(1)} days`, budget: `${scheduled.maxPollAgeDays} days`});
    if (days === null) findings.push(`scheduled publishing: no polledAt recorded, so there is no evidence the ${scheduled.schedule} run has happened. Its first successful run clears it.`);
    else if (days > scheduled.maxPollAgeDays) findings.push(`scheduled publishing: last ran ${scheduledData.polledAt} (${days.toFixed(1)} days ago) against a schedule of ${scheduled.schedule}, so scheduled posts are not going out. The workflow is failing, disabled, or cannot push.`);
  }

  const kit = declared.feeds.mediaKit;
  const kitData = wanted('mediaKit') ? await read(kit.file) : null;
  if (!kitData) { /* pipeline not selected for this run */ }
  else if (kitData.__error) findings.push(`media kit: ${kit.file} is unreadable (${kitData.__error})`);
  else {
    // poll-media-kit.mjs writes generatedAt on every run whether or not a number moved, so this
    // one timestamp is proof of life for the whole hourly job, the social poll included.
    const hours = ageHours(kitData.generatedAt, at);
    observations.push({pipeline: 'media kit', signal: 'generatedAt', value: kitData.generatedAt ?? '(absent)', age: describeAge(hours), budget: `${kit.maxPollAgeHours}h`});
    if (hours === null) findings.push(`media kit: generatedAt is missing or unparseable`);
    else if (hours > kit.maxPollAgeHours) findings.push(`media kit: collected ${describeAge(hours)} against a schedule of ${kit.schedule}, so every platform panel is publishing figures from ${kitData.generatedAt.slice(0, 10)}`);

    for (const [platform, required] of Object.entries(kit.requireCurrentMetric)) {
      const metrics = kitData.platforms?.[platform]?.metrics || {};
      const current = Object.entries(metrics).filter(([, metric]) => metric?.current).map(([key]) => key);
      const total = Object.keys(metrics).length;
      const missing = required.filter((key) => !metrics[key]?.current);
      observations.push({pipeline: `media kit/${platform}`, signal: `current ${required.join('/')}`, value: missing.length ? 'older snapshot' : 'current', age: `${current.length}/${total} metrics`, budget: required.join(', ')});
      if (!total) findings.push(`media kit/${platform}: no metrics collected at all`);
      else for (const key of missing) {
        const metric = metrics[key];
        const state = metric?.value === null || metric?.value === undefined ? 'never collected' : `last sampled ${String(metric.sampledAt).slice(0, 10)}`;
        const waiver = (kit.waived || {})[`${platform}.${key}`];
        // A waived metric is a known breakage waiting on a credential change. It is printed on
        // every run but does not fail the job, so the job's red state keeps meaning "something
        // new broke" instead of "the same three things are still broken".
        if (waiver) waived.push(`media kit/${platform}.${key}: ${state}. Known since ${waiver.since}. ${waiver.action}`);
        else findings.push(`media kit/${platform}.${key}: ${state}, so the panel is publishing an older figure while the collector fails`);
      }
    }
    for (const platform of Object.keys(kit.exempt || {})) {
      observations.push({pipeline: `media kit/${platform}`, signal: 'current metrics', value: 'exempt by declaration', age: '—', budget: 'n/a'});
    }
  }

  return {findings, waived, observations, at};
}

function table(observations) {
  const columns = ['pipeline', 'signal', 'value', 'age', 'budget'];
  const widths = columns.map((column) => Math.max(column.length, ...observations.map((row) => String(row[column]).length)));
  const line = (cells) => cells.map((cell, index) => String(cell).padEnd(widths[index])).join('  ');
  return [line(columns.map((c) => c.toUpperCase())), ...observations.map((row) => line(columns.map((column) => row[column])))].join('\n');
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const names = process.argv.slice(2).filter((value) => !value.startsWith('--'));
  const budgets = await readBudgets();
  for (const name of names) {
    if (!budgets.feeds[name]) throw new Error(`Unknown pipeline "${name}". Declared: ${Object.keys(budgets.feeds).join(', ')}`);
  }
  const {findings, waived, observations} = await evaluateFreshness({budgets, only: names});
  console.log(table(observations));
  console.log('');
  if (waived.length) {
    console.log(`[feed-freshness] ${waived.length} known breakage(s) awaiting a credential change:`);
    for (const entry of waived) console.log(`  ! ${entry}`);
    console.log('');
  }
  if (findings.length) {
    console.log(`[feed-freshness] ${findings.length} problem(s):`);
    for (const finding of findings) console.log(`  - ${finding}`);
  } else {
    console.log('[feed-freshness] every declared pipeline is within its budget.');
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const body = [
      `### Content pipeline freshness`,
      '',
      findings.length ? `**${findings.length} problem(s)**` : '**All pipelines current**',
      '',
      ...findings.map((finding) => `- ${finding}`),
      ...(waived.length ? ['', `<details><summary>${waived.length} known breakage(s) awaiting a credential change</summary>`, '', ...waived.map((entry) => `- ${entry}`), '', '</details>'] : []),
      '',
      '```',
      table(observations),
      '```'
    ].join('\n');
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);
  }
  if (findings.length && !process.argv.includes('--report')) process.exitCode = 1;
}
