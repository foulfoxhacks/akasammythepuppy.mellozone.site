// The restricted section, /restricted/: 18+ content for members of Sammy's Discord server who hold
// one of the roles Sammy allows (the server's Age Verified roles). It is checked on this Worker, so
// nothing behind it leaves without a pass, and crawlers and link previews get only the sign-in page,
// served noindex.
//
//   /restricted/          the section with a valid pass; otherwise the sign-in page
//   /restricted/login     sends the visitor to Discord (scopes identify and guilds.members.read)
//   /restricted/callback  Discord's answer: the code is exchanged, the member's roles in the server
//                         are read, the token is revoked at once, and a pass is set when a role matches
//   /restricted/logout    removes the pass
//
// The pass is a cookie (__Host-r18) signed with HMAC-SHA256, holding only the member's Discord ID and
// an expiry. It has no Max-Age, so it ends when the browser closes, and it is refused after
// `sessionHours` (12 by default) in any case, after which the role is checked again. Nothing about
// the member is stored except the day's counts (hashed IDs, for a unique count).
//
// Configured from the console (/admin/restricted, through the backend): the Discord application's
// client ID, the server, the allowed roles, the pass length, and whether the section is open.
// Secrets on this Worker: RESTRICTED_DISCORD_CLIENT_SECRET, and RESTRICTED_LOG_WEBHOOK for the
// verification log. The pass key is RESTRICTED_SESSION_KEY when set, otherwise derived from
// ADMIN_SESSION_KEY with HKDF under its own label, so it never matches a console session.
//
// Each verification is posted to the log webhook (never pinging anyone), and the site clock posts a
// summary of the previous day once (job "restricted-summary"). The log only records; a failed post
// never changes a verification.

import { AUTH_NOTICE, MELLO_GUILD, MELLO_INVITE, communityAccount, communitySession, createCommunitySession, recordAuth, revokeCommunitySession } from './auth-access.js';

export const CONFIG_KEY = 'restricted:config';
export const FEED_KEY = 'restricted:feed';
export const STATS_PREFIX = 'restricted:stats:';
export const SUMMARY_KEY = 'restricted:summary-sent';
export const PASS_COOKIE = '__Host-r18';
export const STATE_COOKIE = '__Host-r18-state';
export const BASE = '/restricted/';
export const CALLBACK_PATH = '/restricted/callback';
export const REDIRECT_URI = 'https://akasammythepuppy.me/restricted/callback';
export const SCOPES = 'identify guilds.members.read';
export const MAX_FEED = 200;
export const MAX_ROLES = 20;
const DISCORD = 'https://discord.com/api/v10';
const STATE_MS = 10 * 60000;
const SNOWFLAKE = /^\d{17,20}$/;
const STATS_TTL = 120 * 86400;

export const DEFAULT_CONFIG = Object.freeze({
  open: true,
  clientId: '1586350974426153092',
  guildId: '1483048984745345099',
  roles: [{id: '1483057034969485437', label: 'Age verified'}, {id: '1483089623570845787', label: 'Age verified (second role)'}],
  sessionHours: 12,
  log: true,
  // Sammy's 18+ profiles, shown only inside the section.
  links: [{label: 'After dark Bluesky', url: 'https://bsky.app/profile/pupsammyafterdark.bsky.social'}, {label: 'Pornhub', url: 'https://www.pornhub.com/model/pup-sammy'}, {label: 'Murrtube', url: 'https://murrtube.net/pupsammyafterdark'}]
});
export const MAX_LINKS = 12;

export const REASONS = {
  passed: 'Let in',
  screening: 'Complete Discord membership screening first',
  blocked: 'Access refused',
  'not-member': 'Not in the server',
  'no-role': 'Missing an allowed role',
  denied: 'Declined on Discord',
  'bad-state': 'Sign-in expired or tampered',
  error: 'Discord error'
};

// ---------------------------------------------------------------------------- helpers

const enc = new TextEncoder();
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[char]);
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
const randomHex = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

export function readCookie(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return '';
}

/** The HMAC key for passes: RESTRICTED_SESSION_KEY, else HKDF from ADMIN_SESSION_KEY. Null if neither. */
export async function passKey(env) {
  if (env.RESTRICTED_SESSION_KEY) return crypto.subtle.importKey('raw', enc.encode(env.RESTRICTED_SESSION_KEY), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
  if (!env.ADMIN_SESSION_KEY) return null;
  const base = await crypto.subtle.importKey('raw', enc.encode(env.ADMIN_SESSION_KEY), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'HKDF', hash: 'SHA-256', salt: enc.encode('akasammythepuppy.me'), info: enc.encode('restricted-pass-v1')}, base, {name: 'HMAC', hash: 'SHA-256', length: 256}, false, ['sign', 'verify']);
}

export async function signPass(env, payload) {
  const key = await passKey(env);
  if (!key) throw new Error('No key to sign a pass with.');
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return `${body}.${b64url(await crypto.subtle.sign('HMAC', key, enc.encode(body)))}`;
}

/** The pass's contents if it is well signed and unexpired, else null. */
export async function readPass(env, value, now = Date.now()) {
  const [body, signature] = String(value || '').split('.');
  if (!body || !signature) return null;
  const key = await passKey(env);
  if (!key) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', key, fromB64url(signature), enc.encode(body))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return SNOWFLAKE.test(payload?.uid ?? '') && Number.isFinite(payload.exp) && payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------- config

/** The config as it may be saved, and its problems as sentences. */
export function checkConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const errors = [];
  const clientId = String(input.clientId ?? '').trim();
  const guildId = String(input.guildId ?? '').trim();
  if (!SNOWFLAKE.test(clientId)) errors.push('The application’s client ID is the long number on its OAuth2 page.');
  if (!SNOWFLAKE.test(guildId)) errors.push('The server ID is a long number: right-click the server, Copy Server ID.');
  const roles = (Array.isArray(input.roles) ? input.roles : []).slice(0, MAX_ROLES).map((role) => ({id: String(role?.id ?? '').trim(), label: String(role?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)}));
  for (const role of roles) if (!SNOWFLAKE.test(role.id)) errors.push(`${role.label || 'A role'}: the role ID is a long number (Server Settings, Roles, right-click, Copy Role ID).`);
  const unique = [...new Map(roles.filter((role) => SNOWFLAKE.test(role.id)).map((role) => [role.id, {...role, label: role.label || 'Allowed role'}])).values()];
  if (!unique.length) errors.push('Allow at least one role.');
  const links = (Array.isArray(input.links) ? input.links : []).slice(0, MAX_LINKS).map((link) => ({label: String(link?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), url: String(link?.url ?? '').trim()})).filter((link) => link.label || link.url);
  for (const link of links) if (!/^https:\/\/[^\s"'<>]+$/.test(link.url) || !link.label) errors.push(`${link.label || link.url}: a link needs a name and an https address.`);
  const hours = Number(input.sessionHours);
  const config = {open: input.open !== false && input.open !== 'false', clientId, guildId, roles: unique, sessionHours: Number.isInteger(hours) && hours >= 1 && hours <= 168 ? hours : 12, log: input.log !== false && input.log !== 'false', links: input.links === undefined ? structuredClone(DEFAULT_CONFIG.links) : links};
  return {config, errors};
}

export async function readConfig(env) {
  try {
    const saved = JSON.parse(await env.FEEDS?.get(CONFIG_KEY) ?? 'null');
    if (saved) { const {config, errors} = checkConfig(saved); if (!errors.length) return config; }
  } catch { /* fall back */ }
  return structuredClone(DEFAULT_CONFIG);
}

// ---------------------------------------------------------------------------- the log

async function hashId(id) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`r18:${id}`)))].slice(0, 8).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Adds one verification to the day's counts: by result, and members by hashed ID. */
export async function countVerification(env, reason, userId, now = Date.now()) {
  if (!env.FEEDS) return;
  const key = `${STATS_PREFIX}${dayOf(now)}`;
  let stats;
  try { stats = JSON.parse(await env.FEEDS.get(key) ?? 'null'); } catch { stats = null; }
  stats ??= {day: dayOf(now), attempts: 0, results: {}, members: []};
  stats.attempts += 1;
  stats.results[reason] = (stats.results[reason] ?? 0) + 1;
  if (userId) { const hashed = await hashId(userId); if (!stats.members.includes(hashed) && stats.members.length < 5000) stats.members.push(hashed); }
  await env.FEEDS.put(key, JSON.stringify(stats), {expirationTtl: STATS_TTL});
}

/** The Discord message for one verification. Mentions are off; no IP address, email or token. */
export function verificationMessage({reason, user, role, country, ref, at}) {
  const passed = reason === 'passed';
  const fields = [
    {name: 'Result', value: REASONS[reason] ?? reason, inline: true},
    {name: 'Member', value: user ? `${String(user.username ?? '').slice(0, 64) || 'unknown'} (\`${user.id}\`)` : 'Not identified', inline: true},
    {name: 'Role', value: role ? `${role.label} (\`${role.id}\`)` : '—', inline: true},
    {name: 'Country', value: /^[A-Z]{2}$/.test(country ?? '') ? country : '—', inline: true},
    {name: 'Reference', value: `\`${ref}\``, inline: true}
  ];
  return {username: 'Restricted section', allowed_mentions: {parse: []}, embeds: [{title: passed ? '✅ Verification passed' : '⛔ Verification refused', color: passed ? 0x2ecc71 : 0xe74c3c, fields, timestamp: new Date(at).toISOString(), footer: {text: 'akasammythepuppy.me/restricted'}}]};
}

/** The Discord message for a day's counts. */
export function summaryMessage(stats) {
  const results = Object.entries(REASONS).map(([key, label]) => `${label}: **${stats.results?.[key] ?? 0}**`).join('\n');
  const passed = stats.results?.passed ?? 0;
  const rate = stats.attempts ? Math.round((passed / stats.attempts) * 100) : 0;
  return {username: 'Restricted section', allowed_mentions: {parse: []}, embeds: [{title: `📊 Verifications on ${stats.day} (UTC)`, color: 0x8b5cf6, fields: [
    {name: 'Attempts', value: String(stats.attempts ?? 0), inline: true},
    {name: 'Let in', value: `${passed} (${rate}%)`, inline: true},
    {name: 'Unique members', value: String(stats.members?.length ?? 0), inline: true},
    {name: 'By result', value: results}
  ], footer: {text: 'akasammythepuppy.me/restricted'}}]};
}

async function postLog(env, message, fetchImpl = fetch) {
  const hook = env.RESTRICTED_LOG_WEBHOOK;
  if (!hook || !/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(hook)) return false;
  try {
    const response = await fetchImpl(hook, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(message)});
    return response.ok;
  } catch {
    return false;
  }
}

/** Site job: posts yesterday's counts once. Returns a line for the job log. */
export async function sendDailySummary(env, now = Date.now(), {fetchImpl = fetch} = {}) {
  if (!env.FEEDS) return 'FEEDS isn’t bound.';
  const config = await readConfig(env);
  const yesterday = dayOf(now - 86400000);
  if (await env.FEEDS.get(SUMMARY_KEY) === yesterday) return `Summary for ${yesterday} already sent.`;
  let stats;
  try { stats = JSON.parse(await env.FEEDS.get(`${STATS_PREFIX}${yesterday}`) ?? 'null'); } catch { stats = null; }
  stats ??= {day: yesterday, attempts: 0, results: {}, members: []};
  if (config.log && env.RESTRICTED_LOG_WEBHOOK && !await postLog(env, summaryMessage(stats), fetchImpl)) throw new Error('The verification log webhook refused the summary.');
  await env.FEEDS.put(SUMMARY_KEY, yesterday);
  return `Summary for ${yesterday}: ${stats.attempts} attempts.`;
}

// ---------------------------------------------------------------------------- pages

const PAGE_HEAD = (title) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} | Sammy The Femboy Puppy</title><meta name="robots" content="noindex, nofollow"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA"><meta name="rating" content="adult"><link rel="icon" href="/assets/images/favicon-v9.png"><link rel="stylesheet" href="/assets/css/site-v18.min.css"><link rel="stylesheet" href="/assets/css/flow-records.min.css"></head><body class="records-page restricted-page"><main id="main-content" class="flow-shell">`;
const PAGE_FOOT = '</main></body></html>';
const bare = (main, title = 'Restricted section') => `${PAGE_HEAD(title)}${main}${PAGE_FOOT}`;

// The section's pages are drawn inside the site's own layout: the built 404 page (served at /404/)
// has the header, footer, display settings and stylesheet bundle every page has, so its <main> is
// swapped for the section's content, and its head loses what describes the 404 page (canonical,
// description, social cards, structured data) and gains noindex, the adult rating and the two
// stylesheets the records layout needs. Without that shell (assets unavailable) the bare page is used.
const SHELL_PATH = '/404/';
const SHELL_HEAD = '<meta name="robots" content="noindex, nofollow"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA"><meta name="rating" content="adult"><link rel="stylesheet" href="/assets/css/site-flow.min.css"><link rel="stylesheet" href="/assets/css/flow-records.min.css">';

/** The section's content inside the site's page `shell`. Replacements are functions, so `$` in feed text stays literal. */
export function fillShell(shell, main, title = 'Restricted section') {
  return shell
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escape(title)} | Sammy The Femboy Puppy</title>`)
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>/gi, '')
    .replace(/<meta\b[^>]*\b(?:property="og:[^"]*"|name="twitter:[^"]*"|name="description"|name="(?:robots|googlebot|bingbot)")[^>]*>/gi, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, '')
    .replace(/<\/head>/i, () => `${SHELL_HEAD}</head>`)
    .replace(/<body\b[^>]*>/i, () => '<body class="inner-page records-page restricted-page">')
    .replace(/<main\b[^>]*>[\s\S]*<\/main>/i, () => `<main class="records-shell" id="main-content" tabindex="-1">${main}</main>`);
}

async function inShell(env, main) {
  try {
    const response = await env.ASSETS?.fetch(new Request(`https://akasammythepuppy.me${SHELL_PATH}`));
    if (response?.ok) {
      const shell = await response.text();
      if (/<main\b/i.test(shell) && /<\/main>/i.test(shell)) return fillShell(shell, main);
    } else await response?.body?.cancel();
  } catch {
    // Fall through to the bare page.
  }
  return bare(main);
}

export const gatePage = (options) => bare(gateMain(options));
export function gateMain({reason = '', ref = '', configured = true, open = true} = {}) {
  const note = reason && reason !== 'passed' ? `<p class="records-lede" role="alert">${escape(REASONS[reason] ?? 'That didn’t work.')}.${reason === 'no-role' || reason === 'not-member' ? ' The restricted section is for members of Sammy’s Discord server who are age verified there.' : ''}${ref ? ` Reference <code>${escape(ref)}</code>.` : ''}</p>` : '';
  const action = !open ? '<p class="records-lede">The restricted section is closed for now.</p>'
    : !configured ? '<p class="records-lede">The restricted section isn’t set up yet.</p>'
      : '<a class="button primary" href="/restricted/login" rel="nofollow">Sign in with Discord</a>';
  return `<header class="records-head flow-shell"><p class="flow-eyebrow">18+ only</p><h1>Restricted section</h1><p class="records-lede">For members of Sammy's Discord server with an age-verified role. Signing in with Discord checks your membership and roles. Verified Mello Zone members are registered locally without receiving any additional permissions. ${AUTH_NOTICE} <a href="/privacy/">Privacy policy</a>. You stay signed in until you close your browser.</p>${note}<div class="button-row">${action}<a class="button" href="/">Back to the site</a></div>${configured && open ? `<p class="records-lede">Not a member? If you are 18 or older and want to join Mello Zone, <a href="${MELLO_INVITE}" rel="noopener noreferrer nofollow">open the official Discord invitation</a>, accept it in Discord, complete any screening, and return to sign in. Joining is optional and does not grant restricted access.</p>` : ''}</header>`;
}

/** One item of the restricted feed. Escaped; https links and images only. */
export function renderItem(item) {
  const https = (value) => (typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/.test(value) ? value : '');
  const image = https(item.image);
  const link = https(item.url);
  return [
    '<li class="records-row site-post">',
    `<p class="records-platform"><time datetime="${escape(item.published)}">${escape(String(item.published ?? '').slice(0, 10))}</time></p>`,
    '<div class="records-main">',
    `<h3>${link ? `<a href="${escape(link)}" rel="noopener nofollow ugc">${escape(item.title)}</a>` : escape(item.title)}</h3>`,
    item.text && item.text !== item.title ? `<p class="site-post-text">${escape(item.text).replace(/\n/g, '<br>')}</p>` : '',
    image ? `<figure class="site-post-image"><img src="${escape(image)}" alt="${escape(item.imageAlt || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>` : '',
    '</div>',
    `<p class="records-meta">${item.nsfw ? '<span class="records-status">NSFW</span>' : ''}${item.credit ? `<span>${escape(item.credit)}</span>` : ''}</p>`,
    '</li>'
  ].join('');
}

export const sectionPage = (feed, pass, links = []) => bare(sectionMain(feed, pass, links));
export function sectionMain(feed, pass, links = []) {
  const profiles = links.length ? `<nav class="records-years" aria-label="Sammy’s 18+ profiles">${links.map((link) => `<a href="${escape(link.url)}" rel="noopener nofollow">${escape(link.label)}</a>`).join('')}</nav>` : '';
  const list = feed.length ? feed.map(renderItem).join('') : '<li class="records-row"><p class="records-main">Nothing here yet.</p></li>';
  return `<header class="records-head flow-shell"><p class="flow-eyebrow">18+ only</p><h1>Restricted section</h1><p class="records-lede">Signed in with Discord until ${escape(new Date(pass.exp).toISOString().slice(11, 16))} UTC, or until you close your browser. <a href="/restricted/logout" rel="nofollow">Sign out</a></p>${profiles}</header><section class="flow-section" aria-label="Posts"><div class="flow-shell"><ol class="records-list">${list}</ol></div></section>`;
}

// ---------------------------------------------------------------------------- the feed

/** Feeder destination "restricted": keeps an item in the section's feed. NSFW is allowed here. */
export async function addToFeed(env, item, now = Date.now()) {
  if (!env.FEEDS) throw new Error('FEEDS isn’t bound.');
  let feed;
  try { feed = JSON.parse(await env.FEEDS.get(FEED_KEY) ?? '[]'); } catch { feed = []; }
  if (!Array.isArray(feed)) feed = [];
  if (feed.some((entry) => entry.key === item.key)) return;
  feed.unshift({key: String(item.key).slice(0, 200), title: String(item.title ?? '').slice(0, 300), text: String(item.text ?? '').slice(0, 4000), url: item.url ?? '', image: item.image ?? '', imageAlt: item.imageAlt ?? '', credit: item.credit ?? '', nsfw: Boolean(item.nsfw), published: item.published ?? new Date(now).toISOString()});
  // Newest first, whatever order a run adds them in.
  feed.sort((a, b) => String(b.published ?? '').localeCompare(String(a.published ?? '')));
  await env.FEEDS.put(FEED_KEY, JSON.stringify(feed.slice(0, MAX_FEED)));
}

async function readFeed(env) {
  try { const feed = JSON.parse(await env.FEEDS?.get(FEED_KEY) ?? '[]'); return Array.isArray(feed) ? feed : []; } catch { return []; }
}

// ---------------------------------------------------------------------------- requests

const html = (body, status = 200, headers = {}) => new Response(body, {status, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', vary: 'Cookie', ...headers}});
const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}`;
const redirect = (location, cookies = []) => {
  const headers = new Headers({location, 'cache-control': 'private, no-store'});
  for (const value of cookies) headers.append('set-cookie', value);
  return new Response(null, {status: 302, headers});
};

async function discordJson(fetchImpl, url, init) {
  const response = await fetchImpl(url, init);
  return {status: response.status, data: await response.json().catch(() => null)};
}

/** Handles every /restricted path. `ctx.waitUntil` carries the log post past the response. */
export async function restrictedRequest(request, env, ctx = {}, {now = Date.now(), fetchImpl = fetch} = {}) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', {status: 405, headers: {allow: 'GET, HEAD'}});
  if (url.pathname === '/restricted') return redirect(BASE);
  const config = await readConfig(env);
  const configured = Boolean(env.RESTRICTED_DISCORD_CLIENT_SECRET && (env.RESTRICTED_SESSION_KEY || env.ADMIN_SESSION_KEY) && config.clientId && config.guildId && config.roles.length);

  if (url.pathname === BASE) {
    const pass = config.open ? await readPass(env, readCookie(request, PASS_COOKIE), now) : null;
    if (pass && (!env.SITE_DB || await communitySession(env, pass, request, now))) return html(await inShell(env, sectionMain(await readFeed(env), pass, config.links)));
    return html(await inShell(env, gateMain({reason: url.searchParams.get('result') ?? '', ref: (url.searchParams.get('ref') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 12), configured, open: config.open})), 200);
  }
  if (url.pathname === '/restricted/logout') {
    if (request.method === 'HEAD') return redirect(BASE);
    const pass = await readPass(env, readCookie(request, PASS_COOKIE), now);
    if (pass && env.SITE_DB) {
      await revokeCommunitySession(env, pass.sid, now);
      await recordAuth(env, request, {surface:'community',provider:'discord',outcome:'logout',accountId:pass.uid,registered:'yes',sessionRef:pass.sid}, now);
    }
    return redirect(BASE, [cookie(PASS_COOKIE, '', 0)]);
  }
  if (url.pathname === '/restricted/login') {
    if (!configured || !config.open || request.method === 'HEAD') return redirect(BASE);
    await recordAuth(env, request, {surface:'community',provider:'discord',outcome:'attempt'}, now);
    const state = randomHex(16);
    const authorize = new URL('https://discord.com/oauth2/authorize');
    authorize.search = new URLSearchParams({client_id: config.clientId, response_type: 'code', redirect_uri: REDIRECT_URI, scope: SCOPES, state, prompt: 'none'}).toString();
    return redirect(authorize.href, [cookie(STATE_COOKIE, `${state}.${now + STATE_MS}`, 600)]);
  }
  if (url.pathname === CALLBACK_PATH) {
    const ref = randomHex(6);
    const country = request.headers.get('cf-ipcountry') || request.cf?.country || '';
    let membership = 'unknown', registered = 'unknown', sessionRef = null;
    const finish = async (reason, user = null, role = null, cookies = []) => {
      await recordAuth(env, request, {surface:'community',provider:'discord',outcome:reason==='passed'?'success':reason==='error'?'failure':reason==='blocked'?'blocked':'denied',accountId:user?.id,registered,membership,sessionRef}, now);
      const at = now;
      const work = (async () => {
        await countVerification(env, reason, user?.id, at).catch(() => {});
        if (config.log) await postLog(env, verificationMessage({reason, user, role, country, ref, at}), fetchImpl);
      })();
      if (typeof ctx.waitUntil === 'function') ctx.waitUntil(work); else await work;
      console.log(JSON.stringify({type: 'restricted_verification', reason, ref, role: role?.id ?? null}));
      return redirect(reason === 'passed' ? BASE : `${BASE}?result=${reason}&ref=${ref}`, [cookie(STATE_COOKIE, '', 0), ...cookies]);
    };
    if (!configured || !config.open || request.method === 'HEAD') return redirect(BASE);
    const [state, expires] = readCookie(request, STATE_COOKIE).split('.');
    if (!state || state !== url.searchParams.get('state') || !(Number(expires) > now)) return finish('bad-state');
    if (url.searchParams.get('error')) return finish('denied');
    const code = url.searchParams.get('code') ?? '';
    if (!/^[\w-]{10,100}$/.test(code)) return finish('bad-state');
    let accessToken = null;
    try {
      const token = await discordJson(fetchImpl, `${DISCORD}/oauth2/token`, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, client_id: config.clientId, client_secret: env.RESTRICTED_DISCORD_CLIENT_SECRET})});
      const access = token.data?.access_token;
      if (token.status !== 200 || !access) return finish('error');
      accessToken = access;
      const member = await discordJson(fetchImpl, `${DISCORD}/users/@me/guilds/${config.guildId}/member`, {headers: {authorization: `Bearer ${access}`}});
      let user = member.data?.user ?? null;
      if (member.status === 404 || member.status === 403 || member.status === 401) {
        const me = await discordJson(fetchImpl, `${DISCORD}/users/@me`, {headers: {authorization: `Bearer ${access}`}});
        user = me.status === 200 ? me.data : null;
      }
      // Check the fixed community identity independently of the configurable restricted-role guild.
      const mello = config.guildId === MELLO_GUILD ? member : await discordJson(fetchImpl, `${DISCORD}/users/@me/guilds/${MELLO_GUILD}/member`, {headers: {authorization: `Bearer ${access}`}});
      user = user && SNOWFLAKE.test(String(user.id ?? '')) ? {id: String(user.id), username: String(user.global_name || user.username || '').slice(0, 64)} : null;
      membership = mello.status === 200 && mello.data?.user?.id === user?.id ? (mello.data?.pending === true ? 'pending' : 'yes') : mello.status === 404 ? 'no' : 'unknown';
      if (user && env.SITE_DB) {
        const account = await communityAccount(env,user.id,membership,now);
        registered = account ? 'yes' : 'no';
        if (account?.blocked_at) return finish('blocked', user);
      }
      if (member.status === 404 || membership === 'no') return finish('not-member', user);
      if (membership === 'pending' || member.data?.pending === true) return finish('screening', user);
      if (membership !== 'yes') return finish('error', user);
      if (member.status !== 200 || !user) return finish('error', user);
      const roles = Array.isArray(member.data?.roles) ? member.data.roles.map(String) : [];
      const role = config.roles.find((allowed) => roles.includes(allowed.id));
      if (!role) return finish('no-role', user);
      const exp = now + config.sessionHours * 3600000;
      if (env.SITE_DB) {
        if (registered !== 'yes') return finish('error', user);
        sessionRef = await createCommunitySession(env,user.id,exp,now);
      }
      const pass = await signPass(env, {uid: user.id, exp, ...(sessionRef ? {sid:sessionRef} : {})});
      return finish('passed', user, role, [cookie(PASS_COOKIE, pass)]);
    } catch {
      return finish('error');
    } finally {
      // Revoke even when a membership request or database operation fails.
      if (accessToken) {
        const revoke = fetchImpl(`${DISCORD}/oauth2/token/revoke`, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({token: accessToken, token_type_hint: 'access_token', client_id: config.clientId, client_secret: env.RESTRICTED_DISCORD_CLIENT_SECRET})}).catch(() => {});
        if (typeof ctx.waitUntil === 'function') ctx.waitUntil(revoke); else await revoke;
      }
    }
  }
  return html(gatePage({configured, open: config.open}), 404);
}

// ---------------------------------------------------------------------------- console backend

async function recentStats(env, now, days = 14) {
  const list = [];
  for (let back = 0; back < days; back += 1) {
    const day = dayOf(now - back * 86400000);
    let stats;
    try { stats = JSON.parse(await env.FEEDS?.get(`${STATS_PREFIX}${day}`) ?? 'null'); } catch { stats = null; }
    list.push({day, attempts: stats?.attempts ?? 0, results: stats?.results ?? {}, members: stats?.members?.length ?? 0});
  }
  return list;
}

/** GET /restricted: config, readiness (secret names only, never values), recent counts. */
export async function openRestricted(env, now = Date.now()) {
  return [{
    config: await readConfig(env),
    redirectUri: REDIRECT_URI,
    scopes: SCOPES,
    reasons: REASONS,
    ready: {clientSecret: Boolean(env.RESTRICTED_DISCORD_CLIENT_SECRET), logWebhook: Boolean(env.RESTRICTED_LOG_WEBHOOK), passKey: Boolean(env.RESTRICTED_SESSION_KEY || env.ADMIN_SESSION_KEY), passKeySource: env.RESTRICTED_SESSION_KEY ? 'RESTRICTED_SESSION_KEY' : 'derived from ADMIN_SESSION_KEY'},
    stats: await recentStats(env, now),
    feed: (await readFeed(env)).length
  }, 200];
}

/** POST /restricted/change: action save (the config) or test-log (a test message to the webhook). */
export async function changeRestricted(env, body, {fetchImpl = fetch, now = Date.now()} = {}) {
  if (!env.FEEDS) return [{error: 'unbound', text: 'FEEDS isn’t bound, so nothing can be saved.'}, 503];
  if (body?.action === 'save') {
    const {config, errors} = checkConfig(body.config);
    if (errors.length) return [{error: 'invalid', text: errors[0], errors}, 400];
    await env.FEEDS.put(CONFIG_KEY, JSON.stringify(config));
    return [{ok: true, text: 'Saved.', config}, 200];
  }
  if (body?.action === 'test-log') {
    if (!env.RESTRICTED_LOG_WEBHOOK) return [{ok: false, text: 'RESTRICTED_LOG_WEBHOOK isn’t set on the creator Worker.'}, 200];
    const ok = await postLog(env, {username: 'Restricted section', allowed_mentions: {parse: []}, content: '🧪 Test from the console: the verification log works.'}, fetchImpl);
    return [{ok, text: ok ? 'The test message went to the verification log.' : 'The webhook refused the test message: check RESTRICTED_LOG_WEBHOOK.'}, 200];
  }
  if (body?.action === 'clear-feed') {
    await env.FEEDS.put(FEED_KEY, '[]');
    return [{ok: true, text: 'The restricted feed is empty.'}, 200];
  }
  return [{error: 'bad_action', text: 'That change wasn’t recognised.'}, 400];
}
