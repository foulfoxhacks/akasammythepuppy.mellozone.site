// The Platform Integrations page's Test button (provider-management.md §5 and §9, phase 3).
//
// testProvider(env, id) runs a fixed list of checks for one implemented registry provider and
// never throws. It reads credentials only to see whether they are there, sends at most a few
// requests, each with a timeout and only to that provider's own hosts, and returns plain words:
// no credential, token or response body ever goes into a result. recordChecks keeps each run in
// D1 integration_checks for 30 days (migration 0009), and latestChecks gives the newest run of
// each provider to the console.

import { INTEGRATION_REGISTRY } from './integration-registry.js';
import { KEY_GROUPS, readKey } from './admin-keys.js';
import { PLATFORMS as CONNECTIONS, usableGrant } from './admin-connections.js';
import { BLUESKY_HANDLE, YOUTUBE_CHANNEL_ID, scrub } from './social-feed.js';
import { testApp } from './github-app.js';
import { googleStatus } from './google-reporting.js';

export const CHECKS_KEEP_DAYS = 30;
export const TEST_COOLDOWN_MS = 30 * 1000;
const TIMEOUT_MS = 12000;
const USER_AGENT = 'AKASammyThePuppy-IntegrationTest/1.0 (+https://akasammythepuppy.me/)';
const PROVIDERS = new Map(INTEGRATION_REGISTRY.map((provider) => [provider.id, provider]));

const GRANT_ERRORS = {
  not_connected: 'There is no grant: connect the account.',
  expired_no_refresh: 'The grant has expired and has no refresh token: reconnect the account.',
  refresh_failed: 'The grant has expired and the platform refused to refresh it: reconnect the account.'
};

const detailOf = (value) => scrub(value).slice(0, 200);
const pass = (detail) => ({status: 'pass', detail});
const fail = (detail) => ({status: 'fail', detail});
const skip = (detail) => ({status: 'skip', detail});

/** Every required field of a Keys group set (on the Worker or saved), and which are missing. */
async function groupState(env, groupId) {
  const group = KEY_GROUPS.find((item) => item.id === groupId);
  if (!group) return {ready: false, missing: ['the whole group']};
  const missing = [];
  for (const field of group.fields) if (!field.optional && !(await readKey(env, field.name))) missing.push(field.label);
  return {ready: missing.length === 0, missing};
}

const credentialCheck = async (env, groupId) => {
  const {ready, missing} = await groupState(env, groupId);
  return ready ? pass('Every required credential is set.') : fail(`Missing: ${missing.join(', ')}. Add them on the Keys page.`);
};

async function getJson(fetcher, url, headers = {}) {
  const response = await fetcher(url, {headers: {accept: 'application/json', 'user-agent': USER_AGENT, ...headers}, signal: AbortSignal.timeout(TIMEOUT_MS)});
  const body = response.ok ? await response.json().catch(() => null) : null;
  return {status: response.status, ok: response.ok, body};
}

// Each adapter returns [id, run] pairs, in order. A run gets the earlier results by id, so a check
// can skip when the one it depends on failed.
function connectionAdapter(provider) {
  const definition = CONNECTIONS[provider.connection];
  let grant = null;
  return [
    ['credentials', async (env) => (env[definition.clientIdVar] && env[definition.clientSecretVar]
      ? pass('The client ID and secret are set on the Worker.')
      : fail('The client ID or secret is not set on the Worker.'))],
    ['grant', async (env, {grantFor}) => {
      const result = await grantFor(env, provider.connection);
      if (result.error) return fail(GRANT_ERRORS[result.error] ?? 'The grant can’t be used.');
      grant = result.grant;
      const expires = Date.parse(grant.expiresAt || '');
      return pass(Number.isFinite(expires) ? `The grant is usable until ${new Date(expires).toISOString().slice(0, 16).replace('T', ' ')} UTC.` : 'The grant is usable and does not expire.');
    }],
    ['scopes', async (env, {done}) => {
      if (done.grant !== 'pass') return skip('Needs a usable grant.');
      const granted = Array.isArray(grant.scopes) ? grant.scopes : [];
      const missing = definition.scopes.filter((scope) => !granted.includes(scope));
      return missing.length ? fail(`Missing permission: ${missing.join(', ')}. Reconnect and approve it.`) : pass(`All ${definition.scopes.length} requested permissions are granted.`);
    }],
    ['identity', async (env, {done, fetcher, grantFor}) => {
      if (done.grant !== 'pass') return skip('Needs a usable grant.');
      // A connection may name its account check from the grant (Instagram's account ID).
      const identityUrl = typeof definition.identity.url === 'function' ? definition.identity.url(grant) : definition.identity.url;
      const reply = await getJson(fetcher, identityUrl, {
        authorization: `Bearer ${grant.accessToken}`,
        ...(definition.identity.clientIdHeader ? {[definition.identity.clientIdHeader]: env[definition.clientIdVar]} : {})
      });
      if (!reply.ok) return fail(`${definition.label} answered ${reply.status} to the account check.`);
      if (definition.identity.sameAs) {
        // Matched to another connection's account by an ID both apps see (TikTok's union_id).
        const mine = definition.identity.pick(reply.body);
        const other = await grantFor(env, definition.identity.sameAs);
        if (!other.grant) return fail(`Needs the ${CONNECTIONS[definition.identity.sameAs].label} connection, which this one is matched to.`);
        const theirs = await getJson(fetcher, definition.identity.sameAsUrl, {authorization: `Bearer ${other.grant.accessToken}`});
        const reference = theirs.ok ? definition.identity.sameAsPick(theirs.body) : {};
        return mine && reference.union && String(mine) === String(reference.union) && String(reference.name ?? '').toLowerCase() === definition.account.toLowerCase()
          ? pass(`Signed in as ${reference.name}, the same account as ${CONNECTIONS[definition.identity.sameAs].label}.`)
          : fail(`The grant is not the same TikTok account as the ${CONNECTIONS[definition.identity.sameAs].label} connection: reconnect with ${definition.account}.`);
      }
      const name = definition.identity.pick(reply.body);
      if (!name) return fail(`${definition.label} returned no account name.`);
      // A connection with no fixed account (Facebook's sign-in) passes with whoever signed in.
      if (!definition.account) return pass(`Signed in as ${name}.`);
      return String(name).toLowerCase() === definition.account.toLowerCase()
        ? pass(`Signed in as ${name}.`)
        : fail(`The grant belongs to ${name}, not ${definition.account}: reconnect with the right account.`);
    }]
  ];
}

const ADAPTERS = {
  github: () => [
    ['app', async (env, {app}) => {
      const result = await app(env);
      return result.error ? fail(result.error) : pass(result.message);
    }]
  ],
  bluesky: () => [
    ['profile', async (env, {fetcher}) => {
      const url = new URL('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile');
      url.searchParams.set('actor', BLUESKY_HANDLE);
      const reply = await getJson(fetcher, url.href);
      if (!reply.ok) return fail(`Bluesky answered ${reply.status} to the profile request.`);
      return reply.body?.handle ? pass(`Profile @${reply.body.handle} is public${Number.isFinite(reply.body.postsCount) ? `, ${reply.body.postsCount} posts` : ''}.`) : fail('Bluesky returned no profile.');
    }]
  ],
  youtube: () => [
    ['feed', async (env, {fetcher}) => {
      const response = await fetcher(`https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`, {headers: {'user-agent': USER_AGENT}, signal: AbortSignal.timeout(TIMEOUT_MS)});
      if (!response.ok) return fail(`YouTube answered ${response.status} to the public feed request.`);
      const entries = ((await response.text()).match(/<entry>/g) ?? []).length;
      return entries ? pass(`The public feed lists ${entries} videos.`) : fail('The public feed has no videos.');
    }],
    ['statistics key', async (env) => ((await readKey(env, 'YOUTUBE_API_KEY'))
      ? pass('A Data API key is set for channel statistics.')
      : skip('Optional: a Data API key on the Keys page adds channel statistics.'))]
  ],
  google: () => [
    ['credentials', (env) => credentialCheck(env, 'google')],
    ['sign-in', async () => skip('Tested when someone signs in with Google.')]
  ],
  discord: () => [
    ['credentials', (env) => credentialCheck(env, 'discord')],
    ['sign-in', async () => skip('Tested when someone signs in with Discord.')],
    // Reading a webhook (GET) describes it without posting anything.
    ['autopost webhook', async (env, {fetcher}) => {
      const webhook = await readKey(env, 'DISCORD_AUTOPOST_WEBHOOK');
      if (!webhook) return skip('Optional: a channel webhook on the Keys page lets autopost send to Discord.');
      const reply = await getJson(fetcher, webhook);
      if (!reply.ok) return fail(reply.status === 404 || reply.status === 401 ? 'Discord doesn’t know this webhook any more: create a new one and save it.' : `Discord answered ${reply.status} to the webhook.`);
      return pass(`Autopost can post as “${String(reply.body?.name ?? 'the webhook').slice(0, 60)}”.`);
    }]
  ],
  // Only reads: getMe and getChatMember never post. The token is in the request URL and never in a result.
  telegram: () => {
    let bot = null;
    return [
      ['credentials', async (env) => ((await readKey(env, 'TELEGRAM_BOT_TOKEN')) && (await readKey(env, 'TELEGRAM_CHANNEL'))
        ? pass('A bot token and a channel are set.') : fail('Add the Telegram bot token and channel on the Keys page, under Autopost.'))],
      ['bot', async (env, {done, fetcher}) => {
        if (done.credentials !== 'pass') return skip('Needs the bot token.');
        const reply = await getJson(fetcher, `https://api.telegram.org/bot${await readKey(env, 'TELEGRAM_BOT_TOKEN')}/getMe`);
        if (!reply.ok || !reply.body?.ok) return fail(reply.status === 401 ? 'Telegram refused the bot token: copy it again from @BotFather.' : `Telegram answered ${reply.status}.`);
        bot = reply.body.result;
        return pass(`The token belongs to @${String(bot?.username ?? '').slice(0, 40)}.`);
      }],
      ['channel', async (env, {done, fetcher}) => {
        if (done.bot !== 'pass') return skip('Needs a working bot token.');
        const url = new URL(`https://api.telegram.org/bot${await readKey(env, 'TELEGRAM_BOT_TOKEN')}/getChatMember`);
        url.searchParams.set('chat_id', await readKey(env, 'TELEGRAM_CHANNEL'));
        url.searchParams.set('user_id', String(bot.id));
        const reply = await getJson(fetcher, url.href);
        const member = reply.body?.result;
        if (!reply.ok || !reply.body?.ok) return fail(reply.status === 400 || reply.status === 403 ? 'Telegram can’t find the bot in that channel: check the @username and add the bot as an administrator.' : `Telegram answered ${reply.status}.`);
        if (member?.status === 'creator' || (member?.status === 'administrator' && member?.can_post_messages !== false)) return pass('The bot is a channel administrator that can post.');
        return fail('The bot is in the channel but can’t post: make it an administrator with “Post messages”.');
      }]
    ];
  },
  'google-reporting': () => [
    ['credentials', (env) => credentialCheck(env, 'google-analytics')],
    ['report', async (env, {done, now}) => {
      if (done.credentials !== 'pass') return skip('Needs the service account.');
      const fetchedAt = Date.parse((await googleStatus(env)).snapshot?.fetchedAt ?? '');
      if (!Number.isFinite(fetchedAt)) return skip('No saved report yet: refresh it on the SEO page.');
      const days = Math.floor((now - fetchedAt) / 86400000);
      return days > 2 ? fail(`The saved report is ${days} days old: the daily refresh is not running.`) : pass(`A report was saved ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.`);
    }]
  ]
};

/** Which providers have a Test button: implemented ones with an adapter. */
export const testableProviders = () => INTEGRATION_REGISTRY
  .filter((provider) => provider.status === 'implemented' && (provider.connection ? CONNECTIONS[provider.connection] : ADAPTERS[provider.id]))
  .map((provider) => provider.id);

/** Runs one provider's checks. Never throws; returns {provider, at, ok, checks} or {error}. */
export async function testProvider(env, id, {now = Date.now(), fetcher = (...args) => fetch(...args), grantFor = usableGrant, app = testApp} = {}) {
  const provider = PROVIDERS.get(id);
  if (!provider || !testableProviders().includes(id)) return {error: 'That integration has no test.'};
  const steps = provider.connection ? connectionAdapter(provider) : ADAPTERS[id]();
  const checks = [];
  const done = {};
  for (const [checkId, run] of steps) {
    const started = Date.now();
    let result;
    try {
      result = await run(env, {done, fetcher, grantFor, app, now});
    } catch (failure) {
      result = fail(/timeout|abort/i.test(String(failure?.name ?? failure)) ? 'The request timed out.' : `The check failed: ${failure?.message ?? failure}`);
    }
    done[checkId] = result.status;
    checks.push({id: checkId, status: result.status, ms: Date.now() - started, detail: detailOf(result.detail)});
  }
  return {provider: id, at: new Date(now).toISOString(), ok: checks.some((check) => check.status === 'pass') && !checks.some((check) => check.status === 'fail'), checks};
}

const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));

/** Stores one run and drops runs older than 30 days. Returns a sentence for the page. */
export async function recordChecks(db, result) {
  if (!db) return 'Not stored: no database.';
  const cutoff = new Date(Date.parse(result.at) - CHECKS_KEEP_DAYS * 86400000).toISOString();
  try {
    await db.batch([
      ...result.checks.map((check, index) => db.prepare('INSERT INTO integration_checks (provider, run_at, position, check_id, status, ms, detail) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(result.provider, result.at, index, check.id, check.status, check.ms, check.detail)),
      db.prepare('DELETE FROM integration_checks WHERE run_at < ?').bind(cutoff)
    ]);
    return 'Stored.';
  } catch (error) {
    if (missingTable(error)) return 'Not stored: waiting for migration 0009_integration_checks.sql.';
    throw error;
  }
}

/** The newest run of each provider: {provider: {at, ok, checks}}. Empty before the migration. */
export async function latestChecks(db) {
  if (!db) return {};
  let rows;
  try {
    rows = (await db.prepare(`SELECT c.provider, c.run_at, c.check_id, c.status, c.ms, c.detail FROM integration_checks c
      JOIN (SELECT provider, MAX(run_at) AS run_at FROM integration_checks GROUP BY provider) latest
        ON latest.provider = c.provider AND latest.run_at = c.run_at
      ORDER BY c.provider, c.position`).bind().all()).results ?? [];
  } catch (error) {
    if (missingTable(error)) return {};
    throw error;
  }
  const runs = {};
  for (const row of rows) {
    const run = runs[row.provider] ??= {at: row.run_at, checks: []};
    run.checks.push({id: row.check_id, status: row.status, ms: row.ms, detail: row.detail});
  }
  for (const run of Object.values(runs)) run.ok = run.checks.some((check) => check.status === 'pass') && !run.checks.some((check) => check.status === 'fail');
  return runs;
}

/** Tests a provider unless it was tested in the last 30 seconds, then stores the run. */
export async function runProviderTest(env, id, options = {}) {
  const now = options.now ?? Date.now();
  const previous = (await latestChecks(env.SITE_DB))[id];
  if (previous && now - Date.parse(previous.at) < TEST_COOLDOWN_MS) return {error: 'It was tested a moment ago. Try again in half a minute.', status: 429};
  const result = await testProvider(env, id, {...options, now});
  if (result.error) return {...result, status: 400};
  return {...result, stored: await recordChecks(env.SITE_DB, result)};
}
