// The crawler report: what crawlers ask this site for, and what each of them is served.
//
// 1. Visits. worker.js passes every request and its answer to observeCrawler(). A request whose
//    user agent names a known crawler is counted in D1 (crawler_visits, migration
//    0015_crawler_report.sql), rolled up per day, crawler, path and status. Where the crawler's
//    operator publishes the addresses it crawls from (Google, Bing, Apple, OpenAI, Perplexity,
//    DuckDuckGo), the visitor's address is checked against that list: "yes" is the real crawler,
//    "no" is something pretending to be it, "unknown" is a crawler with no published list. The
//    address is used for that check and then dropped: no IP address or user agent is stored.
//
// 2. Pages as crawlers see them. The crawler-audit site job runs every page in the sitemap
//    through this Worker's own request handler (siteHandler in worker.js, so every header, setting
//    and feed the Worker adds is included) once with each crawler's user agent and once as a
//    browser. It records the status, robots rules (robots.txt, meta robots, X-Robots-Tag), title,
//    canonical, description, headings, words, links, structured data and image alt text, and flags
//    problems, including any crawler being served something different from a browser. A few
//    pages a run, so a full pass takes about a day. What Cloudflare adds after the Worker (its bot
//    check script) and what only appears after JavaScript runs are not seen here.
//
// 3. The console page /admin/seo/crawlers reads both from D1 (openCrawlers), as the link checker does.
//
// The published address lists are fetched once a day by the crawler-ranges job and kept in FEEDS
// (crawlers:ranges); the Worker keeps them in memory for an hour.

import { AUDIT_JOB, BOTS, BROWSER, ISSUES, missingTable } from './crawler-report.js';
// Retain the existing module exports for the creator runtime and its tests.
export { AUDIT_JOB, BOTS, BROWSER, PURPOSES, ISSUES, openCrawlers, restartCrawlerPass } from './crawler-report.js';

export const RANGES_KEY = 'crawlers:ranges';
const SITE = 'https://akasammythepuppy.me';
const RANGES_MEMORY_MS = 3600000;

export const RANGE_LISTS = {
  google: [
    'https://developers.google.com/static/crawling/ipranges/common-crawlers.json',
    'https://developers.google.com/static/crawling/ipranges/special-crawlers.json',
    'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers.json',
    'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers-google.json'
  ],
  bing: ['https://www.bing.com/toolbox/bingbot.json'],
  apple: ['https://search.developer.apple.com/applebot.json'],
  openai: ['https://openai.com/gptbot.json', 'https://openai.com/searchbot.json', 'https://openai.com/chatgpt-user.json'],
  perplexity: ['https://www.perplexity.ai/perplexitybot.json', 'https://www.perplexity.ai/perplexity-user.json'],
  duckduckgo: ['https://duckduckgo.com/duckduckbot.json']
};


export const identifyBot = (userAgent) => BOTS.find((bot) => bot.match.test(String(userAgent ?? ''))) ?? null;

// ---------------------------------------------------------------------------- address lists

/** An IPv4 or IPv6 address as a BigInt and its family, or null. */
export function parseIp(text) {
  const value = String(text ?? '').trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    const parts = value.split('.').map(Number);
    if (parts.some((part) => part > 255)) return null;
    return {family: 4, value: parts.reduce((sum, part) => (sum << 8n) + BigInt(part), 0n)};
  }
  if (!value.includes(':') || !/^[0-9a-f:.]+$/i.test(value)) return null;
  let [head, tail = null] = value.split('::');
  if (value.split('::').length > 2) return null;
  const expand = (part) => (part ? part.split(':') : []);
  let left = expand(head);
  let right = tail === null ? [] : expand(tail);
  // An IPv4 tail (::ffff:1.2.3.4) becomes two groups.
  const last = (tail === null ? left : right).at(-1);
  if (last && last.includes('.')) {
    const four = parseIp(last);
    if (!four || four.family !== 4) return null;
    const groups = [(four.value >> 16n).toString(16), (four.value & 0xffffn).toString(16)];
    if (tail === null) left = [...left.slice(0, -1), ...groups]; else right = [...right.slice(0, -1), ...groups];
  }
  const missing = 8 - left.length - right.length;
  if (tail === null ? left.length !== 8 : missing < 1) return null;
  const groups = [...left, ...Array(tail === null ? 0 : missing).fill('0'), ...right];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return null;
  return {family: 6, value: groups.reduce((sum, group) => (sum << 16n) + BigInt(parseInt(group, 16)), 0n)};
}

/** A CIDR prefix as {family, base, bits}, or null. */
export function parsePrefix(text) {
  const [address, bits] = String(text ?? '').split('/');
  const ip = parseIp(address);
  const size = ip?.family === 4 ? 32 : 128;
  const length = Number(bits);
  if (!ip || !Number.isInteger(length) || length < 0 || length > size) return null;
  const shift = BigInt(size - length);
  return {family: ip.family, base: (ip.value >> shift) << shift, bits: length};
}

export function inPrefixes(ipText, prefixes) {
  const ip = parseIp(ipText);
  if (!ip) return false;
  return prefixes.some((prefix) => {
    if (prefix.family !== ip.family) return false;
    const shift = BigInt((ip.family === 4 ? 32 : 128) - prefix.bits);
    return ((ip.value >> shift) << shift) === prefix.base;
  });
}

/** The prefixes in a published list ({prefixes: [{ipv4Prefix}|{ipv6Prefix}]}). */
export const listPrefixes = (body) => (Array.isArray(body?.prefixes) ? body.prefixes : [])
  .map((entry) => entry?.ipv4Prefix ?? entry?.ipv6Prefix).filter((text) => parsePrefix(text)).slice(0, 5000);

/** Site job crawler-ranges: fetches every published list into FEEDS. A list that fails keeps its last copy. */
export async function refreshRanges(env, now = Date.now(), {fetchImpl = fetch} = {}) {
  if (!env.FEEDS) return 'FEEDS isn’t bound.';
  let saved;
  try { saved = JSON.parse(await env.FEEDS.get(RANGES_KEY) ?? 'null') ?? {}; } catch { saved = {}; }
  const lists = {...(saved.lists ?? {})};
  const failed = [];
  for (const [name, urls] of Object.entries(RANGE_LISTS)) {
    const prefixes = [];
    let ok = true;
    for (const url of urls) {
      try {
        const response = await fetchImpl(url, {headers: {accept: 'application/json', 'user-agent': 'akasammythepuppy.me crawler report'}, signal: AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        prefixes.push(...listPrefixes(await response.json()));
      } catch {
        ok = false;
      }
    }
    if (ok && prefixes.length) lists[name] = prefixes; else failed.push(name);
  }
  await env.FEEDS.put(RANGES_KEY, JSON.stringify({updatedAt: new Date(now).toISOString(), lists}));
  memory = null;
  const counts = Object.entries(lists).map(([name, prefixes]) => `${name} ${prefixes.length}`).join(', ');
  if (failed.length && !Object.keys(lists).length) throw new Error(`No crawler address list could be read (${failed.join(', ')}).`);
  return `Address lists: ${counts}${failed.length ? `; kept the last copy for ${failed.join(', ')}` : ''}.`;
}

let memory = null;
async function readRanges(env, now) {
  if (memory && now - memory.at < RANGES_MEMORY_MS) return memory.lists;
  let lists = {};
  try { lists = JSON.parse(await env.FEEDS?.get(RANGES_KEY) ?? 'null')?.lists ?? {}; } catch { lists = {}; }
  memory = {at: now, lists: Object.fromEntries(Object.entries(lists).map(([name, prefixes]) => [name, prefixes.map(parsePrefix).filter(Boolean)]))};
  return memory.lists;
}
export const forgetRangesForTests = () => { memory = null; };

// ---------------------------------------------------------------------------- visits

/** How a visit's address checks out: yes (on the operator's list), no (it isn't), unknown. */
export async function verifyVisit(env, bot, ip, now = Date.now()) {
  if (!bot.list || !ip) return 'unknown';
  const prefixes = (await readRanges(env, now))[bot.list];
  if (!prefixes?.length) return 'unknown';
  return inPrefixes(ip, prefixes) ? 'yes' : 'no';
}

const cleanPath = (pathname) => {
  const path = String(pathname ?? '/').slice(0, 200);
  return /^\/[\x21-\x7e]*$/.test(path) ? path : '/(unreadable)';
};

/** Counts one crawler visit. Called through ctx.waitUntil, so it never slows the answer. */
export async function recordVisit(env, request, response, now = Date.now()) {
  const bot = identifyBot(request.headers.get('user-agent'));
  if (!bot || !env.SITE_DB) return null;
  const ip = request.headers.get('cf-connecting-ip') ?? '';
  const verified = await verifyVisit(env, bot, ip, now);
  const noindex = /noindex/i.test(response.headers.get('x-robots-tag') ?? '') ? 1 : 0;
  const at = new Date(now).toISOString();
  try {
    await env.SITE_DB.prepare(`INSERT INTO crawler_visits (day, bot, path, status, verified, hits, noindex_hits, last_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(day, bot, path, status, verified) DO UPDATE SET hits = hits + 1, noindex_hits = noindex_hits + excluded.noindex_hits, last_at = excluded.last_at`)
      .bind(at.slice(0, 10), bot.id, cleanPath(new URL(request.url).pathname), response.status, verified, noindex, at).run();
  } catch {
    // The table not being there yet (or D1 being busy) must never affect the site.
  }
  return {bot: bot.id, verified};
}

/** worker.js: hands a crawler's visit to recordVisit after the answer is ready. */
export function observeCrawler(request, response, env, ctx) {
  if (!ctx?.waitUntil || !identifyBot(request.headers.get('user-agent'))) return;
  ctx.waitUntil(recordVisit(env, request, response).catch(() => {}));
}

// ---------------------------------------------------------------------------- robots.txt

/** robots.txt as groups of {agents, rules}, per RFC 9309. */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) { current = {agents: [], rules: []}; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      if ((field === 'allow' || field === 'disallow') && current) current.rules.push({allow: field === 'allow', path: value});
      lastWasAgent = false;
    }
  }
  return groups;
}

const ruleMatches = (pattern, path) => {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const source = (anchored ? pattern.slice(0, -1) : pattern).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
};

/** Whether robots.txt lets a crawler (by its product token) fetch a path. */
export function robotsAllows(groups, token, path) {
  const name = String(token).toLowerCase();
  const named = groups.filter((group) => group.agents.some((agent) => agent !== '*' && name === agent));
  const chosen = named.length ? named : groups.filter((group) => group.agents.includes('*'));
  const rules = chosen.flatMap((group) => group.rules).filter((rule) => rule.path === '' ? false : ruleMatches(rule.path, path));
  if (!rules.length) return true;
  rules.sort((a, b) => b.path.length - a.path.length || (a.allow === b.allow ? 0 : a.allow ? -1 : 1));
  return rules[0].allow;
}

// ---------------------------------------------------------------------------- reading a page

const decode = (text) => String(text ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'");
const attr = (tag, name) => {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return decode(match ? (match[1] ?? match[2] ?? match[3] ?? '') : '');
};
const metaContent = (html, key, value) => {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) if (attr(tag, key).toLowerCase() === value) return attr(tag, 'content');
  return '';
};

/** The signals a crawler reads from an HTML page. */
export function readPage(html) {
  const head = html.slice(0, 200000);
  const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<template\b[\s\S]*?<\/template>/gi, ' ').replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  const visible = decode((/<body\b[\s\S]*$/i.exec(body)?.[0] ?? body).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const canonical = (head.match(/<link\b[^>]*>/gi) ?? []).find((tag) => /\srel\s*=\s*["']?canonical/i.test(tag));
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  return {
    title: decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head) ?? [])[1] ?? '').replace(/\s+/g, ' ').trim(),
    description: metaContent(head, 'name', 'description'),
    robots: metaContent(head, 'name', 'robots'),
    ogTitle: metaContent(head, 'property', 'og:title'),
    ogImage: metaContent(head, 'property', 'og:image'),
    canonical: canonical ? attr(canonical, 'href') : '',
    lang: attr((/<html\b[^>]*>/i.exec(head) ?? [''])[0], 'lang'),
    h1: (body.match(/<h1\b/gi) ?? []).length,
    words: visible ? visible.split(' ').filter((word) => /\w/.test(word)).length : 0,
    links: (body.match(/<a\b[^>]*\shref\s*=/gi) ?? []).length,
    structuredData: (html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["']/gi) ?? []).length,
    imagesWithoutAlt: images.filter((tag) => !/\salt\s*=/i.test(tag)).length
  };
}


/** The problems with one page as one crawler got it. */
export function pageIssues({bot, path, inSitemap, result, baseline}) {
  const issues = [];
  const indexable = inSitemap;
  if (!result.robotsAllowed) issues.push(bot.purpose === 'ai-training' ? 'robots-reserved' : 'robots-blocked');
  if (result.status !== 200) issues.push('status');
  if (result.html) {
    const page = result.page;
    if (indexable && result.noindex) issues.push('noindex');
    if (indexable) {
      if (!page.canonical) issues.push('no-canonical');
      else if (page.canonical !== `${SITE}${path}`) issues.push('canonical-mismatch');
      if (page.words < AUDIT_JOB.thinWords) issues.push('thin');
    }
    if (!page.title) issues.push('no-title');
    if (indexable && !page.description) issues.push('no-description');
    if (indexable && page.h1 !== 1) issues.push('h1');
    if (!page.lang) issues.push('no-lang');
    if (page.imagesWithoutAlt) issues.push('images-without-alt');
    if (bot.purpose === 'social' && (!page.ogTitle || !page.ogImage)) issues.push('no-preview');
  }
  if (baseline && (baseline.status !== result.status || baseline.page?.title !== result.page?.title || baseline.page?.canonical !== result.page?.canonical || baseline.noindex !== result.noindex)) issues.push('differs');
  if (result.ms > AUDIT_JOB.slowMs) issues.push('slow');
  if (result.bytes > AUDIT_JOB.heavyBytes) issues.push('heavy');
  return issues;
}

// ---------------------------------------------------------------------------- the audit job


async function sitemapPaths(env) {
  const response = await env.ASSETS.fetch(new Request(`${SITE}/sitemap.xml`));
  if (!response.ok) return [];
  const xml = await response.text();
  return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1]).filter((url) => url.startsWith(`${SITE}/`)).map((url) => new URL(url).pathname))];
}

/** One page through the Worker's handler as one user agent. */
async function renderAs(render, env, path, userAgent) {
  const started = Date.now();
  const pending = [];
  // No SITE_CLOCK: the audit runs inside the clock, which must not be asked to start itself.
  const response = await render(new Request(`${SITE}${path}`, {headers: {'user-agent': userAgent, accept: 'text/html,application/xhtml+xml'}, redirect: 'manual'}), {...env, SITE_CLOCK: undefined}, {waitUntil: (promise) => pending.push(promise), passThroughOnException() {}});
  const isHtml = (response.headers.get('content-type') ?? '').includes('text/html');
  const html = isHtml ? await response.text() : (await response.body?.cancel(), '');
  await Promise.allSettled(pending);
  const page = html ? readPage(html) : null;
  return {
    status: response.status,
    location: response.headers.get('location') ?? '',
    html: Boolean(html),
    page,
    noindex: /noindex/i.test(`${response.headers.get('x-robots-tag') ?? ''} ${page?.robots ?? ''}`),
    bytes: html.length,
    ms: Date.now() - started
  };
}

/**
 * Site job crawler-audit: a few sitemap pages per run, each as a browser and as every rendering
 * crawler. `render` is the Worker's own handler (worker.js siteHandler.fetch); tests pass a fake.
 */
export async function runCrawlerAudit(env, now = Date.now(), {render} = {}) {
  const db = env.SITE_DB;
  if (!db || !env.ASSETS) return 'Waiting for the site database and assets.';
  const handler = render ?? (await import('./worker.js')).siteHandler.fetch;
  let state;
  try {
    state = await db.prepare('SELECT cursor, pages, pass_started_at, pass_completed_at FROM crawler_state WHERE id = 1').first();
  } catch (error) {
    if (missingTable(error)) return 'Waiting for migration 0015_crawler_report.sql.';
    throw error;
  }
  const at = new Date(now).toISOString();
  // A finished pass waits a day before the next starts.
  if (state?.pass_completed_at && state.cursor === 0 && now - Date.parse(state.pass_completed_at) < AUDIT_JOB.passEveryHours * 3600000) {
    await db.prepare('UPDATE crawler_state SET polled_at = ? WHERE id = 1').bind(at).run();
    return `Pass finished ${state.pass_completed_at.slice(0, 16)}; the next starts a day later.`;
  }
  const paths = [...await sitemapPaths(env), '/restricted/'];
  const robotsResponse = await env.ASSETS.fetch(new Request(`${SITE}/robots.txt`));
  const robots = parseRobots(robotsResponse.ok ? await robotsResponse.text() : '');
  const sitemap = new Set(paths.filter((path) => path !== '/restricted/'));
  const cursor = Math.min(state?.cursor ?? 0, paths.length);
  const slice = paths.slice(cursor, cursor + AUDIT_JOB.pagesPerRun);
  const rows = [];
  const bots = BOTS.filter((bot) => bot.render);
  for (const path of slice) {
    const baseline = await renderAs(handler, env, path, BROWSER.render);
    rows.push({path, bot: BROWSER.id, result: baseline, issues: pageIssues({bot: {purpose: 'browser'}, path, inSitemap: sitemap.has(path), result: {...baseline, robotsAllowed: true}})});
    for (const bot of bots) {
      const result = {...await renderAs(handler, env, path, bot.render), robotsAllowed: robotsAllows(robots, bot.token, path)};
      rows.push({path, bot: bot.id, result, issues: pageIssues({bot, path, inSitemap: sitemap.has(path), result, baseline})});
    }
  }
  if (rows.length) {
    await db.prepare(`INSERT INTO crawler_pages (path, bot, checked_at, status, location, robots_allowed, noindex, title, canonical, description_length, h1, words, links, structured_data, images_without_alt, bytes, ms, same_as_browser, issues)
      SELECT value ->> 'path', value ->> 'bot', ?, value ->> 'status', value ->> 'location', value ->> 'robots', value ->> 'noindex', value ->> 'title', value ->> 'canonical', value ->> 'description', value ->> 'h1', value ->> 'words', value ->> 'links', value ->> 'structured', value ->> 'noAlt', value ->> 'bytes', value ->> 'ms', value ->> 'same', value ->> 'issues'
      FROM json_each(?) WHERE true
      ON CONFLICT(path, bot) DO UPDATE SET checked_at = excluded.checked_at, status = excluded.status, location = excluded.location, robots_allowed = excluded.robots_allowed, noindex = excluded.noindex, title = excluded.title, canonical = excluded.canonical,
        description_length = excluded.description_length, h1 = excluded.h1, words = excluded.words, links = excluded.links, structured_data = excluded.structured_data, images_without_alt = excluded.images_without_alt, bytes = excluded.bytes, ms = excluded.ms, same_as_browser = excluded.same_as_browser, issues = excluded.issues`)
      .bind(at, JSON.stringify(rows.map(({path, bot, result, issues}) => ({
        path, bot, status: result.status, location: result.location || null, robots: result.robotsAllowed === false ? 0 : 1, noindex: result.noindex ? 1 : 0,
        title: result.page?.title?.slice(0, 300) ?? null, canonical: result.page?.canonical?.slice(0, 300) ?? null, description: result.page?.description?.length ?? 0,
        h1: result.page?.h1 ?? 0, words: result.page?.words ?? 0, links: result.page?.links ?? 0, structured: result.page?.structuredData ?? 0, noAlt: result.page?.imagesWithoutAlt ?? 0,
        bytes: result.bytes, ms: result.ms, same: issues.includes('differs') ? 0 : 1, issues: JSON.stringify(issues)
      })))).run();
  }
  const next = cursor + slice.length >= paths.length ? 0 : cursor + slice.length;
  const finished = next === 0;
  await db.prepare(`INSERT INTO crawler_state (id, cursor, pages, pass_started_at, pass_completed_at, polled_at) VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET cursor = excluded.cursor, pages = excluded.pages, pass_started_at = COALESCE(CASE WHEN crawler_state.cursor = 0 THEN excluded.pass_started_at END, crawler_state.pass_started_at), pass_completed_at = COALESCE(excluded.pass_completed_at, crawler_state.pass_completed_at), polled_at = excluded.polled_at`)
    .bind(next, paths.length, at, finished ? at : null, at).run();
  // Visits older than the retention are dropped once a pass completes.
  if (finished) await db.prepare('DELETE FROM crawler_visits WHERE day < ?').bind(new Date(now - AUDIT_JOB.retentionDays * 86400000).toISOString().slice(0, 10)).run();
  const problems = rows.filter((row) => row.issues.some((code) => ISSUES[code]?.level === 'error')).length;
  return `Checked ${slice.length} page${slice.length === 1 ? '' : 's'} as ${bots.length} crawlers and a browser (${cursor + slice.length} of ${paths.length}); ${problems} with errors.${finished ? ' Pass complete.' : ''}`;
}
