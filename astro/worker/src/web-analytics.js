// Cloudflare Web Analytics reports for the console's Analytics page (admin/README.md, phase 9).
//
// The site already sends Cloudflare's cookieless beacon. Its figures are read back through
// Cloudflare's GraphQL Analytics API (rumPageloadEventsAdaptiveGroups), which needs:
//   - CF_ACCOUNT_ID, shared with the Deploys group on the Keys page;
//   - CF_ANALYTICS_TOKEN, a token with Account, Account Analytics, Read; the Deploys token
//     doesn't carry that permission, so it is a separate key;
//   - CF_WEB_ANALYTICS_SITE_TAG, the site tag shown for akasammythepuppy.me under Web Analytics.
// Each is read with readKey, so a Worker secret or a value saved on the Keys page works. Until all
// three are set the page says which are missing and shows no figures: nothing here is ever
// estimated or filled in. The token never leaves this Worker, and an error message has it removed.

import { createFetch } from '@foulfoxhacks/ametherian-http/edge';
import { readKey } from './admin-keys.js';

export const GRAPHQL = 'https://api.cloudflare.com/client/v4/graphql';
export const ANALYTICS_KEYS = ['CF_ACCOUNT_ID', 'CF_ANALYTICS_TOKEN', 'CF_WEB_ANALYTICS_SITE_TAG'];
import { RANGES } from './web-analytics-ranges.js';
export { RANGES };
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;

export const QUERY = `query WebAnalytics($account: string!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) {
  viewer {
    accounts(filter: {accountTag: $account}) {
      total: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 1) { count sum { visits } }
      days: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 31, orderBy: [date_ASC]) { count sum { visits } dimensions { date } }
      paths: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 10, orderBy: [count_DESC]) { count dimensions { requestPath } }
      referrers: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 10, orderBy: [count_DESC]) { count dimensions { refererHost } }
      countries: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 10, orderBy: [count_DESC]) { count dimensions { countryName } }
    }
  }
}`;

/** Which keys are set (never their values). */
export async function analyticsSetup(env) {
  const values = Object.fromEntries(await Promise.all(ANALYTICS_KEYS.map(async (name) => [name, await readKey(env, name)])));
  const missing = ANALYTICS_KEYS.filter((name) => !values[name]);
  return {configured: missing.length === 0, missing, values};
}

const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const text = (value, max = 200) => String(value ?? '').slice(0, max);

/** The API's answer as the console shows it: totals and the top lists, plain numbers and names. */
export function shapeReport(data, days, now = Date.now()) {
  const account = data?.viewer?.accounts?.[0];
  if (!account) return null;
  const total = account.total?.[0];
  return {
    days,
    fetchedAt: new Date(now).toISOString(),
    pageViews: count(total?.count),
    visits: count(total?.sum?.visits),
    byDay: (account.days ?? []).map((row) => ({date: text(row?.dimensions?.date, 10), pageViews: count(row?.count), visits: count(row?.sum?.visits)})),
    paths: (account.paths ?? []).map((row) => ({name: text(row?.dimensions?.requestPath) || '(none)', pageViews: count(row?.count)})),
    referrers: (account.referrers ?? []).map((row) => ({name: text(row?.dimensions?.refererHost) || '(direct or none)', pageViews: count(row?.count)})),
    countries: (account.countries ?? []).map((row) => ({name: text(row?.dimensions?.countryName) || '(unknown)', pageViews: count(row?.count)}))
  };
}

/**
 * The report for the last `days` days, or {configured: false, missing} without the keys, or
 * {configured: true, error} when Cloudflare refuses. `fetcher` is for tests.
 */
export async function webAnalyticsReport(env, {days = 7, now = Date.now(), fetcher} = {}) {
  const span = RANGES.includes(Number(days)) ? Number(days) : 7;
  const {configured, missing, values} = await analyticsSetup(env);
  if (!configured) return {configured: false, missing};
  const token = values.CF_ANALYTICS_TOKEN;
  if (!/^[0-9a-f]{32}$/i.test(values.CF_ACCOUNT_ID)) return {configured: true, error: 'The Cloudflare account ID on the Keys page isn’t 32 letters and digits.'};
  if (!/^[0-9a-f]{32}$/i.test(values.CF_WEB_ANALYTICS_SITE_TAG)) return {configured: true, error: 'The Web Analytics site tag on the Keys page isn’t 32 letters and digits.'};
  const filter = {AND: [
    {datetime_geq: new Date(now - span * 86_400_000).toISOString(), datetime_leq: new Date(now).toISOString()},
    {siteTag: values.CF_WEB_ANALYTICS_SITE_TAG},
    {bot: 0}
  ]};
  let response;
  try {
    response = await (fetcher ?? createFetch({timeoutMs: TIMEOUT_MS, maxResponseBytes: MAX_RESPONSE_BYTES}))(GRAPHQL, {
      method: 'POST',
      redirect: 'error',
      headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json'},
      body: JSON.stringify({query: QUERY, variables: {account: values.CF_ACCOUNT_ID, filter}})
    });
  } catch {
    return {configured: true, error: 'Cloudflare couldn’t be reached. Try again in a minute.'};
  }
  const data = await response.json().catch(() => null);
  const first = data?.errors?.[0]?.message;
  if (!response.ok || first || !data?.data) {
    const reason = first ? String(first).split(token).join('[token]').slice(0, 200) : `HTTP ${response.status}`;
    const hint = response.status === 401 || response.status === 403 || /auth|permission/i.test(reason) ? ' Check that the token has Account Analytics: Read.' : '';
    return {configured: true, error: `Cloudflare answered: ${reason}.${hint}`};
  }
  const report = shapeReport(data.data, span, now);
  return report ? {configured: true, report} : {configured: true, error: 'Cloudflare answered without this account. Check the account ID on the Keys page.'};
}
